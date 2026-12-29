import { describe, expect, it } from 'vitest';
import {
  advance, BLAST_SUDDEN, cloneState, createMatch, deserialize, FIGHTER_IDS, FIGHTERS, hashState, INPUT, MOVE_IDS,
  randomInputs, SELF_TEST_HASH, selfTestHash, serialize, SIGNATURES, SNAPSHOT_LENGTH, stepMatch, type GameState,
} from '../src/index.ts';
import { fight, place, run } from './helpers.ts';

const { LEFT, RIGHT, UP, DOWN, JUMP, LIGHT, SIG, DODGE, PICKUP } = INPUT;
const ints = (o: unknown, path = ''): void => {
  if (typeof o === 'number') expect(Number.isInteger(o) && !Object.is(o, -0), `${path} = ${o}`).toBe(true);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) ints(v, `${path}.${k}`);
};

describe('determinisme', () => {
  const inputs = randomInputs(10_000);

  it('10.000 tick input acak menghasilkan hash acuan', () => {
    expect(selfTestHash()).toBe(SELF_TEST_HASH);
  });
  it('simpan-muat snapshot tiap 37 tick tidak mengubah hasil', () => {
    expect(selfTestHash(10_000, (s, i) => (i % 37 ? s : deserialize(serialize(s))))).toBe(SELF_TEST_HASH);
  });
  it('rollback 8 tick dengan input salah lalu dikoreksi memberi hasil yang sama', () => {
    let s = createMatch({ p1: 'bu_matic', p2: 'gatotkaca', seed: 8 });
    const ref = cloneState(s);
    for (let i = 0; i < 4000; i += 8) {
      const saved = serialize(s);
      for (let k = 0; k < 8; k++) advance(s, 0, 511);
      s = deserialize(saved);
      for (let k = 0; k < 8; k++) advance(s, ...inputs[i + k]);
    }
    for (let i = 0; i < 4000; i++) advance(ref, ...inputs[i]);
    expect(hashState(s)).toBe(hashState(ref));
  });
  it('semua angka state tetap integer dan ukuran snapshot konstan', () => {
    const s = createMatch({ p1: 'bu_matic', p2: 'kang_parkir', seed: 3, bambuEnabled: true });
    s.fighters[0].stocks = s.fighters[1].stocks = 99;
    for (const [i, [a, b]] of inputs.entries()) {
      advance(s, a, b);
      if (i % 50 === 0) ints(s);
    }
    expect(serialize(s)).toHaveLength(SNAPSHOT_LENGTH);
    expect(deserialize(serialize(s))).toEqual(s);
  });
  it('stepMatch tidak mengubah state lama', () => {
    const s = fight();
    const before = hashState(s);
    stepMatch(s, RIGHT | JUMP, LIGHT);
    expect(hashState(s)).toBe(before);
  });
});

describe('data', () => {
  it('total stat tiap karakter 22 dan semua signature senjata ada', () => {
    for (const id of FIGHTER_IDS) {
      const f = FIGHTERS[id];
      expect(f.str + f.dex + f.def + f.spd).toBe(22);
      for (const w of ['golok', 'bambu'] as const) expect(Object.keys(SIGNATURES[id][w])).toEqual(['nsig', 'ssig', 'dsig']);
    }
  });
  it('semua jurus semua senjata bisa dijalankan sampai selesai', () => {
    for (const id of FIGHTER_IDS) for (const w of ['unarmed', 'golok', 'bambu'] as const) for (const mv of MOVE_IDS) {
      const s = fight(id);
      const [f, foe] = s.fighters;
      place(foe, 370000);
      const ground = ['nlight', 'slight', 'dlight', 'nsig', 'ssig', 'dsig'].includes(mv);
      place(f, -200000, ground ? 0 : -300000);
      f.weapon = w;
      const dir = mv[0] === 's' ? RIGHT : ['dlight', 'dair', 'dsig', 'ground_pound'].includes(mv) ? DOWN : 0;
      const btn = mv.endsWith('sig') || mv === 'recovery' || mv === 'ground_pound' ? SIG : LIGHT;
      const ev = run(s, 1, dir | btn);
      expect(ev, `${id} ${w} ${mv}`).toContainEqual({ type: 'move', fighter: 0, move: mv });
      run(s, 140);
      expect(f.state).toBe('IDLE');
    }
  });
});

