import { ChangeDetectorRef, Component, ElementRef, NgZone, OnDestroy, ViewChild } from '@angular/core';
import { ToastController } from '@ionic/angular/lazy';
import { Subscription } from 'rxjs';
import { DatosService, PasosDia } from '../services/datos.service';
import {
  EstadoSensor, Lectura, MovimientoService, Orientacion, SENSIBILIDAD, Sensibilidad,
} from '../services/movimiento.service';
import { aISO } from '../services/utiles';
import { registrarIconos } from '../services/iconos';

/**
 * Pantalla "movimiento": lee el acelerómetro y la orientación del teléfono
 * (@capacitor/motion), muestra los datos en vivo y cuenta pasos.
 */
@Component({
  selector: 'app-movimiento',
  templateUrl: './movimiento.page.html',
  styleUrls: ['./movimiento.page.scss'],
  standalone: false,
})
export class MovimientoPage implements OnDestroy {
  @ViewChild('grafica') graficaEl?: ElementRef<HTMLCanvasElement>;

  estado: EstadoSensor = 'detenido';
  pasos = 0;
  lectura: Lectura | null = null;
  orientacion: Orientacion | null = null;
  frecuencia = 0;
  cadencia = 0;
  distancia = 0;
  duracion = '0:00';
  hoy: PasosDia = { total: 0, distancia: 0, sesiones: [] };
  readonly niveles = Object.keys(SENSIBILIDAD) as Sensibilidad[];

  readonly textoEstado: Record<EstadoSensor, string> = {
    detenido: 'Sensor detenido',
    esperando: 'Esperando datos…',
    leyendo: 'Leyendo el acelerómetro',
    'sin-sensor': 'No llegan datos del sensor',
    'sin-permiso': 'Permiso de movimiento negado',
  };

  private subs: Subscription[] = [];
  private refresco?: ReturnType<typeof setInterval>;
  private cuadro = 0;

  constructor(
    readonly mov: MovimientoService,
    private datos: DatosService,
    private toastCtrl: ToastController,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
  ) {
    registrarIconos();
  }

  ionViewWillEnter() {
    if (!this.subs.length) {
      this.subs.push(
        this.mov.estado$.subscribe(e => { this.estado = e; this.cdr.markForCheck(); }),
        this.mov.pasos$.subscribe(p => { this.pasos = p; this.cdr.markForCheck(); }),
      );
    }
    this.hoy = this.datos.pasos(aISO(new Date()));
    // Los números se refrescan 10 veces por segundo (el sensor manda ~60)
    this.refresco = setInterval(() => this.refrescar(), 100);
    this.zone.runOutsideAngular(() => this.dibujar());
  }

  ionViewWillLeave() {
    // Al salir se apaga el sensor para no gastar batería (el conteo se conserva)
    this.mov.detener();
    clearInterval(this.refresco);
    cancelAnimationFrame(this.cuadro);
  }

  ngOnDestroy() {
    this.subs.forEach(s => s.unsubscribe());
    clearInterval(this.refresco);
    cancelAnimationFrame(this.cuadro);
  }

  // ======================== ACCIONES ========================

  async alternar() {
    if (this.mov.leyendo) await this.mov.detener();
    else await this.mov.iniciar();
  }

  reiniciar() {
    this.mov.reiniciarConteo();
    this.refrescar();
  }

  cambiarSensibilidad(s: Sensibilidad) {
    this.mov.sensibilidad = s;
  }

  async guardar() {
    if (!this.pasos) return;
    this.hoy = this.datos.agregarSesionPasos(aISO(new Date()), {
      inicio: this.mov.inicioSesion,
      fin: Date.now(),
      pasos: this.pasos,
      distancia: this.distancia,
    });
    const t = await this.toastCtrl.create({
      message: `${this.pasos} pasos guardados en tu día. Hoy llevas ${this.hoy.total}.`,
      duration: 2500, position: 'bottom',
    });
    await t.present();
    this.mov.reiniciarConteo();
    this.refrescar();
  }

  // ======================== PANTALLA ========================

  private refrescar() {
    this.lectura = this.mov.ultima;
    this.orientacion = this.mov.orientacion;
    this.frecuencia = this.mov.frecuencia;
    this.cadencia = this.mov.cadencia;
    this.distancia = this.mov.distancia;
    const s = this.pasos || this.mov.leyendo ? Math.floor((Date.now() - this.mov.inicioSesion) / 1000) : 0;
    this.duracion = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    this.cdr.markForCheck();
  }

  /** Burbuja del nivel: se mueve según la inclinación (beta/gamma), limitada al círculo. */
  get burbuja() {
    const o = this.orientacion;
    if (!o) return { x: 0, y: 0 };
    const lim = (v: number) => Math.max(-45, Math.min(45, v));
    return { x: lim(o.gamma) / 45 * 44, y: lim(o.beta) / 45 * 44 };
  }

  get nivelado() {
    const o = this.orientacion;
    return !!o && Math.abs(o.beta) < 3 && Math.abs(o.gamma) < 3;
  }

  /** Gráfica en vivo de x, y, z (últimos ~5 s), dibujada en canvas a 60 cuadros por segundo. */
  private dibujar = () => {
    this.cuadro = requestAnimationFrame(this.dibujar);
    const canvas = this.graficaEl?.nativeElement;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== w * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const rango = 20; // ±20 m/s²
    const y = (v: number) => h / 2 - (Math.max(-rango, Math.min(rango, v)) / rango) * (h / 2 - 6);
    // líneas guía: 0 y ±9.8 (la gravedad)
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(158, 82, 139, 0.18)';
    for (const v of [0, 9.8, -9.8]) {
      ctx.beginPath(); ctx.moveTo(0, y(v)); ctx.lineTo(w, y(v)); ctx.stroke();
    }
    const datos = this.mov.historial;
    if (datos.length < 2) return;
    const paso = w / 299;
    const linea = (color: string, eje: 'x' | 'y' | 'z') => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const inicio = 300 - datos.length;
      datos.forEach((d, i) => {
        const px = (inicio + i) * paso, py = y(d[eje]);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke();
    };
    linea('#e4572e', 'x');
    linea('#2a9d8f', 'y');
    linea('#610f7f', 'z');
  };

  fmt(v: number | undefined | null, d = 2) {
    return v === undefined || v === null ? '—' : v.toFixed(d);
  }
}
