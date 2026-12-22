import { font } from './ui';

/**
 * Hit sparks and floating "+68" labels. Fixed-size pools that are reused, never grown, so a booth
 * running all day never allocates its way into a slowdown.
 */
interface Spark { on: boolean; x: number; y: number; vx: number; vy: number; life: number; age: number; size: number; color: string }
interface Label { on: boolean; x: number; y: number; text: string; color: string; age: number; life: number; px: number }
interface Ring { on: boolean; x: number; y: number; r: number; age: number; life: number; color: string }

export class Fx {
  readonly sparks: Spark[] = Array.from({ length: 360 }, () => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, age: 0, size: 0, color: '#fff' }));
  readonly labels: Label[] = Array.from({ length: 32 }, () => ({ on: false, x: 0, y: 0, text: '', color: '#fff', age: 0, life: 0, px: 0 }));
  readonly rings: Ring[] = Array.from({ length: 24 }, () => ({ on: false, x: 0, y: 0, r: 0, age: 0, life: 0, color: '#fff' }));
  private si = 0;
  private li = 0;
  private ri = 0;

  burst(x: number, y: number, n: number, color: string, speed = 520) {
    for (let i = 0; i < n; i++) {
      const s = this.sparks[this.si];
      this.si = (this.si + 1) % this.sparks.length;
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const v = speed * (0.35 + Math.random() * 0.65);
      Object.assign(s, { on: true, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 420 + Math.random() * 260, age: 0, size: 3 + Math.random() * 5, color });
    }
  }

  label(x: number, y: number, text: string, color: string, px = 40, life = 800) {
    const l = this.labels[this.li];
    this.li = (this.li + 1) % this.labels.length;
    Object.assign(l, { on: true, x, y, text, color, age: 0, life, px });
  }

  ring(x: number, y: number, r: number, color: string, life = 380) {
    const g = this.rings[this.ri];
    this.ri = (this.ri + 1) % this.rings.length;
    Object.assign(g, { on: true, x, y, r, age: 0, life, color });
  }

  clear() {
    for (const s of this.sparks) s.on = false;
    for (const l of this.labels) l.on = false;
    for (const r of this.rings) r.on = false;
  }

  active() {
    return this.sparks.filter((s) => s.on).length + this.labels.filter((l) => l.on).length + this.rings.filter((r) => r.on).length;
  }

  draw(ctx: CanvasRenderingContext2D, dt: number) {
    const k = dt / 1000;
    ctx.save();
    for (const g of this.rings) {
      if (!g.on) continue;
      g.age += dt;
      if (g.age >= g.life) { g.on = false; continue; }
      const t = g.age / g.life;
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = g.color;
      ctx.lineWidth = 6 * (1 - t) + 1;
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r * (1 + t * 1.2), 0, Math.PI * 2); ctx.stroke();
    }
    for (const s of this.sparks) {
      if (!s.on) continue;
      s.age += dt;
      if (s.age >= s.life) { s.on = false; continue; }
      s.vx *= 0.9; s.vy = s.vy * 0.9 + 900 * k;
      s.x += s.vx * k; s.y += s.vy * k;
      ctx.globalAlpha = 1 - s.age / s.life;
      ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.size * (1 - (s.age / s.life) * 0.5), 0, Math.PI * 2); ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const l of this.labels) {
      if (!l.on) continue;
      l.age += dt;
      if (l.age >= l.life) { l.on = false; continue; }
      const t = l.age / l.life;
      ctx.globalAlpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      ctx.font = font(l.px, 800);
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, l.x, l.y - 70 * t);
    }
    ctx.restore();
  }
}
