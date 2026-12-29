import 'pixi.js/unsafe-eval'; // Pixi tanpa eval, supaya jalan di halaman dengan CSP ketat
import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import {
  activeTick, ENTITIES, getMove, HURT_H, HURT_HALF_W, MATCH_TICKS, THROW_HIT,
  type FighterId, type FighterState, type GameState, type SimEvent, type WeaponDropState,
} from '@jawara/sim';
import { ROSTER } from '../roster.ts';
import { tex } from './assets.ts';
import { Fx } from './fx.ts';
import { poseFor } from './poses.ts';
import { Rig, weaponSprite } from './rig.ts';

const U = 1000;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const PLAYER_COLORS = ['#35d0e6', '#ff4d5e'] as const;
const PLAYER_TINT = [0x35d0e6, 0xff4d5e];

interface FighterView {
  rig: Rig;
  group: Container;
  shadow: Graphics;
  marker: Container;
  bubble: Container;
  stride: number;
  flip: number;
  puff: number;
  entity: Sprite | null;
  entityKind: string;
}

export class Scene {
  readonly app = new Application();
  private readonly far = new Container();
  private readonly world = new Container();
  private readonly actors = new Container();
  private readonly hud = new Container();
  private readonly fx = new Fx();
  private readonly back = new Sprite();
  private readonly twilight = new Sprite();
  private readonly mid = new Sprite();
  private readonly monas = new Sprite();
  private readonly flame = new Sprite();
  private readonly flameGlow = new Sprite();
  private readonly deck = new Sprite();
  private readonly wings: Sprite[] = [];
  private readonly debug = new Graphics();
  private fighters: FighterView[] = [];
  private drops: { view: Container; key: string }[] = [];
  private cam = { x: 0, y: -90, w: 1150 };
  private shake = 0;
  private punch = 0;
  private dusk = 0;
  private time = 0;
  private w = 1;
  private h = 1;
  showHitboxes = false;

  async init(host: HTMLElement): Promise<void> {
    await this.app.init({
      preference: 'webgl', antialias: false, backgroundColor: 0x2a1640, autoStart: false, sharedTicker: false,
      resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true, width: 640, height: 360,
    });
    this.app.ticker.stop();
    host.appendChild(this.app.canvas);
  }

  /** Dipanggil setelah aset termuat. */
  build(): void {
    this.back.texture = tex('back');
    this.twilight.texture = tex('twilight');
    this.mid.texture = tex('mid');
    this.monas.texture = tex('monas');
    this.flame.texture = tex('flame');
    this.flameGlow.texture = tex('spark');
    this.flameGlow.blendMode = 'add';
    this.flameGlow.anchor.set(0.5);
    this.flame.anchor.set(0.5, 1);
    this.monas.anchor.set(0.5, 0);
    this.deck.texture = tex('deck');
    this.deck.anchor.set(0.5, 0);
    // Garis kaki ada di baris ke-49 gambar pelataran (lantai digambar miring)
    this.deck.scale.set(0.693);
    this.deck.position.set(0, -49 * 0.693);
    this.far.addChild(this.back, this.twilight, this.flameGlow, this.monas, this.flame, this.mid);
    this.world.addChild(this.deck);
    for (const side of [-1, 1]) {
      const p = new Sprite(tex('platform'));
      p.anchor.set(0.5, 0);
      p.scale.set((196 / p.texture.width) * -side, 196 / p.texture.width);
      p.position.set(side * 200, -150 - 9);
      this.wings.push(p);
      this.world.addChild(p);
    }
    this.world.addChild(this.actors, this.fx.view, this.debug);
    this.app.stage.addChild(this.far, this.world, this.hud);
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.app.renderer.resize(w, h);
  }

