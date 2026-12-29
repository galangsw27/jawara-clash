import * as A from './arena.ts';
import { resolveHits } from './combat.ts';
import * as C from './constants.ts';
import { idiv, sign } from './fixedMath.ts';
import { ENTITIES, getMove, recoveryTicks } from './moves.ts';
import { dirOf, isAttacking, isFree, moveFighter } from './physics.ts';
import { nextRng } from './rng.ts';
import { cloneState } from './snapshot.ts';
import { createFighter, noDrop, noEntity } from './state.ts';
import { INPUT, INPUT_MASK, type FighterState, type GameState, type MoveId, type SimEvent } from './types.ts';

type Idx = 0 | 1;
// Prioritas kalau beberapa tombol ditekan di tick yang sama
const ACTIONS = [INPUT.LIGHT, INPUT.SIG, INPUT.DODGE, INPUT.JUMP, INPUT.PICKUP, INPUT.TAUNT];

const random = (s: GameState): number => (s.rngState = nextRng(s.rngState));

function readInput(f: FighterState, input: number): void {
  const pressed = input & ~f.prevInput;
  const action = ACTIONS.find((a) => pressed & a);
  if (action) {
    f.bufferedAction = action;
    f.bufferedDir = input & 15;
    f.bufferTicks = C.BUFFER_TICKS;
  }
  if (pressed & INPUT.DOWN && f.onPlatform && f.grounded) f.platformDropTicks = C.PLATFORM_DROP_DELAY;
  f.prevInput = input;
}

function startMove(f: FighterState, idx: Idx, id: MoveId, events?: SimEvent[]): void {
  f.state = 'ATTACK_STARTUP';
  f.stateTick = 0;
  f.moveId = id;
  f.moveTick = 0;
  f.attackSerial++;
  f.hitGroupMask = 0;
  f.poundLanded = 0;
  f.invulnTicks = 0; // Kebal respawn hilang begitu menyerang
  events?.push({ type: 'move', fighter: idx, move: id });
}

/** Jalankan aksi di buffer. Dipanggil hanya saat petarung bebas. */
function act(s: GameState, idx: Idx, events?: SimEvent[]): void {
  const f = s.fighters[idx];
  if (f.bufferTicks <= 0 || !f.bufferedAction) return;
  const dir = dirOf(f.bufferedDir);
  const down = (f.bufferedDir & INPUT.DOWN) !== 0;
  switch (f.bufferedAction) {
    case INPUT.JUMP:
      if (f.grounded) {
        f.state = 'JUMP_SQUAT';
        f.stateTick = 0;
      } else if (f.wallSide) {
        f.vx = -f.wallSide * C.WALL_JUMP_VX;
        f.vy = C.WALL_JUMP_VY;
        f.facing = -f.wallSide as 1 | -1;
        f.wallSide = 0;
        events?.push({ type: 'walljump', fighter: idx });
      } else if (f.jumpsLeft > 0) {
        f.jumpsLeft--;
        f.vy = C.AIR_JUMP_VELOCITY;
        events?.push({ type: 'airjump', fighter: idx });
      } else return;
      break;
    case INPUT.DODGE:
      if (f.dodgeCooldownTicks > 0 || (!f.grounded && !f.airDodgeAvailable)) return;
      f.state = 'DODGE';
      f.stateTick = 0;
      f.dodgeCooldownTicks = C.DODGE_COOLDOWN;
      if (f.grounded && dir) {
        f.dashDir = dir;
        f.facing = dir;
        f.invulnTicks = Math.max(f.invulnTicks, C.DASH_INVULN);
        events?.push({ type: 'dash', fighter: idx });
      } else {
        f.dashDir = 0;
        f.invulnTicks = Math.max(f.invulnTicks, C.DODGE_INVULN);
        if (!f.grounded) {
          f.airDodgeAvailable = false;
          f.wallSide = 0;
          f.vx = dir * C.AIR_DODGE_SPEED;
          f.vy = ((down ? 1 : 0) - (f.bufferedDir & INPUT.UP ? 1 : 0)) * C.AIR_DODGE_SPEED;
        }
        events?.push({ type: 'dodge', fighter: idx });
      }
      break;
    case INPUT.LIGHT:
      if (dir) f.facing = dir;
      startMove(f, idx, f.grounded ? (down ? 'dlight' : dir ? 'slight' : 'nlight') : down ? 'dair' : dir ? 'sair' : 'nair', events);
      break;
    case INPUT.SIG:
      if (dir) f.facing = dir;
      if (f.grounded) startMove(f, idx, down ? 'dsig' : dir ? 'ssig' : 'nsig', events);
      else if (down) startMove(f, idx, 'ground_pound', events);
      else if (f.recoveryAvailable) {
        f.recoveryAvailable = false;
        startMove(f, idx, 'recovery', events);
      } else return;
      break;
    case INPUT.TAUNT:
      if (!f.grounded) return;
      f.state = 'TAUNT';
      f.stateTick = 0;
      events?.push({ type: 'taunt', fighter: idx });
      break;
    case INPUT.PICKUP:
      return; // Ditangani resolvePickups, karena perlu melihat kedua petarung
  }
  f.bufferTicks = 0;
  f.bufferedAction = 0;
  f.platformDropTicks = 0;
}

