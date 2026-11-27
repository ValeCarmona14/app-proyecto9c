import { Injectable, NgZone } from '@angular/core';
import { PluginListenerHandle } from '@capacitor/core';
import { AccelListenerEvent, Motion, RotationRate } from '@capacitor/motion';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { BehaviorSubject } from 'rxjs';

/** Estado del sensor, ya traducido para la pantalla. */
export type EstadoSensor =
  | 'detenido'      // no se está leyendo
  | 'esperando'     // se pidió leer, esperando el primer dato
  | 'leyendo'       // llegan datos
  | 'sin-sensor'    // pasaron 2 s sin datos (computadora sin acelerómetro)
  | 'sin-permiso';  // el usuario negó el permiso (iPhone)

/** Una lectura del acelerómetro, en m/s². */
export interface Lectura {
  t: number;        // milisegundos
  x: number;
  y: number;
  z: number;
  magnitud: number; // √(x² + y² + z²), incluye la gravedad (≈ 9.81 en reposo)
  dinamica: number; // magnitud suavizada menos la gravedad: lo que "se mueve" el teléfono
}

export interface Orientacion {
  alpha: number;    // giro tipo brújula, 0 a 360°
  beta: number;     // inclinación adelante/atrás, -180 a 180°
  gamma: number;    // inclinación izquierda/derecha, -90 a 90°
}

/** Qué tan fuerte tiene que ser un "golpe" para contar como paso (m/s²). */
export const SENSIBILIDAD = { baja: 1.8, media: 1.2, alta: 0.8 } as const;
export type Sensibilidad = keyof typeof SENSIBILIDAD;

const MIN_ENTRE_PASOS = 280;   // ms: nadie da más de ~3.5 pasos por segundo
const MUESTRAS_GRAFICA = 300;  // ~5 s a 60 lecturas por segundo
const ZANCADA_M = 0.7;         // largo promedio de un paso, en metros

/**
 * Acelerómetro y orientación con @capacitor/motion.
 *
 * El plugin escucha los eventos del sistema:
 *  - 'accel'       (devicemotion):      aceleración en x, y, z unas 60 veces por segundo
 *  - 'orientation' (deviceorientation): ángulos alpha, beta, gamma
 *
 * Contador de pasos (detección de picos):
 *  1. Se calcula la magnitud del vector de aceleración (no importa cómo esté el teléfono en la mano).
 *  2. Se suaviza con un filtro paso bajo para quitar el ruido.
 *  3. Se estima la gravedad con un promedio lento y se resta: queda solo el movimiento.
 *  4. Cada vez que ese movimiento sube por encima del umbral (y antes bajó cerca de 0)
 *     cuenta un paso, si pasaron al menos 280 ms desde el anterior.
 */
@Injectable({ providedIn: 'root' })
export class MovimientoService {
  readonly estado$ = new BehaviorSubject<EstadoSensor>('detenido');
  readonly pasos$ = new BehaviorSubject<number>(0);

  /** Última lectura y orientación (la pantalla las lee unas 10 veces por segundo). */
  ultima: Lectura | null = null;
  orientacion: Orientacion | null = null;
  rotacion: RotationRate | null = null;
  /** Historial corto para la gráfica en vivo. */
  readonly historial: Lectura[] = [];
  /** Lecturas por segundo reales del sensor. */
  frecuencia = 0;
  sensibilidad: Sensibilidad = 'media';
  inicioSesion = 0;

  private handles: PluginListenerHandle[] = [];
  private suave = 0;
  private gravedad = 9.81;
  private armado = true;
  private ultimoPaso = 0;
  private tiemposPasos: number[] = [];
  private contadorHz = 0;
  private relojHz?: ReturnType<typeof setInterval>;
  private vigilante?: ReturnType<typeof setTimeout>;

  constructor(private zone: NgZone) {}

  get leyendo() { return this.handles.length > 0; }

