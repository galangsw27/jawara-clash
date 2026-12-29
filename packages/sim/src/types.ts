export type FighterId = 'gatotkaca' | 'si_pitung' | 'bu_matic' | 'kang_parkir';
export const FIGHTER_IDS: readonly FighterId[] = ['gatotkaca', 'si_pitung', 'bu_matic', 'kang_parkir'];

export type WeaponArchetype = 'unarmed' | 'golok' | 'bambu';
export const WEAPONS: readonly WeaponArchetype[] = ['unarmed', 'golok', 'bambu'];

export type MoveId =
  | 'nlight' | 'slight' | 'dlight' | 'nair' | 'sair' | 'dair'
  | 'recovery' | 'ground_pound' | 'nsig' | 'ssig' | 'dsig';
export const MOVE_IDS: readonly MoveId[] = [
  'nlight', 'slight', 'dlight', 'nair', 'sair', 'dair', 'recovery', 'ground_pound', 'nsig', 'ssig', 'dsig',
];

export type FighterActionState =
  | 'IDLE' | 'RUN' | 'JUMP_SQUAT' | 'JUMP' | 'FALL' | 'WALL_SLIDE' | 'DODGE'
  | 'ATTACK_STARTUP' | 'ATTACK_ACTIVE' | 'ATTACK_RECOVERY' | 'HITSTUN' | 'DEAD_WAIT' | 'TAUNT';
export const ACTION_STATES: readonly FighterActionState[] = [
  'IDLE', 'RUN', 'JUMP_SQUAT', 'JUMP', 'FALL', 'WALL_SLIDE', 'DODGE',
  'ATTACK_STARTUP', 'ATTACK_ACTIVE', 'ATTACK_RECOVERY', 'HITSTUN', 'DEAD_WAIT', 'TAUNT',
];

export const INPUT = {
  LEFT: 1, RIGHT: 2, UP: 4, DOWN: 8, JUMP: 16, LIGHT: 32, SIG: 64, DODGE: 128, PICKUP: 256, TAUNT: 512,
} as const;
export const INPUT_MASK = 1023;

export interface HitboxDef {
  activeFrom: number;
  activeTo: number;
  hitGroup: number;
  offsetX: number;
  offsetY: number;
  halfW: number;
  halfH: number;
  damage: number;
  baseForce: number;
  forceScale: number;
  angleDeg: number;
  baseHitstun: number;
  hitstopTicks: number;
}

export type EntityKind = 'sandal' | 'cone';

export interface MoveFrameData {
  startupTicks: number;
  activeTicks: number;
  recoveryTicks: number;
  selfVxByPhase?: readonly [number, number, number];
  launchVy?: number;
  fallVy?: number;
  onHitSelfVy?: number;
  spawnsEntity?: EntityKind;
  hitboxes: readonly HitboxDef[];
}

export interface FighterStats { str: number; dex: number; def: number; spd: number }

export interface SignatureEntityState {
  kind: 'none' | EntityKind;
  x: number; y: number; vx: number; vy: number;
  ttlTicks: number;
  armTicks: number;
  facing: 1 | -1;
  serial: number;
}

export interface FighterState {
  id: FighterId;
  x: number; y: number; vx: number; vy: number;
  facing: 1 | -1;
  state: FighterActionState;
  stateTick: number;
  moveId: MoveId | null;
  moveTick: number;
  attackSerial: number;
  hitGroupMask: number;
  /** Ground Pound: 0 sebelum/selama jatuh, 1 setelah mendarat atau batas 70 tick. */
  poundLanded: number;
  damageFixed: number;
  stocks: number;
  weapon: WeaponArchetype;
  grounded: boolean;
  onPlatform: boolean;
  jumpsLeft: number;
  recoveryAvailable: boolean;
  airDodgeAvailable: boolean;
  /** Arah dash darat; 0 untuk spot/air dodge. */
  dashDir: -1 | 0 | 1;
  wallSide: -1 | 0 | 1;
  wallTouches: number;
  dodgeCooldownTicks: number;
  hitstunTicks: number;
  comboCount: number;
  lastHitSerial: number;
  platformDropTicks: number;
  prevInput: number;
  bufferedAction: number;
  bufferedDir: number;
  bufferTicks: number;
  invulnTicks: number;
  entity: SignatureEntityState;
}

export interface WeaponDropState {
  mode: 'none' | 'falling' | 'ground' | 'thrown';
  archetype: WeaponArchetype;
  x: number; y: number; vx: number; vy: number;
  owner: -1 | 0 | 1;
  facing: 1 | -1;
  serial: number;
  ttlTicks: number;
}

export type Phase = 'WARMUP' | 'FIGHT' | 'SUDDEN_DEATH' | 'MATCH_OVER';
export const PHASES: readonly Phase[] = ['WARMUP', 'FIGHT', 'SUDDEN_DEATH', 'MATCH_OVER'];

export interface GameState {
  tick: number;
  rngState: number;
  timerTicks: number;
  hitstopTicks: number;
  phase: Phase;
  phaseTick: number;
  /** Tick sejak fase FIGHT dimulai, tidak bertambah selama hitstop. Dipakai jadwal senjata. */
  fightTick: number;
  /** -1 belum ada, 0/1 pemenang, 2 seri. */
  winner: -1 | 0 | 1 | 2;
  /** false = hanya Golok yang jatuh (playtest pertama, U2). */
  bambuEnabled: boolean;
  fighters: [FighterState, FighterState];
  drops: [WeaponDropState, WeaponDropState];
}

/** Kejadian per tick untuk lapisan presentasi. Tidak dibaca balik oleh simulasi. */
export type SimEvent =
  | { type: 'hit'; attacker: 0 | 1; target: 0 | 1; x: number; y: number; power: number; angle: number; facing: 1 | -1; damage: number; source: MoveId | EntityKind | 'throw'; heavy: boolean }
  | { type: 'ko'; target: 0 | 1; x: number; y: number; launched: boolean }
  | { type: 'move'; fighter: 0 | 1; move: MoveId }
  | { type: 'jump' | 'airjump' | 'walljump' | 'land' | 'dodge' | 'dash' | 'taunt' | 'pickup' | 'throw' | 'respawn' | 'pound_land'; fighter: 0 | 1 }
  | { type: 'drop' }
  | { type: 'sudden_death' }
  | { type: 'over' };
