import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { ServidorService } from './servidor.service';

/**
 * Estado de la conexión, visto desde la app:
 *  - 'en-linea'     hay internet y el servidor (XAMPP) responde
 *  - 'sin-internet' el teléfono no tiene red (modo avión, Wi-Fi apagado…)
 *  - 'sin-servidor' sí hay red, pero el servidor no contesta (XAMPP apagado, IP mal…)
 */
export type EstadoConexion = 'en-linea' | 'sin-internet' | 'sin-servidor';

/** Espera entre reintentos cuando el servidor no responde (segundos). */
const ESPERAS = [5, 10, 20, 30];

/**
 * Vigila la conexión de toda la app.
 *
 * 1. Escucha los eventos "online" / "offline" del sistema.
 * 2. Cuando vuelve la red, no confía a ciegas: hace un "ping" al servidor.
 * 3. Si una petición falla por falta de respuesta, los servicios llaman a
 *    reportarFallo() y aquí se empieza a reintentar solo (5 s, 10 s, 20 s, 30 s…).
 * 4. Cuando el servidor vuelve a contestar emite  recuperada$  para que
 *    DatosService y HabitosRepositorio suban lo que quedó pendiente.
 */
@Injectable({ providedIn: 'root' })
export class ConexionService {
  readonly estado$ = new BehaviorSubject<EstadoConexion>(navigator.onLine ? 'en-linea' : 'sin-internet');
  /** Segundos que faltan para el siguiente reintento (null = no hay reintento programado). */
  readonly segundosReintento$ = new BehaviorSubject<number | null>(null);
  /** Se emite cada vez que se pasa de "sin conexión" a "en línea". */
  readonly recuperada$ = new Subject<void>();

  private intento = 0;
  private reloj?: ReturnType<typeof setInterval>;
  private verificando = false;

  constructor(private origen: ServidorService) {
    window.addEventListener('offline', () => this.cambiar('sin-internet'));
    window.addEventListener('online', () => this.verificar());
    // Al abrir la app comprobamos si el servidor está disponible
    setTimeout(() => this.verificar(), 1500);
  }

  get enLinea(): boolean {
    return this.estado$.value === 'en-linea';
  }

  /**
   * Una petición no obtuvo respuesta. Antes de declarar "servidor caído" lo
   * confirmamos con un ping: si el ping sí responde, el problema era solo de esa
   * petición (por ejemplo, un archivo PHP que falta) y no de la conexión.
   */
  reportarFallo(): void {
    if (!navigator.onLine) {
      this.cambiar('sin-internet');
    } else if (this.estado$.value === 'en-linea') {
      this.verificar();
    }
  }

  /** Una petición recibió respuesta del servidor: estamos en línea. */
  reportarExito(): void {
    this.cambiar('en-linea');
  }

  /**
   * Comprueba si el servidor contesta haciendo un "ping".
   * Devuelve true si hay conexión con el servidor.
   */
  async verificar(): Promise<boolean> {
    if (!navigator.onLine) {
      this.cambiar('sin-internet');
      return false;
    }
    if (this.verificando) return this.enLinea;
    this.verificando = true;
    try {
      const url = `${await this.origen.url('fithabitos_api/v1/index.php/ping')}?t=${Date.now()}`;
      const control = new AbortController();
      const corte = setTimeout(() => control.abort(), 4000);
      // "no-cors": solo nos importa si el servidor contesta, no lo que contesta
      await fetch(url, { mode: 'no-cors', cache: 'no-store', signal: control.signal });
      clearTimeout(corte);
      this.cambiar('en-linea');
      return true;
    } catch {
      this.cambiar(navigator.onLine ? 'sin-servidor' : 'sin-internet');
      return false;
    } finally {
      this.verificando = false;
    }
  }

  /** Botón "Reintentar ahora". */
  reintentarAhora(): Promise<boolean> {
    return this.verificar();
  }

  private cambiar(nuevo: EstadoConexion) {
    const anterior = this.estado$.value;
    if (nuevo === 'en-linea') {
      this.detenerReintentos();
      this.intento = 0;
    } else if (nuevo === 'sin-servidor') {
      if (!this.reloj) this.programarReintento();
    } else {
      // Sin internet: no tiene caso hacer ping; esperamos el evento "online"
      this.detenerReintentos();
    }
    if (anterior === nuevo) return;
    this.estado$.next(nuevo);
    if (nuevo === 'en-linea') this.recuperada$.next();
  }

  private programarReintento() {
    let faltan = ESPERAS[Math.min(this.intento, ESPERAS.length - 1)];
    this.intento++;
    this.segundosReintento$.next(faltan);
    this.reloj = setInterval(async () => {
      faltan--;
      this.segundosReintento$.next(Math.max(faltan, 0));
      if (faltan > 0) return;
      this.detenerReintentos();
      const ok = await this.verificar();
      if (!ok && this.estado$.value === 'sin-servidor' && !this.reloj) this.programarReintento();
    }, 1000);
  }

  private detenerReintentos() {
    if (this.reloj) clearInterval(this.reloj);
    this.reloj = undefined;
    this.segundosReintento$.next(null);
  }
}