  /** Empieza a leer el sensor. Debe llamarse desde un toque (por el permiso de iPhone). */
  async iniciar() {
    if (this.leyendo) return;
    if (!(await this.pedirPermiso())) {
      this.estado$.next('sin-permiso');
      return;
    }
    this.reiniciarConteo();
    this.estado$.next('esperando');

    // Los eventos llegan ~60 veces por segundo: se procesan fuera de Angular
    // para no redibujar toda la pantalla en cada uno.
    await this.zone.runOutsideAngular(async () => {
      this.handles.push(await Motion.addListener('accel', e => this.alAcelerar(e)));
      this.handles.push(await Motion.addListener('orientation', e => {
        this.orientacion = { alpha: e.alpha ?? 0, beta: e.beta ?? 0, gamma: e.gamma ?? 0 };
      }));
    });

    this.relojHz = setInterval(() => { this.frecuencia = this.contadorHz; this.contadorHz = 0; }, 1000);
    // Si en 2 s no llegó nada, el dispositivo no tiene acelerómetro (o el navegador no lo expone)
    this.vigilante = setTimeout(() => {
      if (this.estado$.value === 'esperando') this.zone.run(() => this.estado$.next('sin-sensor'));
    }, 2000);
  }

  async detener() {
    await Promise.all(this.handles.map(h => h.remove()));
    this.handles = [];
    clearInterval(this.relojHz);
    clearTimeout(this.vigilante);
    this.frecuencia = 0;
    this.estado$.next('detenido');
  }

  reiniciarConteo() {
    this.pasos$.next(0);
    this.tiemposPasos = [];
    this.historial.length = 0;
    this.inicioSesion = Date.now();
    this.armado = true;
    this.suave = 0;
    this.gravedad = 9.81;
  }

  /** Pasos por minuto, con los pasos de los últimos 10 segundos. */
  get cadencia(): number {
    const desde = Date.now() - 10000;
    return this.tiemposPasos.filter(t => t >= desde).length * 6;
  }

  get distancia(): number {
    return Math.round(this.pasos$.value * ZANCADA_M * 10) / 10;
  }

  // ======================== PROCESAMIENTO ========================

  private alAcelerar(e: AccelListenerEvent) {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x === null || g.y === null || g.z === null) return;
    this.contadorHz++;

    const ahora = Date.now();
    const magnitud = Math.sqrt(g.x ** 2 + g.y ** 2 + g.z ** 2);

    if (this.suave === 0) { this.suave = magnitud; this.gravedad = magnitud; }
    this.suave += 0.25 * (magnitud - this.suave);       // filtro paso bajo: quita el temblor
    this.gravedad += 0.02 * (magnitud - this.gravedad);  // promedio lento: la gravedad
    const dinamica = this.suave - this.gravedad;

    this.ultima = { t: ahora, x: g.x, y: g.y, z: g.z, magnitud, dinamica };
    this.rotacion = e.rotationRate ?? null;
    this.historial.push(this.ultima);
    if (this.historial.length > MUESTRAS_GRAFICA) this.historial.shift();

    if (this.estado$.value !== 'leyendo') this.zone.run(() => this.estado$.next('leyendo'));
    this.detectarPaso(dinamica, ahora);
  }

  private detectarPaso(dinamica: number, ahora: number) {
    const umbral = SENSIBILIDAD[this.sensibilidad];
    if (!this.armado && dinamica < umbral * 0.3) this.armado = true; // bajó: listo para el siguiente
    if (this.armado && dinamica > umbral && ahora - this.ultimoPaso >= MIN_ENTRE_PASOS) {
      this.armado = false;
      this.ultimoPaso = ahora;
      this.tiemposPasos.push(ahora);
      if (this.tiemposPasos.length > 60) this.tiemposPasos.shift();
      const total = this.pasos$.value + 1;
      this.zone.run(() => this.pasos$.next(total));
      // Una vibración corta cada 100 pasos
      if (total % 100 === 0) Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
    }
  }

  /** En iPhone (iOS 13+) hay que pedir permiso; en Android y en el navegador no. */
  private async pedirPermiso(): Promise<boolean> {
    const DME = (globalThis as any).DeviceMotionEvent;
    if (typeof DME?.requestPermission !== 'function') return true;
    try {
      return (await DME.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }
}
