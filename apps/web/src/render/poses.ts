import {
  getMove, HITSTUN_MAX, recoveryTicks, type FighterState, type MoveId, type WeaponArchetype,
} from '@jawara/sim';

/**
 * Sudut dalam derajat, positif = ke depan/atas dari posisi menggantung lurus.
 * aF/aB lengan atas depan/belakang, eF/eB tekukan siku, tF/tB paha, kF/kB tekukan lutut.
 * wep = arah ujung senjata di dunia (0 atas, 90 depan, 180 bawah). spin memutar badan, turn memutar badan di sumbu tegak.
 */
export interface Pose {
  lean: number; head: number;
  aF: number; eF: number; aB: number; eB: number;
  tF: number; kF: number; tB: number; kB: number;
  wep: number; spin: number; turn: number; lift: number;
}
type P = Partial<Pose>;
const KEYS: (keyof Pose)[] = ['lean', 'head', 'aF', 'eF', 'aB', 'eB', 'tF', 'kF', 'tB', 'kB', 'wep', 'spin', 'turn', 'lift'];

const STANCE: Pose = { lean: 7, head: -5, aF: 38, eF: 78, aB: 58, eB: 78, tF: 26, kF: 28, tB: -20, kB: 26, wep: 30, spin: 0, turn: 0, lift: 0 };
const ARMED: P = { aF: 24, eF: 62, wep: 42, aB: 50, eB: 85 };
const AIR: P = { tF: 48, kF: 70, tB: 4, kB: 62, lean: 6 };

const mix = (a: Pose, b: Pose, t: number): Pose => {
  const o = {} as Pose;
  for (const k of KEYS) o[k] = a[k] + (b[k] - a[k]) * t;
  return o;
};
const smooth = (t: number): number => t * t * (3 - 2 * t);
const outCubic = (t: number): number => 1 - (1 - t) ** 3;
const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

interface MoveAnim { wind: P; hits: P[] }

