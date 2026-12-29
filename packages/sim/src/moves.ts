import { idiv } from './fixedMath.ts';
import { DEX_RECOVERY } from './constants.ts';
import { FIGHTERS } from './fighters.ts';
import type { EntityKind, FighterId, HitboxDef, MoveFrameData, MoveId, WeaponArchetype } from './types.ts';

// Sumber angka: GDD bab 8 dan 9. Offset dan ukuran ditulis dalam unit, dikali 1000 di h().
const h = (
  from: number,
  to: number,
  ox: number,
  oy: number,
  hw: number,
  hh: number,
  damage: number,
  baseForce: number,
  forceScale: number,
  angleDeg: number,
  baseHitstun: number,
  hitstopTicks: number,
  hitGroup = 0,
): HitboxDef => ({
  activeFrom: from,
  activeTo: to,
  hitGroup,
  offsetX: ox * 1000,
  offsetY: oy * 1000,
  halfW: hw * 1000,
  halfH: hh * 1000,
  damage,
  baseForce,
  forceScale,
  angleDeg,
  baseHitstun,
  hitstopTicks,
});
const m = (
  startupTicks: number,
  activeTicks: number,
  recoveryTicks: number,
  hitboxes: HitboxDef[],
  extra: Partial<MoveFrameData> = {},
): MoveFrameData => ({ startupTicks, activeTicks, recoveryTicks, hitboxes, ...extra });

export interface EntityDef {
  ttl: number;
  arm: number;
  vx: number;
  offsetX: number;
  hit: HitboxDef;
}

