import { Injectable } from '@angular/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/**
 * Sonidos y vibración de la app (multimedia).
 *
 * Los sonidos se GENERAN con la Web Audio API (osciladores), así que:
 *  - no hay archivos .mp3 que cargar,
 *  - funcionan sin internet,
 *  - suenan igual en el navegador, Android e iOS.
 *
 * La vibración usa el plugin @capacitor/haptics. En el navegador no vibra,
 * pero tampoco truena (cada llamada va dentro de try/catch).
 */
@Injectable({ providedIn: 'root' })
export class SonidosService {
  private ctx: AudioContext | null = null;
  private readonly claveSilencio = 'fh_sonido_silenciado';
  silenciado = this.leerSilencio();
  /** Lo activa la regla R3 (modo descanso) sin cambiar la preferencia guardada. */
  silencioContexto = false;

  // ==================== preferencias ====================

  alternarSilencio(): boolean {
    this.silenciado = !this.silenciado;
    try { localStorage.setItem(this.claveSilencio, this.silenciado ? '1' : '0'); } catch { /* sin almacenamiento */ }
    if (!this.silenciado) this.clic(); // pequeña confirmación al volver a activarlo
    return this.silenciado;
  }

  private leerSilencio(): boolean {
    try { return localStorage.getItem(this.claveSilencio) === '1'; } catch { return false; }
  }

  // ==================== sonidos ====================

  /** "Pop" corto al marcar un hábito. */
  clic() {
    this.tono(880, 0.07, 'triangle', 0.18);
    this.vibrar(ImpactStyle.Light);
  }

  /** Pitido de cuenta regresiva (últimos 3 segundos del descanso). */
  pitido() {
    this.tono(660, 0.12, 'sine', 0.25);
    this.vibrar(ImpactStyle.Medium);
  }

  /** Fin del descanso: dos tonos agudos y vibración fuerte. */
  finDescanso() {
    this.tono(988, 0.16, 'square', 0.12, 0);
    this.tono(1319, 0.32, 'square', 0.12, 0.18);
    this.notificar(NotificationType.Warning);
  }

  /** Fanfarria al completar todos los hábitos del día (arpegio Do-Mi-Sol-Do). */
  logro() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tono(f, i === 3 ? 0.45 : 0.14, 'triangle', 0.22, i * 0.11));
    this.notificar(NotificationType.Success);
  }

  /**
   * Toca una nota.
   * @param frecuencia Hz
   * @param duracion   segundos
   * @param forma      tipo de onda
   * @param volumen    0 a 1
   * @param retraso    segundos de espera antes de sonar
   */
  private tono(frecuencia: number, duracion: number, forma: OscillatorType, volumen: number, retraso = 0) {
    if (this.silenciado || this.silencioContexto) return;
    const ctx = this.contexto();
    if (!ctx) return;

    const inicio = ctx.currentTime + retraso;
    const osc = ctx.createOscillator();
    const gan = ctx.createGain();
    osc.type = forma;
    osc.frequency.setValueAtTime(frecuencia, inicio);
    // Envolvente: sube rápido y se apaga suave, para que no "truene" el altavoz
    gan.gain.setValueAtTime(0.0001, inicio);
    gan.gain.exponentialRampToValueAtTime(volumen, inicio + 0.01);
    gan.gain.exponentialRampToValueAtTime(0.0001, inicio + duracion);
    osc.connect(gan).connect(ctx.destination);
    osc.start(inicio);
    osc.stop(inicio + duracion + 0.02);
  }

  /** El AudioContext se crea con el primer toque del usuario (regla de los navegadores). */
  private contexto(): AudioContext | null {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext || (window as any).webkitAudioContext;
        if (!Ctor) return null;
        this.ctx = new Ctor();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  // ==================== vibración ====================

  private async vibrar(estilo: ImpactStyle) {
    if (this.silenciado || this.silencioContexto) return;
    try { await Haptics.impact({ style: estilo }); } catch { /* el navegador no vibra */ }
  }

  private async notificar(tipo: NotificationType) {
    if (this.silenciado || this.silencioContexto) return;
    try { await Haptics.notification({ type: tipo }); } catch { /* el navegador no vibra */ }
  }
}
