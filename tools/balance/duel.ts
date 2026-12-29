import { Bot, type BotLevel } from '@jawara/bot';
import { advance, createMatch, FIGHTER_IDS, type FighterId, type SimEvent } from '@jawara/sim';

const levels = (process.argv[2] ?? 'jago,jago').split(',') as BotLevel[];
const runs = Number(process.argv[3] ?? 20);
const bambu = process.argv[4] === 'bambu';
const q = (a: number[], p: number): string => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))].toFixed(1);

const minutes: number[] = [];
const kos: number[] = [];
const causes: Record<string, number> = {};
const wins = [0, 0, 0];
let sudden = 0;
let selfKo = 0;
const table: Record<string, Record<string, number>> = {};

for (const a of FIGHTER_IDS) for (const b of FIGHTER_IDS) {
  let w = 0;
  for (let k = 1; k <= runs; k++) {
    const s = createMatch({ p1: a as FighterId, p2: b as FighterId, seed: k * 7919, bambuEnabled: bambu });
    const bots = [new Bot(0, levels[0], k * 31 + 7), new Bot(1, levels[1] ?? levels[0], k * 101 + 3)];
    const last = ['', ''];
    const dmg = [0, 0];
    while (s.phase !== 'MATCH_OVER') {
      const ev: SimEvent[] = [];
      dmg[0] = s.fighters[0].damageFixed;
      dmg[1] = s.fighters[1].damageFixed;
      advance(s, bots[0].next(s), bots[1].next(s), ev);
      for (const e of ev) {
        if (e.type === 'hit') last[e.target] = e.source;
        if (e.type === 'sudden_death') sudden++;
        if (e.type === 'ko') {
          kos.push(dmg[e.target] / 10);
          if (e.launched) causes[last[e.target]] = (causes[last[e.target]] ?? 0) + 1;
          else selfKo++;
        }
      }
    }
    minutes.push(s.tick / 3600);
    wins[s.winner]++;
    if (s.winner === 0) w++;
  }
  (table[a] ??= {})[b] = Math.round((100 * w) / runs);
}
console.log(`${levels.join(' vs ')}: ${minutes.length} duel, menit p10/50/90 ${q(minutes, .1)}/${q(minutes, .5)}/${q(minutes, .9)}, damage KO ${q(kos, .1)}/${q(kos, .5)}/${q(kos, .9)}`);
console.log(`menang P1/P2/seri ${wins.join('/')}, sudden death ${sudden}, jatuh sendiri/gagal pulang ${selfKo}/${kos.length}`);
console.log(causes);
console.table(table);
