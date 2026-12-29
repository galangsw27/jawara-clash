import { advance, cloneState, hashState, INPUT_MASK, type GameState, type SimEvent } from '@jawara/sim';
import { encode, MAX_INPUTS, type Packet } from './packet.ts';

export const INPUT_DELAY_TICKS = 2;
export const MAX_ROLLBACK_TICKS = 8;
export const SNAPSHOT_RING_SIZE = 64;
export const HASH_EVERY = 60;
const SYNC_EVERY = 10;
const SYNC_THRESHOLD = 2;
const HASH_REPEAT = 3;

export interface StepResult {
  /** false kalau tick ini ditahan (menunggu lawan atau time sync). */
  advanced: boolean;
  /** Untuk efek dan suara: langsung, bisa saja berasal dari tebakan. */
  events: SimEvent[];
  /** Untuk KO, skor, dan akhir match: semua input tick-nya sudah pasti. */
  confirmed: SimEvent[];
  /** Berapa tick yang dihitung ulang. */
  rolledBack: number;
}

const keyOf = (e: SimEvent): string => {
  const o = e as { type: string; fighter?: number; attacker?: number; target?: number; move?: string; source?: string };
  return `${o.type}${o.fighter ?? ''}${o.attacker ?? ''}${o.target ?? ''}${o.move ?? o.source ?? ''}`;
};

/**
 * Satu match dari sudut pandang satu pemain. Tidak tahu apa-apa soal jaringan:
 * paket keluar lewat `send`, paket masuk lewat `receive`.
 */
export class RollbackSession {
  /** Tick simulasi di layar pemain ini. */
  state: GameState;
  /** State satu tick sebelumnya, untuk interpolasi gambar. */
  prev: GameState;
  /** Tick beruntun tertahan karena input lawan belum datang. */
  stalled = 0;
  desynced = false;
  private readonly base: number;
  private readonly local: number[] = [];
  private readonly remote: number[] = [];
  private readonly used: number[] = [];
  private readonly ring: GameState[] = new Array<GameState>(SNAPSHOT_RING_SIZE);
  /** Tick tertinggi yang input lawannya sudah lengkap tanpa celah. */
  private remoteHas: number;
  private peerAck: number;
  private rollbackTo = Infinity;
  private localAdv = 0;
  private remoteAdv = 0;
  private peerSeen: number;
  private lastSync: number;
  private nextHash: number;
  private readonly hashes = new Map<number, number>();
  private readonly peerHashes = new Map<number, number>();
  private readonly outbox: { bytes: Uint8Array<ArrayBuffer>; left: number }[] = [];
  private readonly emitted = new Map<number, Set<string>>();
  private readonly pending = new Map<number, SimEvent[]>();
  private confirmedTo: number;

  constructor(
    start: GameState,
    private readonly seat: 0 | 1,
    private readonly epoch: number,
    private readonly send: (bytes: Uint8Array<ArrayBuffer>) => void,
  ) {
    this.state = start;
    this.prev = cloneState(start);
    this.base = start.tick;
    for (let i = 0; i < INPUT_DELAY_TICKS; i++) {
      this.local.push(0);
      this.remote.push(0);
    }
    this.remoteHas = this.peerAck = this.base + INPUT_DELAY_TICKS - 1;
    this.peerSeen = this.base;
    this.lastSync = this.base;
    this.confirmedTo = this.base;
    this.nextHash = (Math.floor(this.base / HASH_EVERY) + 1) * HASH_EVERY;
  }

  get tick(): number { return this.state.tick; }
  /** Tick pertama yang inputnya belum pasti. */
  get confirmedTick(): number { return Math.min(this.remoteHas + 1, this.tick); }

  receive(p: Packet): void {
    if (p.epoch !== this.epoch) return;
    if (p.type === 'hash') {
      this.peerHashes.set(p.tick, p.hash);
      this.compare(p.tick);
      return;
    }
    if (p.type !== 'input') return;
    // Ack di luar yang pernah dikirim berarti paket rusak
    if (p.ack > this.base + this.local.length - 1) return;
    this.peerAck = Math.max(this.peerAck, p.ack);
    for (let i = 0; i < p.inputs.length; i++) {
      const t = p.start + i;
      if (t !== this.remoteHas + 1) continue;
      const v = p.inputs[i] & INPUT_MASK;
      this.remote.push(v);
      this.remoteHas = t;
      if (t < this.tick && this.used[t - this.base] !== v) this.rollbackTo = Math.min(this.rollbackTo, t);
    }
    const seen = p.start + p.inputs.length - INPUT_DELAY_TICKS;
    if (p.inputs.length && seen > this.peerSeen) {
      this.peerSeen = seen;
      this.localAdv += (this.tick - seen - this.localAdv) * 0.2;
      this.remoteAdv += (p.advantage - this.remoteAdv) * 0.2;
    }
  }