describe('gerak', () => {
  it('lompat setinggi sekitar 180 unit dan sampai ke platform sayap', () => {
    const s = fight();
    let top = 0;
    run(s, 60, (t) => { top = Math.min(top, s.fighters[0].y); return t === 0 ? JUMP : 0; });
    expect(top).toBeLessThan(-175000);
    expect(top).toBeGreaterThan(-190000);
    expect(s.fighters[0]).toMatchObject({ y: -150000, onPlatform: true, grounded: true });
  });
  it('ketuk DOWN di platform menembus ke bawah setelah 4 tick, tapi DOWN+Light jadi DLight', () => {
    const s = fight();
    place(s.fighters[0], -200000, -150000);
    run(s, 3, (t) => (t === 0 ? DOWN : 0));
    expect(s.fighters[0].onPlatform).toBe(true);
    run(s, 40);
    expect(s.fighters[0]).toMatchObject({ y: 0, onPlatform: false });
    place(s.fighters[0], -200000, -150000);
    const ev = run(s, 30, (t) => (t === 0 ? DOWN : t === 2 ? DOWN | LIGHT : 0));
    expect(ev).toContainEqual({ type: 'move', fighter: 0, move: 'dlight' });
    expect(s.fighters[0].onPlatform).toBe(true);
  });
  it('input buffer: lompat yang ditekan 6 tick sebelum mendarat tetap keluar', () => {
    const s = fight();
    const f = s.fighters[0];
    f.jumpsLeft = 0;
    place(f, 0, -60000);
    f.jumpsLeft = 0;
    let landed = -1;
    const probe = cloneState(s);
    for (let t = 0; landed < 0; t++) { advance(probe, 0, 0); if (probe.fighters[0].grounded) landed = t; }
    const ev = run(s, landed + 8, (t) => (t === landed - 5 ? JUMP : 0));
    expect(ev.some((e) => e.type === 'jump')).toBe(true);
  });
  it('signature tidak bisa membuat pemakainya jatuh dari tepi, SLight bisa', () => {
    const s = fight();
    const f = s.fighters[0];
    f.weapon = 'golok';
    place(f, 370000); f.facing = 1;
    run(s, 60, (t) => (t === 0 ? RIGHT | SIG : 0));
    expect(f).toMatchObject({ x: 380000, grounded: true });
    run(s, 20, (t) => (t === 0 ? RIGHT | LIGHT : 0));
    expect(f.grounded).toBe(false);
  });
  it('wall-slide menahan laju jatuh dan wall-jump menjauhi dinding', () => {
    const s = fight();
    const f = s.fighters[0];
    place(f, 410000, 80000);
    run(s, 10, LEFT);
    expect(f).toMatchObject({ state: 'WALL_SLIDE', wallSide: -1, x: 402000, vy: 3333 });
    run(s, 1, LEFT | JUMP);
    expect(f.vx).toBeGreaterThan(8000);
    expect(f.vy).toBeLessThan(-15000);
  });
  it('sentuhan dinding ke-13 tidak lagi mencengkeram', () => {
    const s = fight();
    const f = s.fighters[0];
    place(f, 402000, 100000);
    f.wallTouches = 12;
    run(s, 5, LEFT);
    expect(f.wallSide).toBe(0);
  });
  it('jatuh pelan dari tepi tidak meloncat ke samping', () => {
    const s = fight();
    const f = s.fighters[0];
    place(f, 379000);
    let px = f.x;
    for (let t = 0; t < 30; t++) { advance(s, RIGHT, 0); expect(Math.abs(f.x - px)).toBeLessThan(9000); px = f.x; }
  });
  it('LEFT+RIGHT bersamaan dianggap netral', () => {
    const s = fight();
    const x = s.fighters[0].x;
    run(s, 20, LEFT | RIGHT);
    expect(s.fighters[0].x).toBe(x);
  });
});

