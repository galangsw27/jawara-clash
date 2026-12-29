import { FLOOR_X, noDrop, type GameState, type SimEvent } from '@jawara/sim';

interface Step { touch: string; keys: string; enter?: (s: GameState) => void; keep?: (s: GameState) => void; done: (s: GameState, ev: SimEvent[]) => boolean }

const LIGHTS = ['nlight', 'slight', 'dlight', 'nair', 'sair', 'dair'];

function giveGolok(s: GameState): void {
  const me = s.fighters[0];
  if (me.weapon !== 'unarmed' || me.state === 'DEAD_WAIT' || s.drops.some((d) => d.mode !== 'none')) return;
  const x = Math.max(-FLOOR_X + 60000, Math.min(FLOOR_X - 60000, me.x + (me.x > 0 ? -110000 : 110000)));
  s.drops[0] = { ...noDrop(), mode: 'falling', x, y: -260000, vy: 8000, ttlTicks: 600 };
}

const STEPS: Step[] = [
  { touch: 'Lompat ke platform! Tekan Lompat, geser untuk mengarahkan.', keys: 'Lompat ke platform! A/D untuk gerak, Spasi untuk lompat.', done: (s) => s.fighters[0].onPlatform },
  {
    touch: 'Turun, dekati lawan, lalu tekan Pukul.', keys: 'Turun dengan S, dekati lawan, lalu pukul dengan J.',
    done: (_, ev) => ev.some((e) => e.type === 'hit' && e.attacker === 0 && LIGHTS.includes(e.source)),
  },
  {
    touch: 'Golok jatuh di dekatmu. Tekan Ambil, lalu coba Jurus!', keys: 'Golok jatuh di dekatmu. Ambil dengan H, lalu coba jurus dengan K!',
    keep: giveGolok,
    done: (s, ev) => s.fighters[0].weapon === 'golok' && ev.some((e) => e.type === 'move' && e.fighter === 0 && e.move.endsWith('sig')),
  },
  {
    touch: 'Makin besar persennya, makin jauh terlempar. Lempar dia keluar arena!', keys: 'Makin besar persennya, makin jauh terlempar. Lempar dia keluar arena!',
    enter: (s) => { s.fighters[1].damageFixed = Math.max(1400, s.fighters[1].damageFixed); },
    done: (_, ev) => ev.some((e) => e.type === 'ko' && e.target === 1),
  },
];

/** Tutorial di dalam match bot pertama. Hanya jalan offline, jadi boleh mengatur state langsung. */
export class Tutorial {
  private i = 0;
  get text(): Step { return STEPS[this.i]; }
  /** Bot diam sampai langkah terakhir. */
  get botIdle(): boolean { return this.i < STEPS.length - 1; }

  /** Mengembalikan 'next' kalau pindah langkah, 'done' kalau tutorial selesai. */
  tick(s: GameState, ev: SimEvent[]): 'same' | 'next' | 'done' {
    if (s.phase !== 'FIGHT') return 'same';
    s.timerTicks = 18000;
    if (this.botIdle) for (const f of s.fighters) f.stocks = 2;
    const step = STEPS[this.i];
    step.keep?.(s);
    if (!step.done(s, ev)) return 'same';
    if (++this.i >= STEPS.length) return 'done';
    STEPS[this.i].enter?.(s);
    return 'next';
  }
}
