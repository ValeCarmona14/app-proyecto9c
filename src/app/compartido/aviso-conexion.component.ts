import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { merge, Subscription } from 'rxjs';
import { ConexionService, EstadoConexion } from '../services/conexion.service';
import { DatosService } from '../services/datos.service';
import { HabitosRepositorio } from '../services/habitos-repo.service';
import { registrarIconos } from '../services/iconos';

/**
 * Banda de estado que se ve en TODA la app (va en app.component.html):
 *  - Roja:  sin internet → "Modo sin conexión", cuántos cambios esperan subir.
 *  - Ámbar: hay red pero el servidor no responde → cuenta regresiva del reintento.
 *  - Verde: la conexión regresó → avisa que se está sincronizando y luego se oculta.
 * Cuando todo está en línea no ocupa espacio.
 */
@Component({
  selector: 'app-aviso-conexion',
  templateUrl: './aviso-conexion.component.html',
  styleUrls: ['./aviso-conexion.component.scss'],
  standalone: false,
})
export class AvisoConexionComponent implements OnInit, OnDestroy {
  estado: EstadoConexion = 'en-linea';
  segundos: number | null = null;
  pendientes = 0;
  /** Se muestra unos segundos después de recuperar la conexión. */
  recuperada = false;
  reintentando = false;

  private subs: Subscription[] = [];
  private ocultar?: ReturnType<typeof setTimeout>;

  constructor(
    private conexion: ConexionService,
    private datos: DatosService,
    private repo: HabitosRepositorio,
    private cdr: ChangeDetectorRef,
  ) {
    registrarIconos();
  }

  ngOnInit() {
    this.subs.push(
      this.conexion.estado$.subscribe(e => {
        this.estado = e;
        if (e !== 'en-linea') this.recuperada = false;
        this.contar();
      }),
      this.conexion.segundosReintento$.subscribe(s => { this.segundos = s; this.cdr.markForCheck(); }),
      this.conexion.recuperada$.subscribe(() => {
        this.recuperada = true;
        clearTimeout(this.ocultar);
        this.ocultar = setTimeout(() => { this.recuperada = false; this.cdr.markForCheck(); }, 5000);
        this.contar();
      }),
      merge(this.datos.estado$, this.repo.pendientes$).subscribe(() => this.contar()),
    );
  }

  ngOnDestroy() {
    this.subs.forEach(s => s.unsubscribe());
    clearTimeout(this.ocultar);
  }

  get visible(): boolean {
    return this.estado !== 'en-linea' || this.recuperada;
  }

  async reintentar() {
    this.reintentando = true;
    this.cdr.markForCheck();
    await this.conexion.reintentarAhora();
    this.reintentando = false;
    this.cdr.markForCheck();
  }

  /** Cambios guardados en el teléfono que aún no llegan al servidor (calendario + hábitos). */
  private contar() {
    this.pendientes = this.datos.pendientes() + this.repo.leerCola().length;
    this.cdr.markForCheck();
  }
}
