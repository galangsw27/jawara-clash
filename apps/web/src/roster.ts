import type { FighterId } from '@jawara/sim';

export interface RosterEntry { name: string; title: string; blurb: string; color: number; css: string; slash: string }
export const ROSTER: Record<FighterId, RosterEntry> = {
  gatotkaca: { name: 'Gatotkaca', title: 'Otot Kawat', blurb: 'Pukulannya paling keras, larinya paling pelan.', color: 0xff9a2e, css: '#ff9a2e', slash: 'slash_fire' },
  si_pitung: { name: 'Si Pitung', title: 'Jawara Rawa Belong', blurb: 'Serba bisa. Cocok buat pertama kali main.', color: 0x7fd8ff, css: '#e8483f', slash: 'slash_blue' },
  bu_matic: { name: 'Bu Matic', title: 'Ratu Sein Kiri', blurb: 'Paling ngebut, tapi gampang terlempar.', color: 0xff7fc0, css: '#23a7a0', slash: 'slash_blue' },
  kang_parkir: { name: 'Kang Parkir', title: 'Muncullah Tuan', blurb: 'Susah dilempar, pukulannya mendorong jauh.', color: 0xb6ff3a, css: '#8fbf1f', slash: 'slash_green' },
};