  setMatch(ids: [FighterId, FighterId], labels: [string, string]): void {
    this.actors.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.hud.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.fx.clear();
    this.drops = [];
    this.cam = { x: 0, y: -90, w: 1250 };
    this.dusk = this.shake = this.punch = 0;
    this.fighters = ids.map((id, i) => {
      const rig = new Rig(id);
      const group = new Container();
      const shadow = new Graphics().ellipse(0, 0, 34, 6).fill({ color: 0x140a1e, alpha: 0.42 });
      const marker = new Container();
      const label = new Text({
        text: labels[i], resolution: 3,
        style: { fontFamily: 'Barlow Condensed', fontWeight: '700', fontSize: 17, fill: PLAYER_COLORS[i], stroke: { color: '#1b0f26', width: 4, join: 'round' } },
      });
      label.anchor.set(0.5, 1);
      label.position.set(0, -11);
      marker.addChild(new Graphics().poly([-8, -10, 8, -10, 0, 1]).fill(PLAYER_TINT[i]).stroke({ color: 0x1b0f26, width: 2.5, join: 'round' }), label);
      group.addChild(rig.view);
      this.actors.addChild(shadow, group, marker);

      const bubble = new Container();
      const face = new Sprite(tex(`face_${id}`));
      face.anchor.set(0.5);
      face.scale.set(44 / 160);
      const mask = new Graphics().circle(0, 0, 21).fill(0xffffff);
      face.mask = mask;
      const arrow = new Graphics().poly([24, -9, 24, 9, 35, 0]).fill(PLAYER_TINT[i]);
      arrow.label = 'arrow';
      bubble.addChild(arrow, new Graphics().circle(0, 0, 24).fill(PLAYER_TINT[i]).circle(0, 0, 21).fill(0x3a2352), mask, face);
      bubble.visible = false;
      this.hud.addChild(bubble);
      return { rig, group, shadow, marker, bubble, stride: 0, flip: 99, puff: 0, entity: null, entityKind: 'none' };
    });
  }

  /** Ubah kejadian simulasi jadi efek visual. */
  onEvents(events: SimEvent[], s: GameState): void {
    for (const e of events) {
      if ('fighter' in e) {
        const f = s.fighters[e.fighter];
        const x = f.x / U;
        const y = f.y / U;
        const v = this.fighters[e.fighter];
        if (e.type === 'airjump') {
          v.flip = 0;
          this.fx.sprite('smoke', { x, y, from: 0.25, to: 0.5, life: 0.28, alpha: 0.7, squash: 0.6 });
        } else if (e.type === 'jump' || e.type === 'land' || e.type === 'walljump') this.dust(x, y, 0.32);
        else if (e.type === 'dash') this.dust(x - f.facing * 20, y, 0.5);
        else if (e.type === 'pound_land') {
          this.dust(x, y, 0.8);
          this.shake = Math.max(this.shake, 9);
        } else if (e.type === 'pickup') this.fx.sprite('spark', { x, y: y - 50, from: 0.2, to: 0.7, life: 0.3, add: true });
        else if (e.type === 'respawn') this.fx.sprite('spark', { x, y: y - 50, from: 0.3, to: 1.3, life: 0.45, add: true });
      } else if (e.type === 'hit') this.hitFx(e, s);
      else if (e.type === 'ko') {
        const x = clamp(e.x / U, -1000, 1000);
        const y = clamp(e.y / U, -760, 620);
        this.fx.sprite('boom', { x, y, from: 0.8, to: 3.4, life: 0.7, add: false });
        this.fx.sprite('ring_fire', { x, y, from: 0.6, to: 4.2, life: 0.6, add: true });
        this.shake = 26;
      }
    }
  }

  private dust(x: number, y: number, k: number): void {
    for (const d of [-1, 1]) this.fx.sprite('smoke', { x: x + d * 14, y: y - 7, vx: d * 90, vy: -14, from: k * 0.5, to: k, life: 0.36, alpha: 0.85, flipX: d > 0 });
  }

