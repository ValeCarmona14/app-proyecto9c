import { ChangeDetectorRef, Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular/lazy';
import * as L from 'leaflet';
import { Subscription } from 'rxjs';
import { DatosService, LugarEntreno } from '../services/datos.service';
import {
  aGMS, Coordenadas, distanciaMetros, EstadoPermiso, ErrorUbicacion, formatoDistancia, UbicacionService,
} from '../services/ubicacion.service';
import { aISO, nuevoId } from '../services/utiles';
import { registrarIconos } from '../services/iconos';

type LugarConFecha = LugarEntreno & { fecha: string };

/** A menos de esta distancia consideramos que "estás en" un lugar guardado. */
const RADIO_MISMO_LUGAR = 150;

/**
 * "Dónde entreno": geolocalización real.
 *  - Pide permiso (con explicación previa) y obtiene latitud/longitud.
 *  - Muestra las coordenadas (decimal y grados/minutos/segundos) y su precisión.
 *  - Funcionalidad basada en ubicación: guarda el lugar como "donde entrené hoy",
 *    lo pinta en un mapa (Leaflet + OpenStreetMap) y te dice a qué distancia
 *    estás de tus lugares de siempre.
 *  - Los lugares se guardan como registros del día y se sincronizan con sync.php.
 */
@Component({
  selector: 'app-lugares',
  templateUrl: './lugares.page.html',
  styleUrls: ['./lugares.page.scss'],
  standalone: false,
})
export class LugaresPage implements OnDestroy {
  @ViewChild('mapa') mapaEl?: ElementRef<HTMLDivElement>;

  permiso: EstadoPermiso | 'gps-apagado' | 'revisando' = 'revisando';
  buscando = false;
  posicion: Coordenadas | null = null;
  error: ErrorUbicacion | null = null;
  nota = '';

  lugares: LugarConFecha[] = [];
  /** Lugar guardado más cercano a tu posición actual. */
  cercano: { lugar: LugarConFecha; metros: number } | null = null;
  sinMapa = false;

  readonly textoPermiso: Record<string, string> = {
    concedido: 'Permitida (precisa)',
    aproximado: 'Permitida (aproximada)',
    'sin-preguntar': 'Aún no se pide',
    rechazado: 'Rechazada (se puede volver a pedir)',
    denegado: 'Bloqueada en ajustes',
    'no-disponible': 'No disponible',
    'gps-apagado': 'GPS apagado',
    revisando: 'Revisando…',
  };

  private mapa?: L.Map;
  private capaLugares = L.layerGroup();
  private capaYo = L.layerGroup();
  private erroresMosaico = 0;
  private sub?: Subscription;

  constructor(
    private ubicacion: UbicacionService,
    private datos: DatosService,
    private alertCtrl: AlertController,
    private toastCtrl: ToastController,
    private cdr: ChangeDetectorRef,
  ) {
    registrarIconos();
  }

  // Ionic llama a estos métodos al entrar/salir de la página
  async ionViewDidEnter() {
    this.cargarLugares();
    this.crearMapa();
    this.revisarPermiso();
    this.sub ??= this.datos.cambios$.subscribe(() => { this.cargarLugares(); this.cdr.markForCheck(); });
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
    this.mapa?.remove();
  }

  // ==================== PERMISO Y POSICIÓN ====================

  async revisarPermiso() {
    try {
      this.permiso = await this.ubicacion.estadoPermiso();
    } catch (e) {
      this.permiso = (e as ErrorUbicacion).tipo === 'gps-apagado' ? 'gps-apagado' : 'no-disponible';
    }
    this.cdr.markForCheck();
  }

  async obtenerUbicacion() {
    if (this.buscando) return;
    this.buscando = true;
    this.error = null;
    this.cdr.markForCheck();

    const coords = await this.ubicacion.obtenerConPermiso();
    this.buscando = false;
    if (coords) {
      this.posicion = coords;
      this.calcularCercano();
      this.pintarYo();
    } else {
      this.error = this.ubicacion.ultimoError;
    }
    await this.revisarPermiso();
  }

  /** Funcionalidad basada en ubicación: guarda el lugar como "donde entrené hoy". */
  async guardarLugar() {
    if (!this.posicion) return;
    const hoy = aISO(new Date());
    const p = this.posicion;

    // Si ya guardaste un punto a menos de 150 m hoy, no lo duplicamos
    const deHoy = this.datos.lugares(hoy);
    if (deHoy.some(l => distanciaMetros(l, p) < RADIO_MISMO_LUGAR)) {
      return this.toast('Ya guardaste este lugar hoy 👍');
    }

    const nuevo: LugarEntreno = {
      id: nuevoId(),
      lat: Number(p.lat.toFixed(6)),
      lng: Number(p.lng.toFixed(6)),
      precision: p.precision,
      hora: p.hora,
      nota: this.nota.trim() || (this.enLugarConocido ? this.cercano!.lugar.nota : ''),
    };
    this.datos.guardarLugares(hoy, [...deHoy, nuevo]);
    this.nota = '';
    this.cargarLugares();
    this.toast('Lugar guardado en tu día de hoy. Se subirá al servidor cuando haya conexión.');
  }

  async borrar(l: LugarConFecha) {
    const alerta = await this.alertCtrl.create({
      header: '¿Borrar este lugar?',
      message: `${this.fechaCorta(l.fecha)}${l.nota ? ' · ' + l.nota : ''}`,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Borrar', role: 'destructive' },
      ],
    });
    await alerta.present();
    if ((await alerta.onDidDismiss()).role !== 'destructive') return;
    this.datos.guardarLugares(l.fecha, this.datos.lugares(l.fecha).filter(x => x.id !== l.id));
    this.cargarLugares();
  }

  enfocar(l: { lat: number; lng: number }) {
    this.mapa?.flyTo([l.lat, l.lng], 17, { duration: 0.6 });
    this.mapaEl?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // ==================== DATOS ====================

  private cargarLugares() {
    this.lugares = this.datos.todosLosLugares();
    this.calcularCercano();
    this.pintarLugares();
    this.cdr.markForCheck();
  }

  private calcularCercano() {
    this.cercano = null;
    if (!this.posicion) return;
    for (const l of this.lugares) {
      const metros = distanciaMetros(this.posicion, l);
      if (!this.cercano || metros < this.cercano.metros) this.cercano = { lugar: l, metros };
    }
  }

  get enLugarConocido() { return !!this.cercano && this.cercano.metros < RADIO_MISMO_LUGAR; }
  get diasDistintos() { return new Set(this.lugares.map(l => l.fecha)).size; }

  // ==================== MAPA (Leaflet) ====================

  private crearMapa() {
    if (this.mapa || !this.mapaEl) {
      // Al volver a la página el contenedor pudo cambiar de tamaño
      setTimeout(() => this.mapa?.invalidateSize(), 50);
      return;
    }
    this.mapa = L.map(this.mapaEl.nativeElement, { zoomControl: true, attributionControl: true })
      .setView([23.6345, -102.5528], 4); // México completo mientras no hay puntos
    this.mapa.attributionControl.setPrefix('Leaflet');

       const capa = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
     maxZoom: 19,
     attribution: '&copy; OpenStreetMap',
   }).addTo(this.mapa);

    // Sin internet los mosaicos no cargan: avisamos, pero los puntos siguen ahí
    capa.on('tileerror', () => {
      if (++this.erroresMosaico === 4) { this.sinMapa = true; this.cdr.markForCheck(); }
    });
    capa.on('tileload', () => {
      if (this.sinMapa) { this.sinMapa = false; this.erroresMosaico = 0; this.cdr.markForCheck(); }
    });

    this.capaLugares.addTo(this.mapa);
    this.capaYo.addTo(this.mapa);
    this.pintarLugares();
    this.pintarYo();
    setTimeout(() => this.mapa?.invalidateSize(), 100);
  }

  private pintarLugares() {
    if (!this.mapa) return;
    this.capaLugares.clearLayers();
    for (const l of this.lugares) {
      L.circleMarker([l.lat, l.lng], {
        radius: 9, weight: 3, color: '#ffffff', fillColor: '#9c528b', fillOpacity: 1,
      })
        .bindPopup(`<strong>${this.escapar(l.nota || 'Entrenamiento')}</strong><br>${this.fechaCorta(l.fecha)} · ${this.horaCorta(l.hora)}`)
        .addTo(this.capaLugares);
    }
    if (!this.posicion && this.lugares.length) {
      const limites = L.latLngBounds(this.lugares.map(l => [l.lat, l.lng] as [number, number]));
      this.mapa.fitBounds(limites, { padding: [40, 40], maxZoom: 16 });
    }
  }

  private pintarYo() {
    if (!this.mapa || !this.posicion) return;
    const { lat, lng, precision } = this.posicion;
    this.capaYo.clearLayers();
    // Círculo de precisión + punto azul de "estás aquí"
    L.circle([lat, lng], { radius: precision, color: '#3a86ff', weight: 1, fillOpacity: 0.12 }).addTo(this.capaYo);
    L.circleMarker([lat, lng], { radius: 8, weight: 3, color: '#ffffff', fillColor: '#3a86ff', fillOpacity: 1 })
      .bindPopup('Estás aquí')
      .addTo(this.capaYo);
    this.mapa.setView([lat, lng], 16);
  }

  // ==================== FORMATOS ====================

  gms(v: number, lat: boolean) { return aGMS(v, lat); }
  distancia(m: number) { return formatoDistancia(m); }
  fechaCorta(iso: string) {
    const [a, m, d] = iso.split('-').map(Number);
    return new Date(a, m - 1, d).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' });
  }
  horaCorta(ms: number) {
    return new Date(ms).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  }
  porId = (_: number, l: { id: string }) => l.id;

  private escapar(t: string) {
    return t.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  }

  private async toast(message: string) {
    const t = await this.toastCtrl.create({ message, duration: 2500, position: 'bottom' });
    await t.present();
  }
}
