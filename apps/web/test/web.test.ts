import { createMatch, INPUT, type GameState, type SimEvent } from '@jawara/sim';
import { beforeEach, describe, expect, it } from 'vitest';
import { Pad, stickBits } from '../src/input.ts';
import { afterMatch, save } from '../src/save.ts';
import { Tutorial } from '../src/tutorial.ts';

const { LEFT, RIGHT, UP, DOWN, LIGHT } = INPUT;

describe('joystick', () => {
  it.each([
    [0.1, 0.05, 0], [1, 0, RIGHT], [-0.4, 0, LEFT], [0, 1, DOWN], [0, -1, UP],
    [0.3, 0.95, DOWN], [0.7, 0.71, DOWN | RIGHT], [0.6, 0.5, RIGHT],
  ])('(%f, %f) jadi bit %i', (x, y, bits) => expect(stickBits(x, y)).toBe(bits));

  it('ketukan yang lebih pendek dari satu tick tetap terbaca sekali', () => {
    const p = new Pad();
    p.press('b', LIGHT);
    p.release('b');
    expect(p.read()).toBe(LIGHT);
    expect(p.read()).toBe(0);
  });
});

describe('tingkat bot', () => {
  beforeEach(() => { save.losses = 0; });
  it('naik setelah menang dan mentok di Jawara', () => {
    expect(afterMatch(true, 'santai').level).toBe('jago');
    expect(afterMatch(true, 'jawara').level).toBe('jawara');
  });
  it('turun setelah kalah dua kali beruntun', () => {
    const once = afterMatch(false, 'jago');
    expect(once).toEqual({ level: 'jago', losses: 1 });
    Object.assign(save, once);
    expect(afterMatch(false, 'jago')).toEqual({ level: 'santai', losses: 0 });
  });
});

it('tutorial berjalan dari lompat sampai KO', () => {
  const s: GameState = createMatch({ p1: 'si_pitung', p2: 'bu_matic', seed: 1 });
  const t = new Tutorial();
  const me = s.fighters[0];
  expect(t.tick(s, [])).toBe('same'); // masih hitung mundur
  s.phase = 'FIGHT';
  me.onPlatform = true;
  expect(t.tick(s, [])).toBe('next');
  const hit = { type: 'hit', attacker: 0, target: 1, source: 'nlight' } as unknown as SimEvent;
  expect(t.tick(s, [hit])).toBe('next');
  t.tick(s, []);
  expect(s.drops[0].mode).toBe('falling');
  me.weapon = 'golok';
  expect(t.botIdle).toBe(true);
  expect(t.tick(s, [{ type: 'move', fighter: 0, move: 'nsig' } as SimEvent])).toBe('next');
  expect(t.botIdle).toBe(false);
  expect(s.fighters[1].damageFixed).toBe(1400);
  expect(t.tick(s, [{ type: 'ko', target: 1 } as SimEvent])).toBe('done');
});