  private hitFx(e: Extract<SimEvent, { type: 'hit' }>, s: GameState): void {
    const x = e.x / U;
    const y = e.y / U;
    const p = clamp(e.power / 26000, 0.12, 1.4);
    const rad = (-e.angle * Math.PI) / 180;
    const dx = Math.cos(rad) * e.facing;
    const dy = Math.sin(rad);
    this.fx.sprite('spark', { x, y, from: 0.35 + p * 0.3, to: 0.6 + p * 0.9, life: 0.2 + p * 0.1, rotation: Math.random() * 3, add: true });
    if (p > 0.3) this.fx.sprite('burst', { x, y, from: 0.4, to: 0.8 + p, life: 0.24, rotation: Math.random() * 3, add: true });
    for (let i = 0; i < 3 + p * 7; i++) {
      const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 1.1;
      const v = 220 + Math.random() * 520 * (0.5 + p);
      this.fx.sprite('spark', { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, gravity: 500, from: 0.13 + Math.random() * 0.1, to: 0.03, life: 0.25 + Math.random() * 0.25, add: true, spin: 8 });
    }
    const big = e.damage >= 14 || e.heavy;
    if (big) this.fx.word(e.source === 'sandal' ? 'PLAK!' : e.heavy ? 'BLAR!' : Math.random() < 0.5 ? 'BUK!' : 'PLAK!', x, y - 50, e.heavy ? '#ffd23e' : '#fff3da', e.heavy ? 1.25 : 0.85);
    this.shake = Math.max(this.shake, e.heavy ? 18 : big ? 9 : 2.5);
    if (e.heavy) {
      this.punch = 1;
      this.fx.sprite('ring_fire', { x, y, from: 0.3, to: 2, life: 0.35, add: true });
    }
    if (e.source === 'dsig' && s.fighters[e.attacker].id === 'gatotkaca') this.fx.sprite('boom', { x, y, from: 0.4, to: 1.1, life: 0.4 });
  }

