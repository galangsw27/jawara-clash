import { BOT_LEVELS, type BotLevel } from '@jawara/bot';
import { FIGHTER_IDS, type FighterId } from '@jawara/sim';

export interface Save { fighter: FighterId; level: BotLevel; losses: number; tutorialDone: boolean; muted: boolean }
const KEY = 'jawara-clash';
const START: Save = { fighter: 'si_pitung', level: 'santai', losses: 0, tutorialDone: false, muted: false };

function read(): Save {
  try {
    const s = { ...START, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>) };
    if (!FIGHTER_IDS.includes(s.fighter)) s.fighter = START.fighter;
    if (!BOT_LEVELS.includes(s.level)) s.level = START.level;
    return s;
  } catch {
    return { ...START };
  }
}
export const save = read();
export function store(patch: Partial<Save>): void {
  Object.assign(save, patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch { /* Mode privat: progres hanya bertahan selama halaman terbuka */ }
}

/** Tingkat bot naik setelah menang, turun setelah kalah dua kali beruntun. */
export function afterMatch(won: boolean, played: BotLevel): Partial<Save> {
  const i = BOT_LEVELS.indexOf(played);
  if (won) return { level: BOT_LEVELS[Math.min(BOT_LEVELS.length - 1, i + 1)], losses: 0 };
  if (save.losses + 1 >= 2) return { level: BOT_LEVELS[Math.max(0, i - 1)], losses: 0 };
  return { level: played, losses: save.losses + 1 };
}
