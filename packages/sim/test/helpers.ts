import { advance, createMatch, type FighterId, type FighterState, type GameState, type SimEvent } from '../src/index.ts';

/** Match yang sudah di fase FIGHT, kedua petarung berdiri di lantai, tanpa senjata jatuh. */
export function fight(p1: FighterId = 'si_pitung', p2: FighterId = 'si_pitung', seed = 1): GameState {
  const s = createMatch({ p1, p2, seed });
  while (s.phase === 'WARMUP') advance(s, 0, 0);
  s.fightTick = 1_000_001;
  return s;
}
export function run(s: GameState, ticks: number, i1: number | ((t: number) => number) = 0, i2: number | ((t: number) => number) = 0): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let t = 0; t < ticks; t++) advance(s, typeof i1 === 'number' ? i1 : i1(t), typeof i2 === 'number' ? i2 : i2(t), ev);
  return ev;
}
export const place = (f: FighterState, x: number, y = 0): void => {
  Object.assign(f, { x, y, vx: 0, vy: 0, grounded: y === 0 || y === -150000, onPlatform: y === -150000 });
};
