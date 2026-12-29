import { ImageSource, Rectangle, Texture } from 'pixi.js';
import type { FighterId } from '@jawara/sim';
import atlasJson from '../assets/atlas.json';
import atlasUrl from '../assets/atlas.webp';
import backUrl from '../assets/back.webp';
import twilightUrl from '../assets/back_twilight.webp';
import deckUrl from '../assets/deck.webp';
import midUrl from '../assets/mid.webp';
import faceBu from '../assets/face_bu_matic.webp';
import faceGatot from '../assets/face_gatotkaca.webp';
import faceKang from '../assets/face_kang_parkir.webp';
import facePitung from '../assets/face_si_pitung.webp';
import portBu from '../assets/portrait_bu_matic.webp';
import portGatot from '../assets/portrait_gatotkaca.webp';
import portKang from '../assets/portrait_kang_parkir.webp';
import portPitung from '../assets/portrait_si_pitung.webp';

export type Joint = 'neck' | 'shoulder' | 'elbow' | 'hand' | 'hip' | 'knee' | 'waist' | 'back';
export interface RigData {
  joints: Record<Joint, [number, number]>;
  sleeveOver: boolean;
  height: number;
  parts: Record<string, [number, number]>;
}
const atlas = atlasJson as unknown as { frames: Record<string, [number, number, number, number]>; rig: Record<FighterId, RigData> };
export const RIGS = atlas.rig;
export const FACE_URL: Record<FighterId, string> = { gatotkaca: faceGatot, si_pitung: facePitung, bu_matic: faceBu, kang_parkir: faceKang };
export const PORTRAIT_URL: Record<FighterId, string> = { gatotkaca: portGatot, si_pitung: portPitung, bu_matic: portBu, kang_parkir: portKang };
export const BACK_URL = backUrl;

async function load(url: string): Promise<Texture> {
  const img = new Image();
  // Sinyal HP bisa putus sesaat: coba lagi sebelum menyerah
  for (let n = 0; ; n++) {
    img.src = url;
    try { await img.decode(); break; } catch (e) {
      if (n === 3) throw e;
      await new Promise((r) => setTimeout(r, 400 * 2 ** n));
      img.removeAttribute('src');
    }
  }
  return new Texture({ source: new ImageSource({ resource: img, autoGenerateMipmaps: true, scaleMode: 'linear' }) });
}

const frames = new Map<string, Texture>();
export const tex = (name: string): Texture => {
  const t = frames.get(name);
  if (!t) throw new Error(`Tekstur tidak ada: ${name}`);
  return t;
};

export async function loadAssets(): Promise<void> {
  const [sheet, back, twilight, deck, mid, ...faces] = await Promise.all(
    [atlasUrl, backUrl, twilightUrl, deckUrl, midUrl, ...Object.values(FACE_URL)].map(load),
  );
  for (const [k, [x, y, w, h]] of Object.entries(atlas.frames)) {
    frames.set(k, new Texture({ source: sheet.source, frame: new Rectangle(x, y, w, h) }));
  }
  frames.set('back', back).set('twilight', twilight).set('deck', deck).set('mid', mid);
  Object.keys(FACE_URL).forEach((k, i) => frames.set(`face_${k}`, faces[i]));
}