/** Kuadrat jarak senjata ke badan petarung, atau -1 kalau di luar radius. */
export function pickupDistance(s: GameState, idx: Idx, k: Idx): number {
  const d = s.drops[k];
  const f = s.fighters[idx];
  if (d.mode !== 'falling' && d.mode !== 'ground') return -1;
  const dx = d.x - f.x;
  const dy = d.y > f.y ? d.y - f.y : d.y < f.y - C.HURT_H ? f.y - C.HURT_H - d.y : 0;
  const sq = dx * dx + dy * dy;
  return sq <= C.PICKUP_RADIUS * C.PICKUP_RADIUS ? sq : -1;
}

function throwWeapon(s: GameState, idx: Idx, events?: SimEvent[]): void {
  const f = s.fighters[idx];
  const dir = dirOf(f.bufferedDir);
  const vertical = dir ? 0 : (f.bufferedDir & INPUT.DOWN ? 1 : 0) - (f.bufferedDir & INPUT.UP ? 1 : 0);
  if (dir) f.facing = dir;
  // Kedua slot penuh: buang senjata tergeletak yang umurnya paling pendek
  let slot: Idx = s.drops[0].mode === 'none' ? 0 : 1;
  if (s.drops[slot].mode !== 'none') slot = s.drops[0].ttlTicks <= s.drops[1].ttlTicks ? 0 : 1;
  f.attackSerial++;
  f.invulnTicks = 0;
  s.drops[slot] = {
    mode: 'thrown', archetype: f.weapon, x: f.x + (vertical ? 0 : f.facing * 30000), y: f.y - 50000,
    vx: vertical ? 0 : f.facing * C.THROW_SPEED, vy: vertical * C.THROW_SPEED + 0,
    owner: idx, facing: f.facing, serial: f.attackSerial, ttlTicks: C.THROW_TTL,
  };
  f.weapon = 'unarmed';
  events?.push({ type: 'throw', fighter: idx });
}

function resolvePickups(s: GameState, events?: SimEvent[]): void {
  const want = ([0, 1] as const).map((i) => {
    const f = s.fighters[i];
    return isFree(f) && f.bufferTicks > 0 && f.bufferedAction === INPUT.PICKUP;
  });
  if (!want[0] && !want[1]) return;
  const target: (Idx | -1)[] = [-1, -1];
  const dist = [0, 0];
  for (const i of [0, 1] as const) {
    if (!want[i]) continue;
    const f = s.fighters[i];
    for (const k of [0, 1] as const) {
      const q = pickupDistance(s, i, k);
      if (q < 0) continue;
      // Menukar dengan jenis yang sama tidak ada gunanya, jadi dianggap lempar
      if (f.weapon !== 'unarmed' && (f.bufferedDir !== 0 || s.drops[k].archetype === f.weapon)) continue;
      if (target[i] === -1 || q < dist[i]) {
        target[i] = k;
        dist[i] = q;
      }
    }
  }
  if (target[0] !== -1 && target[0] === target[1]) {
    const winner = dist[0] === dist[1] ? random(s) & 1 : dist[0] < dist[1] ? 0 : 1;
    target[1 - winner] = -1;
    want[1 - winner] = false;
  }
  for (const i of [0, 1] as const) {
    if (!want[i]) continue;
    const f = s.fighters[i];
    const k = target[i];
    if (k !== -1) {
      const old = f.weapon;
      f.weapon = s.drops[k].archetype;
      s.drops[k] = old === 'unarmed' ? noDrop() : { ...noDrop(), mode: 'falling', archetype: old, x: f.x, y: f.y, ttlTicks: C.DROP_TTL };
      events?.push({ type: 'pickup', fighter: i });
    } else if (f.weapon !== 'unarmed') throwWeapon(s, i, events);
    else continue; // Belum ada yang bisa diambil: tetap di buffer
    f.bufferTicks = 0;
    f.bufferedAction = 0;
  }
}

