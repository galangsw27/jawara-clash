import type { SimEvent } from '@jawara/sim';
import type { GameState } from '@jawara/sim';

/** Semua suara disintesis, jadi tidak ada berkas audio yang perlu diunduh. */
class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private music!: GainNode;
  private noise!: AudioBuffer;
  private beat = 0;
  private nextBeat = 0;
  muted = false;
  playing = false;

  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      const comp = this.ctx.createDynamicsCompressor();
      comp.connect(this.ctx.destination);
      this.out = this.ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.7;
      this.out.connect(comp);
      this.music = this.ctx.createGain();
      this.music.gain.value = 0.2;
      this.music.connect(this.out);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, len);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    void this.ctx.resume().catch(() => undefined);
  }
  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.02);
  }

  private tone(freq: number, dur: number, o: { type?: OscillatorType; to?: number; vol?: number; at?: number; bus?: GainNode; attack?: number } = {}): void {
    if (!this.ctx) return;
    const t = (o.at ?? 0) + this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol ?? 0.3, t + (o.attack ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(o.bus ?? this.out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
  private hiss(dur: number, o: { freq?: number; to?: number; q?: number; vol?: number; type?: BiquadFilterType; at?: number; bus?: GainNode } = {}): void {
    if (!this.ctx) return;
    const t = (o.at ?? 0) + this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = o.type ?? 'bandpass';
    f.frequency.setValueAtTime(o.freq ?? 1200, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    f.Q.value = o.q ?? 1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(o.vol ?? 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(o.bus ?? this.out);
    src.start(t, Math.random() * 0.5, dur + 0.02);
  }

  click(): void { this.tone(520, 0.07, { type: 'triangle', to: 760, vol: 0.2 }); }
  count(go: boolean): void {
    this.gong(go ? 392 : 262, go ? 0.5 : 0.28, go ? 1.2 : 0.35);
  }
  private gong(f: number, vol: number, dur: number): void {
    [1, 2.02, 2.76, 5.4].forEach((k, i) => this.tone(f * k, dur / (1 + i * 0.5), { vol: vol / (1 + i * 1.6) }));
  }
  private whistle(): void {
    for (let i = 0; i < 8; i++) this.tone(2300 + (i % 2) * 260, 0.05, { type: 'square', vol: 0.07, at: i * 0.045 });
  }
  private horn(): void {
    for (const at of [0, 0.15]) for (const f of [466, 587]) this.tone(f, 0.11, { type: 'square', vol: 0.12, at });
  }

  events(ev: SimEvent[], s: GameState): void {
    if (!this.ctx) return;
    for (const e of ev) {
      switch (e.type) {
        case 'hit': {
          const p = Math.min(1, e.power / 26000);
          this.hiss(0.07 + p * 0.08, { freq: 2600 - p * 1400, vol: 0.35 + p * 0.4, q: 0.7 });
          this.tone(210 - p * 90, 0.12 + p * 0.16, { to: 46, vol: 0.35 + p * 0.45, type: 'triangle' });
          const armed = s.fighters[e.attacker].weapon === 'golok';
          if (armed && e.damage >= 7) this.tone(2100 + Math.random() * 500, 0.16, { vol: 0.07, type: 'square', to: 1500 });
          if (e.heavy) this.hiss(0.5, { type: 'lowpass', freq: 900, to: 60, vol: 0.8 });
          break;
        }
        case 'ko':
          this.hiss(1.1, { type: 'lowpass', freq: 1600, to: 40, vol: 1 });
          this.tone(130, 0.9, { to: 28, vol: 0.9 });
          for (let i = 0; i < 6; i++) this.hiss(0.9, { freq: 700 + i * 220, q: 3, vol: 0.1, at: 0.25 + i * 0.05 }); // Sorakan
          break;
        case 'move': this.swing(e.move, s.fighters[e.fighter]); break;
        case 'jump': this.tone(260, 0.12, { to: 520, vol: 0.12, type: 'triangle' }); break;
        case 'airjump': case 'walljump': this.tone(340, 0.14, { to: 720, vol: 0.12, type: 'triangle' }); break;
        case 'land': this.hiss(0.06, { type: 'lowpass', freq: 500, vol: 0.18 }); break;
        case 'pound_land': this.tone(110, 0.3, { to: 35, vol: 0.6 }); this.hiss(0.25, { type: 'lowpass', freq: 800, to: 80, vol: 0.5 }); break;
        case 'dodge': case 'dash': this.hiss(0.16, { freq: 900, to: 3000, vol: 0.16, q: 2 }); break;
        case 'pickup': this.tone(660, 0.1, { vol: 0.2, type: 'triangle' }); this.tone(990, 0.2, { vol: 0.2, type: 'triangle', at: 0.07 }); break;
        case 'throw': this.hiss(0.22, { freq: 1800, to: 700, vol: 0.25, q: 3 }); break;
        case 'drop': this.gong(740, 0.12, 0.5); break;
        case 'respawn': this.tone(440, 0.3, { to: 880, vol: 0.12 }); break;
        case 'taunt': if (s.fighters[e.fighter].id === 'kang_parkir') this.whistle(); else if (s.fighters[e.fighter].id === 'bu_matic') this.horn(); else this.gong(330, 0.15, 0.4); break;
        case 'sudden_death': this.gong(98, 0.9, 2.2); break;
        case 'over': this.gong(196, 0.6, 1.8); this.gong(294, 0.4, 1.8); break;
      }
    }
  }
  private swing(move: string, f: GameState['fighters'][0]): void {
    const sig = move.endsWith('sig');
    this.hiss(sig ? 0.26 : 0.13, { freq: sig ? 700 : 1100, to: f.weapon === 'golok' ? 4200 : 2000, vol: sig ? 0.26 : 0.14, q: 1.6 });
    if (!sig || f.weapon === 'unarmed') return;
    if (f.id === 'gatotkaca') { this.hiss(0.5, { type: 'lowpass', freq: 300, to: 90, vol: 0.7, at: 0.2 }); this.tone(70, 0.5, { vol: 0.3, to: 40, at: 0.2 }); }
    if (f.id === 'bu_matic') { if (move === 'dsig') this.hiss(0.06, { freq: 1700, vol: 0.4, at: 0.2 }); else this.horn(); }
    if (f.id === 'kang_parkir') this.whistle();
    if (f.id === 'si_pitung') this.hiss(0.2, { freq: 2600, to: 500, vol: 0.22, at: 0.14, q: 2 });
  }

  /** Musik pelog sederhana: bonang, gong, dan kendang. Dijadwalkan sedikit di depan. */
  tick(intense: boolean): void {
    if (!this.ctx || !this.playing || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this.nextBeat < now) this.nextBeat = now + 0.05;
    const step = intense ? 0.135 : 0.16;
    while (this.nextBeat < now + 0.2) {
      const at = this.nextBeat - now;
      const i = this.beat % 32;
      const scale = [293.7, 311.1, 349.2, 440, 466.2, 587.3];
      const line = [0, -1, 2, 3, 4, 3, 2, -1, 0, -1, 3, 4, 5, 4, 3, -1, 2, -1, 1, 0, 1, 2, 3, -1, 4, 3, 2, 1, 0, -1, 0, -1][i];
      const bus = this.music;
      if (line >= 0) for (const [k, v] of [[1, 0.5], [2.76, 0.12]] as const) this.tone(scale[line] * k, 0.34, { vol: v, at, bus, type: 'triangle' });
      if (i % 16 === 0) this.tone(73.4, 1.6, { vol: 0.9, at, bus });
      if ([0, 3, 6, 8, 11, 14].includes(i % 16)) this.tone(i % 16 === 0 || i % 16 === 8 ? 120 : 210, 0.13, { to: 70, vol: 0.8, at, bus });
      if (i % 2 === 1 || intense) this.hiss(0.03, { freq: 5200, vol: 0.18, at, bus });
      this.beat++;
      this.nextBeat += step;
    }
  }
}
export const sound = new Sound();
