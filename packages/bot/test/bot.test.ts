import { expect, it } from 'vitest';
import { advance, createMatch, hashState } from '@jawara/sim';
import { Bot, BOT_LEVELS, type BotLevel } from '../src/index.ts';

function duel(a: BotLevel, b: BotLevel, seed: number) {
  const s = createMatch({ p1: 'si_pitung', p2: 'gatotkaca', seed });
  const bots = [new Bot(0, a, seed * 31), new Bot(1, b, seed * 77)];
  while (s.phase !== 'MATCH_OVER') advance(s, bots[0].next(s), bots[1].next(s));
  return s;
}
it('bot tidak mengubah state', () => {
  const s = createMatch({ p1: 'si_pitung', p2: 'gatotkaca', seed: 2 });
  const bot = new Bot(1, 'jawara', 9);
  for (let i = 0; i < 1500; i++) {
    const before = hashState(s);
    const input = bot.next(s);
    expect(hashState(s)).toBe(before);
    advance(s, 0, input);
  }
});
it('semua tingkat menyelesaikan duel', () => {
  for (const l of BOT_LEVELS) expect(duel(l, l, 3).winner).not.toBe(-1);
});
it('Jago mengalahkan Santai di sebagian besar duel', () => {
  let wins = 0;
  for (let k = 1; k <= 12; k++) if (duel('jago', 'santai', k).winner === 0) wins++;
  expect(wins).toBeGreaterThanOrEqual(8);
});
