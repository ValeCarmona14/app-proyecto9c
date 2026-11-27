import { ChangeDetectorRef, Component, ElementRef, NgZone, OnDestroy, ViewChild } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular/lazy';
import { Geolocation } from '@capacitor/geolocation';
import * as L from 'leaflet';
import { Subscription } from 'rxjs';
import { GeocercasService } from '../services/geocercas.service';
import { UbicacionService, Coordenadas } from '../services/ubicacion.service';
import {
  Geocerca, MIN_NODOS, Nodo, PALETA, area, centro, contiene, perimetro, textoArea, textoLongitud,
} from '../services/geocercas-geo';
import { registrarIconos } from '../services/iconos';

/** Lo que se está dibujando en el panel. */
interface Borrador {
  id?: string;      // si tiene id, se está editando una geocerca existente
  nombre: string;
  color: string;
  nodos: Nodo[];
}

/**
 * "geocercas": mapa Leaflet conectado a la ubicación del teléfono donde la
 * usuaria crea vallas perimetrales uniendo nodos, les da etiqueta y color, y
 * decide cuáles están activas (visibles en el mapa y usadas por las reglas).
 */
@Component({
  selector: 'app-geocercas',
  templateUrl: './geocercas.page.html',
  styleUrls: ['./geocercas.page.scss'],
  standalone: false,
})
export class GeocercasPage implements OnDestroy {
  @ViewChild('mapa') mapaEl?: ElementRef<HTMLDivElement>;

  lista: Geocerca[] = [];
  borrador: Borrador | null = null;
  error: string | null = null;
  posicion: Coordenadas | null = null;
  ubicacionActiva = false;
  sinMapa = false;
  readonly paleta = PALETA;
  readonly minNodos = MIN_NODOS;

  private mapa?: L.Map;
  private capaGeocercas = L.layerGroup();
  private capaBorrador = L.layerGroup();
  private capaYo = L.layerGroup();
  private watchId: string | null = null;
  private centrado = false;
  private erroresMosaico = 0;
  private sub?: Subscription;

  constructor(
    private geocercas: GeocercasService,
    private ubicacion: UbicacionService,
    private alertCtrl: AlertController,
    private toastCtrl: ToastController,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
  ) {
    registrarIconos();
  }

  async ionViewDidEnter() {
    this.sub ??= this.geocercas.lista$.subscribe(l => { this.lista = l; this.pintarGeocercas(); this.cdr.markForCheck(); });
    this.crearMapa();
    const permiso = await this.ubicacion.estadoPermiso().catch(() => 'no-disponible');
    if (permiso === 'concedido' || permiso === 'aproximado') this.seguirUbicacion();
  }

  ionViewWillLeave() {
    this.dejarDeSeguir();
  }

  ngOnDestroy() {
    this.dejarDeSeguir();
    this.sub?.unsubscribe();
    this.mapa?.remove();
  }

  // ======================== UBICACIÓN DEL TELÉFONO ========================

  /** Pide permiso (con la explicación de la app) y empieza a seguir la ubicación. */
  async activarUbicacion() {
    const p = await this.ubicacion.obtenerConPermiso();
    if (!p) return;
    this.alMoverse(p);
    this.seguirUbicacion();
  }