  /** Efek ayunan dan efek khas Signature, dipicu di tick active pertama. */
  private moveFx(f: FighterState): void {
    if (!f.moveId || f.state === 'ATTACK_RECOVERY') return;
    const mv = getMove(f.id, f.weapon, f.moveId);
    const at = f.moveTick - mv.startupTicks;
    const x = f.x / U;
    const y = f.y / U;
    const d = f.facing;
    const info = ROSTER[f.id];
    const sig = f.moveId.endsWith('sig');

    const seen = new Set<number>();
    for (const h of mv.hitboxes) {
      if (seen.has(h.hitGroup)) continue;
      seen.add(h.hitGroup);
      if (at !== h.activeFrom || f.moveId === 'ground_pound') continue;
      const hx = x + (d * h.offsetX) / U;
      const hy = y + h.offsetY / U;
      const size = Math.max(h.halfW, h.halfH) / U;
      if (f.weapon === 'unarmed') {
        this.fx.sprite('burst', { x: hx, y: hy, from: size / 160, to: (size / 160) * (sig ? 3 : 1.9), life: 0.16, alpha: 0.65, add: true, tint: sig ? info.color : 0xffffff });
        continue;
      }
      const up = f.moveId === 'nsig' || f.moveId === 'recovery';
      const low = f.moveId === 'dlight' || f.moveId === 'dsig' || f.moveId === 'dair';
      const k = (size * 2.3) / 280;
      const rot = up ? -0.95 : low ? 0.5 : h.hitGroup === 1 ? -0.5 : 0.1;
      this.fx.sprite(info.slash, {
        x: hx - d * 6, y: hy, from: k * 0.85, to: k * 1.12, life: sig ? 0.26 : 0.17, rotation: rot * d, flipX: d < 0,
        flipY: low, squash: low && f.moveId !== 'dair' ? 0.5 : 0.85, add: true, tint: f.id === 'bu_matic' ? 0xff9ad0 : 0xffffff,
      });
      if (f.moveId === 'nair' || (f.moveId === 'dsig' && h.offsetX === 0)) {
        this.fx.sprite(info.slash, { x: hx + d * 6, y: hy, from: k * 0.85, to: k * 1.12, life: 0.2, rotation: (rot + Math.PI) * d, flipX: d < 0, squash: 0.85, add: true });
      }
    }
    if (!sig || at !== 0) return;
    const word = (t: string, c: string, dx = 40, dy = -130): void => this.fx.word(t, x + d * dx, y + dy, c, 0.8);
    const wave = (tint: number, n = 3, dx = 50, dy = -90): void => {
      for (let i = 0; i < n; i++) this.fx.sprite('burst', { x: x + d * (dx + i * 14), y: y + dy, from: 0.1, to: 0.6 + i * 0.35, life: 0.22 + i * 0.09, tint, add: true });
    };
    if (f.weapon === 'unarmed') {
      if (f.moveId === 'dsig') this.dust(x, y, 0.7);
      return;
    }
    switch (`${f.id}_${f.moveId}`) {
      case 'gatotkaca_nsig': this.fx.sprite('bolt', { x: x + d * 34, y: y - 120, from: 0.9, to: 1.15, life: 0.3, add: true }); this.shake = Math.max(this.shake, 6); break;
      case 'gatotkaca_ssig': this.fx.sprite('ring_fire', { x: x + d * 60, y: y - 50, from: 0.3, to: 0.85, life: 0.3, squash: 1.4, add: true }); break;
      case 'gatotkaca_dsig':
        for (const k of [-1, 1]) this.fx.sprite('crack', { x: x + k * 58, y: y - 12, from: 0.3, to: 0.42, life: 0.7, flipX: k < 0 });
        this.fx.sprite('ring_fire', { x, y: y - 6, from: 0.3, to: 1.1, life: 0.4, add: true });
        this.shake = Math.max(this.shake, 13);
        break;
      case 'si_pitung_ssig': word('WUSH!', '#bfeaff', -30); break;
      case 'si_pitung_dsig': word('HIEP!', '#bfeaff', -10); break;
      case 'bu_matic_nsig': word('TIN-TIN!', '#ff8fc8', 70, -150); wave(0xff9ad0, 4, 60, -100); break;
      case 'bu_matic_ssig': this.fx.sprite('arrow', { x: x + d * 20, y: y - 130, vx: d * 200, from: 0.35, to: 0.55, life: 0.45, flipX: d < 0 }); break;
      case 'kang_parkir_nsig': word('PRIIIT!', '#d6ff5a', 10, -190); wave(0xd6ff5a, 3, 20, -130); break;
      case 'kang_parkir_ssig': word('TERUUUS!', '#d6ff5a', 90, -120); wave(0xffffff, 3, 80, -55); break;
      case 'kang_parkir_dsig': this.dust(x, y, 0.9); word('PARKIR!', '#ffd23e', 10); break;
    }
  }

  /** Dipanggil sekali per tick simulasi (bukan per frame). */
  onTick(s: GameState): void {
    if (s.hitstopTicks > 0) return;
    s.fighters.forEach((f, i) => {
      const v = this.fighters[i];
      if (!v) return;
      if (v.flip < 99) v.flip++;
      if (f.moveId || f.state === 'HITSTUN') v.flip = 99;
      if (f.state === 'RUN') v.stride += Math.abs(f.vx) / U;
      this.moveFx(f);
      const speed = Math.hypot(f.vx, f.vy);
      const x = f.x / U;
      const y = f.y / U;
      if (f.state === 'HITSTUN' && speed > 11000 && ++v.puff % 3 === 0) {
        this.fx.sprite('smoke', { x, y: y - 45, from: 0.3, to: 0.65, life: 0.45, alpha: 0.7, rotation: Math.random() * 6 });
      }
      if (f.state === 'WALL_SLIDE' && ++v.puff % 6 === 0) this.fx.sprite('smoke', { x: x + f.wallSide * 20, y: y - 20, vy: -30, from: 0.12, to: 0.25, life: 0.3, alpha: 0.7 });
      if (f.moveId === 'ground_pound' && f.state === 'ATTACK_ACTIVE') this.fx.sprite('burst', { x, y: y - 60, from: 0.3, to: 0.15, life: 0.15, alpha: 0.5, add: true, tint: ROSTER[f.id].color });
    });
  }

