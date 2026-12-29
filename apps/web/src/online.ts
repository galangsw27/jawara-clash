import {
  CLOSE, decode, encode, MSG, PING_TEXT, PONG_TEXT, ROOM_CODE, RollbackSession,
  type OnlineFighter, type SeatView, type ToClient, type ToServer, type Winner,
} from '@jawara/net';
import { createMatch, deserialize, serialize, SNAPSHOT_LENGTH, type GameState } from '@jawara/sim';

/** Hanya versi yang dipasang bersama server room yang bisa main online. */
export const HOSTED = import.meta.env.MODE === 'host';
declare global { const __PLAY_URL__: string }
const STUN = 'stun:stun.cloudflare.com:3478';
/** Jalur langsung dianggap macet setelah sekian lama diam; paket lalu lewat server. */
const DIRECT_STALE_MS = 700;
export const GIVE_UP_SECONDS = 10;

export type EndReason = 'gone' | 'full' | 'replaced' | 'bad' | 'limit' | 'offline';
export interface RoomView { you: 0 | 1; seats: [SeatView, SeatView | null]; phase: 'lobby' | 'fight'; epoch: number }
interface Handlers {
  room: (r: RoomView, before: RoomView | null) => void;
  start: (session: RollbackSession, ids: [OnlineFighter, OnlineFighter], resumed: boolean) => void;
  over: (winner: Winner, wo: boolean) => void;
  end: (why: EndReason) => void;
}

const tokenKey = 'jawhalla-token';
let memoryToken = '';
/** Token acak per tab: kunci kursi di room, supaya bisa kembali setelah pindah aplikasi. */
function token(): string {
  try {
    const t = sessionStorage.getItem(tokenKey);
    if (t) return t;
  } catch { /* Mode privat */ }
  memoryToken ||= Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  try { sessionStorage.setItem(tokenKey, memoryToken); } catch { /* cukup di memori */ }
  return memoryToken;
}

export const roomFromUrl = (): string | null => {
  const c = (new URLSearchParams(location.search).get('room') ?? '').toUpperCase();
  return c || null;
};
export const roomUrl = (code: string): string => `${location.origin}/?room=${code}`;

export async function createRoom(): Promise<string> {
  const r = await fetch('/api/room', { method: 'POST', body: token() });
  if (r.status === 429) throw new Error('limit');
  if (!r.ok) throw new Error('offline');
  return ((await r.json()) as { code: string }).code;
}

/** Koneksi ke satu room: WebSocket untuk kendali dan cadangan, WebRTC untuk input. */
export class Online {
  view: RoomView | null = null;
  session: RollbackSession | null = null;
  rtt = 0;
  /** Detik tanpa paket dari lawan selama match, dihitung dari frame yang benar-benar jalan. */
  silence = 0;
  private ws: WebSocket | null = null;
  private closed = false;
  private tries = 0;
  private pinged = 0;
  private timers: number[] = [];
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private dcHeard = 0;
  private rtcGen = 0;
  private rtcFails = 0;
  private odd = false;
  /** Hasil match yang belum sempat diterima server. */
  private report: { epoch: number; winner: Winner } | null = null;

  constructor(readonly code: string, private readonly on: Handlers) {
    this.timers.push(window.setInterval(() => this.beat(), 1000));
    document.addEventListener('visibilitychange', this.wake);
    if (ROOM_CODE.test(code)) this.connect();
    else setTimeout(() => this.finish('gone'));
  }

  get seat(): 0 | 1 { return this.view?.you ?? 0; }
  get peer(): SeatView | null { return this.view ? this.view.seats[1 - this.view.you] : null; }
  get me(): SeatView | null { return this.view ? this.view.seats[this.view.you] : null; }
  get connected(): boolean { return this.ws?.readyState === WebSocket.OPEN; }
  get direct(): boolean { return this.dc?.readyState === 'open' && performance.now() - this.dcHeard < DIRECT_STALE_MS; }

