import { Injectable, NgZone } from '@angular/core';
import { Network } from '@capacitor/network';
import { BehaviorSubject } from 'rxjs';
import { DatosService, LugarEntreno } from './datos.service';
import { SonidosService } from './sonidos.service';
import { Coordenadas, UbicacionService, distanciaMetros } from './ubicacion.service';
import { aISO, nuevoId } from './utiles';
import { Contexto, Decision, Red, Zona, decidir, zonaPorDistancia } from './reglas-contexto';
import { GeocercasService } from './geocercas.service';
import { geocercasQueContienen } from './geocercas-geo';

/** Valores forzados a mano para probar las reglas sin moverse de lugar. */
export interface Simulacion {
  activa: boolean;
  zona: Zona;
  red: Red;
  hora: number;
}

export interface EntradaHistorial {
  hora: Date;
  contexto: Contexto;
  decision: Decision;
  simulado: boolean;
}

/**
 * Lee las variables de contexto, aplica las reglas (reglas-contexto.ts) y
 * cambia el comportamiento de la app:
 *  - zona: GPS (@capacitor/geolocation) contra los lugares guardados en "Lugares"
 *  - red:  @capacitor/network (cambia sola al prender o apagar el wifi)
 *  - hora: reloj del teléfono (se revisa cada minuto)
 */
@Injectable({ providedIn: 'root' })
export class ContextoService {
  readonly contexto$ = new BehaviorSubject<Contexto>({ zona: 'desconocida', lugar: null, distancia: null, red: 'en-linea', hora: new Date().getHours() });
  readonly decision$ = new BehaviorSubject<Decision>(decidir(this.contexto$.value));
  readonly historial: EntradaHistorial[] = [];
  readonly simulacion: Simulacion = { activa: false, zona: 'en-zona', red: 'en-linea', hora: 18 };

  /** Contexto real (sin simulación), para mostrarlo junto al simulado. */
  real: Contexto = this.contexto$.value;
  posicion: Coordenadas | null = null;
  leyendoUbicacion = false;

  private iniciado = false;
  private lugarCercano: (LugarEntreno & { fecha: string }) | null = null;

  constructor(
    private ubicacion: UbicacionService,
    private datos: DatosService,
    private sonidos: SonidosService,
    private geocercas: GeocercasService,
    private zone: NgZone,
  ) {
    // Si la usuaria activa, desactiva o dibuja una geocerca, se vuelve a evaluar la zona
    this.geocercas.lista$.subscribe(() => { if (this.posicion) this.calcularZona(this.posicion); });
  }

  /** Empieza a escuchar la red y el reloj (se llama al entrar a inicio o a contexto). */
  async iniciar() {
    if (!this.iniciado) {
      this.iniciado = true;
      Network.addListener('networkStatusChange', s => this.zone.run(() => {
        this.real = { ...this.real, red: s.connected ? 'en-linea' : 'sin-conexion' };
        this.evaluar();
      }));
      setInterval(() => this.zone.run(() => {
        const hora = new Date().getHours();
        if (hora !== this.real.hora) { this.real = { ...this.real, hora }; this.evaluar(); }
      }), 60000);
    }
    await this.actualizar();
  }

  /** Vuelve a leer las tres variables y aplica las reglas. */
  async actualizar() {
    const red = (await Network.getStatus()).connected ? 'en-linea' : 'sin-conexion';
    this.real = { ...this.real, red, hora: new Date().getHours() };
    this.evaluar();
    await this.leerUbicacion();
  }

  /** Lee el GPS solo si ya hay permiso (no muestra ventanas: las pide la pantalla Lugares). */
  private async leerUbicacion() {
    const permiso = await this.ubicacion.estadoPermiso().catch(() => 'no-disponible' as const);
    if (permiso !== 'concedido' && permiso !== 'aproximado') {
      this.posicion = null;
      this.real = { ...this.real, zona: 'desconocida', distancia: null, lugar: this.nombreMasReciente() };
      this.evaluar();
      return;
    }
    this.leyendoUbicacion = true;
    try {
      this.posicion = await this.ubicacion.obtenerPosicion();
      this.calcularZona(this.posicion, false);
    } catch {
      this.posicion = null;
      this.real = { ...this.real, zona: 'desconocida', distancia: null };
    } finally {
      this.leyendoUbicacion = false;
      this.evaluar();
    }
  }