describe('pertarungan', () => {
  const duel = (): GameState => {
    const s = fight();
    place(s.fighters[0], 0); place(s.fighters[1], 55000);
    s.fighters[0].facing = 1; s.fighters[1].facing = -1;
    return s;
  };
  it('pukulan mengenai, memberi damage, hitstop, dan hitstun', () => {
    const s = duel();
    s.fighters[0].weapon = 'golok';
    run(s, 7, (t) => (t === 0 ? RIGHT | LIGHT : 0));
    expect(s.fighters[1].damageFixed).toBe(80);
    expect(s.fighters[1].state).toBe('HITSTUN');
    expect(s.hitstopTicks).toBe(4);
  });
  it('NLight Golok mengenai 3 kali dan dihitung satu combo', () => {
    const s = duel();
    s.fighters[0].weapon = 'golok';
    const ev = run(s, 40, (t) => (t === 0 ? LIGHT : 0));
    expect(ev.filter((e) => e.type === 'hit')).toHaveLength(3);
    expect(s.fighters[1].damageFixed).toBe(110);
  });
  it('dua petarung bisa saling mengenai di tick yang sama', () => {
    const s = duel();
    const ev = run(s, 10, (t) => (t === 0 ? LIGHT : 0), (t) => (t === 0 ? LIGHT : 0));
    expect(ev.filter((e) => e.type === 'hit').slice(0, 2)).toHaveLength(2);
    expect(s.fighters[0].damageFixed).toBe(s.fighters[1].damageFixed);
  });
  it('spot dodge menghindari pukulan', () => {
    const s = duel();
    run(s, 16, (t) => (t === 0 ? LIGHT : 0), (t) => (t === 1 ? DODGE : 0));
    expect(s.fighters[1].damageFixed).toBe(0);
  });
  it('kebal respawn hilang begitu menyerang', () => {
    const s = duel();
    s.fighters[0].invulnTicks = 100;
    run(s, 1, LIGHT);
    expect(s.fighters[0].invulnTicks).toBe(0);
  });
  it('ground pound yang terpotong pukulan tetap normal dipakai lagi', () => {
    const s = duel();
    const f = s.fighters[0];
    place(f, 0, -200000);
    run(s, 40, (t) => (t === 0 ? DOWN | SIG : 0));
    f.state = 'IDLE'; f.moveId = null; f.poundLanded = 1;
    place(f, 0, -200000);
    run(s, 14, (t) => (t === 0 ? DOWN | SIG : 0));
    expect(f.vy).toBe(20000);
  });
  it('sandal: hanya satu entitas per petarung, hilang setelah kena', () => {
    const s = fight('bu_matic');
    const [a, b] = s.fighters;
    a.weapon = 'golok';
    place(a, -300000); place(b, 0); a.facing = 1;
    const ev = run(s, 80, (t) => (t === 0 ? DOWN | SIG : 0));
    expect(ev.filter((e) => e.type === 'hit')).toMatchObject([{ source: 'sandal', damage: 19 }]);
    expect(a.entity.kind).toBe('none');
  });
  it('cone baru aktif setelah 20 tick', () => {
    const s = fight('kang_parkir');
    const [a, b] = s.fighters;
    a.weapon = 'bambu';
    place(a, 0); place(b, 300000); a.facing = 1;
    run(s, 17, (t) => (t === 0 ? DOWN | SIG : 0));
    place(b, 52000);
    run(s, 15);
    expect(b.damageFixed).toBe(0);
    run(s, 10);
    expect(b.damageFixed).toBe(180);
  });
});

describe('senjata', () => {
  it('jatuh pertama di tick FIGHT 180, tepat di tengah, dan hanya Golok kalau Bambu mati', () => {
    const s = createMatch({ p1: 'si_pitung', p2: 'si_pitung', seed: 4 });
    run(s, 180 + 180);
    expect(s.drops[0].mode).toBe('none');
    run(s, 1);
    expect(s.drops[0]).toMatchObject({ mode: 'falling', x: 0, archetype: 'golok' });
  });
  it('maksimal 2 senjata, dan hilang setelah 600 tick', () => {
    const s = createMatch({ p1: 'si_pitung', p2: 'si_pitung', seed: 4 });
    run(s, 361 + 599);
    expect(s.drops[0].mode).toBe('none');
  });
  const withDrop = (x1: number, x2: number, seed = 1): GameState => {
    const s = fight('si_pitung', 'si_pitung', seed);
    place(s.fighters[0], x1); place(s.fighters[1], x2);
    Object.assign(s.drops[0], { mode: 'ground', archetype: 'golok', x: 0, y: 0, ttlTicks: 500 });
    return s;
  };
  it('rebutan di tick yang sama: yang lebih dekat menang', () => {
    const s = withDrop(-40000, 30000);
    run(s, 1, PICKUP, PICKUP);
    expect(s.fighters.map((f) => f.weapon)).toEqual(['unarmed', 'golok']);
  });
  it('jarak sama: RNG match yang menentukan, dan dua-duanya bisa menang', () => {
    const winners = new Set<number>();
    for (let seed = 1; seed < 20; seed++) {
      const s = withDrop(-30000, 30000, seed);
      run(s, 1, PICKUP, PICKUP);
      expect(s.fighters.filter((f) => f.weapon === 'golok')).toHaveLength(1);
      winners.add(s.fighters.findIndex((f) => f.weapon === 'golok'));
    }
    expect(winners.size).toBe(2);
  });
  it('lemparan memberi 8%, lalu senjata hilang', () => {
    const s = fight();
    const [a, b] = s.fighters;
    place(a, 0); place(b, 200000); a.facing = 1; a.weapon = 'golok';
    const ev = run(s, 30, (t) => (t === 0 ? PICKUP : 0));
    expect(ev.find((e) => e.type === 'hit')).toMatchObject({ source: 'throw', damage: 8 });
    expect(a.weapon).toBe('unarmed');
    expect(s.drops[0].mode).toBe('none');
  });
  it('lempar ke atas tidak bergerak ke samping', () => {
    const s = fight();
    s.fighters[0].weapon = 'golok';
    run(s, 5, (t) => (t === 0 ? PICKUP | UP : 0));
    expect(s.drops[0]).toMatchObject({ mode: 'thrown', vx: 0 });
    expect(s.drops[0].y).toBeLessThan(-100000);
  });
  it('lempar saat dua slot penuh tidak membuat senjata ketiga', () => {
    const s = fight();
    s.fighters[0].weapon = 'golok';
    for (const k of [0, 1]) Object.assign(s.drops[k], { mode: 'ground', x: 300000, y: 0, ttlTicks: 100 + k });
    run(s, 1, PICKUP);
    expect(s.drops.map((d) => d.mode)).toEqual(['thrown', 'ground']);
  });
});

