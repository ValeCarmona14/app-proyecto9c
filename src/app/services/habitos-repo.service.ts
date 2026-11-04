import { Injectable } from '@angular/core';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { FitHabitosApiService } from './fithabitos-api.service';
import { ConexionService } from './conexion.service';
import { AuthService } from './auth.service';
import { ErrorApi, Habito, HabitoNuevo } from '../models/api.models';

/** Un hábito como vive en el teléfono: puede tener un cambio que aún no llega al servidor. */
export interface HabitoLocal extends Habito {
  /** 'crear' | 'editar' | 'borrar' = está en la cola esperando subir. */
  pendiente?: 'crear' | 'editar' | 'borrar';
}

/** Una operación guardada en la cola para mandarse cuando haya conexión. */
export interface Operacion {
  id: string;
  metodo: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  habitoId: number;          // negativo = id temporal (el hábito aún no existe en el servidor)
  datos?: Partial<HabitoNuevo>;
  creada: number;            // milisegundos
}

/** Resultado de una acción, para avisarle al usuario qué pasó. */
export interface ResultadoAccion {
  sincronizado: boolean;     // true = ya llegó al servidor
  habito?: HabitoLocal;
  error?: ErrorApi;          // el servidor rechazó el cambio
}

interface Almacen {
  habitos: HabitoLocal[];
  ultimaConsulta: number | null; // última vez que se bajó la lista del servidor
}

/**
 * Repositorio de hábitos: "primero local, luego el servidor".
 *
 *  LEER   → se muestra al instante lo guardado en el teléfono; si hay conexión
 *           se consulta la API (GET) y se actualiza la copia local.
 *  ESCRIBIR → el cambio se aplica en el teléfono, se guarda en una COLA y,
 *           si hay conexión, se manda a la API en ese momento.
 *  SIN INTERNET → la cola crece; nada se pierde porque está en localStorage.
 *  AL VOLVER LA CONEXIÓN → se mandan las operaciones en orden (POST, PUT,
 *           PATCH, DELETE) y luego se vuelve a consultar la lista.
 *
 * Los hábitos creados sin internet usan un id temporal negativo; cuando el
 * POST responde, se cambia por el id real que dio MySQL.
 */
@Injectable({ providedIn: 'root' })
export class HabitosRepositorio {
  /** Lista visible (sin los que están marcados para borrar). */
  readonly habitos$ = new BehaviorSubject<HabitoLocal[]>([]);
  readonly pendientes$ = new BehaviorSubject<number>(0);
  readonly sincronizando$ = new BehaviorSubject<boolean>(false);
  readonly ultimaConsulta$ = new BehaviorSubject<number | null>(null);
  /** Avisos de cambios que el servidor rechazó al sincronizar. */
  readonly avisos$ = new BehaviorSubject<string[]>([]);

  private sincronizandoAhora: Promise<boolean> | null = null;

  constructor(
    private api: FitHabitosApiService,
    private conexion: ConexionService,
    private auth: AuthService,
  ) {
    // Recuperación de conexión: subir lo pendiente automáticamente
    this.conexion.recuperada$.subscribe(() => {
      if (this.auth.estaLogueado()) this.sincronizar();
    });
  }

  // ======================= ALMACÉN LOCAL =======================

  private get uid() {
    return this.auth.getUsuarioId() ?? 'local';
  }

  private leerAlmacen(): Almacen {
    try {
      const a = JSON.parse(localStorage.getItem(`fh_habitos_api_${this.uid}`) || 'null');
      if (a && Array.isArray(a.habitos)) return a;
    } catch { /* dato dañado: empezamos vacío */ }
    return { habitos: [], ultimaConsulta: null };
  }

  private guardarAlmacen(a: Almacen) {
    localStorage.setItem(`fh_habitos_api_${this.uid}`, JSON.stringify(a));
    this.habitos$.next(a.habitos.filter(h => h.pendiente !== 'borrar'));
    this.ultimaConsulta$.next(a.ultimaConsulta);
  }

