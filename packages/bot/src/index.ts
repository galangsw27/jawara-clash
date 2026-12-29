import {
  FLOOR_X, HURT_H, INPUT, nextRng, pickupDistance, PLATFORM_Y, seedRng, sign, type GameState,
} from '@jawara/sim';

export type BotLevel = 'santai' | 'jago' | 'jawara';
export const BOT_LEVELS: readonly BotLevel[] = ['santai', 'jago', 'jawara'];

interface Tuning {
  /** Jeda reaksi terhadap lawan (tick). */
  react: number;
  /** Peluang (%) menyerang saat lawan dalam jangkauan, per keputusan. */
  attack: number;
  /** Peluang (%) menghindar saat lawan menyerang di dekatnya. */
  dodge: number;
  /** Peluang (%) lupa menekan lompat saat pulang, per tick. */
  slip: number;
  /** Peluang (%) menyambung combo. */
  combo: number;
  /** Mengejar ke luar tepi. */
  edgeguard: boolean;
  /** Peluang (%) mengambil senjata yang terlihat. */
  pickup: number;
  /** Jeda minimal antar serangan (tick). */
  rest: number;
}

const TUNING: Record<BotLevel, Tuning> = {
  santai: { react: 24, attack: 22, dodge: 6, slip: 70, combo: 10, edgeguard: false, pickup: 45, rest: 38 },
  jago: { react: 14, attack: 50, dodge: 32, slip: 20, combo: 55, edgeguard: false, pickup: 95, rest: 12 },
  jawara: { react: 10, attack: 72, dodge: 48, slip: 4, combo: 90, edgeguard: true, pickup: 100, rest: 4 },
};

interface Seen { x: number; y: number; attacking: boolean; invuln: boolean; dead: boolean; stunned: boolean }

const REACH = { unarmed: 82, golok: 104, bambu: 136 } as const;
const flip = (dir: number): number => (dir === INPUT.LEFT ? INPUT.RIGHT : INPUT.LEFT);

/** Bot membaca state dan mengembalikan bitmask input, sama seperti pemain. Tidak pernah mengubah state. */
export class Bot {
  private rng: number;
  private seen: Seen[] = [];
  private plan = 0;
  private planTicks = 0;
  private last = 0;
  private cooldown = 0;
  private readonly t: Tuning;

  constructor(private readonly idx: 0 | 1, readonly level: BotLevel, seed: number) {
    this.rng = seedRng(seed);
    this.t = TUNING[level];
  }

  private roll(n: number): number {
    this.rng = nextRng(this.rng);
    return this.rng % n;
  }
  private chance(pct: number): boolean {
    return this.roll(100) < pct;
  }
  /** Tombol aksi perlu dilepas dulu sebelum bisa ditekan lagi. */
  private tap(button: number, dir = 0): number {
    return this.last & button ? dir : dir | button;
  }

  next(s: GameState): number {
    this.last = s.phase === 'WARMUP' || s.phase === 'MATCH_OVER' ? 0 : this.decide(s);
    return this.last;
  }