// Dipakai Golok dan Bambu; wep dibaca sebagai arah bilah atau batang
const ARMED_MOVES: Record<MoveId, MoveAnim> = {
  nlight: {
    wind: { aF: 145, eF: 45, wep: -40, lean: -4 },
    hits: [{ aF: 62, eF: 15, wep: 112, lean: 14 }, { aF: 118, eF: 20, wep: 28, lean: 8 }, { aF: 90, eF: 0, wep: 94, lean: 24, tF: 40, kF: 40, tB: -34 }],
  },
  slight: { wind: { aF: -45, eF: 45, wep: -80, lean: -8 }, hits: [{ aF: 96, eF: 0, wep: 98, lean: 24, tF: 52, kF: 46, tB: -42, kB: 8 }] },
  dlight: { wind: { aF: -40, eF: 20, wep: 252, lean: 26, tF: 66, kF: 92, tB: -20, kB: 80 }, hits: [{ aF: 74, eF: 0, wep: 78, lean: 30, tF: 70, kF: 92, tB: -40, kB: 62 }] },
  nair: { wind: { ...AIR, aF: 88, eF: 0, wep: 90, spin: -25 }, hits: [{ ...AIR, aF: 88, eF: 0, wep: 90, spin: 335, tF: 60, kF: 95, tB: 50, kB: 95 }] },
  sair: { wind: { aF: 175, eF: 35, wep: -75, lean: -16, tF: 40, kF: 60, tB: -6, kB: 60 }, hits: [{ aF: 86, eF: 0, wep: 100, lean: 28, tF: 14, kF: 30, tB: -46, kB: 30 }] },
  dair: { wind: { aF: 175, eF: 15, wep: -20, tF: 60, kF: 90, tB: 30, kB: 90 }, hits: [{ aF: 32, eF: 0, wep: 160, lean: 34, tF: -16, kF: 50, tB: -52, kB: 24 }] },
  recovery: { wind: { aF: 10, eF: 10, wep: 150, lean: 20, tF: 70, kF: 100, tB: 40, kB: 95 }, hits: [{ aF: 172, eF: 0, wep: 12, lean: -6, tF: 4, kF: 16, tB: -26, kB: 34 }] },
  ground_pound: { wind: { aF: 168, eF: 15, wep: 0, aB: 160, eB: 15, tF: 70, kF: 105, tB: 60, kB: 105 }, hits: [{ aF: 38, eF: 0, wep: 178, aB: 46, eB: 0, lean: 16, tF: 34, kF: 66, tB: -8, kB: 56 }] },
  nsig: { wind: { aF: -30, eF: 20, wep: 240, lean: 24, tF: 58, kF: 88, tB: -14, kB: 66 }, hits: [{ aF: 165, eF: 0, wep: 14, lean: -10, tF: 24, kF: 12, tB: -30, kB: 12 }] },
  ssig: { wind: { aF: -72, eF: 30, wep: -105, lean: -14, tF: 10, kF: 40, tB: -34, kB: 30 }, hits: [{ aF: 94, eF: 0, wep: 96, lean: 36, tF: 64, kF: 46, tB: -58, kB: 4 }] },
  dsig: { wind: { aF: 172, eF: 25, wep: -30, aB: 160, eB: 20, lean: -14, tF: 30, kF: 24, tB: -20, kB: 30 }, hits: [{ aF: 52, eF: 0, wep: 128, aB: 60, eB: 0, lean: 34, tF: 70, kF: 90, tB: -36, kB: 66 }] },
};
const UNARMED_MOVES: Record<MoveId, MoveAnim> = {
  nlight: {
    wind: { aB: 20, eB: 110, lean: 0 },
    hits: [{ aB: 90, eB: 0, aF: 30, eF: 105, lean: 14 }, { aF: 92, eF: 0, aB: 40, eB: 105, lean: 16 }, { aF: 100, eF: 0, aB: -20, eB: 60, lean: 26, tF: 42, kF: 40, tB: -36 }],
  },
  slight: { wind: { tF: 80, kF: 110, lean: -8 }, hits: [{ tF: 92, kF: 0, lean: -26, tB: -6, kB: 10, aF: 10, eF: 40, aB: -30, eB: 30 }] },
  dlight: { wind: { lean: 20, tF: 66, kF: 110, tB: -10, kB: 90 }, hits: [{ lean: -24, tF: 76, kF: 0, tB: 40, kB: 125, aF: -30, eF: 10, aB: -40, eB: 10 }] },
  nair: { wind: { ...AIR, spin: 25 }, hits: [{ tF: 128, kF: 0, tB: 76, kB: 30, spin: -40, aF: -20, eF: 20, aB: 10 }] },
  sair: { wind: { ...AIR, lean: -10 }, hits: [{ tF: 88, kF: 0, tB: 44, kB: 115, lean: -20, spin: 8, aF: -10, eF: 40, aB: 70, eB: 40 }] },
  dair: { wind: { ...AIR, tF: 80, kF: 110 }, hits: [{ tF: 36, kF: 0, tB: 60, kB: 110, lean: -14, aF: 120, eF: 20, aB: 130, eB: 10 }] },
  recovery: { wind: { aF: 5, eF: 100, lean: 22, tF: 70, kF: 100, tB: 40, kB: 95 }, hits: [{ aF: 176, eF: 0, aB: 10, eB: 60, lean: -8, tF: 6, kF: 20, tB: -20, kB: 50 }] },
  ground_pound: { wind: { tF: 90, kF: 120, tB: 80, kB: 120, aF: 120, aB: 120 }, hits: [{ tF: 4, kF: 0, tB: 10, kB: 4, aF: 150, eF: 10, aB: 140, eB: 10, lean: 0 }] },
  nsig: { wind: { aF: 10, eF: 100, aB: 10, eB: 100, lean: 26, tF: 60, kF: 92, tB: -12, kB: 70 }, hits: [{ aF: 172, eF: 0, aB: 160, eB: 0, lean: -10, tF: 20, kF: 10, tB: -26, kB: 10 }] },
  ssig: { wind: { lean: -14, aF: 40, eF: 110, tB: -34, kB: 30 }, hits: [{ lean: 44, head: -30, aF: 20, eF: 110, aB: -40, eB: 40, tF: 66, kF: 50, tB: -56, kB: 6 }] },
  dsig: { wind: { lean: 20, tF: 60, kF: 100, tB: 0, kB: 90 }, hits: [{ lean: -16, tF: 82, kF: 0, tB: 40, kB: 120, turn: 360, aF: 70, eF: 0, aB: -60, eB: 0 }] },
};
// Signature yang gerakannya khas, menimpa pose bersama
const SPECIAL: Record<string, Partial<Record<MoveId, MoveAnim>>> = {
  gatotkaca_golok: { ssig: { wind: { lean: -16, aF: -30, eF: 60, wep: -120, aB: 40, eB: 110, tB: -36, kB: 30 }, hits: [{ lean: 46, head: -34, aF: -55, eF: 20, wep: -95, aB: 20, eB: 110, tF: 66, kF: 50, tB: -60, kB: 4 }] } },
  si_pitung_golok: {
    nsig: { wind: { aF: 20, eF: 40, wep: 170, spin: -330, tF: 80, kF: 110, tB: 60, kB: 110, lift: 26 }, hits: [{ aF: 168, eF: 0, wep: 10, spin: -360, lean: -8, tF: 24, kF: 12, tB: -30, kB: 12 }] },
    dsig: { wind: { aF: -40, eF: 30, wep: 255, lean: 6, tF: 60, kF: 80, tB: 0, kB: 70 }, hits: [{ aF: 74, eF: 0, wep: 84, lean: 34, tF: 80, kF: 84, tB: -50, kB: 60 }] },
  },
  bu_matic_golok: {
    nsig: { wind: { aB: 60, eB: 130, lean: -14, aF: -20, wep: 150 }, hits: [{ aB: 128, eB: 10, lean: 10, aF: -30, eF: 30, wep: 160, head: -14 }] },
    dsig: { wind: { aB: 170, eB: 60, lean: -18, aF: 0, wep: 140 }, hits: [{ aB: 66, eB: 0, lean: 32, aF: -30, eF: 20, wep: 160, tF: 56, kF: 60, tB: -40 }] },
  },
  kang_parkir_golok: { nsig: { wind: { aF: 40, eF: 100, wep: 30, lean: 10, aB: 120, eB: 110 }, hits: [{ aF: 178, eF: 0, wep: 0, lean: -4, aB: 118, eB: 120 }] } },
  si_pitung_bambu: { dsig: { wind: { aF: 90, eF: 10, wep: 90 }, hits: [{ aF: 92, eF: 0, aB: 88, eB: 0, wep: 810 }] } },
  bu_matic_bambu: { dsig: { wind: { aF: 80, eF: 10, wep: 100, lean: 16 }, hits: [{ aF: 88, eF: 0, wep: 96, turn: 360, lean: 16 }] } },
};

