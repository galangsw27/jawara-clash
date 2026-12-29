import {
  ACTION_STATES, FIGHTER_IDS, MOVE_IDS, PHASES, WEAPONS,
  type FighterState, type GameState, type SignatureEntityState, type WeaponDropState,
} from './types.ts';

export const cloneState = (s: GameState): GameState => ({
  ...s,
  fighters: [
    { ...s.fighters[0], entity: { ...s.fighters[0].entity } },
    { ...s.fighters[1], entity: { ...s.fighters[1].entity } },
  ],
  drops: [{ ...s.drops[0] }, { ...s.drops[1] }],
});

const KINDS = ['none', 'sandal', 'cone'] as const;
const MODES = ['none', 'falling', 'ground', 'thrown'] as const;

// Satu codec per field, supaya urutan tulis dan baca tidak mungkin berbeda.
type Codec = { enc: (v: never) => number; dec: (n: number) => unknown };
const int: Codec = { enc: (v: number) => v, dec: (n) => n } as Codec;
const bool: Codec = { enc: (v: boolean) => (v ? 1 : 0), dec: (n) => n === 1 } as Codec;
const oneOf = (list: readonly unknown[]): Codec =>
  ({ enc: (v: unknown) => list.indexOf(v), dec: (n: number) => list[n] ?? null }) as Codec;
type Schema<T> = { [K in keyof T]-?: Codec };

const ENTITY: Schema<SignatureEntityState> = {
  kind: oneOf(KINDS), x: int, y: int, vx: int, vy: int, ttlTicks: int, armTicks: int, facing: int, serial: int,
};
const FIGHTER: Schema<Omit<FighterState, 'entity'>> = {
  id: oneOf(FIGHTER_IDS), x: int, y: int, vx: int, vy: int, facing: int,
  state: oneOf(ACTION_STATES), stateTick: int, moveId: oneOf(MOVE_IDS), moveTick: int, attackSerial: int,
  hitGroupMask: int, poundLanded: int, damageFixed: int, stocks: int, weapon: oneOf(WEAPONS),
  grounded: bool, onPlatform: bool, jumpsLeft: int, recoveryAvailable: bool, airDodgeAvailable: bool,
  dashDir: int, wallSide: int, wallTouches: int, dodgeCooldownTicks: int, hitstunTicks: int, comboCount: int,
  lastHitSerial: int, platformDropTicks: int, prevInput: int, bufferedAction: int, bufferedDir: int,
  bufferTicks: int, invulnTicks: int,
};
const DROP: Schema<WeaponDropState> = {
  mode: oneOf(MODES), archetype: oneOf(WEAPONS), x: int, y: int, vx: int, vy: int, owner: int, facing: int, serial: int, ttlTicks: int,
};
const ROOT: Schema<Omit<GameState, 'fighters' | 'drops'>> = {
  tick: int, rngState: int, timerTicks: int, hitstopTicks: int, phase: oneOf(PHASES), phaseTick: int,
  fightTick: int, winner: int, bambuEnabled: bool,
};

const entries = (schema: object): [string, Codec][] => Object.entries(schema) as [string, Codec][];
const E = entries(ENTITY);
const F = entries(FIGHTER);
const D = entries(DROP);
const R = entries(ROOT);
export const SNAPSHOT_LENGTH = R.length + 2 * (F.length + E.length) + 2 * D.length;

/** Ukuran selalu sama, tidak tergantung isi state. */
export function serialize(s: GameState, out = new Int32Array(SNAPSHOT_LENGTH)): Int32Array {
  let i = 0;
  const put = (schema: [string, Codec][], o: object): void => {
    for (const [k, c] of schema) out[i++] = c.enc((o as Record<string, never>)[k]);
  };
  put(R, s);
  for (const f of s.fighters) {
    put(F, f);
    put(E, f.entity);
  }
  for (const d of s.drops) put(D, d);
  return out;
}

export function deserialize(a: Int32Array): GameState {
  let i = 0;
  const get = (schema: [string, Codec][]): Record<string, unknown> => {
    const o: Record<string, unknown> = {};
    for (const [k, c] of schema) o[k] = c.dec(a[i++]);
    return o;
  };
  const s = get(R);
  s.rngState = (s.rngState as number) >>> 0;
  const fighter = (): object => {
    const f = get(F);
    f.entity = get(E);
    return f;
  };
  s.fighters = [fighter(), fighter()];
  s.drops = [get(D), get(D)];
  return s as unknown as GameState;
}

/** FNV-1a 32-bit atas seluruh state. */
export function hashState(s: GameState): number {
  const a = serialize(s);
  let h = 0x811c9dc5;
  for (let i = 0; i < a.length; i++) {
    const v = a[i];
    for (let b = 0; b < 32; b += 8) h = Math.imul(h ^ ((v >>> b) & 255), 0x01000193);
  }
  return h >>> 0;
}