function stepDrops(s: GameState, events?: SimEvent[]): void {
  const n = s.fightTick - C.DROP_FIRST_TICK;
  if (n >= 0 && n % C.DROP_INTERVAL === 0) {
    const x = n === 0 ? 0 : ((random(s) % 561) - 280) * 1000;
    const archetype = s.bambuEnabled && random(s) & 1 ? 'bambu' : 'golok';
    const slot = s.drops.findIndex((d) => d.mode === 'none');
    if (slot >= 0) {
      s.drops[slot] = { ...noDrop(), mode: 'falling', archetype, x, y: C.DROP_SPAWN_Y, vy: C.DROP_FALL_SPEED, ttlTicks: C.DROP_TTL };
      events?.push({ type: 'drop' });
    }
  }
  for (const k of [0, 1] as const) {
    const d = s.drops[k];
    if (d.mode === 'none') continue;
    d.ttlTicks--;
    if (d.mode === 'falling') {
      d.y += C.DROP_FALL_SPEED;
      const overFloor = Math.abs(d.x) <= A.FLOOR_X && d.y - C.DROP_FALL_SPEED <= A.FLOOR_Y;
      if (overFloor && d.y >= A.FLOOR_Y) {
        d.y = A.FLOOR_Y;
        d.mode = 'ground';
      }
    } else if (d.mode === 'thrown') {
      d.vy += C.THROW_GRAVITY;
      d.x += d.vx;
      d.y += d.vy;
      if (d.y >= A.FLOOR_Y && d.y <= A.BODY_BOTTOM && Math.abs(d.x) <= A.FLOOR_X) d.ttlTicks = 0;
    }
    if (d.ttlTicks <= 0) s.drops[k] = noDrop();
  }
}

function respawn(s: GameState, idx: Idx, events?: SimEvent[]): void {
  const f = s.fighters[idx];
  const x = s.fighters[1 - idx].x > 0 ? -A.SPAWN_X : A.SPAWN_X;
  const fresh = createFighter(f.id, x);
  Object.assign(f, fresh, {
    y: A.RESPAWN_Y, stocks: f.stocks, attackSerial: f.attackSerial, prevInput: f.prevInput, invulnTicks: C.RESPAWN_INVULN,
  });
  events?.push({ type: 'respawn', fighter: idx });
}

/** Timer dan transisi state di awal tick. */
function advanceState(s: GameState, idx: Idx, events?: SimEvent[]): void {
  const f = s.fighters[idx];
  if (f.bufferTicks > 0 && --f.bufferTicks === 0) f.bufferedAction = 0;
  if (f.dodgeCooldownTicks > 0) f.dodgeCooldownTicks--;
  if (f.invulnTicks > 0) f.invulnTicks--;
  f.stateTick++;
  if (f.platformDropTicks > 0 && --f.platformDropTicks === 0 && f.onPlatform && isFree(f)) {
    f.grounded = false;
    f.onPlatform = false;
    f.y += 1000;
    f.vy = 2000;
  }
  const free = (): void => {
    f.state = f.grounded ? 'IDLE' : 'FALL';
    f.stateTick = 0;
    f.moveId = null;
    f.moveTick = 0;
  };
  if (f.state === 'JUMP_SQUAT' && f.stateTick >= C.JUMP_SQUAT_TICKS) {
    free();
    f.grounded = false;
    f.onPlatform = false;
    f.vy = C.JUMP_VELOCITY;
    events?.push({ type: 'jump', fighter: idx });
  } else if (f.state === 'DODGE' && f.stateTick >= (f.dashDir ? C.DASH_TICKS : C.DODGE_TICKS)) free();
  else if (f.state === 'TAUNT' && f.stateTick >= C.TAUNT_TICKS) free();
  else if (f.state === 'HITSTUN' && f.stateTick >= f.hitstunTicks) {
    free();
    f.comboCount = 0;
  } else if (f.moveId) {
    f.moveTick++;
    const mv = getMove(f.id, f.weapon, f.moveId);
    const rec = recoveryTicks(f.id, f.moveId, mv);
    if (f.moveId === 'ground_pound') {
      if (!f.poundLanded && f.moveTick > C.GROUND_POUND_MAX_FALL) {
        f.poundLanded = 1;
        f.moveTick = 0;
      } else if (f.poundLanded && f.moveTick >= rec) free();
    } else if (f.moveTick >= mv.startupTicks + mv.activeTicks + rec) free();
  }
}

