import { Container, Sprite, Texture } from 'pixi.js';
import type { FighterId, WeaponArchetype } from '@jawara/sim';
import { RIGS, tex, type Joint } from './assets.ts';
import type { Pose } from './poses.ts';

const RAD = Math.PI / 180;
const BODY_HEIGHT = 110;
/** Tinggi senjata di layar (unit) dan letak pegangan (pecahan dari ujung atas). */
const WEAPON_VIEW: Record<string, { h: number; grip: number; cx: number }> = {
  golok_gatotkaca: { h: 82, grip: 0.84, cx: 0.58 }, golok_si_pitung: { h: 80, grip: 0.84, cx: 0.42 },
  golok_bu_matic: { h: 74, grip: 0.82, cx: 0.22 }, golok_kang_parkir: { h: 80, grip: 0.86, cx: 0.5 },
  bambu_gatotkaca: { h: 150, grip: 0.68, cx: 0.45 }, bambu_si_pitung: { h: 150, grip: 0.68, cx: 0.18 },
  bambu_bu_matic: { h: 138, grip: 0.76, cx: 0.5 }, bambu_kang_parkir: { h: 118, grip: 0.82, cx: 0.5 },
};
export function weaponSprite(fighter: FighterId, weapon: WeaponArchetype): Sprite {
  const key = `${weapon}_${fighter}`;
  const v = WEAPON_VIEW[key];
  const s = new Sprite(tex(key));
  s.anchor.set(v.cx, v.grip);
  s.scale.set(v.h / s.texture.height);
  return s;
}

interface Limb { root: Container; lower: Container }

/** Satu kerangka untuk semua karakter; hanya tekstur dan letak sendinya yang berbeda. */
export class Rig {
  readonly view = new Container();
  private readonly body = new Container();
  private readonly torsoBack = new Container();
  private readonly torsoFront = new Container();
  private readonly head: Container;
  private readonly armF: Limb;
  private readonly armB: Limb;
  private readonly legF: Limb;
  private readonly legB: Limb;
  private readonly wings: Container[] = [];
  private readonly weaponHolder = new Container();
  private readonly weapons: Partial<Record<WeaponArchetype, Sprite>> = {};
  private readonly thigh: number;
  private readonly shin: number;
  private readonly hipToMid: number;
  private readonly k: number;
  private readonly sprites: { s: Sprite; shade: number }[] = [];
  private tintNow = -1;

  constructor(readonly id: FighterId) {
    const rig = RIGS[id];
    const J = rig.joints;
    this.k = BODY_HEIGHT / rig.height;

    const part = (name: string, origin: Joint, shade = 1): Sprite => {
      const s = new Sprite(tex(`${id}_${name}`));
      const [px, py] = rig.parts[name];
      s.position.set(px - J[origin][0], py - J[origin][1]);
      this.sprites.push({ s, shade });
      return s;
    };
    const limb = (up: string, low: string, a: Joint, b: Joint, over: boolean, shade: number): Limb => {
      const root = new Container();
      const lower = new Container();
      lower.position.set(J[b][0] - J[a][0], J[b][1] - J[a][1]);
      lower.addChild(part(low, b, shade));
      const upper = part(up, a, shade);
      if (over) root.addChild(lower, upper);
      else root.addChild(upper, lower);
      return { root, lower };
    };
    const at = (c: Container, j: Joint, o: Joint, dx = 0): Container => {
      c.position.set(J[j][0] - J[o][0] + dx, J[j][1] - J[o][1]);
      return c;
    };

    this.armB = limb('upper', 'fore', 'shoulder', 'elbow', rig.sleeveOver, 0.72);
    this.armF = limb('upper', 'fore', 'shoulder', 'elbow', rig.sleeveOver, 1);
    this.legB = limb('thigh', 'shin', 'hip', 'knee', false, 0.72);
    this.legF = limb('thigh', 'shin', 'hip', 'knee', false, 1);
    this.head = new Container();
    this.head.addChild(part('head', 'neck'));

    const depth = rig.height * 0.05; // Bahu dan pinggul jauh sedikit ke depan
    this.torsoBack.addChild(at(this.armB.root, 'shoulder', 'waist', depth));
    if (rig.parts.back) {
      for (const [i, shade] of [[0, 0.75], [1, 1]] as const) {
        const w = new Container();
        w.addChild(part('back', 'back', shade));
        at(w, 'back', 'waist', i ? 0 : depth);
        this.wings.push(w);
      }
      this.torsoBack.addChild(this.wings[0]);
      this.torsoFront.addChild(this.wings[1]);
    }
    this.torsoFront.addChild(part('torso', 'waist'), at(this.head, 'neck', 'waist'));

    // Senjata di antara badan dan lengan depan, menempel di tangan
    this.weaponHolder.position.set(J.hand[0] - J.elbow[0], J.hand[1] - J.elbow[1]);
    this.weaponHolder.scale.set(1 / this.k);
    this.armF.lower.addChildAt(this.weaponHolder, 0);
    this.torsoFront.addChild(at(this.armF.root, 'shoulder', 'waist'));

    this.body.addChild(this.torsoBack, at(this.legB.root, 'hip', 'waist', depth), at(this.legF.root, 'hip', 'waist'), this.torsoFront);
    this.view.addChild(this.body);
    this.body.scale.set(this.k);

    const [, shinTop] = rig.parts.shin;
    const bottom = shinTop + tex(`${id}_shin`).height;
    this.thigh = J.knee[1] - J.hip[1];
    this.shin = bottom - J.knee[1];
    this.hipToMid = J.hip[1] - J.waist[1];
  }