// h(dari, sampai, offsetX, offsetY, setengahL, setengahT, damage, baseForce, forceScale, sudut, hitstun, hitstop, group)
export const LIGHTS: Record<WeaponArchetype, Partial<Record<MoveId, MoveFrameData>>> = {
  golok: {
    nlight: m(5, 10, 13, [
      h(0, 1, 52, -50, 38, 26, 3, 1500, 0, 60, 12, 3, 0),
      h(4, 5, 52, -50, 38, 26, 3, 1500, 0, 60, 12, 3, 1),
      h(8, 9, 56, -50, 42, 28, 5, 6500, 105, 45, 12, 4, 2),
    ]),
    slight: m(6, 8, 14, [h(0, 7, 58, -48, 42, 24, 8, 5500, 60, 50, 9, 4)], { selfVxByPhase: [2000, 9000, 1500] }),
    dlight: m(7, 5, 16, [h(0, 4, 54, -16, 46, 16, 7, 11800, 75, 84, 14, 4)]),
    nair: m(6, 7, 15, [h(0, 6, 0, -48, 62, 58, 8, 6500, 150, 58, 12, 4)]),
    sair: m(8, 6, 17, [h(0, 5, 58, -48, 44, 24, 14, 8200, 105, 28, 18, 4)]),
    dair: m(9, 7, 18, [h(0, 6, 34, -8, 36, 38, 11, 4200, 72, 285, 10, 4)]),
    recovery: m(7, 9, 20, [h(0, 8, 24, -78, 36, 48, 9, 7500, 140, 75, 12, 4)], { launchVy: -17500 }),
    ground_pound: m(11, 0, 22, [h(0, 99, 0, -10, 34, 30, 12, 3600, 72, 270, 6, 4)], { fallVy: 20000 }),
  },
  bambu: {
    nlight: m(6, 11, 16, [
      h(0, 1, 72, -50, 56, 16, 3, 1500, 0, 60, 12, 3, 0),
      h(4, 5, 72, -50, 56, 16, 3, 1500, 0, 60, 12, 3, 1),
      h(9, 10, 76, -50, 60, 18, 4, 6800, 95, 40, 12, 4, 2),
    ]),
    slight: m(8, 7, 18, [h(0, 6, 78, -46, 60, 20, 8, 6000, 62, 45, 9, 4)], { selfVxByPhase: [1500, 7000, 1000] }),
    dlight: m(7, 6, 15, [h(0, 5, 56, -66, 46, 44, 8, 12200, 75, 84, 14, 4)]),
    nair: m(7, 8, 16, [h(0, 7, 8, -104, 74, 34, 8, 6800, 135, 78, 12, 4)]),
    sair: m(9, 7, 19, [h(0, 6, 116, -50, 24, 18, 14, 8600, 100, 28, 18, 4), h(0, 6, 58, -50, 36, 18, 9, 6000, 55, 35, 12, 3)]),
    dair: m(8, 10, 17, [h(0, 9, 0, 6, 20, 48, 9, 4000, 56, 270, 8, 4)], { onHitSelfVy: -14000 }),
    recovery: m(8, 12, 21, [h(0, 3, 0, -104, 60, 26, 4, 3000, 0, 90, 14, 3, 0), h(8, 11, 0, -104, 60, 26, 5, 7000, 140, 80, 12, 4, 1)], {
      launchVy: -15500,
    }),
    ground_pound: m(12, 0, 23, [h(0, 99, 0, -6, 24, 44, 12, 3600, 72, 270, 6, 4)], { fallVy: 20000 }),
  },
  unarmed: {
    nlight: m(4, 8, 11, [
      h(0, 1, 38, -54, 28, 20, 2, 1200, 0, 60, 11, 3, 0),
      h(3, 4, 38, -54, 28, 20, 2, 1200, 0, 60, 11, 3, 1),
      h(6, 7, 42, -54, 32, 22, 4, 6000, 110, 45, 12, 4, 2),
    ]),
    slight: m(5, 7, 13, [h(0, 6, 44, -44, 34, 20, 7, 5200, 55, 50, 8, 4)], { selfVxByPhase: [2000, 8000, 1500] }),
    dlight: m(6, 5, 14, [h(0, 4, 42, -14, 38, 14, 6, 11000, 75, 84, 14, 4)]),
    nair: m(5, 6, 12, [h(0, 5, 14, -86, 42, 40, 7, 6200, 140, 72, 12, 4)]),
    sair: m(7, 6, 15, [h(0, 5, 44, -46, 36, 20, 10, 7500, 85, 30, 16, 4)]),
    dair: m(7, 6, 16, [h(0, 5, 26, -8, 30, 32, 9, 3900, 72, 285, 10, 4)]),
    recovery: m(6, 8, 18, [h(0, 7, 20, -76, 32, 44, 8, 7200, 140, 78, 12, 4)], { launchVy: -17000 }),
    ground_pound: m(10, 0, 20, [h(0, 99, 0, -8, 30, 28, 10, 3300, 70, 270, 6, 4)], { fallVy: 20000 }),
    nsig: m(13, 7, 20, [h(0, 6, 20, -104, 46, 46, 16, 10000, 145, 80, 22, 6)]),
    ssig: m(14, 6, 21, [h(0, 5, 60, -50, 42, 26, 17, 8800, 95, 32, 22, 6)], { selfVxByPhase: [0, 10000, 1000] }),
    dsig: m(14, 7, 20, [h(0, 6, 0, -18, 80, 20, 15, 8600, 150, 50, 22, 6)]),
  },
};
export const SIGNATURES: Record<FighterId, Record<'golok' | 'bambu', Partial<Record<MoveId, MoveFrameData>>>> = {
  gatotkaca: {
    golok: {
      nsig: m(14, 8, 22, [h(0, 7, 34, -100, 50, 54, 26, 11000, 185, 74, 26, 8)], { selfVxByPhase: [0, 4000, 0] }),
      ssig: m(16, 7, 24, [h(0, 6, 65, -50, 42, 28, 28, 9400, 118, 35, 28, 9)], { selfVxByPhase: [4500, 18000, 2000] }),
      dsig: m(17, 9, 23, [h(0, 8, 0, -20, 112, 22, 25, 9000, 165, 48, 26, 8)]),
    },
    bambu: {
      nsig: m(13, 10, 23, [h(0, 3, 10, -96, 36, 50, 8, 4000, 0, 88, 16, 5, 0), h(6, 9, 10, -128, 38, 58, 16, 11000, 165, 85, 26, 8, 1)]),
      ssig: m(15, 8, 24, [h(0, 7, 92, -46, 62, 24, 27, 9200, 112, 33, 27, 8)], { selfVxByPhase: [0, 12000, 1500] }),
      dsig: m(18, 8, 25, [h(0, 7, 0, -22, 124, 24, 29, 9200, 165, 48, 28, 9)]),
    },
  },
  si_pitung: {
    golok: {
      nsig: m(11, 7, 19, [h(0, 6, 30, -92, 44, 52, 22, 10800, 180, 76, 24, 7)], { selfVxByPhase: [-3000, 3000, 0] }),
      ssig: m(13, 6, 20, [h(0, 5, 52, -40, 50, 24, 23, 8900, 110, 34, 24, 7)], { selfVxByPhase: [2000, 20000, 2000] }),
      dsig: m(12, 7, 21, [h(0, 6, 66, -18, 52, 18, 21, 8700, 155, 46, 24, 7)], { selfVxByPhase: [-5000, 7000, 0] }),
    },
    bambu: {
      nsig: m(12, 8, 20, [h(0, 7, 0, -100, 84, 42, 22, 10800, 175, 78, 24, 7)]),
      ssig: m(14, 9, 21, [h(0, 2, 84, -48, 60, 18, 8, 2000, 0, 50, 16, 5, 0), h(6, 8, 90, -48, 66, 18, 16, 8900, 108, 32, 24, 7, 1)], {
        selfVxByPhase: [0, 4000, 0],
      }),
      dsig: m(11, 8, 20, [h(0, 7, 0, -48, 88, 46, 20, 8800, 140, 40, 24, 7)]),
    },
  },
  bu_matic: {
    golok: {
      nsig: m(12, 8, 19, [h(0, 7, 56, -92, 52, 46, 21, 10700, 150, 48, 24, 7)]),
      ssig: m(14, 7, 20, [h(0, 6, 48, -44, 42, 28, 22, 8800, 112, 35, 24, 7)], { selfVxByPhase: [-4000, 21000, 2000] }),
      dsig: m(13, 9, 22, [], { spawnsEntity: 'sandal' }),
    },
    bambu: {
      nsig: m(11, 9, 19, [h(0, 8, 24, -108, 70, 44, 20, 10700, 175, 80, 24, 7)]),
      ssig: m(15, 11, 23, [h(0, 10, 54, -40, 46, 26, 23, 8800, 110, 36, 24, 7)], { selfVxByPhase: [0, 16000, 3000] }),
      dsig: m(13, 8, 21, [h(0, 7, 0, -26, 90, 26, 21, 8700, 155, 46, 24, 7)]),
    },
  },
  kang_parkir: {
    golok: {
      nsig: m(12, 9, 21, [h(0, 8, 12, -108, 48, 50, 22, 10800, 175, 82, 24, 7)]),
      ssig: m(15, 7, 22, [h(0, 6, 72, -52, 56, 34, 25, 9000, 108, 30, 26, 8)]),
      dsig: m(16, 6, 23, [h(0, 5, 20, -28, 60, 34, 24, 8900, 165, 48, 26, 8)], { selfVxByPhase: [8000, 0, 0] }),
    },
    bambu: {
      nsig: m(13, 8, 22, [h(0, 7, 10, -104, 92, 44, 23, 10800, 180, 75, 25, 7)]),
      ssig: m(14, 10, 23, [h(0, 3, 84, -50, 60, 20, 9, 2000, 0, 50, 16, 5, 0), h(7, 9, 92, -50, 66, 20, 16, 9000, 106, 32, 25, 8, 1)], {
        selfVxByPhase: [0, 3500, 0],
      }),
      dsig: m(15, 8, 24, [], { spawnsEntity: 'cone' }),
    },
  },
};
export const ENTITIES: Record<EntityKind, EntityDef> = {
  sandal: { ttl: 90, arm: 0, vx: 9000, offsetX: 40000, hit: h(0, 0, 0, 0, 18, 10, 19, 8400, 120, 42, 22, 6) },
  cone: { ttl: 480, arm: 20, vx: 0, offsetX: 52000, hit: h(0, 0, 0, 0, 18, 22, 18, 10500, 150, 78, 24, 6) },
};

/** Lemparan senjata. */
export const THROW_HIT: HitboxDef = h(0, 0, 0, 0, 20, 10, 8, 5000, 30, 45, 14, 4);

export function getMove(fighter: FighterId, weapon: WeaponArchetype, id: MoveId): MoveFrameData {
  const mv = LIGHTS[weapon][id] ?? (weapon === 'unarmed' ? undefined : SIGNATURES[fighter][weapon][id]);
  if (!mv) throw new Error(`Jurus tidak ada: ${fighter} ${weapon} ${id}`);
  return mv;
}

/** Recovery setelah efek DEX. Ground Pound tidak terpengaruh. */
export function recoveryTicks(fighter: FighterId, id: MoveId, mv: MoveFrameData): number {
  if (id === 'ground_pound') return mv.recoveryTicks;
  return idiv(mv.recoveryTicks * (1000 - (FIGHTERS[fighter].dex - 5) * DEX_RECOVERY), 1000);
}
