import { createMatch, hashState, randomInputs, type SimEvent } from '@jawara/sim';
import { describe, expect, it } from 'vitest';
import { decode, encode, RollbackSession, type Packet } from '../src/index.ts';

interface Net { delay: number; jitter: number; loss: number; dup?: number; outage?: [number, number]; skew?: number; bStart?: number }

/** Dua klien dan jaringan tiruan. Waktu dalam frame 60 Hz. */
function duel(net: Net, frames: number, seed = 7): { a: RollbackSession; b: RollbackSession; evA: SimEvent[]; evB: SimEvent[]; maxStall: number; maxBack: number; leads: number[] } {
  let r = seed;
  const rnd = (): number => { r = (Math.imul(r, 1103515245) + 12345) >>> 0; return (r >>> 8) / 0x1000000; };
  const wire: { at: number; to: 0 | 1; bytes: Uint8Array<ArrayBuffer> }[] = [];
  let now = 0;
  const sender = (to: 0 | 1) => (bytes: Uint8Array<ArrayBuffer>): void => {
    if (net.outage && now >= net.outage[0] && now < net.outage[1]) return;
    for (let k = 0; k < (rnd() < (net.dup ?? 0) ? 2 : 1); k++) if (rnd() >= net.loss) wire.push({ at: now + net.delay + rnd() * net.jitter, to, bytes });
  };
  const mk = (): ReturnType<typeof createMatch> => createMatch({ p1: 'si_pitung', p2: 'bu_matic', seed: 11 });
  const a = new RollbackSession(mk(), 0, 3, sender(1));
  const b = new RollbackSession(mk(), 1, 3, sender(0));
  const inA = randomInputs(frames + 10, seed + 1, 511);
  const evA: SimEvent[] = [];
  const evB: SimEvent[] = [];
  const leads: number[] = [];
  let maxStall = 0;
  let maxBack = 0;
  let ia = 0;
  let ib = 0;
  let accB = 0;
  for (now = 0; now < frames; now++) {
    for (let i = wire.length - 1; i >= 0; i--) if (wire[i].at <= now) {
      const [m] = wire.splice(i, 1);
      (m.to ? b : a).receive(decode(m.bytes) as Packet);
    }
    const ra = a.step(() => inA[ia++][0]);
    evA.push(...ra.confirmed);
    maxBack = Math.max(maxBack, ra.rolledBack);
    accB += 1 + (net.skew ?? 0);
    while (now >= (net.bStart ?? 0) && accB >= 1) {
      accB--;
      evB.push(...b.step(() => inA[ib++][1]).confirmed);
    }
    maxStall = Math.max(maxStall, a.stalled, b.stalled);
    leads.push(a.tick - b.tick);
  }
  return { a, b, evA, evB, maxStall, maxBack, leads };
}
const settle = ({ a, b }: { a: RollbackSession; b: RollbackSession }): void => {
  const t = Math.min(a.confirmedTick, b.confirmedTick);
  expect(t).toBeGreaterThan(0);
  expect(a.desynced || b.desynced).toBe(false);
};

describe('paket', () => {
  it('bolak-balik tanpa berubah', () => {
    const list: Packet[] = [
      { type: 'input', epoch: 255, start: 70000, ack: -1, advantage: -5, inputs: [0, 1023, 65535] },
      { type: 'ping', epoch: 0, id: 4000000000 }, { type: 'pong', epoch: 1, id: 5 }, { type: 'hash', epoch: 2, tick: 60, hash: 0xfffffff0 },
    ];
    for (const p of list) expect(decode(encode(p))).toEqual(p);
  });
  it('menolak paket rusak', () => {
    expect(decode(new Uint8Array([1, 2]))).toBeNull();
    expect(decode(new Uint8Array(12).fill(1))).toBeNull();
    expect(decode(new Uint8Array(20).fill(200))).toBeNull();
  });
});

describe('rollback', () => {
  it.each<[string, Net]>([
    ['LAN', { delay: 0, jitter: 0, loss: 0 }],
    ['4G biasa', { delay: 3, jitter: 2, loss: 0.02 }],
    ['4G jelek', { delay: 6, jitter: 4, loss: 0.15, dup: 0.05 }],
    ['sangat jelek', { delay: 9, jitter: 8, loss: 0.35, dup: 0.1 }],
    ['putus 2 detik', { delay: 4, jitter: 1, loss: 0.02, outage: [600, 720] }],
    ['jam beda 1%', { delay: 3, jitter: 1, loss: 0.01, skew: 0.01 }],
  ])('%s: kedua klien punya match yang sama', (_, net) => {
    const d = duel(net, 3600);
    settle(d);
    // Kejadian yang sudah pasti harus sama persis di dua sisi
    const n = Math.min(d.evA.length, d.evB.length);
    expect(n).toBeGreaterThan(50);
    expect(d.evA.slice(0, n)).toEqual(d.evB.slice(0, n));
    expect(d.maxBack).toBeLessThanOrEqual(8);
  });

  it('koneksi 4G biasa hampir tidak pernah berhenti', () => {
    const d = duel({ delay: 3, jitter: 2, loss: 0.02 }, 3600);
    expect(Math.min(d.a.tick, d.b.tick)).toBeGreaterThan(3560);
    expect(d.maxStall).toBeLessThan(3);
  });

  it('time sync menyamakan pemain yang mulai lebih dulu', () => {
    const d = duel({ delay: 2, jitter: 1, loss: 0, bStart: 7 }, 900);
    expect(Math.abs(d.leads.at(-1)!)).toBeLessThanOrEqual(3);
  });

  it('berhenti kalau lawan hilang, lalu lanjut lagi', () => {
    const d = duel({ delay: 4, jitter: 0, loss: 0, outage: [300, 600] }, 1200);
    expect(d.maxStall).toBeGreaterThan(200);
    expect(d.a.tick).toBeGreaterThan(850);
    settle(d);
  });

  it('desync ketahuan dari hash', () => {
    const sent: Uint8Array<ArrayBuffer>[][] = [[], []];
    const mk = (seed: number): ReturnType<typeof createMatch> => createMatch({ p1: 'si_pitung', p2: 'bu_matic', seed });
    const a = new RollbackSession(mk(1), 0, 1, (x) => sent[1].push(x));
    const b = new RollbackSession(mk(2), 1, 1, (x) => sent[0].push(x));
    for (let i = 0; i < 80; i++) {
      for (const [k, s] of [a, b].entries()) for (const m of sent[k].splice(0)) s.receive(decode(m) as Packet);
      a.step(() => 0);
      b.step(() => 0);
    }
    expect(a.desynced && b.desynced).toBe(true);
    const s = a.confirmedState();
    const c = new RollbackSession(s, 1, 2, () => undefined);
    expect(hashState(c.state)).toBe(hashState(a.confirmedState()));
  });

  it('paket dari match sebelumnya dibuang', () => {
    const s = new RollbackSession(createMatch({ p1: 'si_pitung', p2: 'bu_matic', seed: 1 }), 0, 5, () => undefined);
    s.receive({ type: 'input', epoch: 4, start: 2, ack: 1, advantage: 0, inputs: [1, 1, 1] });
    expect(s.confirmedTick).toBe(0);
    s.receive({ type: 'input', epoch: 5, start: 2, ack: 999, advantage: 0, inputs: [1, 1, 1] });
    s.step(() => 0);
    expect(s.confirmedTick).toBe(1);
  });
});
