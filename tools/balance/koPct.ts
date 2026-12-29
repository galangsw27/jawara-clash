import {
  advance, applyHit, createMatch, FLOOR_X, INPUT, isFree, type GameState, type HitboxDef,
} from '@jawara/sim';

export interface KoOptions { x?: number; y?: number; str?: number; def?: number; sudden?: boolean }

/** Lempar target dengan satu pukulan; target berusaha pulang dengan lompatan dan Recovery. */
export function launchKills(hit: HitboxDef, damage: number, { x = 0, y = 0, str = 5, def = 5, sudden = false }: KoOptions = {}): boolean {
  const s: GameState = createMatch({ p1: 'si_pitung', p2: 'si_pitung', seed: 1 });
  s.phase = sudden ? 'SUDDEN_DEATH' : 'FIGHT';
  s.fightTick = 1_000_001; // Tanpa senjata jatuh selama uji
  const [a, v] = s.fighters;
  Object.assign(a, { state: 'DEAD_WAIT', stateTick: -1_000_000, x: 0, y: 0 });
  Object.assign(v, { x, y, vy: 0, grounded: y === 0, state: 'IDLE', damageFixed: damage * 10 });
  applyHit(s, { attacker: 0, hit, facing: 1, serial: 1, source: 'nlight', x: 0, y: 0 }, undefined, str, def);
  for (let i = 0; i < 500; i++) {
    let input = 0;
    if (isFree(v)) {
      input = v.x > 200000 ? INPUT.LEFT : v.x < -200000 ? INPUT.RIGHT : 0;
      if (v.y > -60000 && Math.abs(v.x) > FLOOR_X - 20000 && v.vy > 0 && i % 2) {
        if (v.jumpsLeft > 0) input |= INPUT.JUMP;
        else if (v.recoveryAvailable) input |= INPUT.SIG;
      }
    }
    advance(s, 0, input);
    if (v.state === 'DEAD_WAIT') return true;
    if (v.grounded && isFree(v) && i > 5) return false;
  }
  return false;
}

/** Damage terkecil (persen) yang menghasilkan KO, atau null. */
export function koPercent(hit: HitboxDef, o?: KoOptions): number | null {
  for (let d = 0; d <= 700; d++) if (launchKills(hit, d, o) && launchKills(hit, Math.min(700, d + 10), o)) return d;
  return null;
}