  leerCola(): Operacion[] {
    try {
      return JSON.parse(localStorage.getItem(`fh_habitos_cola_${this.uid}`) || '[]');
    } catch {
      return [];
    }
  }

  private guardarCola(cola: Operacion[]) {
    localStorage.setItem(`fh_habitos_cola_${this.uid}`, JSON.stringify(cola));
    this.pendientes$.next(cola.length);
  }

  /** Carga lo guardado en el teléfono (no usa internet). */
  cargarLocal(): void {
    const a = this.leerAlmacen();
    this.habitos$.next(a.habitos.filter(h => h.pendiente !== 'borrar'));
    this.ultimaConsulta$.next(a.ultimaConsulta);
    this.pendientes$.next(this.leerCola().length);
  }

  get tieneDatosLocales(): boolean {
    return this.leerAlmacen().ultimaConsulta !== null || this.leerAlmacen().habitos.length > 0;
  }

  // ======================= ACCIONES =======================

  /** POST: crea el hábito en el teléfono y lo pone en la cola. */
  crear(datos: HabitoNuevo, loading: string | null = 'Guardando hábito…'): Promise<ResultadoAccion> {
    const tempId = -Date.now();
    const a = this.leerAlmacen();
    a.habitos.unshift({ ...datos, id: tempId, pendiente: 'crear' });
    this.guardarAlmacen(a);
    this.encolar({ metodo: 'POST', habitoId: tempId, datos });
    return this.despuesDeEncolar(tempId, loading);
  }

  /** PUT: reemplaza el hábito completo. */
  editar(id: number, datos: HabitoNuevo, loading: string | null = 'Actualizando hábito…'): Promise<ResultadoAccion> {
    this.aplicarLocal(id, datos);
    this.encolar({ metodo: 'PUT', habitoId: id, datos });
    return this.despuesDeEncolar(id, loading);
  }

  /** PATCH: cambia solo "activo". */
  cambiarActivo(id: number, activo: boolean, loading: string | null = null): Promise<ResultadoAccion> {
    this.aplicarLocal(id, { activo });
    this.encolar({ metodo: 'PATCH', habitoId: id, datos: { activo } });
    return this.despuesDeEncolar(id, loading);
  }

  /** DELETE */
  eliminar(id: number, loading: string | null = 'Eliminando hábito…'): Promise<ResultadoAccion> {
    const a = this.leerAlmacen();
    const h = a.habitos.find(x => x.id === id);
    if (h) h.pendiente = 'borrar';
    this.guardarAlmacen(a);
    this.encolar({ metodo: 'DELETE', habitoId: id });
    return this.despuesDeEncolar(id, loading);
  }

  private aplicarLocal(id: number, cambios: Partial<HabitoNuevo>) {
    const a = this.leerAlmacen();
    const h = a.habitos.find(x => x.id === id);
    if (h) {
      Object.assign(h, cambios);
      if (h.pendiente !== 'crear') h.pendiente = 'editar';
    }
    this.guardarAlmacen(a);
  }

  /** Si hay conexión intenta subir ya; si no, el cambio queda en la cola. */
  private async despuesDeEncolar(id: number, loading: string | null): Promise<ResultadoAccion> {
    if (!this.conexion.enLinea) return { sincronizado: false, habito: this.buscar(id) };
    const errores = await this.sincronizar(loading, false);
    const sigue = this.leerCola().length > 0;
    return {
      sincronizado: !sigue && errores.length === 0,
      habito: this.buscar(id) ?? this.buscar(this.idReal.get(id) ?? id),
      error: errores[0],
    };
  }

  private buscar(id: number): HabitoLocal | undefined {
    return this.leerAlmacen().habitos.find(h => h.id === id);
  }

  // ======================= COLA =======================

