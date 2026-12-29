/** Paket biner antar pemain (GDD bab 11). Semua angka big-endian. */
export const MSG = { INPUT: 1, PING: 2, PONG: 3, HASH: 4 } as const;
export const MAX_INPUTS = 32;
const HEAD = 12;

export type Packet =
  | { type: 'input'; epoch: number; start: number; ack: number; advantage: number; inputs: number[] }
  | { type: 'ping' | 'pong'; epoch: number; id: number }
  | { type: 'hash'; epoch: number; tick: number; hash: number };

export function encode(p: Packet): Uint8Array<ArrayBuffer> {
  if (p.type === 'input') {
    const n = Math.min(MAX_INPUTS, p.inputs.length);
    const v = new DataView(new ArrayBuffer(HEAD + n * 2));
    v.setUint8(0, MSG.INPUT);
    v.setUint8(1, p.epoch);
    v.setUint32(2, p.start);
    v.setInt32(6, p.ack);
    v.setInt8(10, Math.max(-127, Math.min(127, Math.round(p.advantage))));
    v.setUint8(11, n);
    for (let i = 0; i < n; i++) v.setUint16(HEAD + i * 2, p.inputs[i]);
    return new Uint8Array(v.buffer);
  }
  if (p.type === 'hash') {
    const v = new DataView(new ArrayBuffer(10));
    v.setUint8(0, MSG.HASH);
    v.setUint8(1, p.epoch);
    v.setUint32(2, p.tick);
    v.setUint32(6, p.hash);
    return new Uint8Array(v.buffer);
  }
  const v = new DataView(new ArrayBuffer(6));
  v.setUint8(0, p.type === 'ping' ? MSG.PING : MSG.PONG);
  v.setUint8(1, p.epoch);
  v.setUint32(2, p.id);
  return new Uint8Array(v.buffer);
}

/** null untuk paket yang rusak atau tidak dikenal: datang dari luar, jadi tidak boleh dipercaya. */
export function decode(data: ArrayBuffer | Uint8Array): Packet | null {
  const v = data instanceof Uint8Array ? new DataView(data.buffer, data.byteOffset, data.byteLength) : new DataView(data);
  if (v.byteLength < 6) return null;
  const type = v.getUint8(0);
  const epoch = v.getUint8(1);
  if (type === MSG.INPUT) {
    if (v.byteLength < HEAD) return null;
    const n = v.getUint8(11);
    if (n > MAX_INPUTS || v.byteLength !== HEAD + n * 2) return null;
    const inputs: number[] = [];
    for (let i = 0; i < n; i++) inputs.push(v.getUint16(HEAD + i * 2));
    return { type: 'input', epoch, start: v.getUint32(2), ack: v.getInt32(6), advantage: v.getInt8(10), inputs };
  }
  if (type === MSG.HASH) return v.byteLength === 10 ? { type: 'hash', epoch, tick: v.getUint32(2), hash: v.getUint32(6) } : null;
  if (type === MSG.PING || type === MSG.PONG) return v.byteLength === 6 ? { type: type === MSG.PING ? 'ping' : 'pong', epoch, id: v.getUint32(2) } : null;
  return null;
}