  /** watchPosition: el punto azul se mueve solo mientras la pantalla está abierta. */
  private async seguirUbicacion() {
    if (this.watchId) return;
    this.ubicacionActiva = true;
    try {
      this.watchId = await Geolocation.watchPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }, (pos, err) => {
        if (err || !pos) return;
        this.zone.run(() => this.alMoverse({
          lat: pos.coords.latitude, lng: pos.coords.longitude, precision: Math.round(pos.coords.accuracy),
          altitud: pos.coords.altitude ?? null, hora: pos.timestamp,
        }));
      });
    } catch {
      this.ubicacionActiva = false;
    }
    this.cdr.markForCheck();
  }

  private dejarDeSeguir() {
    if (this.watchId) Geolocation.clearWatch({ id: this.watchId }).catch(() => undefined);
    this.watchId = null;
  }

  private alMoverse(p: Coordenadas) {
    this.posicion = p;
    this.pintarYo();
    if (!this.centrado && this.mapa && !this.lista.length) {
      this.mapa.setView([p.lat, p.lng], 17);
      this.centrado = true;
    }
    this.cdr.markForCheck();
  }

  /** Geocercas activas en las que está el teléfono ahora mismo. */
  get dentroDe(): Geocerca[] {
    const p = this.posicion;
    return p ? this.lista.filter(g => g.activa && contiene(p, g.nodos)) : [];
  }
  estoyDentro(g: Geocerca) {
    return !!this.posicion && g.activa && contiene(this.posicion, g.nodos);
  }

  // ======================== EDITOR ========================

  nueva() {
    const usados = new Set(this.lista.map(g => g.color));
    this.borrador = { nombre: '', color: PALETA.find(c => !usados.has(c)) ?? PALETA[0], nodos: [] };
    this.error = null;
    this.modoDibujo(true);
    this.pintarTodo();
    this.toast('Toca el mapa para agregar los nodos de la valla.');
  }

  editar(g: Geocerca) {
    this.borrador = { id: g.id, nombre: g.nombre, color: g.color, nodos: g.nodos.map(n => ({ ...n })) };
    this.error = null;
    this.modoDibujo(true);
    this.pintarTodo();
    this.encuadrar(g.nodos);
  }

  cancelar() {
    this.borrador = null;
    this.error = null;
    this.modoDibujo(false);
    this.pintarTodo();
  }

  agregarMiUbicacion() {
    if (!this.borrador || !this.posicion) return;
    this.borrador.nodos.push({ lat: this.posicion.lat, lng: this.posicion.lng });
    this.pintarBorrador();
  }

  deshacer() {
    this.borrador?.nodos.pop();
    this.pintarBorrador();
  }

  limpiarNodos() {
    if (this.borrador) this.borrador.nodos = [];
    this.pintarBorrador();
  }

  elegirColor(c: string) {
    if (!this.borrador) return;
    this.borrador.color = c;
    this.pintarBorrador();
  }

  guardar() {
    if (!this.borrador) return;
    const editando = !!this.borrador.id;
    this.error = this.geocercas.guardar(this.borrador);
    if (this.error) return;
    this.toast(`Geocerca "${this.borrador.nombre.trim()}" ${editando ? 'actualizada' : 'creada'}.`);
    this.borrador = null;
    this.modoDibujo(false);
    this.pintarTodo();
  }

  /** Al dibujar, dos toques rápidos deben agregar dos nodos, no hacer zoom. */
  private modoDibujo(activo: boolean) {
    if (!this.mapa) return;
    if (activo) this.mapa.doubleClickZoom.disable();
    else this.mapa.doubleClickZoom.enable();
  }

  alternar(g: Geocerca, activa: boolean) {
    this.geocercas.alternar(g.id, activa);
    this.toast(activa ? `"${g.nombre}" activada: visible en el mapa.` : `"${g.nombre}" desactivada: oculta en el mapa.`);
  }

  ver(g: Geocerca) {
    if (!g.activa) this.geocercas.alternar(g.id, true);
    this.encuadrar(g.nodos);
    this.mapaEl?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async borrar(g: Geocerca) {
    const a = await this.alertCtrl.create({
      header: '¿Borrar geocerca?',
      message: `"${g.nombre}" se borrará de este teléfono y del servidor.`,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Borrar', role: 'destructive' }],
    });
    await a.present();
    if ((await a.onDidDismiss()).role === 'destructive') this.geocercas.eliminar(g.id);
  }

  // ======================== MAPA (Leaflet) ========================

  private crearMapa() {
    if (this.mapa || !this.mapaEl) {
      setTimeout(() => this.mapa?.invalidateSize(), 50);
      return;
    }
    this.mapa = L.map(this.mapaEl.nativeElement, { zoomControl: true }).setView([23.6345, -102.5528], 5);
    this.mapa.attributionControl.setPrefix('Leaflet');
    const capa = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; OpenStreetMap',
    }).addTo(this.mapa);
    capa.on('tileerror', () => { if (++this.erroresMosaico === 4) this.zone.run(() => { this.sinMapa = true; this.cdr.markForCheck(); }); });
    capa.on('tileload', () => { if (this.sinMapa) this.zone.run(() => { this.sinMapa = false; this.erroresMosaico = 0; this.cdr.markForCheck(); }); });

    this.capaGeocercas.addTo(this.mapa);
    this.capaBorrador.addTo(this.mapa);
    this.capaYo.addTo(this.mapa);

    // Tocar el mapa agrega un nodo cuando hay un borrador abierto
    this.mapa.on('click', (e: L.LeafletMouseEvent) => this.zone.run(() => {
      if (!this.borrador) return;
      this.borrador.nodos.push({ lat: e.latlng.lat, lng: e.latlng.lng });
      this.pintarBorrador();
      this.cdr.markForCheck();
    }));

    this.pintarTodo();
    const activas = this.lista.filter(g => g.activa);
    if (activas.length) { this.encuadrar(activas.flatMap(g => g.nodos)); this.centrado = true; }
    setTimeout(() => this.mapa?.invalidateSize(), 100);
  }

  private pintarTodo() {
    this.pintarGeocercas();
    this.pintarBorrador();
    this.pintarYo();
  }

  /** Solo las geocercas activas se dibujan (la que se está editando se ve como borrador). */
  private pintarGeocercas() {
    if (!this.mapa) return;
    this.capaGeocercas.clearLayers();
    for (const g of this.lista) {
      if (!g.activa || g.id === this.borrador?.id) continue;
      L.polygon(g.nodos.map(n => [n.lat, n.lng] as [number, number]), {
        color: g.color, weight: 3, fillColor: g.color, fillOpacity: 0.18,
      })
        .bindTooltip(this.escapar(g.nombre), { permanent: true, direction: 'center', className: 'etiqueta-geocerca' })
        .addTo(this.capaGeocercas);
    }
  }

  private pintarBorrador() {
    if (!this.mapa) return;
    this.capaBorrador.clearLayers();
    const b = this.borrador;
    if (!b) return;
    const puntos = b.nodos.map(n => [n.lat, n.lng] as [number, number]);
    if (puntos.length >= MIN_NODOS) {
      L.polygon(puntos, { color: b.color, weight: 3, dashArray: '6 6', fillColor: b.color, fillOpacity: 0.12 }).addTo(this.capaBorrador);
    } else if (puntos.length === 2) {
      L.polyline(puntos, { color: b.color, weight: 3, dashArray: '6 6' }).addTo(this.capaBorrador);
    }
    // Nodos numerados y arrastrables
    b.nodos.forEach((n, i) => {
      const icono = L.divIcon({
        className: 'nodo-geocerca',
        html: `<span style="background:${b.color}">${i + 1}</span>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      const m = L.marker([n.lat, n.lng], { icon: icono, draggable: true, keyboard: false });
      m.on('drag', () => { const p = m.getLatLng(); n.lat = p.lat; n.lng = p.lng; this.redibujarLineas(); });
      m.on('dragend', () => this.zone.run(() => { this.pintarBorrador(); this.cdr.markForCheck(); }));
      m.addTo(this.capaBorrador);
    });
  }

  /** Mientras se arrastra un nodo, solo se mueve la figura (los marcadores se quedan). */
  private redibujarLineas() {
    this.capaBorrador.eachLayer(l => {
      if (l instanceof L.Polygon || l instanceof L.Polyline) {
        (l as L.Polyline).setLatLngs(this.borrador!.nodos.map(n => [n.lat, n.lng] as [number, number]));
      }
    });
  }

  private pintarYo() {
    if (!this.mapa) return;
    this.capaYo.clearLayers();
    const p = this.posicion;
    if (!p) return;
    L.circle([p.lat, p.lng], { radius: p.precision, color: '#3a86ff', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(this.capaYo);
    L.circleMarker([p.lat, p.lng], { radius: 8, weight: 3, color: '#ffffff', fillColor: '#3a86ff', fillOpacity: 1, interactive: false }).addTo(this.capaYo);
  }

  private encuadrar(nodos: Nodo[]) {
    if (!this.mapa || !nodos.length) return;
    this.mapa.fitBounds(L.latLngBounds(nodos.map(n => [n.lat, n.lng] as [number, number])), { padding: [40, 40], maxZoom: 18 });
  }

  // ======================== FORMATOS ========================

  area(n: Nodo[]) { return textoArea(area(n)); }
  perimetro(n: Nodo[]) { return textoLongitud(perimetro(n)); }
  centroTexto(n: Nodo[]) { const c = centro(n); return `${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}`; }
  porId = (_: number, g: Geocerca) => g.id;

  private escapar(t: string) {
    return t.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  }

  private async toast(message: string) {
    const t = await this.toastCtrl.create({ message, duration: 2400, position: 'bottom' });
    await t.present();
  }
}