  private viewSize(prev: GameState, s: GameState, a: number, dt: number, over: boolean, aside: boolean): void {
    const aspect = this.w / this.h;
    const alive = s.fighters.map((f, i) => ({ f, i })).filter(({ f }) => f.state !== 'DEAD_WAIT');
    let x = 0, y = -110, w = 1100;
    if (alive.length) {
      const pts = alive.map(({ f, i }) => ({ x: lerp(prev.fighters[i].x, f.x, a) / U, y: lerp(prev.fighters[i].y, f.y, a) / U - 50 }));
      const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
      const minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
      x = (minX + maxX) / 2;
      y = (minY + maxY) / 2;
      w = Math.max(maxX - minX + 520, (maxY - minY + 300) * aspect, 420 * aspect);
      if (over) w = 620;
    }
    w = clamp(w, over ? 620 : 900, 1700);
    const h = w / aspect;
    x = clamp(x, -560, 560);
    if (aside) x += w * 0.2; // sisakan tempat untuk panel hasil di kanan
    // Sisakan pelataran di bagian bawah layar supaya jarak ke lantai selalu terbaca
    y = over ? y - 10 : clamp(y - h * 0.08, -560, Math.max(150 - h * 0.3, 60 - h * 0.12));
    const k = 1 - 0.9 ** (dt * 60);
    this.cam.x += (x - this.cam.x) * k;
    this.cam.y += (y - this.cam.y) * k;
    this.cam.w += (w - this.cam.w) * k * 0.8;
  }

  render(prev: GameState, s: GameState, alpha: number, dt: number, opts: { winner?: number; aside?: boolean } = {}): void {
    this.time += dt;
    const frozen = s.hitstopTicks > 0;
    const a = frozen ? 1 : alpha;
    this.fx.update(frozen ? dt * 0.35 : dt);
    this.viewSize(prev, s, a, dt, opts.winner !== undefined && opts.winner !== 2, opts.aside ?? false);

    this.shake *= 0.86 ** (dt * 60);
    this.punch *= 0.9 ** (dt * 60);
    const zoom = (this.w / this.cam.w) * (1 + this.punch * 0.08);
    const sx = (Math.random() - 0.5) * this.shake * zoom;
    const sy = (Math.random() - 0.5) * this.shake * zoom;
    this.world.scale.set(zoom);
    this.world.position.set(this.w / 2 - this.cam.x * zoom + sx, this.h / 2 - this.cam.y * zoom + sy);
    this.background(s, dt, sx, sy);

    s.fighters.forEach((f, i) => this.drawFighter(prev.fighters[i], f, i, a, frozen, zoom, opts));
    this.drawDrops(prev, s, a);
    if (this.showHitboxes) this.drawDebug(s);
    else this.debug.clear();
    this.app.render();
  }

  private background(s: GameState, dt: number, sx: number, sy: number): void {
    const last = s.phase !== 'WARMUP' && (s.phase === 'SUDDEN_DEATH' || s.fighters.some((f) => f.stocks <= 1 || f.damageFixed >= 1300));
    this.dusk += ((last ? 1 : 0) - this.dusk) * Math.min(1, dt * 1.2);
    const { w, h } = this;
    // Latar jauh menutupi layar; geserannya 0,15x dan 0,4x kamera
    const k = Math.max((w * 1.22) / 1344, (h * 1.18) / 560);
    const depth = 1 + (1150 / this.cam.w - 1) * 0.12;
    const unit = w / this.cam.w;
    const place = (sp: Sprite, px: number, py: number, speed: number, scale = 1): void => {
      sp.scale.set(k * depth * scale);
      sp.position.set(
        w / 2 + (px - 672) * k * depth - clamp(this.cam.x * unit * speed, -w * 0.1, w * 0.1) + sx * speed,
        h * 0.6 + (py - 400) * k * depth - clamp((this.cam.y + 110) * unit * speed, -h * 0.35, h * 0.1) + sy * speed,
      );
    };
    place(this.back, 0, 0, 0.15);
    place(this.twilight, 0, 0, 0.15);
    this.twilight.alpha = this.dusk;
    place(this.mid, 0, 400, 0.4);
    place(this.monas, 672, 168, 0.4);
    const flick = 1 + Math.sin(this.time * 9) * 0.05 + Math.sin(this.time * 23) * 0.03;
    place(this.flame, 672, 170, 0.4, (1 + this.dusk * 1.3) * flick);
    place(this.flameGlow, 672, 146, 0.4, (0.7 + this.dusk * 1.6) * flick);
    this.flameGlow.alpha = 0.3 + this.dusk * 0.35;
    const t = this.dusk;
    const tint = (r: number, g: number, b: number): number => (Math.round(255 - (255 - r) * t) << 16) | (Math.round(255 - (255 - g) * t) << 8) | Math.round(255 - (255 - b) * t);
    this.mid.tint = tint(170, 120, 165);
    this.monas.tint = tint(255, 200, 205);
    this.deck.tint = tint(238, 188, 200);
    for (const p of this.wings) p.tint = this.deck.tint;
  }