  /** Panggil 60 kali per detik. readInput hanya dipanggil kalau tick benar-benar maju. */
  step(readInput: () => number): StepResult {
    const out: StepResult = { advanced: false, events: [], confirmed: [], rolledBack: 0 };
    this.applyRollback(out);
    const ahead = this.tick - (this.remoteHas + 1);
    // Selisih latensi saling menghapus, sisanya murni siapa yang lebih maju
    const lead = (this.localAdv - this.remoteAdv) / 2;
    if (ahead >= MAX_ROLLBACK_TICKS) this.stalled++;
    else if (lead >= SYNC_THRESHOLD && this.tick - this.lastSync >= SYNC_EVERY) {
      this.lastSync = this.tick;
      this.localAdv--;
    } else {
      this.stalled = 0;
      this.local.push(readInput() & INPUT_MASK);
      this.prev = cloneState(this.state);
      this.frame(out.events);
      out.advanced = true;
    }
    this.confirm(out);
    this.flush();
    return out;
  }

  /** Kirim ulang semua yang belum di-ack. Tetap dipanggil saat berhenti dan setelah match selesai. */
  flush(): void {
    const from = this.peerAck + 1 - this.base;
    this.send(encode({
      type: 'input', epoch: this.epoch, start: this.peerAck + 1, ack: this.remoteHas, advantage: this.localAdv,
      inputs: this.local.slice(from, from + MAX_INPUTS),
    }));
    const h = this.outbox[0];
    if (h) {
      this.send(h.bytes);
      if (--h.left <= 0) this.outbox.shift();
    }
  }

  private applyRollback(out: StepResult): void {
    if (this.rollbackTo === Infinity) return;
    const now = this.tick;
    const from = this.rollbackTo;
    this.rollbackTo = Infinity;
    this.state = cloneState(this.ring[from & (SNAPSHOT_RING_SIZE - 1)]);
    while (this.tick < now) {
      if (this.tick === now - 1) this.prev = cloneState(this.state);
      this.frame(out.events);
    }
    out.rolledBack = now - from;
  }

  /** Jalankan satu tick dengan input asli kalau ada, atau ulangi input terakhir lawan. */
  private frame(events: SimEvent[]): void {
    const t = this.tick;
    const i = t - this.base;
    this.ring[t & (SNAPSHOT_RING_SIZE - 1)] = cloneState(this.state);
    const mine = this.local[i];
    const theirs = t <= this.remoteHas ? this.remote[i] : this.remote[this.remote.length - 1];
    this.used[i] = theirs;
    const ev: SimEvent[] = [];
    advance(this.state, this.seat === 0 ? mine : theirs, this.seat === 0 ? theirs : mine, ev);
    this.pending.set(t, ev);
    for (const e of ev) if (this.fresh(t, keyOf(e))) events.push(e);
  }

  /** Koreksi bisa menggeser kejadian satu dua tick; suaranya cukup sekali. */
  private fresh(t: number, key: string): boolean {
    for (let k = t - 3; k <= t + 3; k++) if (this.emitted.get(k)?.has(key)) return false;
    let set = this.emitted.get(t);
    if (!set) this.emitted.set(t, (set = new Set()));
    set.add(key);
    this.emitted.delete(t - SNAPSHOT_RING_SIZE);
    return true;
  }

  private confirm(out: StepResult): void {
    const end = this.confirmedTick;
    // Input yang baru tiba di tengah step belum dihitung ulang, jadi belum pasti
    if (this.rollbackTo !== Infinity) return;
    for (; this.confirmedTo < end; this.confirmedTo++) {
      out.confirmed.push(...(this.pending.get(this.confirmedTo) ?? []));
      this.pending.delete(this.confirmedTo);
    }
    if (this.nextHash > end) return;
    const h = hashState(this.nextHash === this.tick ? this.state : this.ring[this.nextHash & (SNAPSHOT_RING_SIZE - 1)]);
    this.hashes.set(this.nextHash, h);
    this.outbox.push({ bytes: encode({ type: 'hash', epoch: this.epoch, tick: this.nextHash, hash: h }), left: HASH_REPEAT });
    this.compare(this.nextHash);
    this.nextHash += HASH_EVERY;
  }

  private compare(tick: number): void {
    const a = this.hashes.get(tick);
    const b = this.peerHashes.get(tick);
    if (a === undefined || b === undefined) return;
    if (a !== b) this.desynced = true;
    this.hashes.delete(tick);
    this.peerHashes.delete(tick);
  }

  /** State terbaru yang pasti benar menurut klien ini, untuk memulihkan desync. */
  confirmedState(): GameState {
    const t = Math.min(this.confirmedTick, this.rollbackTo);
    return cloneState(t === this.tick ? this.state : this.ring[t & (SNAPSHOT_RING_SIZE - 1)]);
  }
}
