import * as A from './arena.ts';
import * as C from './constants.ts';
import { FIGHTERS } from './fighters.ts';
import { approach, clamp, idiv, sign } from './fixedMath.ts';
import { getMove } from './moves.ts';
import { INPUT, type FighterState, type SimEvent } from './types.ts';

export const isFree = (f: FighterState): boolean =>
  f.state === 'IDLE' || f.state === 'RUN' || f.state === 'JUMP' || f.state === 'FALL' || f.state === 'WALL_SLIDE';
export const isAttacking = (f: FighterState): boolean =>
  f.state === 'ATTACK_STARTUP' || f.state === 'ATTACK_ACTIVE' || f.state === 'ATTACK_RECOVERY';
export const dirOf = (input: number): -1 | 0 | 1 =>
  sign((input & INPUT.RIGHT ? 1 : 0) - (input & INPUT.LEFT ? 1 : 0));

function refreshOnLand(f: FighterState): void {
  f.vy = 0;
  f.grounded = true;
  f.jumpsLeft = C.AIR_JUMPS;
  f.recoveryAvailable = true;
  f.airDodgeAvailable = true;
  f.wallTouches = 0;
  f.wallSide = 0;
  if (f.moveId === 'ground_pound' && !f.poundLanded) {
    f.poundLanded = 1;
    f.moveTick = 0;
  }
}

/** Kecepatan dari state dan input, lalu gravitasi. */
function accelerate(f: FighterState, input: number): void {
  const dir = dirOf(input);
  const spd = FIGHTERS[f.id].spd - 5;
  let gravity = C.GRAVITY;
  let cap = C.TERMINAL_VELOCITY;

  if (isFree(f)) {
    const max = f.grounded ? C.RUN_SPEED + spd * C.RUN_SPEED_PER_SPD : C.AIR_SPEED + spd * C.AIR_SPEED_PER_SPD;
    if (dir) {
      f.vx = approach(f.vx, dir * max, f.grounded ? C.RUN_ACCEL : C.AIR_ACCEL);
      f.facing = dir;
    } else f.vx = approach(f.vx, 0, f.grounded ? C.GROUND_FRICTION : C.AIR_FRICTION);
    if (!f.grounded && input & INPUT.DOWN) {
      cap = C.FAST_FALL_VELOCITY;
      if (f.vy > 0) gravity *= 2;
    }
  } else if (f.state === 'HITSTUN') {
    f.vx = idiv(f.vx * C.AIR_DRAG, 1000);
    f.vy = idiv(f.vy * C.AIR_DRAG, 1000);
    gravity = C.KB_GRAVITY;
    cap = C.KNOCKBACK_MAX;
  } else if (f.state === 'DODGE') {
    if (f.dashDir) f.vx = f.dashDir * C.DASH_SPEED;
    else if (f.grounded) f.vx = 0;
    else {
      gravity = 0;
      f.vx = idiv(f.vx * C.AIR_DODGE_DRAG, 1000);
      f.vy = idiv(f.vy * C.AIR_DODGE_DRAG, 1000);
    }
  } else if (f.moveId) {
    const mv = getMove(f.id, f.weapon, f.moveId);
    if (f.moveId === 'ground_pound') {
      if (!f.poundLanded) {
        f.vx = 0;
        gravity = 0;
        cap = C.KNOCKBACK_MAX;
        f.vy = f.moveTick < mv.startupTicks ? 0 : mv.fallVy!;
      } else if (f.grounded) f.vx = approach(f.vx, 0, C.GROUND_FRICTION);
    } else {
      const phase = f.moveTick < mv.startupTicks ? 0 : f.moveTick < mv.startupTicks + mv.activeTicks ? 1 : 2;
      if (mv.selfVxByPhase) f.vx = f.facing * mv.selfVxByPhase[phase] + 0;
      else if (f.grounded) f.vx = approach(f.vx, 0, C.GROUND_FRICTION);
      else if (dir) f.vx = approach(f.vx, dir * 6000, 300);
      if (mv.launchVy) {
        if (phase === 0) {
          f.vy = idiv(f.vy, 2);
          gravity = 0;
        } else if (f.moveTick === mv.startupTicks) f.vy = mv.launchVy;
      }
    }
  } else if (f.grounded) f.vx = approach(f.vx, 0, C.GROUND_FRICTION);

  if (f.grounded) f.vy = 0;
  else {
    f.vy = Math.min(cap, f.vy + gravity);
    if (f.wallSide && f.vy > C.WALL_SLIDE_VELOCITY) f.vy = C.WALL_SLIDE_VELOCITY;
  }
}

