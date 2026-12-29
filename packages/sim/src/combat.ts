import * as C from './constants.ts';
import { FIGHTERS } from './fighters.ts';
import { COS_LUT, idiv, SIN_LUT } from './fixedMath.ts';
import { ENTITIES, getMove, THROW_HIT } from './moves.ts';
import { noDrop, noEntity } from './state.ts';
import type { FighterState, GameState, HitboxDef, SimEvent } from './types.ts';

export function knockback(hit: HitboxDef, damageFixed: number, str: number, def: number): number {
  const power = hit.baseForce + idiv(damageFixed * hit.forceScale, C.DMG_SCALE);
  return Math.min(C.KNOCKBACK_MAX, idiv(power * (1000 + (str - def) * C.STAT_KB), 1000));
}

export interface PendingHit {
  attacker: 0 | 1;
  hit: HitboxDef;
  facing: 1 | -1;
  serial: number;
  source: Extract<SimEvent, { type: 'hit' }>['source'];
  x: number;
  y: number;
}

/** Terapkan satu pukulan ke target. str diambil dari stat penyerang. */
export function applyHit(s: GameState, p: PendingHit, events?: SimEvent[], str = FIGHTERS[s.fighters[p.attacker].id].str, def?: number): void {
  const targetIdx = (1 - p.attacker) as 0 | 1;
  const t = s.fighters[targetIdx];
  const { hit } = p;
  const mag = knockback(hit, t.damageFixed, str, def ?? FIGHTERS[t.id].def);
  t.vx = p.facing * idiv(mag * COS_LUT[hit.angleDeg], 1000) + 0;
  t.vy = -idiv(mag * SIN_LUT[hit.angleDeg], 1000) + 0;
  if (t.grounded && t.vy > 0) t.vy = -idiv(t.vy * 600, 1000);

  // Hit susulan dari jurus yang sama tidak menambah hitungan combo
  if (t.state !== 'HITSTUN') t.comboCount = 1;
  else if (t.lastHitSerial !== p.serial) t.comboCount++;
  t.lastHitSerial = p.serial;

  const raw = Math.min(C.HITSTUN_MAX, hit.baseHitstun + idiv(mag, C.HITSTUN_DIV));
  t.hitstunTicks = idiv(raw * Math.max(C.COMBO_MIN_SCALE, 1000 - (t.comboCount - 1) * C.COMBO_DECAY), 1000);
  t.state = 'HITSTUN';
  t.stateTick = 0;
  t.moveId = null;
  t.moveTick = 0;
  t.poundLanded = 0;
  t.grounded = false;
  t.onPlatform = false;
  t.wallSide = 0;
  t.platformDropTicks = 0;
  t.recoveryAvailable = true;
  t.airDodgeAvailable = true;
  t.damageFixed = Math.min(C.DAMAGE_MAX, t.damageFixed + hit.damage * C.DMG_SCALE);

  const heavy = mag >= C.HEAVY_HIT;
  s.hitstopTicks = Math.max(s.hitstopTicks, heavy ? C.HEAVY_HITSTOP : hit.hitstopTicks);
  events?.push({
    type: 'hit', attacker: p.attacker, target: targetIdx, x: p.x, y: p.y, power: mag, angle: hit.angleDeg,
    facing: p.facing, damage: hit.damage, source: p.source, heavy,
  });
}

const touches = (x: number, y: number, hw: number, hh: number, t: FighterState): boolean =>
  Math.abs(x - t.x) <= hw + C.HURT_HALF_W && Math.abs(y - (t.y - C.HURT_H / 2)) <= hh + C.HURT_H / 2;

/** Tick dalam fase active, atau -1 kalau hitbox tidak aktif. */
export function activeTick(f: FighterState): number {
  if (!f.moveId) return -1;
  const mv = getMove(f.id, f.weapon, f.moveId);
  if (f.moveId === 'ground_pound') return f.poundLanded || f.moveTick < mv.startupTicks ? -1 : 0;
  const t = f.moveTick - mv.startupTicks;
  return t >= 0 && t < mv.activeTicks ? t : -1;
}

/** Kumpulkan semua hit tick ini dulu, lalu terapkan bersama: trade adil untuk P1 dan P2. */
export function resolveHits(s: GameState, events?: SimEvent[]): void {
  const pending: PendingHit[] = [];
  for (const i of [0, 1] as const) {
    const a = s.fighters[i];
    const t = s.fighters[1 - i];
    if (t.state === 'DEAD_WAIT' || t.invulnTicks > 0) continue;

    const at = activeTick(a);
    if (at >= 0 && a.moveId) {
      const mv = getMove(a.id, a.weapon, a.moveId);
      for (const hit of mv.hitboxes) {
        if ((a.hitGroupMask >> hit.hitGroup) & 1 || at < hit.activeFrom || at > hit.activeTo) continue;
        const x = a.x + a.facing * hit.offsetX;
        const y = a.y + hit.offsetY;
        if (!touches(x, y, hit.halfW, hit.halfH, t)) continue;
        a.hitGroupMask |= 1 << hit.hitGroup;
        pending.push({
          attacker: i, hit, facing: a.facing, serial: a.attackSerial, source: a.moveId,
          x: idiv(x + t.x, 2), y: idiv(y + t.y - C.HURT_H / 2, 2),
        });
        if (mv.onHitSelfVy) a.vy = mv.onHitSelfVy;
        break;
      }
    }

    const e = a.entity;
    if (e.kind !== 'none' && e.armTicks === 0) {
      const { hit } = ENTITIES[e.kind];
      if (touches(e.x, e.y, hit.halfW, hit.halfH, t)) {
        const facing = e.kind === 'cone' ? (t.x >= e.x ? 1 : -1) : e.facing;
        pending.push({ attacker: i, hit, facing, serial: e.serial, source: e.kind, x: e.x, y: e.y });
        a.entity = noEntity();
      }
    }

    for (const k of [0, 1] as const) {
      const d = s.drops[k];
      if (d.mode !== 'thrown' || d.owner !== i || !touches(d.x, d.y, THROW_HIT.halfW, THROW_HIT.halfH, t)) continue;
      pending.push({ attacker: i, hit: THROW_HIT, facing: d.facing, serial: d.serial, source: 'throw', x: d.x, y: d.y });
      s.drops[k] = noDrop();
    }
  }
  for (const p of pending) applyHit(s, p, events);
}
