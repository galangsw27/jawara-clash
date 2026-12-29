import * as C from './constants.ts';
import { SPAWN_X, SPAWN_Y } from './arena.ts';
import { seedRng } from './rng.ts';
import type { FighterId, FighterState, GameState, SignatureEntityState, WeaponDropState } from './types.ts';

export const noEntity = (): SignatureEntityState => ({
  kind: 'none', x: 0, y: 0, vx: 0, vy: 0, ttlTicks: 0, armTicks: 0, facing: 1, serial: 0,
});
export const noDrop = (): WeaponDropState => ({
  mode: 'none', archetype: 'golok', x: 0, y: 0, vx: 0, vy: 0, owner: -1, facing: 1, serial: 0, ttlTicks: 0,
});

export function createFighter(id: FighterId, x: number): FighterState {
  return {
    id, x, y: SPAWN_Y, vx: 0, vy: 0, facing: x > 0 ? -1 : 1,
    state: 'FALL', stateTick: 0, moveId: null, moveTick: 0, attackSerial: 0, hitGroupMask: 0, poundLanded: 0,
    damageFixed: 0, stocks: C.START_STOCKS, weapon: 'unarmed',
    grounded: false, onPlatform: false, jumpsLeft: C.AIR_JUMPS, recoveryAvailable: true, airDodgeAvailable: true,
    dashDir: 0, wallSide: 0, wallTouches: 0, dodgeCooldownTicks: 0, hitstunTicks: 0, comboCount: 0, lastHitSerial: -1,
    platformDropTicks: 0, prevInput: 0, bufferedAction: 0, bufferedDir: 0, bufferTicks: 0, invulnTicks: 0,
    entity: noEntity(),
  };
}

export interface MatchConfig { p1: FighterId; p2: FighterId; seed: number; bambuEnabled?: boolean }

export function createMatch(cfg: MatchConfig): GameState {
  return {
    tick: 0, rngState: seedRng(cfg.seed), timerTicks: C.MATCH_TICKS, hitstopTicks: 0,
    phase: 'WARMUP', phaseTick: 0, fightTick: 0, winner: -1, bambuEnabled: cfg.bambuEnabled ?? false,
    fighters: [createFighter(cfg.p1, -SPAWN_X), createFighter(cfg.p2, SPAWN_X)],
    drops: [noDrop(), noDrop()],
  };
}
