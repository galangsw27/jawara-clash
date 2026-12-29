import type { FighterId, FighterStats } from './types.ts';

export const FIGHTERS: Record<FighterId, FighterStats> = {
  gatotkaca: { str: 8, dex: 4, def: 6, spd: 4 },
  si_pitung: { str: 5, dex: 7, def: 5, spd: 5 },
  bu_matic: { str: 4, dex: 6, def: 4, spd: 8 },
  kang_parkir: { str: 6, dex: 3, def: 8, spd: 5 },
};