  /**
   * Agrega una operación a la cola y la "compacta" para no mandar trabajo de más:
   *  - Editar o pausar un hábito que aún no se sube → se juntan en el mismo POST.
   *  - Borrar un hábito que aún no se sube → se cancela todo, nunca llega al servidor.
   *  - Varios cambios seguidos al mismo hábito → solo se manda el último estado.
   */
  private encolar(op: Omit<Operacion, 'id' | 'creada'>) {
    let cola = this.leerCola();
    const nueva: Operacion = { ...op, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, creada: Date.now() };
    const post = cola.find(o => o.metodo === 'POST' && o.habitoId === op.habitoId);

    if (post) {
      if (op.metodo === 'DELETE') {
        cola = cola.filter(o => o.habitoId !== op.habitoId);
        const a = this.leerAlmacen();
        a.habitos = a.habitos.filter(h => h.id !== op.habitoId);
        this.guardarAlmacen(a);
      } else if (op.metodo !== 'POST') {
        post.datos = { ...post.datos, ...op.datos };
      }
    } else if (op.metodo === 'DELETE') {
      cola = cola.filter(o => o.habitoId !== op.habitoId);
      cola.push(nueva);
    } else if (op.metodo === 'PUT') {
      cola = cola.filter(o => !(o.habitoId === op.habitoId && (o.metodo === 'PUT' || o.metodo === 'PATCH')));
      cola.push(nueva);
    } else if (op.metodo === 'PATCH') {
      const previa = cola.find(o => o.habitoId === op.habitoId && (o.metodo === 'PUT' || o.metodo === 'PATCH'));
      if (previa) previa.datos = { ...previa.datos, ...op.datos };
      else cola.push(nueva);
    } else {
      cola.push(nueva);
    }
    this.guardarCola(cola);
  }

  // ======================= SINCRONIZACIÓN =======================

  /** id temporal → id real (para avisar al usuario del id que dio el servidor). */
  private idReal = new Map<number, number>();

  /**
   * 1. Manda la cola en orden.  2. Consulta la lista del servidor (GET).
   * Si se pierde la conexión a medias, se detiene y lo demás queda en la cola.
   * Devuelve los errores que respondió el servidor (cambios rechazados).
   */
  sincronizar(loading: string | null = null, consultar = true): Promise<ErrorApi[]> {
    if (this.sincronizandoAhora) {
      return this.sincronizandoAhora.then(() => this.sincronizar(loading, consultar));
    }
    const trabajo = this.ejecutar(loading, consultar);
    this.sincronizandoAhora = trabajo.then(() => true, () => true);
    return trabajo.finally(() => {
      this.sincronizandoAhora = null;
    });
  }

  private async ejecutar(loading: string | null, consultar: boolean): Promise<ErrorApi[]> {
    const rechazados: ErrorApi[] = [];
    if (!this.auth.estaLogueado()) return rechazados;
    this.sincronizando$.next(true);
    try {
      // ---------- 1. Subir la cola ----------
      for (let op = this.leerCola()[0]; op; op = this.leerCola()[0]) {
        try {
          await this.mandar(op, loading);
          this.quitarDeCola(op.id);
        } catch (e) {
          const err = e as ErrorApi;
          if (!err.status || err.status >= 500 || err.status === 401) {
            // Sin conexión o el servidor falló: paramos y lo intentamos después
            return rechazados;
          }
          // 400 / 404 / 405: el servidor rechazó este cambio; lo quitamos para no atorar la cola
          rechazados.push(err);
          this.descartar(op, err);
        }
      }

      // ---------- 2. Consultar la lista del servidor ----------
      if (consultar) await this.consultarRemoto(null);
      return rechazados;
    } finally {
      this.sincronizando$.next(false);
    }
  }