  private drawFighter(p: FighterState, f: FighterState, i: number, a: number, frozen: boolean, zoom: number, opts: { winner?: number }): void {
    const v = this.fighters[i];
    if (!v) return;
    const jump = Math.abs(f.x - p.x) > 70000 || Math.abs(f.y - p.y) > 70000;
    let x = (jump ? f.x : lerp(p.x, f.x, a)) / U;
    const y = (jump ? f.y : lerp(p.y, f.y, a)) / U;
    if (frozen && f.state === 'HITSTUN') x += (Math.floor(this.time * 60) % 2 ? 2 : -2);
    const dead = f.state === 'DEAD_WAIT';
    v.group.visible = !dead;
    v.marker.visible = !dead && opts.winner === undefined;
    v.group.position.set(x, y);
    v.rig.setWeapon(f.weapon);
    const pose = poseFor(f, { time: this.time + i * 1.3, stride: v.stride, flip: v.flip + a, victory: opts.winner === i && f.grounded }, frozen ? 0 : a);
    v.rig.apply(pose, f.facing, f.grounded || (f.state === 'HITSTUN' && f.y === 0), this.time, f.vy);

    const respawn = f.invulnTicks > 20;
    const dodge = f.state === 'DODGE' && f.invulnTicks > 0;
    v.group.alpha = dodge ? 0.55 : respawn ? 0.6 + 0.3 * Math.sin(this.time * 18) : 1;
    v.rig.setTint(dodge ? 0xa8d8ff : f.state === 'HITSTUN' && frozen ? 0xff9a8a : 0xffffff);
    v.marker.position.set(x, y - 124 + Math.sin(this.time * 4 + i) * 2);

    // Bayangan di permukaan tepat di bawah petarung
    const over = (Math.abs(x) >= 110 && Math.abs(x) <= 290 && y <= -149) ? -150 : Math.abs(x) <= 390 && y <= 1 ? 0 : null;
    v.shadow.visible = over !== null && !dead;
    if (over !== null) {
      const d = clamp((over - y) / 320, 0, 1);
      v.shadow.position.set(x, over + 2);
      v.shadow.scale.set(1 - d * 0.55);
      v.shadow.alpha = 1 - d * 0.7;
    }

    // Gelembung penunjuk kalau petarung di luar layar
    const px = this.w / 2 + (x - this.cam.x) * zoom;
    const py = this.h / 2 + (y - 50 - this.cam.y) * zoom;
    const off = !dead && (px < -10 || px > this.w + 10 || py < -20 || py > this.h + 20);
    v.bubble.visible = off;
    if (off) v.marker.visible = false;
    if (off) {
      const bx = clamp(px, 44, this.w - 44);
      const by = clamp(py, 44, this.h - 44);
      v.bubble.position.set(bx, by);
      v.bubble.getChildByLabel('arrow')!.rotation = Math.atan2(py - by, px - bx);
    }

    // Sandal dan cone
    const e = f.entity;
    if (e.kind !== v.entityKind) {
      v.entity?.destroy();
      v.entity = null;
      v.entityKind = e.kind;
      if (e.kind !== 'none') {
        v.entity = new Sprite(tex(e.kind));
        v.entity.anchor.set(0.5);
        v.entity.scale.set((e.kind === 'sandal' ? 54 : 62) / v.entity.texture.width);
        this.actors.addChild(v.entity);
      }
    }
    if (v.entity) {
      v.entity.position.set((e.x - e.vx * (1 - a)) / U, (e.y - e.vy * (1 - a)) / U);
      if (e.kind === 'sandal') v.entity.rotation = this.time * 16 * e.facing;
      else {
        v.entity.y -= 6;
        v.entity.alpha = e.armTicks > 0 ? 0.55 : e.ttlTicks < 90 && e.ttlTicks % 12 < 6 ? 0.4 : 1;
      }
    }
  }