describe('aturan match', () => {
  it('warmup 180 tick, input diabaikan, timer belum jalan', () => {
    const s = createMatch({ p1: 'si_pitung', p2: 'gatotkaca', seed: 1 });
    run(s, 179, RIGHT, LEFT | LIGHT);
    expect(s).toMatchObject({ phase: 'WARMUP', timerTicks: 18000 });
    expect(s.fighters[0].x).toBe(-200000);
    run(s, 1);
    expect(s.phase).toBe('FIGHT');
  });
  it('KO mengurangi stock, respawn 60 tick kemudian di sisi seberang lawan dengan kebal 120', () => {
    const s = fight();
    const [a, b] = s.fighters;
    place(b, 100000);
    place(a, 1030000, -10000);
    a.weapon = 'golok'; a.damageFixed = 1500;
    run(s, 1);
    expect(a).toMatchObject({ state: 'DEAD_WAIT', stocks: 1 });
    run(s, 60);
    expect(a).toMatchObject({ x: -200000, weapon: 'unarmed', damageFixed: 0, stocks: 1 });
    expect(a.invulnTicks).toBeGreaterThan(115);
  });
  it('stock habis: lawan menang', () => {
    const s = fight();
    s.fighters[1].stocks = 1;
    place(s.fighters[1], 0, 700000);
    run(s, 1);
    expect(s).toMatchObject({ phase: 'MATCH_OVER', winner: 0 });
  });
  it('double KO stock terakhir masuk Sudden Death 300%, blast zone menyempit', () => {
    const s = fight();
    for (const f of s.fighters) { f.stocks = 1; place(f, 0, 700000); }
    s.fighters[0].weapon = 'unarmed';
    run(s, 1);
    expect(s).toMatchObject({ phase: 'SUDDEN_DEATH', timerTicks: 3600 });
    for (const f of s.fighters) expect(f).toMatchObject({ stocks: 1, damageFixed: 3000 });
    place(s.fighters[1], BLAST_SUDDEN.x + 1000, -10000);
    run(s, 1);
    expect(s.winner).toBe(0);
  });
  it('double KO di Sudden Death seri', () => {
    const s = fight();
    s.phase = 'SUDDEN_DEATH';
    for (const f of s.fighters) { f.stocks = 1; place(f, 0, 700000); }
    run(s, 1);
    expect(s).toMatchObject({ phase: 'MATCH_OVER', winner: 2 });
  });
  it.each([[2, 1, 'MATCH_OVER', 0], [1, 2, 'MATCH_OVER', 1], [1, 1, 'SUDDEN_DEATH', -1]] as const)(
    'waktu habis stock %i lawan %i: %s', (a, b, phase, winner) => {
      const s = fight();
      s.timerTicks = 1; s.fighters[0].stocks = a; s.fighters[1].stocks = b;
      run(s, 1);
      expect(s).toMatchObject({ phase, winner });
    });
  it.each([[3000, 3100, 0], [3200, 3100, 1], [3000, 3000, 2]] as const)(
    'Sudden Death habis damage %i lawan %i: pemenang %i', (a, b, winner) => {
      const s = fight();
      s.phase = 'SUDDEN_DEATH'; s.timerTicks = 1;
      s.fighters[0].damageFixed = a; s.fighters[1].damageFixed = b;
      run(s, 1);
      expect(s.winner).toBe(winner);
    });
});
