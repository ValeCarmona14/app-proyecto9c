import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Geolocation, PermissionStatus, Position } from '@capacitor/geolocation';
import { AlertController, ToastController } from '@ionic/angular/lazy';

/** Estado del permiso de ubicación, ya traducido para la app. */
export type EstadoPermiso =
  | 'concedido'      // ubicación precisa (GPS)
  | 'aproximado'     // el usuario solo dio ubicación aproximada (Android 12+)
  | 'sin-preguntar'  // todavía no se le ha preguntado
  | 'rechazado'      // lo rechazó una vez; Android deja volver a preguntar
  | 'denegado'       // lo rechazó para siempre: solo se activa desde Ajustes
  | 'no-disponible'; // el dispositivo/navegador no tiene geolocalización

export type TipoErrorUbicacion =
  | 'permiso-denegado'
  | 'cancelado'
  | 'gps-apagado'
  | 'tiempo-agotado'
  | 'no-disponible'
  | 'desconocido';

/** Lo que nos interesa de una posición, en español y sin datos de más. */
export interface Coordenadas {
  lat: number;
  lng: number;
  /** Radio de error en metros (entre más chico, más exacto). */
  precision: number;
  altitud: number | null;
  /** Momento en que se tomó la lectura (milisegundos). */
  hora: number;
}

/** Error de ubicación con un título y un mensaje listos para mostrarse. */
export class ErrorUbicacion extends Error {
  constructor(
    readonly tipo: TipoErrorUbicacion,
    readonly titulo: string,
    mensaje: string,
    /** Código/mensaje original del plugin, para la bitácora o depurar. */
    readonly original?: string,
  ) {
    super(mensaje);
  }
}

/**
 * Todo lo de geolocalización vive aquí (las pantallas no usan el plugin directo).
 *
 * Flujo de `obtenerConPermiso()`:
 *  1. Revisa el permiso actual (checkPermissions).
 *  2. Si no se ha dado, primero EXPLICA para qué se usa y luego lo pide
 *     (requestPermissions). Así el usuario sabe por qué aparece la ventana.
 *  3. Si está denegado, explica cómo activarlo en Ajustes.
 *  4. Obtiene la posición con GPS (alta precisión). Si tarda demasiado
 *     (por ejemplo, dentro de un gimnasio), lo intenta una vez más con
 *     precisión baja (wifi/antenas).
 *  5. Cualquier error (GPS apagado, tiempo agotado...) se traduce a un
 *     mensaje claro y se ofrece "Reintentar".
 */
@Injectable({ providedIn: 'root' })
export class UbicacionService {
  /** Último error, para que la pantalla pueda mostrar una tarjeta de error. */
  ultimoError: ErrorUbicacion | null = null;

  private readonly nativo = Capacitor.isNativePlatform();

  constructor(private alertCtrl: AlertController, private toastCtrl: ToastController) {}

  // ======================== PERMISOS ========================

  async estadoPermiso(): Promise<EstadoPermiso> {
    if (!this.nativo && !('geolocation' in navigator)) return 'no-disponible';
    try {
      return this.traducirPermiso(await Geolocation.checkPermissions());
    } catch (e) {
      // En Android, checkPermissions falla si el GPS está apagado.
      const err = this.traducirError(e);
      if (err.tipo === 'gps-apagado') throw err;
      // Navegador sin "Permissions API": no sabemos, el navegador preguntará solo.
      return 'sin-preguntar';
    }
  }

  async pedirPermiso(): Promise<EstadoPermiso> {
    // En web no existe requestPermissions: el navegador muestra su propia
    // ventana cuando se pide la posición.
    if (!this.nativo) return this.estadoPermiso();
    try {
      return this.traducirPermiso(
        await Geolocation.requestPermissions({ permissions: ['location', 'coarseLocation'] }),
      );
    } catch (e) {
      throw this.traducirError(e);
    }
  }

  private traducirPermiso(p: PermissionStatus): EstadoPermiso {
    if (p.location === 'granted') return 'concedido';
    if (p.coarseLocation === 'granted') return 'aproximado';
    if (p.location === 'denied') return 'denegado';
    if (p.location === 'prompt-with-rationale') return 'rechazado';
    return 'sin-preguntar';
  }