function spawnEntity(f: FighterState): void {
  if (!f.moveId) return;
  const mv = getMove(f.id, f.weapon, f.moveId);
  if (!mv.spawnsEntity || f.moveTick !== mv.startupTicks) return;
  const def = ENTITIES[mv.spawnsEntity];
  f.entity = {
    kind: mv.spawnsEntity, x: f.x + f.facing * def.offsetX, y: f.y - def.hit.halfH,
    vx: f.facing * def.vx + 0, vy: 0, ttlTicks: def.ttl, armTicks: def.arm, facing: f.facing, serial: f.attackSerial,
  };
}

function stepEntity(f: FighterState, bottom: number): void {
  const e = f.entity;
  if (e.kind === 'none') return;
  e.ttlTicks--;
  if (e.armTicks > 0) e.armTicks--;
  if (e.kind === 'sandal') {
    const onWing = e.vy === 0 && e.y < A.PLATFORM_Y;
    e.x += e.vx;
    const supported = e.vy === 0 && (onWing ? A.platformAt(e.x) !== undefined : Math.abs(e.x) <= A.FLOOR_X);
    if (!supported) {
      const py = e.y;
      e.vy += C.GRAVITY;
      e.y += e.vy;
      const rest = A.FLOOR_Y - ENTITIES.sandal.hit.halfH;
      if (py <= rest && e.y >= rest && Math.abs(e.x) <= A.FLOOR_X) {
        e.y = rest;
        e.vy = 0;
      }
    }
  }
  if (e.ttlTicks <= 0 || e.y > bottom) f.entity = noEntity();
}

/** Nama state untuk renderer dan bot, diturunkan dari kondisi akhir tick. */
function relabel(f: FighterState, input: number): void {
  let next = f.state;
  if (isFree(f)) {
    if (f.grounded) next = f.vx !== 0 && dirOf(input) ? 'RUN' : 'IDLE';
    else next = f.wallSide ? 'WALL_SLIDE' : f.vy < 0 ? 'JUMP' : 'FALL';
  } else if (f.moveId) {
    const mv = getMove(f.id, f.weapon, f.moveId);
    if (f.moveId === 'ground_pound') next = f.poundLanded ? 'ATTACK_RECOVERY' : f.moveTick < mv.startupTicks ? 'ATTACK_STARTUP' : 'ATTACK_ACTIVE';
    else next = f.moveTick < mv.startupTicks ? 'ATTACK_STARTUP' : f.moveTick < mv.startupTicks + mv.activeTicks ? 'ATTACK_ACTIVE' : 'ATTACK_RECOVERY';
  }
  if (next !== f.state) {
    f.state = next;
    f.stateTick = 0;
  }
}

function suddenDeath(s: GameState, events?: SimEvent[]): void {
  s.phase = 'SUDDEN_DEATH';
  s.phaseTick = 0;
  s.timerTicks = C.SUDDEN_DEATH_TICKS;
  s.hitstopTicks = 0;
  s.drops = [noDrop(), noDrop()];
  for (const i of [0, 1] as const) {
    const f = s.fighters[i];
    Object.assign(f, createFighter(f.id, i ? A.SPAWN_X : -A.SPAWN_X), {
      weapon: f.weapon, stocks: 1, damageFixed: C.SUDDEN_DEATH_DAMAGE, attackSerial: f.attackSerial, prevInput: f.prevInput,
    });
  }
  events?.push({ type: 'sudden_death' });
}

