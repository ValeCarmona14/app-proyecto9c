import { ChangeDetectorRef, Component, OnDestroy } from '@angular/core';
import { SonidosService } from '../../services/sonidos.service';

type Estado = 'listo' | 'corriendo' | 'pausado' | 'terminado';

/**
 * Temporizador de descanso entre series.
 * Componente visual interactivo: anillo SVG animado + sonido + vibración.
 */
@Component({
  selector: 'app-temporizador',
  templateUrl: './temporizador.component.html',
  styleUrls: ['./temporizador.component.scss'],
  standalone: false,
})
export class TemporizadorComponent implements OnDestroy {
  readonly opciones = [30, 60, 90, 120];
  /** Radio del círculo del SVG; la circunferencia se usa para "vaciar" el anillo. */
  readonly radio = 52;
  readonly circunferencia = 2 * Math.PI * this.radio;

  base = 60;           // segundos elegidos con los botones
  total = 60;          // base + los +15 s agregados
  restante = 60;       // segundos que faltan (con decimales)
  estado: Estado = 'listo';

  private fin = 0;     // momento (ms) en que termina
  private intervalo: any = null;
  private ultimoSegundo = -1;

  constructor(private sonidos: SonidosService, private cdr: ChangeDetectorRef) {}

  ngOnDestroy() { this.detener(); }

  // ---------- lo que se ve ----------
  get segundos() { return Math.ceil(this.restante); }
  get texto() {
    const s = this.segundos;
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  /** Cuánto del anillo se "esconde": 0 = lleno, circunferencia = vacío. */
  get desfase() {
    return this.circunferencia * (1 - this.restante / this.total);
  }
  get urgente() { return this.estado === 'corriendo' && this.segundos <= 3; }

  // ---------- acciones ----------
  elegir(seg: number) {
    this.detener();
    this.base = seg;
    this.total = seg;
    this.restante = seg;
    this.estado = 'listo';
    this.sonidos.clic();
  }

  iniciar() {
    if (this.estado === 'terminado') this.restante = this.total;
    this.fin = Date.now() + this.restante * 1000;
    this.estado = 'corriendo';
    this.ultimoSegundo = this.segundos;
    this.sonidos.clic(); // también "despierta" el audio con el toque del usuario
    this.detener();
    this.intervalo = setInterval(() => this.tic(), 100);
  }

  pausar() {
    this.detener();
    this.restante = Math.max(0, (this.fin - Date.now()) / 1000);
    this.estado = 'pausado';
  }

  agregar15() {
    this.total += 15;
    this.restante += 15;
    if (this.estado === 'corriendo') this.fin += 15000;
    if (this.estado === 'terminado') this.estado = 'listo';
    this.sonidos.clic();
  }

  reiniciar() {
    this.detener();
    this.total = this.base; // quita los +15 s que se hayan agregado
    this.restante = this.total;
    this.estado = 'listo';
  }

  // ---------- reloj ----------
  private tic() {
    // Se calcula con la hora real, así no se atrasa si el teléfono se alenta
    this.restante = Math.max(0, (this.fin - Date.now()) / 1000);
    const s = this.segundos;
    if (s !== this.ultimoSegundo) {
      this.ultimoSegundo = s;
      if (s > 0 && s <= 3) this.sonidos.pitido();
    }
    if (this.restante <= 0) {
      this.detener();
      this.estado = 'terminado';
      this.sonidos.finDescanso();
    }
    this.cdr.markForCheck();
  }

  private detener() {
    if (this.intervalo) clearInterval(this.intervalo);
    this.intervalo = null;
  }
}
