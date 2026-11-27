import { ChangeDetectorRef, Component, OnDestroy } from '@angular/core';
import { AlertController, ModalController, ToastController } from '@ionic/angular/lazy';
import { Subscription } from 'rxjs';
import { BdLocalService, DatosHabito, HabitoBd, Pagina } from '../services/bd-local.service';
import { EstadoRed, SyncGraphqlService } from '../services/sync-graphql.service';
import { HabitoFormComponent } from '../habitos/habito-form/habito-form.component';
import { Habito, HabitoNuevo } from '../models/api.models';
import { categoria } from '../habitos/categorias';
import { registrarIconos } from '../services/iconos';

/**
 * "Base local": la tabla fh_habitos guardada en SQLite.
 *
 *  - Primera carga desde assets/sql/fh_habitos.sql (exportado de phpMyAdmin).
 *  - Tabla con paginación (3, 5 o 10 filas por página).
 *  - Crear, editar y borrar funcionan sin internet (se guardan en SQLite).
 *  - Indicador de red: en línea / servidor sin respuesta / sin conexión.
 *  - Con conexión, los cambios se suben al servidor GraphQL → MySQL (con auditoría).
 */
@Component({
  selector: 'app-base-local',
  templateUrl: './base-local.page.html',
  styleUrls: ['./base-local.page.scss'],
  standalone: false,
})
export class BaseLocalPage implements OnDestroy {
  pagina: Pagina<HabitoBd> = { items: [], total: 0, pagina: 1, porPagina: 3, totalPaginas: 1 };
  readonly opcionesPorPagina = [3, 5, 10];
  cargando = true;
  errorBd: string | null = null;
  primeraCarga: string | null = null;

  estado: EstadoRed = 'sin-internet';
  tipoRed = '';
  pendientes = 0;
  sincronizando = false;
  ultimaSync: Date | null = null;
  urlServidor = '';

  auditoria: any[] = [];
  errorAuditoria: string | null = null;

  private subs: Subscription[] = [];

  constructor(
    private bd: BdLocalService,
    readonly sync: SyncGraphqlService,
    private modalCtrl: ModalController,
    private alertCtrl: AlertController,
    private toastCtrl: ToastController,
    private cdr: ChangeDetectorRef,
  ) {
    registrarIconos();
  }

  async ionViewWillEnter() {
    if (!this.subs.length) {
      this.subs.push(
        this.sync.estado$.subscribe(e => {
          const antes = this.estado;
          this.estado = e;
          if (e === 'en-linea' && antes !== 'en-linea') this.cargarAuditoria();
          this.cdr.markForCheck();
        }),
        this.sync.tipoRed$.subscribe(t => { this.tipoRed = t; this.cdr.markForCheck(); }),
        this.sync.pendientes$.subscribe(n => { this.pendientes = n; this.cdr.markForCheck(); }),
        this.sync.sincronizando$.subscribe(s => { this.sincronizando = s; this.cdr.markForCheck(); }),
        this.sync.ultimaSync$.subscribe(d => { this.ultimaSync = d; this.cdr.markForCheck(); }),
        this.sync.cambios$.subscribe(() => { if (!this.cargando) { this.cargar(); this.cargarAuditoria(); } }),
      );
    }
    this.urlServidor = await this.sync.url();
    await this.cargar();
    this.sync.iniciar();
  }

  ngOnDestroy() {
    this.subs.forEach(s => s.unsubscribe());
  }

  // ======================== TABLA ========================

  async cargar(pagina = this.pagina.pagina) {
    try {
      this.pagina = await this.bd.listar(pagina, this.pagina.porPagina);
      this.primeraCarga ??= await this.bd.infoPrimeraCarga();
      this.errorBd = null;
    } catch (e: any) {
      this.errorBd = e?.message ?? String(e);
    }
    this.cargando = false;
    this.cdr.markForCheck();
  }

  irA(p: number) {
    if (p < 1 || p > this.pagina.totalPaginas || p === this.pagina.pagina) return;
    this.cargar(p);
  }

  cambiarPorPagina(n: number) {
    this.pagina = { ...this.pagina, porPagina: Number(n) };
    this.cargar(1);
  }

  get paginas(): number[] {
    return Array.from({ length: this.pagina.totalPaginas }, (_, i) => i + 1);
  }
  get desde() { return this.pagina.total ? (this.pagina.pagina - 1) * this.pagina.porPagina + 1 : 0; }
  get hasta() { return Math.min(this.pagina.total, this.pagina.pagina * this.pagina.porPagina); }

  // ======================== CRUD (SQLite, funciona sin internet) ========================

  async nuevo() {
    const datos = await this.abrirFormulario(null);
    if (!datos) return;
    await this.bd.crear(this.usuarioId(), datos);
    await this.despues(`"${datos.nombre}" guardado${this.estado === 'en-linea' ? '' : ' en el teléfono (se subirá al volver la conexión)'}`);
    // Ir a la última página para ver el nuevo
    const total = this.pagina.total + 1;
    this.cargar(Math.ceil(total / this.pagina.porPagina));
  }

  async editar(h: HabitoBd) {
    const datos = await this.abrirFormulario(h);
    if (!datos) return;
    await this.bd.actualizar(h.local_id, datos);
    await this.despues(`"${datos.nombre}" actualizado`);
  }