function finish(s: GameState, winner: 0 | 1 | 2, events?: SimEvent[]): void {
  s.phase = 'MATCH_OVER';
  s.phaseTick = 0;
  s.winner = winner;
  events?.push({ type: 'over' });
}

function checkKo(s: GameState, events?: SimEvent[]): void {
  const zone = s.phase === 'SUDDEN_DEATH' ? A.BLAST_SUDDEN : A.BLAST;
  for (const i of [0, 1] as const) {
    const f = s.fighters[i];
    if (f.state === 'DEAD_WAIT' || (Math.abs(f.x) <= zone.x && f.y >= zone.top && f.y <= zone.bottom)) continue;
    events?.push({ type: 'ko', target: i, x: f.x, y: f.y, launched: f.state === 'HITSTUN' });
    f.stocks--;
    f.state = 'DEAD_WAIT';
    f.stateTick = 0;
    f.moveId = null;
    f.vx = 0;
    f.vy = 0;
    f.weapon = 'unarmed';
    f.wallSide = 0;
    f.grounded = false;
    f.onPlatform = false;
    f.entity = noEntity();
  }
  const [a, b] = s.fighters;
  if (a.stocks <= 0 && b.stocks <= 0) {
    if (s.phase === 'SUDDEN_DEATH') finish(s, 2, events);
    else suddenDeath(s, events);
  } else if (a.stocks <= 0 || b.stocks <= 0) finish(s, a.stocks > 0 ? 0 : 1, events);
  else if (s.timerTicks <= 0) {
    if (s.phase === 'SUDDEN_DEATH') {
      const diff = sign(a.damageFixed - b.damageFixed);
      finish(s, diff === 0 ? 2 : diff < 0 ? 0 : 1, events);
    } else if (a.stocks !== b.stocks) finish(s, a.stocks > b.stocks ? 0 : 1, events);
    else suddenDeath(s, events);
  }
}

/** Majukan simulasi satu tick, mengubah s langsung. */
export function advance(s: GameState, input1: number, input2: number, events?: SimEvent[]): void {
  const inputs = [input1 & INPUT_MASK, input2 & INPUT_MASK];
  s.tick++;
  if (s.phase === 'MATCH_OVER') {
    s.phaseTick++;
    return;
  }
  if (s.phase === 'WARMUP') {
    for (const i of [0, 1] as const) {
      s.fighters[i].prevInput = inputs[i];
      moveFighter(s.fighters[i], i, 0);
      relabel(s.fighters[i], 0);
      s.fighters[i].stateTick++;
    }
    if (++s.phaseTick >= C.WARMUP_TICKS) {
      s.phase = 'FIGHT';
      s.phaseTick = 0;
    }
    return;
  }

  for (const i of [0, 1] as const) if (s.fighters[i].state !== 'DEAD_WAIT') readInput(s.fighters[i], inputs[i]);
  if (s.hitstopTicks > 0) {
    s.hitstopTicks--;
    return;
  }
  s.phaseTick++;
  s.timerTicks--;
  stepDrops(s, events);
  s.fightTick++;

  for (const i of [0, 1] as const) {
    const f = s.fighters[i];
    if (f.state === 'DEAD_WAIT') {
      f.prevInput = inputs[i];
      if (++f.stateTick >= C.DEAD_TICKS) respawn(s, i, events);
    } else advanceState(s, i, events);
  }
  resolvePickups(s, events);
  const bottom = s.phase === 'SUDDEN_DEATH' ? A.BLAST_SUDDEN.bottom : A.BLAST.bottom;
  for (const i of [0, 1] as const) {
    const f = s.fighters[i];
    if (f.state === 'DEAD_WAIT') continue;
    if (isFree(f)) act(s, i, events);
    if (isAttacking(f)) spawnEntity(f);
    moveFighter(f, i, inputs[i], events);
    stepEntity(f, bottom);
    relabel(f, inputs[i]);
  }
  resolveHits(s, events);
  checkKo(s, events);
}

/** Versi murni: state lama tidak diubah. */
export function stepMatch(s: GameState, input1: number, input2: number, events?: SimEvent[]): GameState {
  const next = cloneState(s);
  advance(next, input1, input2, events);
  return next;
}

export const timerSeconds = (s: GameState): number => idiv(s.timerTicks + C.TICK_RATE - 1, C.TICK_RATE);
