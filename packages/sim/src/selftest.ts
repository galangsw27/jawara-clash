import { hashState } from './snapshot.ts';
import { createMatch } from './state.ts';
import { advance } from './step.ts';
import type { GameState } from './types.ts';

/** Input acak yang ditahan beberapa tick, supaya geraknya mirip pemain. */
export function randomInputs(n: number, seed = 99, mask = 1023): [number, number][] {
  let r = seed;
  const next = (): number => {
    r ^= r << 13;
    r ^= r >>> 17;
    r ^= r << 5;
    return (r >>> 0) & mask;
  };
  const out: [number, number][] = [];
  let a = 0;
  let b = 0;
  for (let i = 0; i < n; i++) {
    if (i % 7 === 0) a = next();
    if (i % 5 === 0) b = next();
    out.push([a, b]);
  }
  return out;
}

/** Uji determinisme lintas browser: hash ini harus sama di Node, Chrome, dan Safari. */
export function selfTestHash(ticks = 10_000, each?: (s: GameState, i: number) => GameState): number {
  let s = createMatch({ p1: 'bu_matic', p2: 'kang_parkir', seed: 5, bambuEnabled: true });
  s.fighters[0].stocks = s.fighters[1].stocks = 99;
  randomInputs(ticks).forEach(([a, b], i) => {
    if (each) s = each(s, i);
    advance(s, a, b);
  });
  return hashState(s);
}
/** Diperbarui bersama tes setiap kali aturan simulasi sengaja diubah. */
export const SELF_TEST_HASH = 491560391;
