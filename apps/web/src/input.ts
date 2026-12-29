import { INPUT } from '@jawara/sim';

const { LEFT, RIGHT, UP, DOWN, JUMP, LIGHT, SIG, DODGE, PICKUP, TAUNT } = INPUT;
const P1: Record<string, number> = {
  KeyA: LEFT, KeyD: RIGHT, KeyS: DOWN, KeyW: UP | JUMP, Space: JUMP,
  KeyJ: LIGHT, KeyK: SIG, KeyL: DODGE, KeyH: PICKUP, KeyU: TAUNT,
};
const P2: Record<string, number> = {
  ArrowLeft: LEFT, ArrowRight: RIGHT, ArrowDown: DOWN, ArrowUp: UP | JUMP,
  Numpad0: JUMP, Numpad1: LIGHT, Numpad2: SIG, Numpad3: DODGE, NumpadEnter: PICKUP, NumpadDecimal: TAUNT,
  Period: LIGHT, Slash: SIG, ShiftRight: DODGE, Enter: PICKUP,
};

/** Bitmask yang sedang ditahan, ditambah tombol yang ditekan lalu dilepas sebelum tick berikutnya. */
export class Pad {
  private readonly held = new Map<string, number>();
  private latch = 0;
  press(key: string, bits: number): void {
    this.held.set(key, bits);
    this.latch |= bits;
  }
  release(key: string): void {
    this.held.delete(key);
  }
  clear(): void {
    this.held.clear();
    this.latch = 0;
  }
  /** Ambil input untuk satu tick. */
  read(): number {
    let bits = this.latch;
    for (const b of this.held.values()) bits |= b;
    this.latch = 0;
    return bits;
  }
}

export const pads: [Pad, Pad] = [new Pad(), new Pad()];
export const inputMode = { local2p: false, active: false };

export function listenKeyboard(onPause: () => void): void {
  addEventListener('keydown', (e) => {
    if (!inputMode.active) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) onPause();
      return;
    }
    // Sendirian, tombol panah juga menggerakkan P1
    const p2 = P2[e.code];
    const bits = P1[e.code] ?? p2;
    if (bits === undefined) return;
    e.preventDefault();
    if (e.repeat) return;
    pads[p2 !== undefined && inputMode.local2p ? 1 : 0].press(e.code, bits);
  });
  addEventListener('keyup', (e) => pads.forEach((p) => p.release(e.code)));
  addEventListener('blur', () => pads.forEach((p) => p.clear()));
}

/** Ubah koordinat layar ke koordinat panggung, termasuk saat panggung diputar 90 derajat. */
export type ToStage = (e: PointerEvent) => { x: number; y: number };

const RADIUS = 60;
const DEADZONE = 0.15;

/** Arah joystick jadi bit: kiri/kanan tegas, bawah butuh dorongan 70%. */
export function stickBits(nx: number, ny: number): number {
  if (Math.hypot(nx, ny) < DEADZONE) return 0;
  let bits = 0;
  if (ny > 0.7) bits |= DOWN;
  else if (ny < -0.6) bits |= UP;
  // Saat menekan bawah atau atas, samping baru dihitung kalau dorongannya jelas
  if (Math.abs(nx) > (bits ? 0.5 : 0.25)) bits |= nx > 0 ? RIGHT : LEFT;
  return bits;
}

export function bindTouch(zone: HTMLElement, base: HTMLElement, knob: HTMLElement, buttons: Iterable<HTMLElement>, toStage: ToStage): void {
  let id = -1;
  let room = RADIUS;
  let ox = 0;
  let oy = 0;
  const move = (e: PointerEvent): void => {
    const p = toStage(e);
    let dx = p.x - ox;
    let dy = p.y - oy;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      // Pusat ikut terseret supaya ganti arah tetap cepat
      ox += dx * (1 - RADIUS / len);
      oy += dy * (1 - RADIUS / len);
      dx *= RADIUS / len;
      dy *= RADIUS / len;
      base.style.translate = `${ox}px ${oy}px`;
    }
    knob.style.translate = `${dx}px ${dy}px`;
    pads[0].press('stick', stickBits(dx / RADIUS, dy / (dy > 0 ? room : RADIUS)));
  };
  const end = (e: PointerEvent): void => {
    if (e.pointerId !== id) return;
    id = -1;
    pads[0].release('stick');
    base.classList.remove('on');
    base.style.translate = '';
    knob.style.translate = '';
  };
  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (id !== -1) return;
    id = e.pointerId;
    zone.setPointerCapture(id);
    const p = toStage(e);
    ox = p.x;
    oy = p.y;
    // Jempol mendarat dekat tepi bawah: dorongan ke bawah yang pendek sudah cukup
    room = Math.max(24, Math.min(RADIUS, zone.offsetTop + zone.offsetHeight - oy - 4));
    base.style.translate = `${ox}px ${oy}px`;
    base.classList.add('on');
  });
  zone.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);

  for (const b of buttons) {
    const bits = Number(b.dataset.bits);
    const key = `btn${bits}`;
    const up = (): void => {
      pads[0].release(key);
      b.classList.remove('on');
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      pads[0].press(key, bits);
      b.classList.add('on');
    });
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
  }
}
