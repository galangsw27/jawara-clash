/** Pesan JSON antara klien dan room. Dipakai bersama oleh apps/web dan apps/worker. */
export const ROOM_CODE = /^[A-HJ-NP-Z2-9]{4}$/;
export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const FIGHTERS_ONLINE = ['gatotkaca', 'si_pitung', 'bu_matic', 'kang_parkir'] as const;
export type OnlineFighter = (typeof FIGHTERS_ONLINE)[number];

export interface SeatView { fighter: OnlineFighter; ready: boolean; on: boolean }
export type Winner = -1 | 0 | 1 | 2;

export type ToServer =
  | { t: 'pick'; id: OnlineFighter }
  | { t: 'ready'; v: boolean }
  | { t: 'over'; epoch: number; winner: Winner }
  /** Lawan hilang lebih dari 10 detik. */
  | { t: 'wo'; epoch: number }
  /** Klien ini kehilangan state match, misalnya karena halaman dimuat ulang. */
  | { t: 'lost'; epoch: number }
  | { t: 'resync'; epoch: number; snap: number[] }
  | { t: 'rtc'; d: unknown }
  | { t: 'leave' };

export type ToClient =
  | { t: 'room'; you: 0 | 1; seats: [SeatView, SeatView | null]; phase: 'lobby' | 'fight'; epoch: number }
  | { t: 'start'; epoch: number; seed: number; ids: [OnlineFighter, OnlineFighter]; snap?: number[] }
  | { t: 'over'; epoch: number; winner: Winner; wo: boolean }
  | { t: 'lost'; epoch: number }
  | { t: 'rtc'; d: unknown };

/** Kode tutup WebSocket. */
export const CLOSE = { REPLACED: 4001, GONE: 4404, FULL: 4409, BAD: 4400 } as const;
/** Ping teks yang dijawab otomatis tanpa membangunkan room. */
export const PING_TEXT = 'p';
export const PONG_TEXT = 'q';
