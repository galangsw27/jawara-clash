import { Container, Sprite, Text, type ColorSource } from 'pixi.js';
import { tex } from './assets.ts';

interface Particle {
  s: Container;
  life: number; max: number;
  vx: number; vy: number; g: number; spin: number;
  from: number; to: number; sx: number; sy: number;
  alpha: number; pop: boolean;
}
export interface FxOptions {
  x: number; y: number; life?: number; vx?: number; vy?: number; gravity?: number; spin?: number; rotation?: number;
  /** Skala awal dan akhir. */
  from?: number; to?: number; flipX?: boolean; flipY?: boolean; squash?: number;
  alpha?: number; tint?: ColorSource; add?: boolean;
}

/** Partikel berumur pendek. Murni presentasi, tidak pernah dibaca simulasi. Satuan: unit arena dan detik. */
export class Fx {
  readonly view = new Container();
  private readonly live: Particle[] = [];
  private readonly pool = new Map<string, Sprite[]>();
  private readonly words = new Map<string, Text[]>();

  sprite(name: string, o: FxOptions): void {
    if (this.live.length > 160) return;
    const s = this.pool.get(name)?.pop() ?? new Sprite(tex(name));
    s.label = name;
    s.anchor.set(0.5);
    s.tint = o.tint ?? 0xffffff;
    s.blendMode = o.add ? 'add' : 'normal';
    this.push(s, o, false);
  }

  /** Tulisan komik: PLAK!, TIN-TIN!, dan kawan-kawan. */
  word(text: string, x: number, y: number, color: string, size = 1): void {
    const t = this.words.get(text)?.pop() ?? new Text({
      text, resolution: 2,
      style: { fontFamily: 'Lilita One', fontSize: 40, fill: color, stroke: { color: '#1b0f26', width: 9, join: 'round' }, padding: 8 },
    });
    t.label = `w:${text}`;
    t.anchor.set(0.5);
    this.push(t, { x, y, life: 0.7, vy: -50, from: 0.5 * size, to: 0.85 * size, rotation: (Math.random() - 0.5) * 0.3 }, true);
  }

  private push(s: Container, o: FxOptions, pop: boolean): void {
    const p: Particle = {
      s, life: 0, max: o.life ?? 0.3, vx: o.vx ?? 0, vy: o.vy ?? 0, g: o.gravity ?? 0, spin: o.spin ?? 0,
      from: o.from ?? 1, to: o.to ?? o.from ?? 1, sx: o.flipX ? -1 : 1, sy: (o.flipY ? -1 : 1) * (o.squash ?? 1), alpha: o.alpha ?? 1, pop,
    };
    s.position.set(o.x, o.y);
    s.rotation = o.rotation ?? 0;
    this.place(p);
    this.live.push(p);
    this.view.addChild(s);
  }

  private place(p: Particle): void {
    const t = p.life / p.max;
    const grow = p.pop ? Math.min(1, t * 6) : 1 - (1 - t) ** 2;
    const k = p.from + (p.to - p.from) * grow;
    p.s.scale.set(k * p.sx, k * p.sy);
    p.s.alpha = p.alpha * (p.pop ? Math.min(1, (1 - t) * 3) : 1 - t * t);
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      p.life += dt;
      if (p.life >= p.max) {
        this.view.removeChild(p.s);
        const word = p.s.label.startsWith('w:');
        const pool: Map<string, Container[]> = word ? this.words : this.pool;
        const key = word ? p.s.label.slice(2) : p.s.label;
        pool.set(key, [...(pool.get(key) ?? []), p.s]);
        this.live.splice(i, 1);
        continue;
      }
      p.vy += p.g * dt;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      p.s.rotation += p.spin * dt;
      this.place(p);
    }
  }

  clear(): void {
    for (const p of this.live) p.life = p.max;
    this.update(0);
  }
}