  /**
   * Zona = dentro de una geocerca ACTIVA (pantalla Geocercas) o, si no hay,
   * a 150 m o menos de un lugar de entreno guardado (pantalla Lugares).
   */
  private calcularZona(p: Coordenadas, evaluarAlFinal = true) {
    const cerca = geocercasQueContienen(p, this.geocercas.lista);
    const cercano = this.lugarMasCercano(p);
    this.lugarCercano = cercano?.lugar ?? null;
    if (cerca.length) {
      this.real = { ...this.real, zona: 'en-zona', lugar: cerca[0].nombre, distancia: 0 };
    } else {
      const distancia = cercano ? Math.round(cercano.metros) : null;
      this.real = {
        ...this.real,
        distancia,
        lugar: cercano?.lugar.nota || (cercano ? 'tu lugar de entreno' : null),
        // Sin lugares ni geocercas no hay zona que comparar: cuenta como "fuera"
        zona: cercano ? zonaPorDistancia(distancia) : 'fuera',
      };
    }
    if (evaluarAlFinal) this.evaluar();
  }

  // ======================== SIMULACIÓN ========================

  simular(cambios: Partial<Simulacion>) {
    Object.assign(this.simulacion, cambios);
    this.evaluar();
  }

  // ======================== DECISIÓN ========================

  /** Arma el contexto (real o simulado), aplica las reglas y ejecuta sus efectos. */
  private evaluar() {
    const s = this.simulacion;
    const contexto: Contexto = s.activa
      ? {
          zona: s.zona,
          red: s.red,
          hora: s.hora,
          lugar: this.real.lugar ?? this.nombreMasReciente() ?? 'Zona de prueba',
          distancia: s.zona === 'en-zona' ? 40 : s.zona === 'fuera' ? (this.real.distancia && this.real.distancia > 150 ? this.real.distancia : 1200) : null,
        }
      : this.real;

    const decision = decidir(contexto);
    const anterior = this.decision$.value;
    this.contexto$.next(contexto);
    this.decision$.next(decision);

    // Efecto de la regla R3: silenciar los sonidos (sin tocar la preferencia guardada del usuario)
    this.sonidos.silencioContexto = !decision.funciones.sonidos;

    if (!this.historial.length || anterior.modo !== decision.modo || anterior.mensaje !== decision.mensaje) {
      this.historial.unshift({ hora: new Date(), contexto, decision, simulado: s.activa });
      if (this.historial.length > 12) this.historial.pop();
    }
  }

  // ======================== CHECK-IN (R1 y R2) ========================

  /**
   * Registra que entrenaste hoy en tu zona. Solo se permite si la regla activa
   * lo habilita. Con R1 se sube al servidor al instante; con R2 queda pendiente.
   */
  checkIn(): { ok: boolean; mensaje: string } {
    const d = this.decision$.value;
    if (!d.funciones.checkIn) return { ok: false, mensaje: 'El check-in solo está disponible en tu zona de entreno.' };

    const hoy = aISO(new Date());
    const lugar = this.contexto$.value.lugar || 'Lugar de entreno';
    const lista = this.datos.lugares(hoy);
    if (lista.some(l => l.nota === lugar)) return { ok: false, mensaje: `Ya hiciste check-in hoy en ${lugar} 👍` };

    const base = this.posicion ?? this.lugarCercano ?? { lat: 0, lng: 0, precision: 0 };
    this.datos.guardarLugares(hoy, [...lista, {
      id: nuevoId(),
      lat: Number(base.lat.toFixed(6)),
      lng: Number(base.lng.toFixed(6)),
      precision: Math.round(base.precision ?? 0),
      hora: Date.now(),
      nota: lugar,
    }]);

    if (d.funciones.checkInInmediato) {
      this.datos.sincronizar();
      return { ok: true, mensaje: `Check-in en ${lugar} guardado y enviado al servidor.` };
    }
    return { ok: true, mensaje: `Check-in en ${lugar} guardado en el teléfono. Se subirá al volver la conexión.` };
  }

  // ======================== UTILIDADES ========================

  private lugarMasCercano(p: Coordenadas) {
    let mejor: { lugar: LugarEntreno & { fecha: string }; metros: number } | null = null;
    for (const l of this.datos.todosLosLugares()) {
      const metros = distanciaMetros(p, l);
      if (!mejor || metros < mejor.metros) mejor = { lugar: l, metros };
    }
    return mejor;
  }

  private nombreMasReciente(): string | null {
    return this.datos.todosLosLugares().find(l => l.nota)?.nota ?? null;
  }
}
