import { ChangeDetectorRef, Component, Input, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ModalController, ToastController } from '@ionic/angular/lazy';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { DatosService, Diario, Ejercicio, Habito, LugarEntreno } from '../../services/datos.service';
import { UbicacionService, distanciaMetros } from '../../services/ubicacion.service';
import { Frase, fraseDelDia } from '../../services/frases';
import { aISO, nuevoId } from '../../services/utiles';
import { registrarIconos } from '../../services/iconos';
import { SonidosService } from '../../services/sonidos.service';
import { ConfetiComponent } from '../confeti/confeti.component';

type Vista = 'tarjetas' | 'habitos' | 'entreno' | 'diario' | 'frase';

/** Hoja que se abre al tocar un día del calendario. */
@Component({
  selector: 'app-dia',
  templateUrl: './dia.component.html',
  styleUrls: ['./dia.component.scss'],
  standalone: false,
})
export class DiaComponent implements OnInit, OnDestroy {
  @Input() fecha = aISO(new Date());

  vista: Vista = 'tarjetas';
  diaSemana = '';
  diaNumero = 0;
  mesNombre = '';
  esHoy = false;

  habitos: Habito[] = [];
  hechos: Record<string, boolean> = {};
  editando = false;
  nuevoHabito = '';

  ejercicios: Ejercicio[] = [];
  nuevoEj = { nombre: '', series: 3, reps: 10, kg: 0 };

  /** Geolocalización: dónde entrenaste este día. */
  lugares: LugarEntreno[] = [];
  buscandoUbicacion = false;

  diario: Diario = { texto: '', animo: '' };
  guardandoDiario = false;
  readonly animos = [
    { emoji: '😄', nombre: 'Genial' },
    { emoji: '🙂', nombre: 'Bien' },
    { emoji: '😐', nombre: 'Normal' },
    { emoji: '😴', nombre: 'Cansado' },
    { emoji: '😣', nombre: 'Difícil' },
  ];

  frase!: Frase;
  private desplazamientoFrase = 0;
  animarFrase = false;

  // ---------- multimedia ----------
  @ViewChild('confeti') confeti?: ConfetiComponent;
  /** Hábito recién marcado (para la animación de "pop"). */
  recien: string | null = null;
  /** Muestra el aviso de "¡Cumpliste todos tus hábitos!". */
  celebrando = false;
  private tRecien: any;
  private tFestejo: any;

  private sub?: Subscription;
  private tDiario: any;

  constructor(
    private datos: DatosService,
    private modalCtrl: ModalController,
    private cdr: ChangeDetectorRef,
    private sonidos: SonidosService,
    private ubicacion: UbicacionService,
    private toastCtrl: ToastController,
    private router: Router,
  ) {
    registrarIconos();
  }

  ngOnInit() {
    const [a, m, d] = this.fecha.split('-').map(Number);
    const f = new Date(a, m - 1, d);
    this.diaSemana = f.toLocaleDateString('es-MX', { weekday: 'long' });
    this.diaNumero = d;
    this.mesNombre = f.toLocaleDateString('es-MX', { month: 'long' });
    this.esHoy = this.fecha === aISO(new Date());
    this.frase = fraseDelDia(this.fecha);
    this.cargar();
    // Si llegan cambios del servidor mientras está abierto, refresca
    // (excepto el diario si lo estás escribiendo, para no borrarte texto)
    this.sub = this.datos.cambios$.subscribe(() => { this.cargar(this.vista === 'diario'); this.cdr.markForCheck(); });
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
    clearTimeout(this.tRecien);
    clearTimeout(this.tFestejo);
    if (this.tDiario) {
      clearTimeout(this.tDiario);
      this.datos.guardarDiario(this.fecha, this.diario);
    }
  }

  private cargar(conservarDiario = false) {
    this.habitos = this.datos.habitos();
    this.hechos = { ...this.datos.habitosHechos(this.fecha) };
    this.ejercicios = this.datos.entreno(this.fecha);
    this.lugares = this.datos.lugares(this.fecha);
    if (!conservarDiario) this.diario = { ...this.datos.diario(this.fecha) };
  }

  // ---------- navegación dentro de la hoja ----------
  async abrir(v: Vista) {
    this.vista = v;
    const modal = await this.modalCtrl.getTop();
    modal?.setCurrentBreakpoint(1);
  }
  volver() { this.vista = 'tarjetas'; this.editando = false; }
  cerrar() { this.modalCtrl.dismiss(); }
  porId = (_: number, x: { id: string }) => x.id;

  // ---------- resúmenes para las tarjetas ----------
  get hechosCount() { return this.habitos.filter(h => this.hechos[h.id]).length; }
  get porcentaje() { return this.habitos.length ? Math.round((this.hechosCount / this.habitos.length) * 100) : 0; }
  get volumen() { return this.ejercicios.reduce((t, e) => t + e.series * e.reps * e.kg, 0); }
  get diaCompleto() { return this.habitos.length > 0 && this.hechosCount === this.habitos.length; }
  get silenciado() { return this.sonidos.silenciado; }
  get palabras() { return this.diario.texto.trim() ? this.diario.texto.trim().split(/\s+/).length : 0; }