  tell(m: ToServer): void {
    if (this.connected) this.ws!.send(JSON.stringify(m));
  }
  pick(id: OnlineFighter): void { this.tell({ t: 'pick', id }); }
  ready(v: boolean): void { this.tell({ t: 'ready', v }); }
  /** Match selesai menurut simulasi yang semua inputnya sudah pasti. */
  reportOver(winner: Winner): void {
    if (!this.view) return;
    this.report = { epoch: this.epoch, winner };
    this.tell({ t: 'over', ...this.report });
  }
  claimWalkover(): void { this.tell({ t: 'wo', epoch: this.epoch }); }
  /** Dipanggil saat simulasi dua pemain ternyata berbeda. Hanya tuan rumah yang mengirim state. */
  fixDesync(): void {
    if (this.seat === 0) this.sendState();
  }
  leave(): void {
    this.tell({ t: 'leave' });
    this.dispose();
  }

  private epoch = 0;
  private sessionEpoch = -1;
  private dispose(): void {
    this.closed = true;
    this.timers.forEach(clearInterval);
    document.removeEventListener('visibilitychange', this.wake);
    this.closeRtc();
    this.ws?.close(1000);
    this.ws = null;
    this.session = null;
  }
  private finish(why: EndReason): void {
    if (this.closed) return;
    this.dispose();
    this.on.end(why);
  }

