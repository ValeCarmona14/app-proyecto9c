import { Component, ElementRef, NgZone, OnDestroy, ViewChild } from '@angular/core';

interface Papelito {
  x: number; y: number;      // posición
  vx: number; vy: number;    // velocidad
  giro: number; vgiro: number;
  ancho: number; alto: number;
  color: string;
  vida: number;              // 1 = recién lanzado, 0 = desaparece
}

/**
 * Lluvia de confeti dibujada en un <canvas> con requestAnimationFrame.
 * Se usa al completar todos los hábitos del día. Llama a lanzar().
 */
@Component({
  selector: 'app-confeti',
  template: '<canvas #lienzo aria-hidden="true"></canvas>',
  styles: [`
    :host { position: fixed; inset: 0; pointer-events: none; z-index: 50; }
    canvas { width: 100%; height: 100%; display: block; }
  `],
  standalone: false,
})
export class ConfetiComponent implements OnDestroy {
  @ViewChild('lienzo', { static: true }) lienzo!: ElementRef<HTMLCanvasElement>;

  private readonly colores = ['#e2c2c6', '#ab7295', '#9c528b', '#610f7f', '#ffd166', '#ffffff'];
  private papelitos: Papelito[] = [];
  private cuadro = 0;

  constructor(private zona: NgZone) {}

  ngOnDestroy() { cancelAnimationFrame(this.cuadro); }

  lanzar(cantidad = 140) {
    // Respeta a quien desactivó las animaciones en su teléfono
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const canvas = this.lienzo.nativeElement;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.clientWidth * dpr;
    canvas.height = canvas.clientHeight * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    // Dos "cañones", uno en cada esquina de abajo, disparando hacia el centro
    for (let i = 0; i < cantidad; i++) {
      const izquierda = i % 2 === 0;
      const angulo = (izquierda ? -60 : -120) * (Math.PI / 180) + (Math.random() - 0.5) * 0.7;
      const fuerza = 9 + Math.random() * 8;
      this.papelitos.push({
        x: izquierda ? 0 : w,
        y: h * 0.85,
        vx: Math.cos(angulo) * fuerza,
        vy: Math.sin(angulo) * fuerza,
        giro: Math.random() * Math.PI,
        vgiro: (Math.random() - 0.5) * 0.4,
        ancho: 6 + Math.random() * 6,
        alto: 8 + Math.random() * 8,
        color: this.colores[Math.floor(Math.random() * this.colores.length)],
        vida: 1,
      });
    }

    cancelAnimationFrame(this.cuadro);
    // Fuera de Angular: la animación no necesita revisar cambios 60 veces por segundo
    this.zona.runOutsideAngular(() => this.animar(ctx, w, h));
  }

  private animar(ctx: CanvasRenderingContext2D, w: number, h: number) {
    ctx.clearRect(0, 0, w, h);
    for (const p of this.papelitos) {
      p.vy += 0.28;          // gravedad
      p.vx *= 0.985;         // resistencia del aire
      p.vy *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.giro += p.vgiro;
      p.vida -= 0.006;

      ctx.save();
      ctx.globalAlpha = Math.max(0, p.vida);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.giro);
      // Escalar en Y con el coseno hace que el papelito parezca voltearse
      ctx.scale(1, Math.cos(p.giro * 2));
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.ancho / 2, -p.alto / 2, p.ancho, p.alto);
      ctx.restore();
    }
    this.papelitos = this.papelitos.filter(p => p.vida > 0 && p.y < h + 40);

    if (this.papelitos.length) {
      this.cuadro = requestAnimationFrame(() => this.animar(ctx, w, h));
    } else {
      ctx.clearRect(0, 0, w, h);
    }
  }
}