  async borrar(h: HabitoBd) {
    const a = await this.alertCtrl.create({
      header: '¿Borrar hábito?',
      message: `"${h.nombre}" se borrará${this.estado === 'en-linea' ? '' : ' del teléfono y del servidor cuando vuelva la conexión'}.`,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Borrar', role: 'destructive' }],
    });
    await a.present();
    if ((await a.onDidDismiss()).role !== 'destructive') return;
    await this.bd.eliminar(h);
    await this.despues(`"${h.nombre}" borrado`);
  }

  private async despues(mensaje: string) {
    await this.cargar();
    this.toast(mensaje);
    await this.sync.despuesDeCambio();
  }

  private async abrirFormulario(h: HabitoBd | null): Promise<DatosHabito | null> {
    const habito: Habito | null = h && {
      id: h.id ?? 0, nombre: h.nombre, descripcion: h.descripcion, categoria: h.categoria,
      metaDiaria: Number(h.meta_diaria), unidad: h.unidad, icono: h.icono, color: h.color, activo: !!Number(h.activo),
    };
    const modal = await this.modalCtrl.create({ component: HabitoFormComponent, componentProps: { habito } });
    await modal.present();
    const { data, role } = await modal.onDidDismiss<HabitoNuevo>();
    if (role !== 'guardar' || !data) return null;
    return {
      nombre: data.nombre, descripcion: data.descripcion ?? '', categoria: data.categoria,
      meta_diaria: data.metaDiaria, unidad: data.unidad, icono: data.icono, color: data.color, activo: data.activo ? 1 : 0,
    };
  }

  // ======================== SINCRONIZACIÓN ========================

  async sincronizarAhora() {
    const r = await this.sync.sincronizar();
    if (r === null) {
      this.toast(this.estado === 'sin-internet'
        ? 'Sin conexión: los cambios siguen guardados en el teléfono.'
        : `No se pudo conectar al servidor GraphQL. ${this.sync.ultimoError ?? ''}`);
    } else {
      this.toast(r ? `Se subieron ${r} cambio(s) a MySQL` : 'Todo está sincronizado');
    }
  }

  async cargarAuditoria() {
    if (this.estado !== 'en-linea') return;
    try {
      this.auditoria = await this.sync.auditoria();
      this.errorAuditoria = null;
    } catch (e: any) {
      this.errorAuditoria = e?.message ?? String(e);
    }
    this.cdr.markForCheck();
  }

  async configurarServidor() {
    const a = await this.alertCtrl.create({
      header: 'Servidor GraphQL',
      message: 'La IP se toma de "Origen de datos". Aquí solo cambias el puerto del servidor Node.',
      inputs: [{ name: 'puerto', type: 'number', value: this.sync.puerto, placeholder: '4000' }],
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Guardar', role: 'confirm' }],
    });
    await a.present();
    const { role, data } = await a.onDidDismiss();
    if (role !== 'confirm') return;
    const p = Number(data?.values?.puerto);
    if (!Number.isInteger(p) || p < 1 || p > 65535) return this.toast('Puerto no válido');
    this.sync.puerto = p;
    this.urlServidor = await this.sync.url();
    if (await this.sync.verificar()) this.sync.sincronizar();
    this.cdr.markForCheck();
  }

  async reiniciar() {
    const a = await this.alertCtrl.create({
      header: '¿Reiniciar la base local?',
      message: 'Se borra SQLite y se vuelve a cargar fh_habitos.sql. Los cambios pendientes que no se hayan subido se pierden.',
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Reiniciar', role: 'destructive' }],
    });
    await a.present();
    if ((await a.onDidDismiss()).role !== 'destructive') return;
    await this.bd.reiniciar();
    this.primeraCarga = await this.bd.infoPrimeraCarga();
    await this.sync.actualizarPendientes();
    await this.cargar(1);
    this.toast('Base local cargada de nuevo desde fh_habitos.sql');
  }

  // ======================== FORMATOS ========================

  readonly textoEstado: Record<EstadoRed, { titulo: string; detalle: string; icono: string }> = {
    'en-linea': { titulo: 'En línea', detalle: 'Servidor GraphQL conectado', icono: 'cloud-done-outline' },
    'sin-servidor': { titulo: 'Servidor sin respuesta', detalle: 'Hay red, pero GraphQL no contesta. Trabajando con SQLite', icono: 'cloud-offline-outline' },
    'sin-internet': { titulo: 'Sin conexión', detalle: 'Trabajando con SQLite en el teléfono', icono: 'cloud-offline-outline' },
  };

  readonly textoSync: Record<string, string> = {
    ok: 'Sincronizado', nuevo: 'Nuevo · pendiente', editado: 'Editado · pendiente', eliminado: 'Borrado · pendiente',
  };

  nombreCategoria(c: HabitoBd['categoria']) { return categoria(c).nombre; }
  hora(d: Date) { return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }); }
  nombreAuditado(a: any): string {
    try { return JSON.parse(a.datos_despues ?? a.datos_antes ?? '{}').nombre ?? ''; } catch { return ''; }
  }
  porLocalId = (_: number, h: HabitoBd) => h.local_id;

  private usuarioId(): string {
    try { return String(JSON.parse(localStorage.getItem('usuario') ?? '{}').id ?? 'local'); } catch { return 'local'; }
  }

  private async toast(message: string) {
    const t = await this.toastCtrl.create({ message, duration: 2600, position: 'bottom' });
    await t.present();
  }
}