  private drawDrops(prev: GameState, s: GameState, a: number): void {
    s.drops.forEach((d, i) => {
      const slot = (this.drops[i] ??= { view: new Container(), key: '' });
      const thrown = d.mode === 'thrown';
      const key = d.mode === 'none' ? '' : thrown ? `t${d.owner}${d.archetype}` : `d${d.archetype}`;
      if (key !== slot.key) {
        slot.view.destroy({ children: true });
        slot.view = new Container();
        slot.key = key;
        if (thrown && d.archetype !== 'unarmed') {
          const w = weaponSprite(s.fighters[d.owner === 1 ? 1 : 0].id, d.archetype);
          w.anchor.set(0.5);
          slot.view.addChild(w);
        } else if (key) {
          const orb = new Sprite(tex('orb'));
          orb.anchor.set(0.5);
          orb.scale.set(76 / orb.texture.width);
          slot.view.addChild(orb);
        }
        this.actors.addChild(slot.view);
      }
      if (!key) return;
      const p: WeaponDropState = prev.drops[i].mode === d.mode ? prev.drops[i] : d;
      slot.view.position.set(lerp(p.x, d.x, a) / U, lerp(p.y, d.y, a) / U - (thrown ? 0 : 30 + Math.sin(this.time * 4) * 4));
      slot.view.rotation = thrown ? this.time * 22 * d.facing : 0;
      slot.view.alpha = !thrown && d.ttlTicks < 120 && d.ttlTicks % 16 < 8 ? 0.35 : 1;
    });
  }

  private drawDebug(s: GameState): void {
    const g = this.debug.clear();
    const box = (x: number, y: number, hw: number, hh: number, c: number): void => {
      g.rect((x - hw) / U, (y - hh) / U, (hw * 2) / U, (hh * 2) / U).fill({ color: c, alpha: 0.28 }).stroke({ color: c, width: 2 });
    };
    g.rect(-380, 0, 760, 260).stroke({ color: 0xffffff, width: 2 });
    for (const x of [-290, 110]) g.moveTo(x, -150).lineTo(x + 180, -150).stroke({ color: 0xffffff, width: 2 });
    for (const f of s.fighters) {
      if (f.state === 'DEAD_WAIT') continue;
      box(f.x, f.y - HURT_H / 2, HURT_HALF_W, HURT_H / 2, f.invulnTicks > 0 ? 0x4aa3ff : 0x3ad66b);
      const at = activeTick(f);
      if (at >= 0 && f.moveId) for (const h of getMove(f.id, f.weapon, f.moveId).hitboxes) {
        if (at >= h.activeFrom && at <= h.activeTo) box(f.x + f.facing * h.offsetX, f.y + h.offsetY, h.halfW, h.halfH, 0xff3045);
      }
      if (f.entity.kind !== 'none') box(f.entity.x, f.entity.y, ENTITIES[f.entity.kind].hit.halfW, ENTITIES[f.entity.kind].hit.halfH, 0xff3045);
    }
    for (const d of s.drops) if (d.mode === 'thrown') box(d.x, d.y, THROW_HIT.halfW, THROW_HIT.halfH, 0xff3045);
  }
}
export { MATCH_TICKS };
