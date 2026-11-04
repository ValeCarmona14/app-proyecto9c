import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { AlertController, ModalController, ToastController } from '@ionic/angular/lazy';
import { Subscription } from 'rxjs';
import { LoadingService } from '../services/loading.service';
import { ServidorService } from '../services/servidor.service';
import { CARPETA_API_REST } from '../services/api.interceptor';
import { ConexionService, EstadoConexion } from '../services/conexion.service';
import { HabitoLocal, HabitosRepositorio, ResultadoAccion } from '../services/habitos-repo.service';
import { ErrorApi, HabitoNuevo } from '../models/api.models';
import { RegistroPeticion } from '../services/peticion.model';
import { ErrorPeticionComponent } from '../compartido/error-peticion.component';
import { HabitoFormComponent } from './habito-form/habito-form.component';
import { categoria } from './categorias';
import { registrarIconos } from '../services/iconos';

/**
 * "Mis hábitos": funciona con y sin internet.
 *
 *  - Al entrar se muestra al instante lo guardado en el teléfono (persistencia local).
 *  - Si hay conexión se consulta la API (consulta remota) y se actualiza la copia local.
 *  - Crear (POST), editar (PUT), pausar (PATCH) y borrar (DELETE) se aplican primero en
 *    el teléfono y se mandan a la API; sin conexión quedan en una cola.
 *  - Cuando vuelve la conexión, HabitosRepositorio sube la cola solo (sincronización).
 */
@Component({
  selector: 'app-habitos',
  templateUrl: './habitos.page.html',
  styleUrls: ['./habitos.page.scss'],
  standalone: false,
})
export class HabitosPage implements OnInit, OnDestroy {
  habitos: HabitoLocal[] = [];
  pendientes = 0;
  sincronizando = false;
  ultimaConsulta: number | null = null;
  estado: EstadoConexion = 'en-linea';
  segundosReintento: number | null = null;
  /** Ya se intentó cargar (para no mostrar "vacío" antes de tiempo). */
  cargado = false;
  /** Error al consultar el servidor cuando no hay nada guardado en el teléfono. */
  errorCarga: ErrorApi | null = null;
  ultima: RegistroPeticion | null = null;
  urlApi = '';

  readonly categoria = categoria;
  readonly textoEstado: Record<EstadoConexion, string> = {
    'en-linea': 'En línea',
    'sin-internet': 'Sin internet',
    'sin-servidor': 'Servidor no disponible',
  };
  readonly iconoEstado: Record<EstadoConexion, string> = {
    'en-linea': 'cloud-done-outline',
    'sin-internet': 'cloud-offline-outline',
    'sin-servidor': 'alert-circle-outline',
  };

  private subs: Subscription[] = [];

  constructor(
    private repo: HabitosRepositorio,
    readonly conexion: ConexionService,
    readonly loading: LoadingService,
    private origen: ServidorService,
    private modalCtrl: ModalController,
    private alertCtrl: AlertController,
    private toastCtrl: ToastController,
    private location: Location,
    private router: Router,
    private cdr: ChangeDetectorRef,
  ) {
    registrarIconos();
  }

  ngOnInit() {
    const r = () => this.cdr.markForCheck();
    this.subs.push(
      this.repo.habitos$.subscribe(h => { this.habitos = h; r(); }),
      this.repo.pendientes$.subscribe(n => { this.pendientes = n; r(); }),
      this.repo.sincronizando$.subscribe(s => { this.sincronizando = s; r(); }),
      this.repo.ultimaConsulta$.subscribe(u => { this.ultimaConsulta = u; r(); }),
      this.conexion.estado$.subscribe(e => { this.estado = e; r(); }),
      this.conexion.segundosReintento$.subscribe(s => { this.segundosReintento = s; r(); }),
      // Cambios que el servidor rechazó durante una sincronización en segundo plano
      this.repo.avisos$.subscribe(avisos => {
        if (!avisos.length) return;
        this.repo.limpiarAvisos();
        avisos.forEach(a => this.avisoError({ status: 400, mensaje: a }));
      }),
      // Al terminar una sincronización automática, la lista ya está al día
      this.conexion.recuperada$.subscribe(() => { this.errorCarga = null; r(); }),
      this.origen.cambios$.subscribe(d => {
        if (!d) return;
        this.ultima = d.ultimaPeticion;
        this.urlApi = `${ServidorService.urlBase(d.conexion)}/${CARPETA_API_REST}`;
        r();
      }),
    );
    this.origen.leer();
    this.repo.cargarLocal(); // 1. lo del teléfono, al instante
    this.cargar();           // 2. lo del servidor, si se puede
  }

  ngOnDestroy() {
    this.subs.forEach(s => s.unsubscribe());
  }

  get activos(): number {
    return this.habitos.filter(h => h.activo).length;
  }

  // ======================= CONSULTA REMOTA (GET) =======================

  /** Sube lo pendiente y consulta el servidor. Sin conexión, se queda con lo local. */
  async cargar(evento?: CustomEvent) {
    try {
      if (!this.conexion.enLinea) await this.conexion.verificar();
      if (this.conexion.enLinea) {
        // La primera vez (sin nada guardado) se muestra el loading; después se actualiza en silencio
        const mensaje = evento || this.repo.tieneDatosLocales ? null : 'Cargando hábitos…';
        await this.repo.sincronizar(mensaje);
        this.errorCarga = null;
      } else if (evento) {
        this.aviso('Sin conexión: se muestran los datos guardados en el teléfono.', 'cloud-offline-outline');
      }
    } catch (e) {
      const err = this.comoError(e);
      if (this.repo.tieneDatosLocales) {
        if (evento) this.avisoError(err);
      } else {
        this.errorCarga = err;
      }
    } finally {
      this.cargado = true;
      (evento?.target as HTMLIonRefresherElement | undefined)?.complete();
      this.cdr.markForCheck();
    }
  }

