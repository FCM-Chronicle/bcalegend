export type GamePhase = 'menu' | 'playing' | 'paused' | 'goal' | 'complete';

export type DrillId =
  | 'basic_slalom'
  | 'zigzag_pro'
  | 'dribble_circuit'
  | 'pass_training'
  | 'vs_keeper'
  | 'vs_def_keeper'
  | 'free_shoot';

export interface Vec2 {
  x: number;
  z: number;
}

export interface ConePlacement {
  id: number;
  x: number;
  z: number;
  /** Optional color accent for visual rhythm */
  color?: 'orange' | 'yellow' | 'blue';
  /** Expected side for slalom pass hint ('left' = pass with x < cone.x, 'right' = x > cone.x, 'any' = proximity gate) */
  passSide?: 'left' | 'right' | 'any';
  /** If true, this cone is part of the main sequential slalom path */
  isGate?: boolean;
}

export interface GoalTargetZone {
  id: string;
  label: string;
  x: number;
  y: number;
  radius: number;
  bonusXp: number;
}

export interface PassTargetZone {
  id: number;
  label: string;
  x: number;
  z: number;
  radius: number;
  bonusXp: number;
}

export interface DefenderSpawn {
  x: number;
  z: number;
  speed: number;
  patrolWidth?: number;
}

export interface DrillConfig {
  id: DrillId;
  mode: 'shoot' | 'pass';
  name: string;
  shortName: string;
  difficulty: '입문' | '중급' | '상급' | '자유';
  description: string;
  playerStart: Vec2;
  ballStart: Vec2;
  cones: ConePlacement[];
  targetZones: GoalTargetZone[];
  passTargets?: PassTargetZone[];
  /** Enable active AI diving goalkeeper */
  hasKeeper?: boolean;
  keeperLevel?: 'normal' | 'pro';
  /** Active AI defenders to beat with skill moves or knock-on sprint */
  defenders?: DefenderSpawn[];
  /** Number of goals (or pass hits in pass mode) needed to finish a set (0 = endless free training) */
  targetGoals: number;
  parTimeSec: number;
  requireConesBeforeGoal: boolean;
}

export interface PlayerStats {
  level: number;
  xp: number;
  xpToNext: number;
  dribble: number;   // 1..99
  shooting: number;  // 1..99
  speed: number;     // 1..99
  control: number;   // 1..99
  totalGoals: number;
  totalConesPassed: number;
  bestTimes: Partial<Record<DrillId, number>>;
}

export interface GoalInfo {
  shotSpeedKmh: number;
  shotDistanceM: number;
  elapsedSec: number;
  conesPassed: number;
  totalCones: number;
  conesKnocked: number;
  targetHit: GoalTargetZone | null;
  xpEarned: number;
  isCleanRun: boolean;
  isCurved?: boolean;
}

export type SkillMoveId =
  | 'roulette'
  | 'croqueta'
  | 'elastico'
  | 'ronaldo_chop'
  | 'rainbow'
  | 'knock_on'
  | 'stepover';

import type { PlayerProfile } from './profile';
import type { CareerState } from './career';

export interface HudSnapshot {
  phase: GamePhase;
  drill: DrillConfig;
  elapsedSec: number;
  goalsInSet: number;
  targetGoals: number;
  conesPassed: number;
  totalCones: number;
  conesKnocked: number;
  nextConeIndex: number;
  ballDistanceM: number;
  hasBall: boolean;
  isCharging: boolean;
  chargeRatio: number; // 0..1
  curveInput: number;  // -1 (left curl) .. 0 .. +1 (right curl)
  stamina: number;     // 0..1
  isSprinting: boolean;
  speedBoostRatio: number; // 0..1 active 치달 burst buff
  lastShotSpeedKmh: number;
  combo: number;
  pointerLocked: boolean;
  stats: PlayerStats;
  profile: PlayerProfile;
  career: CareerState;
  lastMatchSummary: {
    homeName: string;
    awayName: string;
    homeScore: number;
    awayScore: number;
    userGoals: number;
    rating: number;
    spEarned: number;
    isLeague: boolean;
    rank: number;
    seasonEnded: boolean;
    wonTitle: boolean;
    leagueName?: string;
    wagePaidK?: number;
  } | null;
  lastGoal: GoalInfo | null;
  /** Active skill move telemetry */
  activeSkillId: SkillMoveId | null;
  activeSkillName: string | null;
  skillCooldownRatio: number; // 0 (ready) .. 1 (cooling)
  skillsUsedCount: number;
  /** Radar coords */
  playerX: number;
  playerZ: number;
  playerYaw: number;
  ballX: number;
  ballZ: number;
  coneStates: Array<{
    x: number;
    z: number;
    passed: boolean;
    knocked: boolean;
    isNext: boolean;
  }>;
  keeperState: { x: number; z: number } | null;
  defenderStates: Array<{ x: number; z: number; stunned: boolean }>;
  matchState: {
    active: boolean;
    homeScore: number;
    awayScore: number;
    timeRemainingSec: number;
    durationSec: number;
    userGoals: number;
    players: Array<{ x: number; z: number; team: 'home' | 'away'; isGk: boolean }>;
    finished: boolean;
    possession: 'user' | 'home' | 'away' | 'loose';
    threatDist: number;
    homeShort: string;
    awayShort: string;
    homeName: string;
    awayName: string;
    homeColor: string;
    awayColor: string;
    carrierName: string | null;
    carrierOvr: number | null;
  } | null;
  dispossessFlash: number; // 0..1 red vignette intensity when losing the ball
  passTargetState: {
    x: number;
    z: number;
    radius: number;
    label: string;
  } | null;
  /** Off-screen ball indicator angle (radians relative to screen up) & visibility */
  ballIndicatorVisible: boolean;
  ballScreenX: number; // -1..1
  ballScreenY: number; // -1..1
  ballInFront: boolean;
  /** Feedback toast */
  toastMessage: string | null;
  toastTone: 'good' | 'warn' | 'info';
  /** Stat level-up notification */
  leveledUp: boolean;
}

export interface InputState {
  forward: number; // -1..1
  right: number;   // -1..1
  sprint: boolean;
  curveDir: number; // -1 (Q: left curl) | 0 | +1 (E: right curl)
  lookDeltaX: number;
  lookDeltaY: number;
  chargePressed: boolean;
  chargeJustPressed: boolean;
  chargeJustReleased: boolean;
  chargeDuration: number; // seconds held
  resetBallPressed: boolean;
  callPassPressed: boolean;
  loftPassPressed: boolean;
  skillRequested: SkillMoveId | null;
  pointerLocked: boolean;
  isTouchDevice: boolean;
}
