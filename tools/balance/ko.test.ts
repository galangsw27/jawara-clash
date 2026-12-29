import { expect, it } from 'vitest';
import { getMove, type FighterId, type MoveId, type WeaponArchetype } from '@jawara/sim';
import { koPercent } from './koPct.ts';

// Tabel "Hasil Kalibrasi KO", GDD bab 5. Toleransi roadmap: 2 poin.
it.each<[FighterId, WeaponArchetype, MoveId, number, number, number, number]>([
  ['si_pitung', 'golok', 'sair', 136, 79, 60, 97],
  ['gatotkaca', 'golok', 'ssig', 150, 58, 41, 74],
  ['gatotkaca', 'golok', 'nsig', 149, 149, 123, 173],
  ['si_pitung', 'unarmed', 'sair', 186, 115, 90, 139],
])('%s %s %s', (f, w, m, center, edge, heavy, tank) => {
  const hit = getMove(f, w, m).hitboxes[0];
  const got = [koPercent(hit), koPercent(hit, { x: 300000 }), koPercent(hit, { x: 300000, str: 8, def: 4 }), koPercent(hit, { x: 300000, def: 8 })];
  [center, edge, heavy, tank].forEach((want, i) => expect(Math.abs(got[i]! - want), `kolom ${i}: ${got[i]} vs ${want}`).toBeLessThanOrEqual(2));
});