  // ======================= POST / PUT =======================

  async abrirFormulario(habito: HabitoLocal | null = null) {
    const modal = await this.modalCtrl.create({ component: HabitoFormComponent, componentProps: { habito } });
    await modal.present();
    const { data, role } = await modal.onDidDismiss<HabitoNuevo>();
    if (role !== 'guardar' || !data) return;

    if (habito) {
      const r = await this.repo.editar(habito.id, data);
      this.informar(r, `"${data.nombre}" se actualizó (PUT 200).`);
    } else {
      const r = await this.repo.crear(data);
      this.informar(r, `"${data.nombre}" se creó con id ${r.habito?.id} (POST 201).`);
    }
  }

  // ======================= PATCH =======================

  async cambiarActivo(habito: HabitoLocal, evento: Event) {
    evento.stopPropagation();
    const activo = !habito.activo;
    const r = await this.repo.cambiarActivo(habito.id, activo, activo ? 'Activando…' : 'Pausando…');
    this.informar(r, `"${habito.nombre}" ${activo ? 'activado' : 'pausado'} (PATCH 200).`);
  }

  // ======================= DELETE =======================

  async eliminar(habito: HabitoLocal, evento: Event) {
    evento.stopPropagation();
    const alerta = await this.alertCtrl.create({
      header: '¿Eliminar hábito?',
      message: `Se borrará "${habito.nombre}"${this.conexion.enLinea ? ' del servidor' : ' cuando vuelva la conexión'}.`,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Eliminar', role: 'destructive' }],
    });
    await alerta.present();
    const { role } = await alerta.onDidDismiss();
    if (role !== 'destructive') return;
    const r = await this.repo.eliminar(habito.id);
    this.informar(r, `"${habito.nombre}" se eliminó (DELETE 200).`);
  }

  // ======================= SINCRONIZACIÓN MANUAL =======================

  async sincronizarAhora() {
    const ok = await this.conexion.verificar();
    if (!ok) {
      this.aviso('Todavía no hay conexión con el servidor. Tus cambios siguen guardados en el teléfono.', 'cloud-offline-outline');
      return;
    }
    try {
      const antes = this.pendientes;
      await this.repo.sincronizar('Sincronizando…');
      this.errorCarga = null;
      this.aviso(antes ? `Listo: se subieron ${antes} cambio(s) al servidor.` : 'Todo está al día con el servidor.');
    } catch (e) {
      this.avisoError(this.comoError(e));
    }
  }

  // ======================= RESPUESTAS Y ERRORES =======================

  /** Avisa si el cambio llegó al servidor, se quedó en el teléfono o fue rechazado. */
  private informar(r: ResultadoAccion, textoOk: string) {
    if (r.error) this.avisoError(r.error);
    else if (r.sincronizado) this.aviso(textoOk);
    else this.aviso('Guardado en el teléfono. Se subirá cuando vuelva la conexión.', 'cloud-upload-outline');
  }

  async verDetalle() {
    const { ultimaPeticion } = await this.origen.leer();
    const modal = await this.modalCtrl.create({
      component: ErrorPeticionComponent,
      componentProps: {
        registro: ultimaPeticion,
        titulo: ultimaPeticion?.exito ? 'Última petición' : 'Error en la petición',
        puedeReintentar: true,
      },
    });
    await modal.present();
    const { role } = await modal.onDidDismiss();
    if (role === 'reintentar') this.cargar();
    if (role === 'origen') this.router.navigateByUrl('/origen-datos');
  }

  cambiarRedLenta(evento: Event) {
    this.loading.redLenta = (evento as CustomEvent).detail.checked;
  }

  /** "hace 3 min", "hoy a las 14:05"… */
  hace(ms: number | null): string {
    if (!ms) return 'nunca';
    const seg = Math.round((Date.now() - ms) / 1000);
    if (seg < 60) return 'hace unos segundos';
    if (seg < 3600) return `hace ${Math.floor(seg / 60)} min`;
    const f = new Date(ms);
    const hora = f.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    return f.toDateString() === new Date().toDateString() ? `hoy a las ${hora}` : `${f.toLocaleDateString('es-MX')} ${hora}`;
  }

  volver() {
    if (window.history.length > 1) this.location.back();
    else this.router.navigateByUrl('/inicio');
  }

  private comoError(e: unknown): ErrorApi {
    const err = e as ErrorApi;
    if (!err?.status) {
      return { status: 0, mensaje: 'No se pudo conectar con el servidor. Revisa XAMPP y la IP en Origen de datos.' };
    }
    return { status: err.status, mensaje: err.mensaje ?? 'Ocurrió un error inesperado' };
  }

  private async aviso(mensaje: string, icono = 'checkmark-circle-outline') {
    const t = await this.toastCtrl.create({ message: mensaje, duration: 2600, position: 'bottom', color: 'dark', icon: icono });
    await t.present();
  }

  private async avisoError(error: ErrorApi) {
    const t = await this.toastCtrl.create({
      message: error.status && error.status !== 400 ? `${error.mensaje} (HTTP ${error.status})` : error.mensaje,
      duration: 4500,
      position: 'bottom',
      color: 'danger',
      icon: 'alert-circle-outline',
      buttons: [{ text: 'Ver detalle', handler: () => { this.verDetalle(); } }],
    });
    await t.present();
  }
}