  // ======================== POSICIÓN ========================

  /** Lee la posición sin mostrar ventanas. Lanza ErrorUbicacion si falla. */
  async obtenerPosicion(): Promise<Coordenadas> {
    try {
      return this.aCoordenadas(
        await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }),
      );
    } catch (e) {
      const err = this.traducirError(e);
      if (err.tipo !== 'tiempo-agotado') throw err;
    }
    // 2º intento: precisión baja (wifi/antenas) y acepta una lectura de hasta 1 min.
    try {
      return this.aCoordenadas(
        await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }),
      );
    } catch (e) {
      throw this.traducirError(e);
    }
  }

  /**
   * Flujo completo con ventanas: explica, pide permiso, obtiene la posición
   * y maneja los errores. Devuelve null si no se pudo (y deja `ultimoError`).
   */
  async obtenerConPermiso(): Promise<Coordenadas | null> {
    this.ultimoError = null;
    for (let intento = 0; intento < 3; intento++) {
      try {
        let estado = await this.estadoPermiso();

        if (estado === 'no-disponible') {
          throw new ErrorUbicacion('no-disponible', 'Sin geolocalización',
            'Este dispositivo o navegador no puede obtener tu ubicación.');
        }
        if (estado === 'denegado') {
          await this.avisarDenegado();
          throw this.errorDenegado();
        }
        if (estado === 'sin-preguntar' || estado === 'rechazado') {
          if (!(await this.explicarPermiso(estado === 'rechazado'))) {
            throw new ErrorUbicacion('cancelado', 'No diste permiso',
              'Sin el permiso de ubicación no podemos guardar dónde entrenaste. Puedes intentarlo cuando quieras.');
          }
          estado = await this.pedirPermiso();
          if (estado === 'denegado' || estado === 'rechazado') {
            await this.avisarDenegado();
            throw this.errorDenegado();
          }
        }

        const coords = await this.obtenerPosicion();
        if (estado === 'aproximado') {
          this.toast('Solo diste ubicación aproximada: el punto puede variar algunos cientos de metros.');
        }
        return coords;
      } catch (e) {
        const err = e instanceof ErrorUbicacion ? e : this.traducirError(e);
        this.ultimoError = err;
        // Los errores de permiso ya se explicaron; los demás ofrecen reintentar.
        if (err.tipo === 'permiso-denegado' || err.tipo === 'cancelado' || err.tipo === 'no-disponible') {
          if (err.tipo === 'no-disponible') await this.alerta(err.titulo, err.message);
          return null;
        }
        if (!(await this.preguntarReintento(err))) return null;
      }
    }
    return null;
  }

  // ======================== VENTANAS ========================

  /** Ventana previa: explica para qué es el permiso ANTES de que salga la del sistema. */
  private async explicarPermiso(yaLoRechazo: boolean): Promise<boolean> {
    const alerta = await this.alertCtrl.create({
      header: '¿Guardamos dónde entrenaste?',
      message: (yaLoRechazo ? 'Antes no diste permiso de ubicación. ' : '') +
        'FitHábitos usa tu ubicación solo cuando tocas este botón, para marcar en tu mapa el lugar ' +
        'donde entrenaste hoy. No te rastrea en segundo plano.',
      buttons: [
        { text: 'Ahora no', role: 'cancel' },
        { text: 'Permitir', role: 'confirm' },
      ],
    });
    await alerta.present();
    const { role } = await alerta.onDidDismiss();
    return role === 'confirm';
  }

  private async avisarDenegado() {
    await this.alerta(
      'Permiso de ubicación desactivado',
      this.nativo
        ? 'Para activarlo ve a Ajustes → Aplicaciones → FitHábitos → Permisos → Ubicación y elige ' +
          '"Permitir solo mientras la app está en uso". Después vuelve a tocar el botón.'
        : 'Tu navegador bloqueó la ubicación. Toca el candado junto a la dirección, permite la ubicación y recarga la página.',
    );
  }

  private async preguntarReintento(err: ErrorUbicacion): Promise<boolean> {
    const alerta = await this.alertCtrl.create({
      header: err.titulo,
      message: err.message,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Reintentar', role: 'confirm' },
      ],
    });
    await alerta.present();
    const { role } = await alerta.onDidDismiss();
    return role === 'confirm';
  }

  private async alerta(header: string, message: string) {
    const a = await this.alertCtrl.create({ header, message, buttons: ['Entendido'] });
    await a.present();
    await a.onDidDismiss();
  }

  private async toast(message: string) {
    const t = await this.toastCtrl.create({ message, duration: 3500, position: 'bottom' });
    await t.present();
  }

  // ======================== ERRORES ========================

  private errorDenegado() {
    return new ErrorUbicacion('permiso-denegado', 'Sin permiso de ubicación',
      'La app no tiene permiso para usar tu ubicación. Actívalo en los ajustes del teléfono.');
  }

  /**
   * Convierte los errores del plugin a mensajes en español.
   * Códigos de @capacitor/geolocation (Android/iOS) y del navegador (1, 2, 3).
   */
  traducirError(e: unknown): ErrorUbicacion {
    if (e instanceof ErrorUbicacion) return e;
    const x = e as { code?: string | number; message?: string };
    const codigo = String(x?.code ?? '');
    const texto = (x?.message ?? '').toLowerCase();
    const original = `${codigo} ${x?.message ?? ''}`.trim();

    if (['OS-PLUG-GLOC-0003', 'OS-PLUG-GLOC-0008', '1'].includes(codigo) || texto.includes('denied') && texto.includes('permission')) {
      const err = this.errorDenegado();
      return new ErrorUbicacion(err.tipo, err.titulo, err.message, original);
    }
    if (['OS-PLUG-GLOC-0007', 'OS-PLUG-GLOC-0009', 'OS-PLUG-GLOC-0017'].includes(codigo) || texto.includes('not enabled') || texto.includes('turned off')) {
      return new ErrorUbicacion('gps-apagado', 'La ubicación está apagada',
        'Activa la ubicación (GPS) desde el panel rápido del teléfono y toca Reintentar.', original);
    }
    if (['OS-PLUG-GLOC-0010', '3'].includes(codigo) || texto.includes('timeout') || texto.includes('in time')) {
      return new ErrorUbicacion('tiempo-agotado', 'No encontramos tu ubicación a tiempo',
        'La señal de GPS es débil (pasa mucho dentro de edificios). Acércate a una ventana o sal un momento y reintenta.', original);
    }
    if (['OS-PLUG-GLOC-0002', '2'].includes(codigo)) {
      return new ErrorUbicacion('no-disponible', 'Ubicación no disponible',
        'El teléfono no pudo calcular tu posición en este momento. Intenta de nuevo en unos segundos.', original);
    }
    if (codigo === 'OS-PLUG-GLOC-0018') {
      return new ErrorUbicacion('no-disponible', 'Falta configurar la app',
        'Faltan los permisos de ubicación en AndroidManifest.xml.', original);
    }
    return new ErrorUbicacion('desconocido', 'No se pudo obtener la ubicación',
      'Ocurrió un error inesperado. Revisa que el GPS esté encendido y reintenta.', original);
  }

  private aCoordenadas(p: Position): Coordenadas {
    return {
      lat: p.coords.latitude,
      lng: p.coords.longitude,
      precision: Math.round(p.coords.accuracy),
      altitud: p.coords.altitude ?? null,
      hora: p.timestamp || Date.now(),
    };
  }
}

// ======================== UTILIDADES ========================

/** Distancia en metros entre dos puntos (fórmula de Haversine). */
export function distanciaMetros(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000; // radio de la Tierra en metros
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** "850 m" o "3.2 km". */
export function formatoDistancia(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}

/** 19.432608 → 19°25'57.4" N */
export function aGMS(valor: number, esLatitud: boolean): string {
  const abs = Math.abs(valor);
  const g = Math.floor(abs);
  const minTotal = (abs - g) * 60;
  const m = Math.floor(minTotal);
  const s = ((minTotal - m) * 60).toFixed(1);
  const dir = esLatitud ? (valor >= 0 ? 'N' : 'S') : valor >= 0 ? 'E' : 'O';
  return `${g}°${m}'${s}" ${dir}`;
}
