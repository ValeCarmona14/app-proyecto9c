import { ChangeDetectorRef, Component, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { ToastController } from '@ionic/angular/lazy';
import { Subscription } from 'rxjs';
import { ContextoService, EntradaHistorial } from '../services/contexto.service';
import {
  Contexto, Decision, Funciones, HORA_DIA, HORA_NOCHE, Modo, RADIO_ZONA_M, REGLAS, Red, Zona, franja, textoDistancia,
} from '../services/reglas-contexto';
import { registrarIconos } from '../services/iconos';

/** Escenarios de prueba listos para la demostración. */
const ESCENARIOS: { nombre: string; zona: Zona; red: Red; hora: number }[] = [
  { nombre: '1 · En el gym con internet', zona: 'en-zona', red: 'en-linea', hora: 18 },
  { nombre: '2 · En el gym sin internet', zona: 'en-zona', red: 'sin-conexion', hora: 18 },
  { nombre: '3 · En casa de noche', zona: 'fuera', red: 'en-linea', hora: 22 },
  { nombre: '4 · Fuera de día', zona: 'fuera', red: 'en-linea', hora: 12 },
];

/**
 * Pantalla "contexto": muestra las variables, la regla que ganó, qué funciones
 * quedaron habilitadas y un simulador para probar los escenarios.
 */
@Component({
  selector: 'app-contexto',
  templateUrl: './contexto.page.html',
  styleUrls: ['./contexto.page.scss'],
  standalone: false,
})
export class ContextoPage implements OnDestroy {
  contexto!: Contexto;
  decision!: Decision;
  readonly reglas = REGLAS;
  readonly escenarios = ESCENARIOS;
  readonly radio = RADIO_ZONA_M;
  readonly noche = `${HORA_NOCHE}:00 a ${HORA_DIA - 1}:59`;

  readonly modos: Record<Modo, { titulo: string; icono: string }> = {
    'gimnasio-en-linea': { titulo: 'Modo gimnasio en línea', icono: 'barbell-outline' },
    'gimnasio-sin-conexion': { titulo: 'Modo gimnasio sin conexión', icono: 'cloud-offline-outline' },
    descanso: { titulo: 'Modo descanso', icono: 'moon-outline' },
    normal: { titulo: 'Modo normal', icono: 'sunny-outline' },
  };
  readonly listaFunciones: { clave: keyof Funciones; nombre: string }[] = [
    { clave: 'checkIn', nombre: 'Check-in en el lugar de entreno' },
    { clave: 'checkInInmediato', nombre: 'Subir el check-in al servidor al instante' },
    { clave: 'accesoRapidoEntreno', nombre: 'Atajos al contador de pasos y temporizador' },
    { clave: 'mapa', nombre: 'Mapa de lugares (necesita internet)' },
    { clave: 'sonidos', nombre: 'Sonidos del temporizador y logros' },
    { clave: 'sugerirDiario', nombre: 'Sugerencia de escribir el diario' },
  ];

  private subs: Subscription[] = [];

  constructor(
    readonly ctx: ContextoService,
    private router: Router,
    private toastCtrl: ToastController,
    private cdr: ChangeDetectorRef,
  ) {
    registrarIconos();
    this.contexto = ctx.contexto$.value;
    this.decision = ctx.decision$.value;
  }

  ionViewWillEnter() {
    if (!this.subs.length) {
      this.subs.push(
        this.ctx.contexto$.subscribe(c => { this.contexto = c; this.cdr.markForCheck(); }),
        this.ctx.decision$.subscribe(d => { this.decision = d; this.cdr.markForCheck(); }),
      );
    }
    this.ctx.iniciar().then(() => this.cdr.markForCheck());
  }

  ngOnDestroy() { this.subs.forEach(s => s.unsubscribe()); }

  // ======================== ACCIONES ========================

  async actualizar() {
    await this.ctx.actualizar();
    this.toast('Contexto actualizado');
  }

  checkIn() {
    this.toast(this.ctx.checkIn().mensaje);
  }

  ir(ruta: string) { this.router.navigateByUrl(ruta); }

  alternarSimulacion(activa: boolean) {
    this.ctx.simular({ activa });
  }

  escenario(e: (typeof ESCENARIOS)[number]) {
    this.ctx.simular({ activa: true, zona: e.zona, red: e.red, hora: e.hora });
  }

  cambiarZona(zona: Zona) { this.ctx.simular({ zona }); }
  cambiarRed(red: Red) { this.ctx.simular({ red }); }
  cambiarHora(hora: number | string) { this.ctx.simular({ hora: Number(hora) }); }

  // ======================== FORMATOS ========================

  textoZona(c: Contexto): string {
    if (c.zona === 'desconocida') return 'Desconocida (sin permiso de ubicación)';
    if (c.zona === 'en-zona' && c.distancia === 0) return `Dentro de la geocerca ${c.lugar ?? ''}`.trim();
    if (c.zona === 'en-zona') return `En ${c.lugar ?? 'tu zona'}${c.distancia !== null ? ' · a ' + textoDistancia(c.distancia) : ''}`;
    return c.distancia !== null && c.lugar ? `Fuera · ${c.lugar} a ${textoDistancia(c.distancia)}` : 'Fuera de tu zona de entreno';
  }
  textoRed(r: Red) { return r === 'en-linea' ? 'Con internet' : 'Sin conexión'; }
  textoHora(h: number) { return `${String(h).padStart(2, '0')}:00 · ${franja(h) === 'noche' ? 'noche' : 'día'}`; }
  cumple(id: string) { return this.decision.evaluacion.find(e => e.id === id)?.cumple ?? false; }
  horaCorta(d: Date) { return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }); }
  porHora = (_: number, e: EntradaHistorial) => e.hora.getTime();

  private async toast(message: string) {
    const t = await this.toastCtrl.create({ message, duration: 2600, position: 'bottom' });
    await t.present();
  }
}