  setWeapon(w: WeaponArchetype): void {
    if (w !== 'unarmed' && !this.weapons[w]) {
      this.weapons[w] = weaponSprite(this.id, w);
      this.weaponHolder.addChild(this.weapons[w]);
    }
    for (const [k, s] of Object.entries(this.weapons)) s.visible = k === w;
  }

  setTint(color: number): void {
    if (color === this.tintNow) return;
    this.tintNow = color;
    const r = (color >> 16) & 255, g = (color >> 8) & 255, b = color & 255;
    for (const { s, shade } of this.sprites) s.tint = ((r * shade) << 16) | (((g * shade) & 255) << 8) | ((b * shade) & 255);
  }

  /** Terapkan pose. ground = telapak kaki harus menyentuh y=0. */
  apply(p: Pose, facing: 1 | -1, ground: boolean, time: number, vy: number): void {
    const leg = (t: number, k: number): number => this.thigh * Math.cos(t * RAD) + this.shin * Math.cos((t - k) * RAD);
    const reach = ground ? Math.max(leg(p.tF, p.kF), leg(p.tB, p.kB)) : this.thigh + this.shin * 0.92;
    const midY = -(reach + this.hipToMid) * this.k - p.lift;
    this.body.position.set(0, midY);
    this.body.rotation = p.spin * RAD;
    const turn = Math.cos(p.turn * RAD);
    this.view.scale.x = facing * (Math.abs(turn) < 0.15 ? 0.15 * (turn < 0 ? -1 : 1) : turn);

    this.torsoBack.rotation = this.torsoFront.rotation = p.lean * RAD;
    this.head.rotation = p.head * RAD;
    this.armF.root.rotation = -p.aF * RAD;
    this.armF.lower.rotation = -p.eF * RAD;
    this.armB.root.rotation = -p.aB * RAD;
    this.armB.lower.rotation = -p.eB * RAD;
    this.legF.root.rotation = -p.tF * RAD;
    this.legF.lower.rotation = p.kF * RAD;
    this.legB.root.rotation = -p.tB * RAD;
    this.legB.lower.rotation = p.kB * RAD;
    this.weaponHolder.rotation = (p.wep - p.lean + p.aF + p.eF) * RAD;
    const flap = ground ? Math.sin(time * 3) * 4 : Math.max(-26, Math.min(20, vy / 700)) + Math.sin(time * 22) * 7;
    this.wings.forEach((w, i) => (w.rotation = (-flap - i * 6) * RAD));
  }
}
export const blank = Texture.WHITE;
