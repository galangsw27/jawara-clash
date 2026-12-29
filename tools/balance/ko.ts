import { ENTITIES, LIGHTS, SIGNATURES, THROW_HIT, type HitboxDef } from '@jawara/sim';
import { koPercent, launchKills } from './koPct.ts';

const rows: Record<string, unknown>[] = [];
const add = (name: string, hits: readonly HitboxDef[]): void =>
  hits.forEach((h, i) => {
    if (h.forceScale === 0) return; // pengunci
    rows.push({
      jurus: name + (hits.length > 1 ? `#${i + 1}` : ''),
      tengah: koPercent(h), tepi: koPercent(h, { x: 300000 }),
      'tepi 8v4': koPercent(h, { x: 300000, str: 8, def: 4 }), 'tepi 5v8': koPercent(h, { x: 300000, def: 8 }),
      'SD tengah': launchKills(h, 300, { sudden: true }),
    });
  });
for (const [w, moves] of Object.entries(LIGHTS)) for (const [k, m] of Object.entries(moves)) add(`${w} ${k}`, m.hitboxes);
for (const [f, ws] of Object.entries(SIGNATURES))
  for (const [w, moves] of Object.entries(ws)) for (const [k, m] of Object.entries(moves)) add(`${f} ${w} ${k}`, m.hitboxes);
for (const [k, e] of Object.entries(ENTITIES)) add(k, [e.hit]);
add('lempar senjata', [THROW_HIT]);
console.table(rows);