  // ---------- hábitos ----------
  alternarHabito(id: string) {
    const estabaCompleto = this.diaCompleto;
    this.hechos[id] = !this.hechos[id];
    this.datos.guardarHabitosHechos(this.fecha, this.hechos);

    if (this.hechos[id]) {
      // Animación de "pop" en la fila + sonido corto
      this.recien = null;
      requestAnimationFrame(() => { this.recien = id; this.cdr.markForCheck(); });
      clearTimeout(this.tRecien);
      this.tRecien = setTimeout(() => { this.recien = null; this.cdr.markForCheck(); }, 600);
      this.sonidos.clic();
    }

    // ¿Se acaba de completar el día? -> confeti + fanfarria + vibración
    if (!estabaCompleto && this.diaCompleto) this.celebrar();
    if (!this.diaCompleto) this.celebrando = false;
  }

  private celebrar() {
    this.celebrando = true;
    this.sonidos.logro();
    this.confeti?.lanzar();
    clearTimeout(this.tFestejo);
    this.tFestejo = setTimeout(() => { this.celebrando = false; this.cdr.markForCheck(); }, 4000);
  }

  alternarSonido() { this.sonidos.alternarSilencio(); }
  agregarHabito() {
    const nombre = this.nuevoHabito.trim();
    if (!nombre) return;
    this.habitos = [...this.habitos, { id: nuevoId(), nombre, icono: 'ellipse-outline' }];
    this.datos.guardarHabitos(this.habitos);
    this.nuevoHabito = '';
  }
  borrarHabito(id: string) {
    this.habitos = this.habitos.filter(h => h.id !== id);
    this.datos.guardarHabitos(this.habitos);
  }

  // ---------- entrenamiento ----------
  agregarEjercicio() {
    const n = this.nuevoEj;
    if (!n.nombre.trim()) return;
    this.ejercicios = [...this.ejercicios, {
      id: nuevoId(),
      nombre: n.nombre.trim(),
      series: Math.max(1, Number(n.series) || 1),
      reps: Math.max(1, Number(n.reps) || 1),
      kg: Math.max(0, Number(n.kg) || 0),
    }];
    this.datos.guardarEntreno(this.fecha, this.ejercicios);
    // Deja series/reps/kg para cargar rápido la siguiente
    this.nuevoEj = { ...n, nombre: '' };
  }
  borrarEjercicio(id: string) {
    this.ejercicios = this.ejercicios.filter(e => e.id !== id);
    this.datos.guardarEntreno(this.fecha, this.ejercicios);
  }

  // ---------- dónde entrenaste (geolocalización) ----------
  /** Pide permiso si hace falta, lee el GPS y guarda el punto en este día. */
  async guardarUbicacion() {
    if (!this.esHoy || this.buscandoUbicacion) return;
    this.buscandoUbicacion = true;
    this.cdr.markForCheck();
    const p = await this.ubicacion.obtenerConPermiso();
    this.buscandoUbicacion = false;
    this.cdr.markForCheck();
    if (!p) return; // el servicio ya explicó el error (permiso, GPS apagado...)

    if (this.lugares.some(l => distanciaMetros(l, p) < 150)) {
      return this.aviso('Ya tenías guardado este lugar hoy 👍');
    }
    // Si estás donde ya entrenaste otro día, reutilizamos su nombre
    const conocido = this.datos.todosLosLugares().find(l => l.nota && distanciaMetros(l, p) < 150);
    this.lugares = [...this.lugares, {
      id: nuevoId(),
      lat: Number(p.lat.toFixed(6)),
      lng: Number(p.lng.toFixed(6)),
      precision: p.precision,
      hora: p.hora,
      nota: conocido?.nota ?? '',
    }];
    this.datos.guardarLugares(this.fecha, this.lugares);
    this.sonidos.clic();
    this.aviso(conocido ? `Guardado: ${conocido.nota}` : 'Ubicación guardada en tu entrenamiento de hoy');
  }

  borrarLugar(id: string) {
    this.lugares = this.lugares.filter(l => l.id !== id);
    this.datos.guardarLugares(this.fecha, this.lugares);
  }

  async verMapa() {
    await this.modalCtrl.dismiss();
    this.router.navigateByUrl('/lugares');
  }

  horaCorta(ms: number) {
    return new Date(ms).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  }

  private async aviso(message: string) {
    const t = await this.toastCtrl.create({ message, duration: 2200, position: 'bottom' });
    await t.present();
  }

  // ---------- diario ----------
  elegirAnimo(emoji: string) {
    this.diario.animo = this.diario.animo === emoji ? '' : emoji;
    this.datos.guardarDiario(this.fecha, this.diario);
  }
  escribirDiario() {
    this.guardandoDiario = true;
    clearTimeout(this.tDiario);
    this.tDiario = setTimeout(() => {
      this.datos.guardarDiario(this.fecha, { ...this.diario });
      this.guardandoDiario = false;
      this.tDiario = null;
      this.cdr.markForCheck();
    }, 600);
  }

  // ---------- frase ----------
  otraFrase() {
    this.desplazamientoFrase++;
    this.frase = fraseDelDia(this.fecha, this.desplazamientoFrase);
    this.animarFrase = false;
    requestAnimationFrame(() => { this.animarFrase = true; this.cdr.markForCheck(); });
  }
}