function moveAnim(f: FighterState, id: MoveId): MoveAnim {
  return SPECIAL[`${f.id}_${f.weapon}`]?.[id] ?? (f.weapon === 'unarmed' ? UNARMED_MOVES : ARMED_MOVES)[id];
}

const base = (w: WeaponArchetype): Pose => ({ ...STANCE, ...(w === 'unarmed' ? {} : ARMED) });

function attackPose(f: FighterState, id: MoveId, t: number): Pose {
  const mv = getMove(f.id, f.weapon, id);
  const anim = moveAnim(f, id);
  const rest = base(f.weapon);
  const from: Pose = f.grounded ? rest : { ...rest, ...AIR };
  const wind: Pose = { ...from, ...anim.wind };
  const hits = anim.hits.map((h): Pose => ({ ...from, ...h }));
  const st = mv.startupTicks;
  if (id === 'ground_pound' && f.poundLanded) {
    return mix({ ...hits[0], lean: 24, tF: 66, kF: 96, tB: -20, kB: 90 }, rest, smooth(clamp01((t - 6) / (mv.recoveryTicks - 6))));
  }
  const windEnd = Math.max(1, st - 2);
  if (t < windEnd) return mix(from, wind, outCubic(t / windEnd));
  if (id === 'ground_pound') return mix(wind, hits[0], clamp01((t - windEnd) / 3));

  // Tiap pose pukulan dicapai tepat saat hitbox-nya mulai aktif
  const times = hits.map((_, i) => st + (mv.hitboxes.filter((h, k, a) => a.findIndex((x) => x.hitGroup === h.hitGroup) === k)[i]?.activeFrom ?? 0) + 1);
  const spins = Math.abs(hits[0].spin - wind.spin) > 180 || Math.abs(hits[0].turn - wind.turn) > 180 || Math.abs(hits[0].wep - wind.wep) > 400;
  if (spins && hits.length === 1) times[0] = st + mv.activeTicks;
  let prev = wind;
  let prevT = windEnd;
  for (let i = 0; i < hits.length; i++) {
    if (t < times[i]) return mix(prev, hits[i], clamp01((t - prevT) / Math.max(1, times[i] - prevT)));
    prev = hits[i];
    prevT = Math.max(prevT, times[i] + 1);
  }
  const end = st + mv.activeTicks;
  const rec = recoveryTicks(f.id, id, mv);
  // Putaran penuh selesai di posisi yang sama, jadi tidak perlu diputar balik
  const last = { ...prev, spin: ((prev.spin + 180) % 360 + 360) % 360 - 180, turn: 0, wep: prev.wep > 360 ? prev.wep % 360 : prev.wep };
  return mix(last, from, smooth(clamp01((t - end - rec * 0.25) / (rec * 0.75))));
}