/** Signature dan ancang-ancang lompat tidak boleh membuat pemakainya jatuh dari tepi. */
const holdsEdge = (f: FighterState): boolean =>
  f.state === 'JUMP_SQUAT' || f.moveId === 'nsig' || f.moveId === 'ssig' || f.moveId === 'dsig';

export function moveFighter(f: FighterState, idx: 0 | 1, input: number, events?: SimEvent[]): void {
  accelerate(f, input);
  const px = f.x;
  const py = f.y;
  f.x += f.vx;
  f.y += f.vy;

  if (f.grounded) {
    const plat = f.onPlatform ? A.platformAt(px) ?? A.PLATFORMS[px < 0 ? 0 : 1] : ([-A.FLOOR_X, A.FLOOR_X] as const);
    if (f.x < plat[0] || f.x > plat[1]) {
      if (holdsEdge(f)) {
        f.x = clamp(f.x, plat[0], plat[1]);
        f.vx = 0; // Sisa laju tidak boleh menggeser petarung keluar setelah jurus selesai
      } else {
        f.grounded = false;
        f.onPlatform = false;
      }
    }
    return;
  }

  const wasWall = f.wallSide !== 0;
  const stunned = f.state === 'HITSTUN';
  f.wallSide = 0;

  if (py <= A.FLOOR_Y && f.y >= A.FLOOR_Y && Math.abs(f.x) <= A.FLOOR_X) {
    const speed = f.vy;
    f.y = A.FLOOR_Y;
    if (stunned && speed > 6000) f.vy = -idiv(speed * 600, 1000);
    else if (stunned) {
      f.vy = 0;
      f.vx = idiv(f.vx * 900, 1000);
      if (f.stateTick + 1 >= f.hitstunTicks) refreshOnLand(f);
    } else {
      const pound = f.moveId === 'ground_pound' && !f.poundLanded;
      refreshOnLand(f);
      f.onPlatform = false;
      events?.push({ type: pound ? 'pound_land' : 'land', fighter: idx });
    }
    return;
  }

  const pounding = f.moveId === 'ground_pound' && !f.poundLanded;
  if (
    f.vy > 0 && !stunned && !pounding && !(input & INPUT.DOWN) &&
    py <= A.PLATFORM_Y && f.y >= A.PLATFORM_Y && A.platformAt(f.x)
  ) {
    f.y = A.PLATFORM_Y;
    refreshOnLand(f);
    f.onPlatform = true;
    events?.push({ type: 'land', fighter: idx });
    return;
  }

  // Badan pelataran padat
  const edge = A.FLOOR_X + C.HURT_HALF_W;
  if (f.y > A.FLOOR_Y && f.y - C.HURT_H < A.BODY_BOTTOM && Math.abs(f.x) < edge) {
    if (py - C.HURT_H >= A.BODY_BOTTOM) {
      f.y = A.BODY_BOTTOM + C.HURT_H;
      f.vy = 0;
      return;
    }
    const side: 1 | -1 = f.x > 0 ? 1 : -1;
    // Datang dari samping: tertahan di dinding. Terpeleset dari atas: didorong keluar pelan supaya tidak meloncat.
    if (Math.abs(px) >= edge) f.x = side * edge;
    else f.x = side * Math.min(edge, Math.abs(f.x) + 6000);
    if (stunned) f.vx = -idiv(f.vx, 2) + 0;
    else {
      f.vx = 0;
      if (isFree(f) && dirOf(input) === -side && (wasWall || f.wallTouches < C.MAX_WALL_TOUCHES)) {
        f.wallSide = -side as -1 | 1;
        f.facing = f.wallSide;
        if (!wasWall) {
          f.wallTouches++;
          f.jumpsLeft = C.AIR_JUMPS;
        }
      }
    }
  }
}