  /** GET /habitos y mezcla con lo local (se conservan los cambios aún no subidos). */
  async consultarRemoto(loading: string | null = 'Cargando hábitos…'): Promise<void> {
    const remotos = await firstValueFrom(this.api.listarHabitos(loading));
    const a = this.leerAlmacen();
    const cola = this.leerCola();
    const conCambios = new Set(cola.map(o => o.habitoId));

    const mezcla: HabitoLocal[] = remotos.map(r => {
      const local = a.habitos.find(h => h.id === r.id);
      // Si el hábito tiene un cambio en la cola, se queda la versión del teléfono
      return conCambios.has(r.id) && local ? local : { ...r };
    });
    // Los creados sin internet que aún no suben
    const nuevos = a.habitos.filter(h => h.pendiente === 'crear' && conCambios.has(h.id));
    this.guardarAlmacen({ habitos: [...nuevos, ...mezcla], ultimaConsulta: Date.now() });
  }

  /** Manda una operación de la cola a la API. */
  private async mandar(op: Operacion, loading: string | null): Promise<void> {
    const a = this.leerAlmacen();
    const local = a.habitos.find(h => h.id === op.habitoId);

    if (op.metodo === 'POST') {
      const creado = await firstValueFrom(this.api.crearHabito(op.datos as HabitoNuevo, loading));
      this.idReal.set(op.habitoId, creado.id);
      this.reemplazar(op.habitoId, { ...creado });
      // Si hubo más operaciones para el id temporal, ahora apuntan al real
      this.guardarCola(this.leerCola().map(o => (o.habitoId === op.habitoId && o.id !== op.id ? { ...o, habitoId: creado.id } : o)));
    } else if (op.metodo === 'PUT') {
      const datos = { ...(local ?? {}), ...op.datos } as HabitoLocal;
      const { id, pendiente, actualizado, ...completo } = datos;
      const r = await firstValueFrom(this.api.editarHabito(op.habitoId, completo as HabitoNuevo, loading));
      this.reemplazar(op.habitoId, { ...r });
    } else if (op.metodo === 'PATCH') {
      const r = await firstValueFrom(this.api.actualizarHabitoParcial(op.habitoId, op.datos ?? {}, loading));
      this.reemplazar(op.habitoId, { ...r });
    } else {
      try {
        await firstValueFrom(this.api.eliminarHabito(op.habitoId, loading));
      } catch (e) {
        // Si ya no existe en el servidor, el objetivo (que no esté) ya se cumplió
        if ((e as ErrorApi).status !== 404) throw e;
      }
      const b = this.leerAlmacen();
      b.habitos = b.habitos.filter(h => h.id !== op.habitoId);
      this.guardarAlmacen(b);
    }
  }

  private reemplazar(id: number, nuevo: HabitoLocal) {
    const a = this.leerAlmacen();
    const quedanCambios = this.leerCola().some(o => o.habitoId === id && o.metodo !== 'POST');
    a.habitos = a.habitos.map(h => (h.id === id ? { ...nuevo, pendiente: quedanCambios ? 'editar' : undefined } : h));
    this.guardarAlmacen(a);
  }

  private quitarDeCola(opId: string) {
    this.guardarCola(this.leerCola().filter(o => o.id !== opId));
  }

  /** El servidor rechazó el cambio: lo quitamos y dejamos un aviso. */
  private descartar(op: Operacion, err: ErrorApi) {
    this.quitarDeCola(op.id);
    const a = this.leerAlmacen();
    const h = a.habitos.find(x => x.id === op.habitoId);
    if (op.metodo === 'POST') a.habitos = a.habitos.filter(x => x.id !== op.habitoId);
    else if (h) h.pendiente = undefined;
    this.guardarAlmacen(a);
    this.avisos$.next([
      ...this.avisos$.value,
      `No se pudo ${{ POST: 'crear', PUT: 'editar', PATCH: 'actualizar', DELETE: 'borrar' }[op.metodo]} "${h?.nombre ?? 'hábito'}": ${err.mensaje}`,
    ]);
  }

  limpiarAvisos() {
    this.avisos$.next([]);
  }
}