export interface PoseContext {
  time: number;
  /** Jarak lari kumulatif dalam unit, untuk siklus langkah. */
  stride: number;
  /** Tick sejak lompat udara; lebih dari 18 berarti tidak sedang salto. */
  flip: number;
  victory: boolean;
}

/** Pose untuk state sim saat ini. alpha = pecahan tick untuk layar di atas 60 Hz. */
export function poseFor(f: FighterState, ctx: PoseContext, alpha: number): Pose {
  const rest = base(f.weapon);
  const t = f.stateTick + alpha;
  const w = ctx.time;
  if (ctx.victory) {
    const b = Math.sin(w * 7);
    return { ...rest, aF: 138 + b * 8, eF: 10, wep: 18, aB: -128 - b * 10, eB: 10, lean: -4, tF: 14, kF: 14, tB: -14, kB: 12, lift: Math.max(0, b) * 12 };
  }
  if (f.moveId) return attackPose(f, f.moveId, f.moveTick + alpha);
  switch (f.state) {
    case 'RUN': {
      const p = ctx.stride / 27;
      const s = Math.sin(p);
      const c = Math.cos(p);
      return {
        ...rest, lean: 20, head: -12, tF: 14 + s * 48, kF: 38 - c * 34, tB: 14 - s * 48, kB: 38 + c * 34,
        aF: f.weapon === 'unarmed' ? 10 - s * 46 : -14 - s * 14, eF: f.weapon === 'unarmed' ? 82 : 50, aB: 10 + s * 46, eB: 82,
        wep: 118 - s * 8, lift: Math.abs(c) * 4,
      };
    }
    case 'JUMP_SQUAT': return { ...rest, lean: 22, tF: 60, kF: 92, tB: -6, kB: 74, aF: -20, aB: -10 };
    case 'JUMP': {
      const spin = ctx.flip < 18 ? (ctx.flip / 18) * 360 : 0;
      const tuck = ctx.flip < 18 ? Math.sin((ctx.flip / 18) * Math.PI) : 0;
      return { ...rest, lean: 8, tF: 54 + tuck * 40, kF: 74 + tuck * 45, tB: -8 + tuck * 70, kB: 50 + tuck * 65, aF: rest.aF + 30, aB: 96 - tuck * 50, eB: 30, spin };
    }
    case 'FALL': return { ...rest, lean: 2, tF: 30, kF: 46, tB: -16, kB: 40, aF: rest.aF + 44, eF: 40, aB: 122 + Math.sin(w * 18) * 8, eB: 24, wep: 20 };
    case 'WALL_SLIDE': return { ...rest, lean: -6, aF: 150, eF: 20, aB: 30, eB: 60, tF: 66, kF: 86, tB: 20, kB: 70, wep: 0 };
    case 'DODGE':
      if (f.dashDir) return { ...rest, lean: 40, head: -28, tF: 60, kF: 44, tB: -56, kB: 14, aF: -40, eF: 20, aB: -50, eB: 20, wep: 230 };
      return { ...rest, ...(f.grounded ? {} : AIR), lean: -24, head: 12, aF: 60, eF: 110, aB: 80, eB: 110, tB: -30 };
    case 'HITSTUN': {
      const speed = Math.hypot(f.vx, f.vy);
      const hard = clamp01((speed - 9000) / 9000);
      const flail = Math.sin(w * 34) * 14;
      const back: Pose = { ...rest, lean: -30, head: -18, aF: 70 + flail, eF: 30, aB: 100 - flail, eB: 20, tF: 44 + flail, kF: 30, tB: 10 - flail, kB: 50, wep: 60 };
      if (hard <= 0) return mix(back, rest, smooth(clamp01((t - 8) / HITSTUN_MAX)));
      return { ...back, spin: -t * 13 * hard };
    }
    case 'TAUNT': {
      const b = Math.sin(t * 0.5);
      return { ...rest, lean: -8 + b * 5, head: b * 10, aF: 120 + b * 26, eF: 70, aB: 120 - b * 26, eB: 70, tF: 18, kF: 20 + b * 8, tB: -18, wep: 10 + b * 20 };
    }
    default: {
      const b = Math.sin(w * 4.4);
      return { ...rest, lean: rest.lean + b * 1.6, aF: rest.aF + b * 4, aB: rest.aB - b * 4, kF: rest.kF + b * 2, tF: rest.tF + b, kB: rest.kB + b * 3, wep: rest.wep + b * 3 };
    }
  }
}
export { mix as mixPose };
