import { DurableObject } from 'cloudflare:workers';
import {
  CLOSE, FIGHTERS_ONLINE, PING_TEXT, PONG_TEXT,
  type OnlineFighter, type SeatView, type ToClient, type ToServer, type Winner,
} from '../../../packages/net/src/protocol.ts';
import { TOKEN, type Env } from './index.ts';

interface Seat { token: string; fighter: OnlineFighter; ready: boolean }
interface RoomState {
  seats: [Seat, Seat | null];
  phase: 'lobby' | 'fight';
  epoch: number;
  resynced: boolean;
  /** Pemain yang minta state karena halamannya dimuat ulang. */
  lost: -1 | 0 | 1;
}
type SeatNo = 0 | 1;

const KEEP_MS = 10 * 60_000;
const MAX_TEXT = 16_000;
const MAX_BINARY = 128;

/** Satu room untuk dua pemain. Tidak menjalankan match, hanya mempertemukan pemain dan meneruskan paket. */
export class Room extends DurableObject<Env> {
  private room: RoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING_TEXT, PONG_TEXT));
    void ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<RoomState>('room')) ?? null;
    });
  }

  /** true kalau kode ini masih bebas dan sekarang jadi milik token itu. */
  async claim(token: string): Promise<boolean> {
    if (this.room) return false;
    this.room = { seats: [{ token, fighter: 'si_pitung', ready: false }, null], phase: 'lobby', epoch: 0, resynced: false, lost: -1 };
    await this.save();
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    return true;
  }

  async fetch(req: Request): Promise<Response> {
    const token = new URL(req.url).searchParams.get('t') ?? '';
    const { 0: client, 1: server } = new WebSocketPair();
    // Browser tidak bisa membaca status HTTP dari WebSocket, jadi penolakan lewat kode tutup
    const refuse = (code: number): Response => {
      server.accept();
      server.close(code);
      return new Response(null, { status: 101, webSocket: client });
    };
    if (!TOKEN.test(token)) return refuse(CLOSE.BAD);
    const r = this.room;
    if (!r) return refuse(CLOSE.GONE);

    let seat = r.seats.findIndex((s) => s?.token === token) as SeatNo | -1;
    if (seat < 0) {
      // Kursi tamu yang ditinggal boleh diganti, misalnya link dibuka lagi dari browser lain
      if (r.seats[1] && (this.online(1) || r.phase === 'fight')) return refuse(CLOSE.FULL);
      seat = 1;
      r.seats[1] = { token, fighter: 'si_pitung', ready: false };
      await this.save();
    }
    for (const old of this.ctx.getWebSockets(String(seat))) old.close(CLOSE.REPLACED);
    this.ctx.acceptWebSocket(server, [String(seat)]);
    server.serializeAttachment({ seat });
    this.announce();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const r = this.room;
    const { seat } = ws.deserializeAttachment() as { seat: SeatNo };
    const peer = (1 - seat) as SeatNo;
    if (!r) return ws.close(CLOSE.GONE);
    if (typeof data !== 'string') {
      if (data.byteLength <= MAX_BINARY) for (const p of this.open(peer)) p.send(data);
      return;
    }
    if (data.length > MAX_TEXT) return;
    let m: ToServer;
    try {
      m = JSON.parse(data) as ToServer;
    } catch {
      return;
    }
    const me = r.seats[seat];
    if (!me || typeof m !== 'object' || m === null) return;

    if (m.t === 'rtc') return this.send(peer, { t: 'rtc', d: m.d });
    if (m.t === 'leave') return this.leave(seat);
    if (m.t === 'pick') {
      if (r.phase !== 'lobby' || me.ready || !FIGHTERS_ONLINE.includes(m.id)) return;
      me.fighter = m.id;
    } else if (m.t === 'ready') {
      if (r.phase !== 'lobby') return;
      me.ready = m.v === true;
      if (r.seats.every((s) => s?.ready) && this.online(0) && this.online(1)) return this.start();
    } else {
      if (r.phase !== 'fight' || m.epoch !== r.epoch) return;
      if (m.t === 'over') return this.finish([-1, 0, 1, 2].includes(m.winner) ? m.winner : -1, false);
      if (m.t === 'wo') return this.finish(seat, true);
      if (m.t === 'lost') {
        // Dua-duanya hilang: tidak ada yang bisa memulihkan match
        if (r.lost === peer) return this.finish(-1, false);
        r.lost = seat;
        await this.save();
        return this.send(peer, { t: 'lost', epoch: r.epoch });
      }
      if (m.t === 'resync') return this.resync(seat, m.snap);
      return;
    }
    await this.save();
    this.announce();
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const r = this.room;
    const { seat } = ws.deserializeAttachment() as { seat: SeatNo };
    if (!r || this.open(seat).some((w) => w !== ws)) return;
    const s = r.seats[seat];
    if (s && r.phase === 'lobby') s.ready = false;
    await this.save();
    this.announce(ws);
  }
  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  async alarm(): Promise<void> {
    if (this.online(0) || this.online(1)) await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    else await this.destroy();
  }

  private async start(snap?: number[]): Promise<void> {
    const r = this.room!;
    r.phase = 'fight';
    r.epoch = (r.epoch % 255) + 1;
    r.lost = -1;
    if (!snap) r.resynced = false;
    await this.save();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
    const ids: [OnlineFighter, OnlineFighter] = [r.seats[0].fighter, r.seats[1]!.fighter];
    for (const i of [0, 1] as const) this.send(i, { t: 'start', epoch: r.epoch, seed, ids, snap });
    // Setelah 'start', supaya klien tidak mengira match ini hilang
    this.announce();
  }

  private async resync(seat: SeatNo, snap: unknown): Promise<void> {
    const r = this.room!;
    if (!Array.isArray(snap) || snap.length > 400 || !snap.every((n) => Number.isInteger(n))) return;
    const helping = r.lost === 1 - seat;
    if (!helping) {
      if (seat !== 0) return;
      // Desync kedua dalam satu match: hentikan tanpa pemenang
      if (r.resynced) return this.finish(-1, false);
      r.resynced = true;
    }
    await this.start(snap as number[]);
  }

  private async finish(winner: Winner, wo: boolean): Promise<void> {
    const r = this.room!;
    r.phase = 'lobby';
    r.lost = -1;
    for (const s of r.seats) if (s) s.ready = false;
    await this.save();
    for (const i of [0, 1] as const) this.send(i, { t: 'over', epoch: r.epoch, winner, wo });
    this.announce();
  }

  private async leave(seat: SeatNo): Promise<void> {
    const r = this.room!;
    if (r.phase === 'fight') await this.finish((1 - seat) as SeatNo, true);
    if (seat === 0) return this.destroy();
    r.seats[1] = null;
    await this.save();
    for (const w of this.open(1)) w.close(1000);
    this.announce();
  }

  private async destroy(): Promise<void> {
    this.room = null;
    for (const w of this.ctx.getWebSockets()) w.close(CLOSE.GONE);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private save(): Promise<void> {
    return this.ctx.storage.put('room', this.room);
  }
  private open(seat: SeatNo): WebSocket[] {
    return this.ctx.getWebSockets(String(seat)).filter((w) => w.readyState === WebSocket.OPEN);
  }
  private online(seat: SeatNo): boolean {
    return this.open(seat).length > 0;
  }
  private send(seat: SeatNo, m: ToClient): void {
    for (const w of this.open(seat)) w.send(JSON.stringify(m));
  }
  private announce(closing?: WebSocket): void {
    const r = this.room;
    if (!r) return;
    const on = (i: SeatNo): boolean => this.open(i).some((w) => w !== closing);
    const view = (i: SeatNo): SeatView | null => {
      const s = r.seats[i];
      return s && { fighter: s.fighter, ready: s.ready, on: on(i) };
    };
    const seats = [view(0)!, view(1)] as [SeatView, SeatView | null];
    for (const i of [0, 1] as const) this.send(i, { t: 'room', you: i, seats, phase: r.phase, epoch: r.epoch });
  }
}