  private decide(s: GameState): number {
    const me = s.fighters[this.idx];
    const foe = s.fighters[1 - this.idx];
    if (this.cooldown > 0) this.cooldown--;
    this.seen.push({
      x: foe.x, y: foe.y, attacking: foe.moveId !== null, invuln: foe.invulnTicks > 10,
      dead: foe.state === 'DEAD_WAIT', stunned: foe.state === 'HITSTUN',
    });
    while (this.seen.length > this.t.react + 1) this.seen.shift();
    const e = this.seen[0];

    if (me.state === 'DEAD_WAIT' || me.state === 'HITSTUN') {
      this.planTicks = 0;
      return 0;
    }

    const home = me.x > 0 ? INPUT.LEFT : INPUT.RIGHT;
    const outside = Math.abs(me.x) > FLOOR_X - 8000;
    if (!me.grounded && (outside || me.y > 0)) {
      const chase = this.t.edgeguard && me.jumpsLeft > 0 && me.recoveryAvailable && me.y < 60000 && Math.abs(me.x) < 560000;
      if (chase && !e.dead && Math.abs(e.x - me.x) < 110000 && Math.abs(e.y - me.y) < 100000 && this.cooldown === 0) {
        this.cooldown = 20;
        return this.tap(INPUT.LIGHT, e.y > me.y + 20000 ? INPUT.DOWN : e.x > me.x ? INPUT.RIGHT : INPUT.LEFT);
      }
      return this.recover(s, home);
    }

    // Senjata
    if (me.weapon === 'unarmed') {
      for (const k of [0, 1] as const) {
        const d = s.drops[k];
        if ((d.mode !== 'ground' && d.mode !== 'falling') || Math.abs(d.x) > FLOOR_X) continue;
        if (pickupDistance(s, this.idx, k) >= 0 && this.chance(this.t.pickup)) return this.tap(INPUT.PICKUP);
        if (d.mode === 'ground' && s.tick % 90 < this.t.pickup * 0.9 && Math.abs(d.x - me.x) > 30000) return d.x > me.x ? INPUT.RIGHT : INPUT.LEFT;
      }
    }

    if (this.planTicks > 0) {
      this.planTicks--;
      return this.plan;
    }
    const hold = (input: number, ticks: number): number => {
      this.plan = input;
      this.planTicks = ticks;
      return input;
    };

    const dx = (e.x - me.x) / 1000;
    const dy = (e.y - me.y) / 1000;
    const dist = Math.abs(dx);
    const to = dx > 0 ? INPUT.RIGHT : INPUT.LEFT;
    const reach = REACH[me.weapon];

    if (e.dead || e.invuln) {
      if (outside) return hold(home, 6);
      return hold(dist < 220 ? flip(to) : 0, 6);
    }
    if (e.attacking && dist < 150 && Math.abs(dy) < 120 && this.chance(this.t.dodge)) {
      return hold(this.tap(INPUT.DODGE, this.chance(60) ? flip(to) : 0), 2);
    }

    // Sambungan combo: lawan terlempar ke atas setelah DLight
    if (e.stunned && dist < reach + 40 && dy < -40 && dy > -240 && this.chance(this.t.combo)) {
      if (me.grounded) return this.tap(INPUT.JUMP, to);
      this.cooldown = this.t.rest;
      return this.tap(INPUT.LIGHT, foe.damageFixed > 1000 ? to : 0);
    }

    if (this.cooldown === 0 && dist < reach + 15 && Math.abs(dy) < 105 && this.chance(this.t.attack)) {
      this.cooldown = this.t.rest + this.roll(12);
      const r = this.roll(100);
      if (me.grounded) {
        const finisher = foe.damageFixed > 900 ? 48 : 20;
        if (r < finisher) return this.tap(INPUT.SIG, dy < -50 ? 0 : this.chance(65) ? to : INPUT.DOWN);
        if (dy < -45) return this.tap(INPUT.LIGHT, INPUT.DOWN);
        return this.tap(INPUT.LIGHT, [to, INPUT.DOWN, dx * me.facing > 0 ? 0 : to, INPUT.DOWN][this.roll(4)]);
      }
      return this.tap(INPUT.LIGHT, dy > 45 ? INPUT.DOWN : this.chance(65) ? to : 0);
    }

    // Lempar senjata sesekali dari jauh
    if (me.weapon !== 'unarmed' && dist > 280 && dist < 520 && Math.abs(dy) < 60 && this.level !== 'santai' && this.chance(3)) {
      return this.tap(INPUT.PICKUP, to);
    }
    if (dy < -HURT_H / 1000 && me.grounded && dist < 260 && this.chance(45)) return hold(this.tap(INPUT.JUMP, to), 3);
    if (me.onPlatform && dy > 100 && this.chance(50)) return this.tap(INPUT.DOWN);
    if (me.grounded && this.chance(7)) return hold(this.tap(INPUT.JUMP, to), 3);
    // Jangan ikut lompat keluar tepi, kecuali tingkat Jawara
    if (outside && sign(me.x) === sign(dx)) {
      if (this.t.edgeguard && dist < 260 && dy > -120 && dy < 200 && this.chance(40)) return hold(this.tap(INPUT.JUMP, to), 5);
      return hold(0, 6);
    }
    if (dist < 34) return hold(this.chance(50) ? flip(to) : 0, 5);
    return hold(to, 3 + this.roll(this.level === 'santai' && Math.abs(me.x) < 250000 ? 14 : 5));
  }

  private recover(s: GameState, home: number): number {
    const me = s.fighters[this.idx];
    if (me.moveId || me.state === 'DODGE') return home;
    const below = me.y > 0;
    const nearWall = Math.abs(me.x) < FLOOR_X + 60000;
    // Di bawah bibir pelataran: menjauh dulu supaya tidak terbentur sisi bawah
    if (me.y > 345000 && nearWall && !me.wallSide) return this.tap(INPUT.JUMP, flip(home));
    if (me.wallSide) return me.stateTick > 3 && !this.chance(this.t.slip) ? this.tap(INPUT.JUMP, home) : home;
    if (me.vy > 0 && !this.chance(this.t.slip)) {
      if (me.jumpsLeft > 0 && (below || me.y > PLATFORM_Y || Math.abs(me.x) > FLOOR_X + 250000)) return this.tap(INPUT.JUMP, home);
      if (me.jumpsLeft === 0 && me.recoveryAvailable && me.y > -70000) return this.tap(INPUT.SIG, home);
      if (me.jumpsLeft === 0 && !me.recoveryAvailable && me.airDodgeAvailable && me.y > 40000) return this.tap(INPUT.DODGE, home | INPUT.UP);
    }
    return home;
  }
}
