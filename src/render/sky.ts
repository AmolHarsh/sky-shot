import { H, W } from '../config';
import { lerp, makeRng } from '../core/math';

/** Sky moods. The sky shifts colour with each round so fans across the hall can tell what's happening. */
export type Mood = 'dawn' | 'day' | 'dusk' | 'night' | 'glow';
const MOODS: Record<Mood, { top: string; bottom: string; cloud: number; stars: number }> = {
  dawn: { top: '#081A3D', bottom: '#2F73DA', cloud: 0.85, stars: 0.35 },
  day: { top: '#1360D2', bottom: '#8CD4FF', cloud: 1, stars: 0 },
  dusk: { top: '#26307E', bottom: '#FF9A6E', cloud: 0.9, stars: 0.15 },
  night: { top: '#03081A', bottom: '#111F45', cloud: 0.28, stars: 1 },
  glow: { top: '#0A2257', bottom: '#3D8BFF', cloud: 0.8, stars: 0.25 },
};

function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: string, b: string, t: number) {
  const x = hex(a), y = hex(b);
  return `rgb(${Math.round(lerp(x[0], y[0], t))},${Math.round(lerp(x[1], y[1], t))},${Math.round(lerp(x[2], y[2], t))})`;
}

interface Cloud { sprite: HTMLCanvasElement; x: number; y: number; speed: number; scale: number; alpha: number }

/** Procedural clouds: soft puffs pre-drawn once into sprites, then drifted in three parallax layers. No image files needed. */
export class Sky {
  private clouds: Cloud[] = [];
  private stars: { x: number; y: number; r: number; tw: number }[] = [];
  private from: Mood = 'dawn';
  private to: Mood = 'dawn';
  private t = 1;

  constructor() {
    const rng = makeRng(9);
    const sprites = Array.from({ length: 6 }, (_, i) => this.makeSprite(rng, 360 + i * 40));
    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < 5; i++) {
        this.clouds.push({
          sprite: sprites[(layer * 5 + i) % sprites.length],
          x: rng.range(-300, W + 300),
          y: rng.range(layer === 0 ? 680 : 120, layer === 0 ? 1000 : 820),
          speed: [5, 11, 22][layer] * rng.range(0.8, 1.2),
          scale: [0.7, 1, 1.45][layer] * rng.range(0.8, 1.15),
          alpha: [0.45, 0.6, 0.78][layer],
        });
      }
    }
    for (let i = 0; i < 160; i++) this.stars.push({ x: rng.range(0, W), y: rng.range(0, H * 0.75), r: rng.range(0.6, 2.2), tw: rng.range(0, Math.PI * 2) });
  }

  private makeSprite(rng: ReturnType<typeof makeRng>, w: number) {
    const c = document.createElement('canvas');
    c.width = w; c.height = Math.round(w * 0.56);
    const g = c.getContext('2d')!;
    for (let i = 0; i < 9; i++) {
      // Every puff stays fully inside the sprite, so no cloud ever shows a hard cut edge.
      const r = rng.range(w * 0.11, w * 0.22);
      const x = rng.range(r, w - r), y = rng.range(Math.max(r, c.height * 0.45), c.height - r);
      const grad = g.createRadialGradient(x, y, r * 0.1, x, y, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.6, 'rgba(255,255,255,0.55)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    return c;
  }

  setMood(m: Mood) {
    if (m === this.to) return;
    this.from = this.current();
    this.to = m;
    this.t = 0;
  }

  private current(): Mood { return this.t >= 1 ? this.to : this.from; }

  draw(ctx: CanvasRenderingContext2D, now: number, dt: number, flash = 0) {
    this.t = Math.min(1, this.t + dt / 900);
    const a = MOODS[this.from], b = MOODS[this.to], k = this.t;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, mix(a.top, b.top, k));
    g.addColorStop(1, mix(a.bottom, b.bottom, k));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const stars = lerp(a.stars, b.stars, k);
    if (stars > 0.02) {
      ctx.save();
      ctx.fillStyle = '#fff';
      for (const s of this.stars) {
        ctx.globalAlpha = stars * (0.45 + 0.55 * Math.sin(now / 700 + s.tw) ** 2);
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    const cloudA = lerp(a.cloud, b.cloud, k);
    ctx.save();
    for (const c of this.clouds) {
      c.x += (c.speed * dt) / 1000;
      const w = c.sprite.width * c.scale;
      if (c.x > W + 40) c.x = -w - 40;
      ctx.globalAlpha = c.alpha * cloudA;
      ctx.drawImage(c.sprite, c.x, c.y - (c.sprite.height * c.scale) / 2, w, c.sprite.height * c.scale);
    }
    ctx.restore();

    if (flash > 0) {
      ctx.save();
      ctx.globalAlpha = flash;
      ctx.fillStyle = '#EAF6FF';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }
}