  // ---------- WebSocket ----------
  private connect(): void {
    if (this.closed) return;
    const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/room/${this.code}?t=${token()}`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.pinged = 0;
    ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
      if (this.ws !== ws) return;
      this.pinged = 0;
      if (typeof e.data !== 'string') this.packet(e.data, false);
      else if (e.data !== PONG_TEXT) this.message(JSON.parse(e.data) as ToClient);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws || this.closed) return;
      this.ws = null;
      const why = ({ [CLOSE.GONE]: 'gone', [CLOSE.FULL]: 'full', [CLOSE.REPLACED]: 'replaced', [CLOSE.BAD]: 'bad' } as const)[e.code];
      if (why) return this.finish(why);
      if (!this.view && this.tries >= 5) return this.finish('offline');
      setTimeout(() => this.connect(), Math.min(4000, 400 * 2 ** this.tries++));
    };
  }

  private message(m: ToClient): void {
    if (m.t === 'room') {
      const before = this.view;
      this.view = { you: m.you, seats: m.seats, phase: m.phase, epoch: m.epoch };
      this.tries = 0;
      this.epoch = m.epoch;
      if (m.phase === 'fight') {
        if (this.report?.epoch === m.epoch) this.tell({ t: 'over', ...this.report });
        else if (!this.session || this.sessionEpoch !== m.epoch) this.tell({ t: 'lost', epoch: m.epoch });
      } else this.report = null;
      const both = !!this.peer?.on;
      const had = !!before?.seats[1 - before.you]?.on;
      if (both && (!had || !this.pc) && m.you === 0) this.offer();
      this.on.room(this.view, before);
    } else if (m.t === 'start') {
      let state: GameState;
      if (m.snap && m.snap.length === SNAPSHOT_LENGTH) state = deserialize(Int32Array.from(m.snap));
      else state = createMatch({ p1: m.ids[0], p2: m.ids[1], seed: m.seed });
      this.epoch = this.sessionEpoch = m.epoch;
      this.report = null;
      this.silence = 0;
      this.session = new RollbackSession(state, this.seat, m.epoch, (b) => this.sendPacket(b));
      this.on.start(this.session, m.ids, !!m.snap);
    } else if (m.t === 'over') {
      if (m.epoch === this.epoch) this.on.over(m.winner, m.wo);
    } else if (m.t === 'lost') {
      if (this.session && m.epoch === this.epoch) this.sendState();
    } else if (m.t === 'rtc') void this.signal(m.d as Signal).catch(() => undefined);
  }
  private sendState(): void {
    if (this.session) this.tell({ t: 'resync', epoch: this.epoch, snap: [...serialize(this.session.confirmedState())] });
  }

  private beat(): void {
    if (this.view && this.peer?.on) this.sendPacket(encode({ type: 'ping', epoch: 0, id: Math.floor(performance.now()) >>> 0 }));
    if (!this.connected) return;
    // WebSocket yang diam-diam mati tidak selalu memicu onclose di HP
    if (this.pinged && ++this.pinged > 5) {
      const dead = this.ws!;
      this.ws = null;
      dead.onclose = null;
      dead.close();
      this.connect();
    } else if (!this.pinged && Math.floor(performance.now() / 1000) % 10 === 0) this.probe();
  }
  private probe(): void {
    if (!this.connected) return;
    this.ws!.send(PING_TEXT);
    this.pinged = 1;
  }
  private readonly wake = (): void => {
    if (document.hidden || this.closed) return;
    this.silence = 0;
    if (this.connected) this.probe();
  };

  // ---------- Paket ----------
  private sendPacket(b: Uint8Array<ArrayBuffer>): void {
    if (this.dc?.readyState === 'open') {
      try { this.dc.send(b); } catch { /* antrean penuh: paket berikutnya sudah membawa input yang sama */ }
      if (this.direct) return;
    }
    // Lewat server cukup 30 paket input per detik; input yang terlewat ikut di paket berikutnya
    if (b[0] === MSG.INPUT && (this.odd = !this.odd)) return;
    if (this.connected && this.ws!.bufferedAmount < 4096) this.ws!.send(b);
  }
  private packet(data: ArrayBuffer, direct: boolean): void {
    const p = decode(data);
    if (!p) return;
    if (direct) this.dcHeard = performance.now();
    if (p.type === 'ping') this.sendPacket(encode({ type: 'pong', epoch: 0, id: p.id }));
    else if (p.type === 'pong') {
      const ms = performance.now() - p.id;
      if (ms >= 0 && ms < 10_000) this.rtt = this.rtt ? this.rtt * 0.7 + ms * 0.3 : ms;
    } else if (this.session) {
      this.session.receive(p);
      if (p.type === 'input' && p.epoch === this.epoch) this.silence = 0;
    }
  }

  // ---------- WebRTC ----------
  private newPc(gen: number): RTCPeerConnection | null {
    this.closeRtc();
    this.rtcGen = gen;
    if (typeof RTCPeerConnection === 'undefined') return null;
    let pc: RTCPeerConnection;
    try { pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }] }); } catch { return null; }
    this.pc = pc;
    pc.onicecandidate = (e) => { if (e.candidate) this.tell({ t: 'rtc', d: { gen, ice: e.candidate.toJSON() } satisfies Signal }); };
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      if (pc.connectionState === 'connected') this.rtcFails = 0;
      // Gagal tersambung langsung: tetap main lewat server, sambil mencoba beberapa kali lagi
      if (pc.connectionState === 'failed' && this.seat === 0 && this.rtcFails++ < 3) setTimeout(() => { if (this.pc === pc && this.peer?.on) this.offer(); }, 2000 * this.rtcFails);
    };
    return pc;
  }
  private channel(dc: RTCDataChannel): void {
    this.dc = dc;
    dc.binaryType = 'arraybuffer';
    dc.onopen = () => { this.dcHeard = performance.now(); };
    dc.onmessage = (e: MessageEvent<ArrayBuffer>) => { if (this.dc === dc) this.packet(e.data, true); };
  }
  private offer(): void {
    const gen = Date.now();
    const pc = this.newPc(gen);
    if (!pc) return;
    this.channel(pc.createDataChannel('input', { ordered: false, maxRetransmits: 0 }));
    void pc.setLocalDescription().then(() => this.tell({ t: 'rtc', d: { gen, sdp: pc.localDescription!.toJSON() } satisfies Signal })).catch(() => undefined);
  }
  private waiting: RTCIceCandidateInit[] = [];
  private async signal(d: Signal): Promise<void> {
    if (!d || typeof d.gen !== 'number') return;
    if (d.sdp?.type === 'offer' && this.seat === 1) {
      const pc = this.newPc(d.gen);
      if (!pc) return;
      pc.ondatachannel = (e) => this.channel(e.channel);
      await pc.setRemoteDescription(d.sdp);
      await pc.setLocalDescription();
      this.tell({ t: 'rtc', d: { gen: d.gen, sdp: pc.localDescription!.toJSON() } satisfies Signal });
    } else if (d.gen !== this.rtcGen || !this.pc) return;
    else if (d.sdp) await this.pc.setRemoteDescription(d.sdp);
    else if (d.ice) this.waiting.push(d.ice);
    if (this.pc?.remoteDescription) for (const c of this.waiting.splice(0)) await this.pc.addIceCandidate(c).catch(() => undefined);
  }
  private closeRtc(): void {
    this.waiting = [];
    this.dc = null;
    this.pc?.close();
    this.pc = null;
  }
}
interface Signal { gen: number; sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit }
