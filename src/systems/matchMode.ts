import * as THREE from 'three';
import { BALL, GOAL, MATCH_PITCH, PLAYER } from '../core/constants';
import { simulateScore, type SquadRole, type SquadRoleInfo } from '../core/career';
import { getClubTactics, HOME_433, type TacticalProfile } from '../data/formations';
import {
  buildClubFormation,
  getClubById,
  getStadiumTierForLeague,
  resolveTeamKits,
  type RealClub,
  type StadiumTier,
} from '../data/realTeams';
import type { SoccerBall } from '../entities/ball';
import type { PlayerController } from '../entities/player';
import {
  createBackPrintMaterial,
  createTeamKitMats,
  generateAppearance,
  getJerseyFabricMaterial,
  MatchAIPlayer,
  pickExpression,
} from '../entities/matchPlayer';
import {
  assembleR15Rig,
  computeGroundShiftY,
  getHairMaterial,
  getSkinMaterial,
  sampleLocomotionPose,
  SHARED_PLAYER_GEO,
} from '../entities/playerModel';
import { getClubKitUrl } from '../entities/realKitLoader';
import type { MatchPlayStyle, SkillMoveId, VolleyStyle } from '../core/types';
import { MatchStadium } from '../world/matchPitch';

export interface UserAvatarRig {
  group: THREE.Group;
  body: THREE.Group;
  /** Waist pivot at y=0.84 so torso lean & twist never tilt the grounded legs */
  upperBody: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftShin: THREE.Group;
  rightShin: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftFore: THREE.Group;
  rightFore: THREE.Group;
  jerseyMat: THREE.MeshStandardMaterial;
  skinMat: THREE.MeshStandardMaterial;
  jerseyMeshes: THREE.Mesh[];
  shirtOverlayMeshes: THREE.Mesh[];
  heldJersey: THREE.Group;
  setShirtless: (shirtless: boolean) => void;
}

export function buildUserAvatarRig(
  jerseyHex: number,
  shortsHex: number,
  sockHex: number,
  bootHex = 0xff5a1f,
  userName = 'Striker',
  league?: string,
  shirtNumber = 9,
  kitUrl?: string
): UserAvatarRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const upperBody = new THREE.Group();
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();
  const leftShin = new THREE.Group();
  const rightShin = new THREE.Group();
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  const leftFore = new THREE.Group();
  const rightFore = new THREE.Group();

  const appearance = generateAppearance(userName, 'FW', league);
  body.scale.set(appearance.widthScale, appearance.heightScale, appearance.widthScale);

  const skinMat = getSkinMaterial(appearance.skinColor);
  const hairMat = getHairMaterial(appearance.hairColor);
  const jerseyMat = getJerseyFabricMaterial(jerseyHex);
  const shortsMat = new THREE.MeshStandardMaterial({ color: shortsHex, roughness: 0.65 });
  const sockMat = new THREE.MeshStandardMaterial({ color: sockHex, roughness: 0.7 });
  const bootMat = new THREE.MeshStandardMaterial({ color: bootHex, roughness: 0.34 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: bootHex === 0xf4f7f2 ? 0x1e293b : 0xf4f7f2,
    roughness: 0.4,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.62 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.85 });

  // Ground shadow & signature gold player halo ring
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 20),
    new THREE.MeshBasicMaterial({ color: 0x0b1f0d, transparent: true, opacity: 0.34, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.018;
  group.add(shadow);

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.58, 0.76, 26),
    new THREE.MeshBasicMaterial({ color: 0xffd147, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.028;
  group.add(halo);

  const backPrintMat = createBackPrintMaterial(jerseyHex, userName, shirtNumber);
  assembleR15Rig({
    jerseyMat,
    shortsMat,
    sockMat,
    skinMat,
    hairMat,
    bootMat,
    accentMat,
    trimMat,
    soleMat,
    backPrintMat,
    hairStyle: appearance.hairStyle,
    expression: pickExpression(userName),
    hairHex: appearance.hairColor,
    hasBeard: appearance.hasBeard,
    kitUrl,
    body,
    upperBody,
    leftLeg,
    rightLeg,
    leftShin,
    rightShin,
    leftArm,
    rightArm,
    leftFore,
    rightFore,
  });

  // Collect torso/sleeve meshes for actual shirt-off celebrations!
  const jerseyMeshes: THREE.Mesh[] = [];
  const shirtOverlayMeshes: THREE.Mesh[] = [];
  upperBody.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (
      obj.geometry === SHARED_PLAYER_GEO.torso ||
      obj.geometry === SHARED_PLAYER_GEO.armSleeve ||
      obj.geometry === SHARED_PLAYER_GEO.shoulderCap
    ) {
      jerseyMeshes.push(obj);
    } else if (
      obj.geometry === SHARED_PLAYER_GEO.frontPrint ||
      obj.geometry === SHARED_PLAYER_GEO.backPrint ||
      obj.geometry === SHARED_PLAYER_GEO.collar ||
      obj.geometry === SHARED_PLAYER_GEO.sleeveCuff
    ) {
      shirtOverlayMeshes.push(obj);
    }
  });

  // Build a crisp held-up jersey prop (Messi Bernabeu style!) attached in front of the raised hands
  const heldJersey = new THREE.Group();
  const hjBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.54, 0.055), jerseyMat);
  heldJersey.add(hjBody);
  const hjLeftSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.05), jerseyMat);
  hjLeftSleeve.position.set(-0.28, 0.14, 0);
  hjLeftSleeve.rotation.z = 0.42;
  heldJersey.add(hjLeftSleeve);
  const hjRightSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.05), jerseyMat);
  hjRightSleeve.position.set(0.28, 0.14, 0);
  hjRightSleeve.rotation.z = -0.42;
  heldJersey.add(hjRightSleeve);
  const hjBackPrint = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.44), backPrintMat);
  hjBackPrint.position.set(0, 0.02, 0.032);
  heldJersey.add(hjBackPrint);
  const hjCollar = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.016, 6, 18), trimMat);
  hjCollar.rotation.x = Math.PI / 2;
  hjCollar.position.set(0, 0.268, 0);
  heldJersey.add(hjCollar);
  heldJersey.position.set(0, 0.72, 0.44);
  heldJersey.visible = false;
  upperBody.add(heldJersey);

  let isShirtless = false;
  const setShirtless = (shirtless: boolean) => {
    if (isShirtless === shirtless) return;
    isShirtless = shirtless;
    for (const m of jerseyMeshes) {
      m.material = shirtless ? skinMat : jerseyMat;
    }
    for (const m of shirtOverlayMeshes) {
      m.visible = !shirtless;
    }
  };

  group.visible = false;
  return {
    group,
    body,
    upperBody,
    leftLeg,
    rightLeg,
    leftShin,
    rightShin,
    leftArm,
    rightArm,
    leftFore,
    rightFore,
    jerseyMat,
    skinMat,
    jerseyMeshes,
    shirtOverlayMeshes,
    heldJersey,
    setShirtless,
  };
}

export type CelebrationMoveId = 'slide' | 'siuuu' | 'fist' | 'ears' | 'arms' | 'heart' | 'pray' | 'plane' | 'camera' | 'olise' | 'mask' | 'mask_slide' | 'ring' | 'calma' | 'shush' | 'louder' | 'roar' | 'jersey' | 'point';

interface ReplayFrame {
  ballX: number;
  ballY: number;
  ballZ: number;
  userX: number;
  userZ: number;
  userYaw: number;
  uSpeed: number;
  userAction: 'none' | 'kick' | 'tackle' | 'dribble_tap' | VolleyStyle | SkillMoveId;
  userActionProgress: number;
  userActionSide: 1 | -1;
  aiX: Float32Array;
  aiZ: Float32Array;
  aiRotY: Float32Array;
  aiAct: Int8Array;
  aiActProg: Float32Array;
  aiSpeed: Float32Array;
}

export interface RatingEvent {
  delta: number;
  label: string;
  id: number;
}

export interface MatchTickOutcome {
  toast?: { msg: string; tone: 'good' | 'warn' | 'info'; dur?: number };
  goal?: { scoredBy: 'home' | 'away'; scoredByUser?: boolean; speedKmh: number; distanceM: number };
  finished?: boolean;
  kickSound?: { power: number; isPass: boolean };
  whistle?: 'start' | 'goal' | 'complete' | 'foul';
  dribbleTouch?: number;
  bodyBump?: boolean;
  dispossessed?: 'tackle' | 'intercept';
  wonBall?: boolean;
  possession?: 'user' | 'home' | 'away' | 'loose';
  threatDist?: number;
  redCard?: boolean;
  halftime?: boolean;
  volleyPrompted?: boolean;
  highlightDone?: boolean;
}

/**
 * Orchestrates the full-size 105m x 68m 11v11 football match with REAL clubs & players:
 * - Builds both Home & Away 4-3-3 Starting XIs from FC27 dataset (K League 1 + global leagues)
 * - Applies authentic club kits (auto contrast fallback if jerseys clash)
 * - Uses real pace/shooting/passing attributes + crisp floating player nameplates
 * - Exclusive carrier possession, hard player separation, strict dual-goal check
 */
export class MatchModeSystem {
  readonly stadium = new MatchStadium();
  readonly group = new THREE.Group();
  readonly homeAI: MatchAIPlayer[] = [];
  readonly awayAI: MatchAIPlayer[] = [];
  readonly allAI: MatchAIPlayer[] = [];

  active = false;
  isLeagueMatch = false;
  homeScore = 0;
  awayScore = 0;
  userGoals = 0;
  durationSec = 100; // crisp 100s playable match = fast-ticking 90' (50s per half!)
  timeRemainingSec = 100;
  half: 1 | 2 = 1;
  halfElapsedSec = 0;
  readonly halfDurationSec = 50;
  stoppageAccumSec = 0;
  addedMinutes = 0;
  halftime = false;
  playStyle: MatchPlayStyle = 'full';
  homeTactics: TacticalProfile = getClubTactics('K League 1::Ulsan HD FC', 72);
  awayTactics: TacticalProfile = getClubTactics('K League 1::Jeonbuk Hyundai', 71);
  refStrictness = 1.0; // silent per-match referee strictness (0.65 lenient .. 1.35 strict)

  // Highlight Mode state (5 shuffled distinct moments per match + 3-2-1 briefing!)
  highlightIndex = 0;
  highlightTotal = 5;
  private highlightKinds: Array<
    'wing_dribble' | 'acrobatic_volley' | 'corner_header' | 'breakaway' | 'free_kick' | 'cutback_finish' | 'box_scramble' | 'defend_counter' | 'defend_box_cross' | 'defend_one_on_one' | 'long_range_finesse' | 'through_run'
  > = [];
  private highlightMomentTimer = 0;
  private highlightLiveElapsed = 0;
  private highlightDeadTimer = 0;
  private highlightPendingAdvance = false;
  highlightIntroTimer = 0;
  private highlightIntroLaunched = false;
  private highlightIntroTitle = '';
  private highlightIntroSub = '';
  private highlightLastCount = 0;
  private highlightLaunchFn: (() => void) | null = null;
  private highlightMinutes: number[] = [14, 33, 56, 74, 88];

  // Offside & Corner Kick state
  private cornerKick: {
    side: 'home' | 'away';
    cornerXSign: 1 | -1;
    timer: number;
    spotX: number;
    spotZ: number;
    taker: MatchAIPlayer;
  } | null = null;
  private offsideTrap: {
    team: 'home' | 'away';
    lineZ: number;
    flaggedPlayers: Set<MatchAIPlayer | 'user'>;
    timer: number;
  } | null = null;

  // 1st-person mechanics: Gaze Fake, Shielding, Volley Timing Ring & Clutch Focus
  private recentYawSwipe = 0;
  private yawSwipeDir: -1 | 0 | 1 = 0;
  private yawSwipeTimer = 0;
  private shieldBumpCooldown = 0;
  clutchIntensity = 0;
  volleyActive = false;
  volleyProgress = 0;
  volleyDuration = 1.45;
  volleySweetStart = 0.70;
  volleySweetEnd = 0.94;
  volleyStyle: VolleyStyle = 'volley';
  volleyResult: 'none' | 'perfect' | 'good' | 'miss' = 'none';
  volleyResultTimer = 0;
  private volleyElapsed = 0;
  private volleyStartDist = 1;
  private volleyTargetX = 0;
  private volleyTargetZ = -40;
  private volleyIsScripted = false;
  private highlightVolleyLocked = false;
  private highlightAdvanceDelay = 0;
  private volleyCooldown = 0;
  private heartbeatTimer = 0;
  private prevMatchYaw = 0;

  finished = false;
  private finishedEmitted = false;
  private lastKickByUser = false;
  private userLastKickWasFreeKick = false;
  private lastGoalWasFreeKick = false;
  private replayPreHoldTimer = 0;

  homeClub: RealClub = getClubById('K League 1::Ulsan HD FC');
  awayClub: RealClub = getClubById('K League 1::Jeonbuk Hyundai');
  homeColorCss = this.homeClub.kit.jersey;
  awayColorCss = this.awayClub.kit.jersey;

  private callPassTimer = 0;
  private lastPasser: MatchAIPlayer | null = null;
  private kickoffFreezeTimer = 0;
  private kickoffPending = false;
  private kickoffTeam: 'home' | 'away' = 'home';
  private kickoffTaker: MatchAIPlayer | null = null;
  private goalKick: {
    side: 'home' | 'away';
    timer: number;
    spotX: number;
    spotZ: number;
    gk: MatchAIPlayer;
  } | null = null;
  private throwIn: {
    side: 'home' | 'away';
    timer: number;
    spotX: number;
    spotZ: number;
    taker: MatchAIPlayer;
  } | null = null;
  private foulRestart: {
    kind: 'free_kick' | 'penalty';
    side: 'home' | 'away';
    timer: number;
    spotX: number;
    spotZ: number;
    taker: MatchAIPlayer | 'user';
  } | null = null;
  private lastTouchTeam: 'home' | 'away' = 'home';

  // Live Match Rating & Discipline state
  matchRating = 6.0;
  yellowCards = 0;
  redCard = false;
  userFouls = 0;
  userAssists = 0;
  userPassesCompleted = 0;
  userTurnovers = 0;
  private ratingEventSeq = 0;
  lastRatingEvent: RatingEvent | null = null;
  recentRatingEvents: RatingEvent[] = [];
  private userPassPendingTimer = 0; // true while user's pass is traveling toward a Home mate
  private userAssistWindowTimer = 0; // 6.5s window after Home mate receives user's pass
  private userShotPendingTimer = 0; // 3.5s window after user strikes a shot toward Away goal
  private userKeyPassAwarded = false;
  private userBeatenDefCooldown = new WeakMap<MatchAIPlayer, number>();
  private posCheckTimer = 3.5;

  // 3D avatar representing YOU during 3rd-person Celebration & Slow-Mo Replay!
  private userAvatar: UserAvatarRig | null = null;
  private userBootHex = 0xff5a1f;
  private userName = 'Striker';
  private replayStridePhase = 0;

  // Squad Role (Bench / Rotation / Starter)
  squadRole: SquadRole = 'bench';
  entryMinute = 0;
  preMatchSimText: string | null = null;

  // Post-goal interactive Celebration & Slow-Mo TV Replay
  postGoalStage: 'none' | 'celebration' | 'replay' = 'none';
  replayExportActive = false;
  replayExportAngle: 'first' | 'third' = 'first';
  private onReplayExportFinish?: () => void;
  private replayLookTarget = new THREE.Vector3();
  private replayLookInit = false;
  private replayCamSide: -1 | 1 = -1;
  postGoalTimer = 0;
  lastGoalByHome = true;
  lastGoalByUser = false;
  lastGoalSpeedKmh = 0;
  lastGoalDistM = 0;
  celebrationMove: CelebrationMoveId | null = null;
  private celebMoveTimer = 0;
  private celebElapsed = 0;
  private readonly celebRunupDuration = 1.65;
  private celebRunYaw = 0;
  private celebScorerAI: MatchAIPlayer | null = null;
  private pendingKickoffTeam: 'home' | 'away' = 'away';
  private replayRing: ReplayFrame[] = [];
  private replayClip: ReplayFrame[] = [];
  private replayAccum = 0;
  private replayCursor = 0;
  private readonly replaySampleInterval = 0.033; // ~30Hz
  private readonly maxReplayFrames = 150; // ~5.0s showing buildup, dribble touches, skill move, kick & GK dive!

  isSetPieceLocked(): boolean {
    if (this.halftime || this.highlightIntroTimer > 0 || this.postGoalStage !== 'none') return true;
    if (this.foulRestart) {
      return this.foulRestart.taker !== 'user';
    }
    return (
      this.goalKick !== null ||
      this.cornerKick !== null ||
      this.throwIn !== null ||
      this.kickoffPending ||
      this.kickoffFreezeTimer > 0
    );
  }

  getMatchMinute(): number {
    if (this.playStyle === 'highlights') {
      return this.highlightMinutes[Math.min(this.highlightMinutes.length - 1, Math.max(0, this.highlightIndex))] ?? 88;
    }
    const base = this.half === 1 ? 0 : 45;
    const raw = base + (this.halfElapsedSec / this.halfDurationSec) * 45;
    return Math.min(base + 45, Math.max(base, raw));
  }

  getAwayGkX(): number {
    const gk = this.awayAI.find((p) => p.slot.role === 'GK');
    return gk ? gk.pos.x : 0;
  }

  getHighlightIntro(): { minute: number; title: string; sub: string; countdown: number } | null {
    if (this.playStyle !== 'highlights' || this.highlightIntroTimer <= 0) return null;
    return {
      minute: this.getMatchMinute(),
      title: this.highlightIntroTitle,
      sub: this.highlightIntroSub,
      countdown: Math.max(1, Math.min(3, Math.ceil(this.highlightIntroTimer / 0.7))),
    };
  }

  getClockDisplay(): string {
    if (this.halftime) return 'HT';
    if (this.playStyle === 'highlights') {
      return `${this.getMatchMinute()}'`;
    }
    const base = this.half === 1 ? 0 : 45;
    const raw = base + (this.halfElapsedSec / this.halfDurationSec) * 45;
    if (raw < base + 45) {
      return `${Math.floor(raw)}'`;
    }
    const extra = Math.max(1, Math.ceil((this.halfElapsedSec - this.halfDurationSec) / 2.6));
    return `${base + 45}'+${Math.min(this.addedMinutes || 1, extra)}'`;
  }

  startSecondHalf(player: PlayerController, ball: SoccerBall): void {
    if (!this.halftime) return;
    this.halftime = false;
    this.half = 2;
    this.halfElapsedSec = 0;
    this.stoppageAccumSec = 0;
    this.addedMinutes = 0;
    this.resetKickoff(player, ball, 'away');
  }

  tryConsumeVolleyShot(): { style: VolleyStyle; quality: 'perfect' | 'good' | 'miss' } | null {
    if (!this.volleyActive) return null;
    const p = this.volleyProgress;
    const style = this.volleyStyle;
    let quality: 'perfect' | 'good' | 'miss';
    if (p >= this.volleySweetStart && p <= this.volleySweetEnd) {
      quality = 'perfect';
    } else if (p >= this.volleySweetStart - 0.22 && p <= this.volleySweetEnd + 0.14) {
      quality = 'good';
    } else {
      quality = 'miss';
    }
    this.volleyActive = false;
    this.volleyIsScripted = false;
    this.highlightVolleyLocked = true;
    this.volleyResult = quality;
    this.volleyResultTimer = 0.72;
    this.volleyCooldown = 1.65;
    if (this.playStyle === 'highlights' && quality === 'miss') {
      this.highlightPendingAdvance = true;
      this.highlightAdvanceDelay = 1.35;
    }
    return { style, quality };
  }

  /** Snapshots second-last defending line right when an attacker releases a forward pass */
  private snapshotOffside(attackTeam: 'home' | 'away', passer: MatchAIPlayer | 'user', ballZ: number): void {
    const defenders = (attackTeam === 'home' ? this.awayAI : this.homeAI)
      .filter((p) => p.slot.role !== 'GK')
      .map((p) => p.pos.z)
      .sort((a, b) => (attackTeam === 'home' ? a - b : b - a));
    const lineZ = defenders[0] ?? (attackTeam === 'home' ? -30 : 30);
    const flagged = new Set<MatchAIPlayer | 'user'>();
    const mates = attackTeam === 'home' ? this.homeAI : this.awayAI;
    for (const m of mates) {
      if (m === passer || m.slot.role === 'GK') continue;
      const inOppHalf = attackTeam === 'home' ? m.pos.z < -2 : m.pos.z > 2;
      const aheadBall = attackTeam === 'home' ? m.pos.z < ballZ - 0.6 : m.pos.z > ballZ + 0.6;
      const aheadLine = attackTeam === 'home' ? m.pos.z < lineZ - 0.85 : m.pos.z > lineZ + 0.85;
      if (inOppHalf && aheadBall && aheadLine) {
        flagged.add(m);
      }
    }
    if (flagged.size > 0) {
      this.offsideTrap = { team: attackTeam, lineZ, flaggedPlayers: flagged, timer: 2.8 };
    } else {
      this.offsideTrap = null;
    }
  }

  /** Exact inverse ballistic launch matching AIR_DRAG=0.18 & GRAVITY=15.4 so crosses/corners drop right on target! */
  private launchExactArcBall(
    ball: SoccerBall,
    fromX: number,
    fromZ: number,
    fromY: number,
    toX: number,
    toZ: number,
    targetY: number,
    flightSec: number
  ): void {
    const dx = toX - fromX;
    const dz = toZ - fromZ;
    const dist = Math.hypot(dx, dz) || 1;
    const a = BALL.AIR_DRAG;
    const hSpeed = (dist * a) / Math.max(0.05, 1 - Math.exp(-a * flightSec));
    const vy0 = (targetY - fromY + 0.5 * BALL.GRAVITY * flightSec * flightSec) / Math.max(0.2, flightSec);
    ball.reset(fromX, fromZ);
    ball.pos.y = fromY;
    ball.kick(dx / dist, dz / dist, Math.min(BALL.MAX_SPEED - 1, hSpeed), vy0, ball.pos, false, 0, 0);
    ball.spin.set(0, 0, 0);
    ball.lastKickWasShot = false;
    ball.kickCooldown = 0.08;
  }

  /** Builds a fresh varied 5-moment Highlight playlist (attack + aerial + set-piece + REAL defensive danger!) */
  private buildHighlightPlaylist(): Array<
    'wing_dribble' | 'acrobatic_volley' | 'corner_header' | 'breakaway' | 'free_kick' | 'cutback_finish' | 'box_scramble' | 'defend_counter' | 'defend_box_cross' | 'defend_one_on_one' | 'long_range_finesse' | 'through_run'
  > {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const slots: Array<
      'wing_dribble' | 'acrobatic_volley' | 'corner_header' | 'breakaway' | 'free_kick' | 'cutback_finish' | 'box_scramble' | 'defend_counter' | 'defend_box_cross' | 'defend_one_on_one' | 'long_range_finesse' | 'through_run'
    > = [
      pick(['wing_dribble', 'box_scramble', 'through_run']),
      pick(['acrobatic_volley', 'corner_header', 'long_range_finesse']),
      pick(['defend_counter', 'defend_box_cross', 'defend_one_on_one']),
      pick(['free_kick', 'cutback_finish', 'long_range_finesse', 'through_run']),
      pick(['acrobatic_volley', 'corner_header', 'breakaway', 'defend_one_on_one']),
    ];
    // Shuffle order slightly while keeping minutes ascending!
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = slots[i];
      slots[i] = slots[j];
      slots[j] = tmp;
    }
    this.highlightMinutes = [
      10 + Math.floor(Math.random() * 10),
      28 + Math.floor(Math.random() * 12),
      50 + Math.floor(Math.random() * 10),
      68 + Math.floor(Math.random() * 10),
      84 + Math.floor(Math.random() * 6),
    ];
    return slots;
  }

  /** Poses the next diverse Highlight scenario with a crisp 3-2-1 briefing before action starts! */
  private launchHighlightMoment(player: PlayerController, ball: SoccerBall): void {
    const kind = this.highlightKinds[this.highlightIndex] ?? 'wing_dribble';
    this.highlightMomentTimer = 28.0;
    this.highlightLiveElapsed = 0;
    this.highlightDeadTimer = 0;
    this.highlightPendingAdvance = false;
    this.highlightAdvanceDelay = 0;
    this.highlightIntroTimer = 2.1; // 3 · 2 · 1 (0.7s per beat)
    this.highlightIntroLaunched = false;
    this.highlightLastCount = 4;
    this.highlightLaunchFn = null;
    this.replayRing = [];
    this.goalKick = null;
    this.cornerKick = null;
    this.throwIn = null;
    this.foulRestart = null;
    this.offsideTrap = null;
    this.kickoffPending = false;
    this.kickoffFreezeTimer = 0;
    this.currentCarrier = null;
    this.possessionTeam = 'home';
    this.volleyActive = false;
    this.volleyIsScripted = false;
    this.highlightVolleyLocked = false;
    this.volleyResult = 'none';
    this.volleyResultTimer = 0;
    this.volleyCooldown = 0;
    this.volleyElapsed = 0;
    this.lastOutCooldown = 0.5;
    this.userDispossessCooldown = 0;
    this.clutchIntensity = 0;

    // Reset everyone cleanly around the final third
    for (const ai of this.allAI) ai.reset();
    const awayCbs = this.awayAI.filter((p) => p.slot.role === 'DF');
    awayCbs.forEach((cb, i) => {
      cb.pos.set((i - (awayCbs.length - 1) / 2) * 5.8 + (i % 2 === 0 ? -2.8 : 2.8), 0, -44.2 + (i % 2) * 2.4);
      cb.group.position.copy(cb.pos);
    });
    const awayGk = this.awayAI.find((p) => p.slot.role === 'GK');
    if (awayGk) {
      awayGk.pos.set(0, 0, -51.4);
      awayGk.group.position.copy(awayGk.pos);
    }

    if (kind === 'wing_dribble') {
      const fromRight = Math.random() < 0.5;
      const sx = fromRight ? 24.5 : -24.5;
      const sz = -28.0;
      const yawToBox = fromRight ? 0.42 : -0.42;
      player.reset(sx, sz, yawToBox, -0.1);
      ball.reset(sx + (fromRight ? -0.5 : 0.5), sz - 0.7);
      this.currentCarrier = 'user';
      this.possessionTeam = 'home';
      this.userPossessGrace = 1.4;
      // Place 1 fullback directly ahead to beat 1v1 and cut inside!
      const fb = awayCbs[0];
      if (fb) {
        fb.pos.set(fromRight ? 18.8 : -18.8, 0, -34.2);
        fb.group.position.copy(fb.pos);
        fb.group.rotation.y = Math.atan2(sx - fb.pos.x, sz - fb.pos.z);
      }
      this.highlightIntroTitle = '측면 돌파 · 컷인';
      this.highlightIntroSub = fromRight ? '오른쪽 측면 수비를 제치고 안쪽 슈팅!' : '왼쪽 측면 수비를 제치고 안쪽 슈팅!';
      this.highlightMomentTimer = 14.0;
      this.highlightLaunchFn = () => {
        this.userPossessGrace = 0.8;
        ball.vel.set(fromRight ? -2.5 : 2.5, 0, -4.5);
      };
      return;
    }

    if (kind === 'box_scramble') {
      player.reset((Math.random() - 0.5) * 3.8, -41.2, 0, -0.1);
      const bx = player.pos.x + (Math.random() - 0.5) * 1.2;
      const bz = -42.8;
      ball.reset(bx, bz);
      ball.pos.y = 0.42;
      this.highlightIntroTitle = '박스 안 세컨볼';
      this.highlightIntroSub = '혼전 중 흘러나온 볼, 빠르게 마무리!';
      this.highlightMomentTimer = 10.5;
      awayCbs.forEach((cb, i) => {
        cb.pos.set(bx + (i === 0 ? -4.2 : 4.2), 0, -45.2 + (i % 2) * 1.4);
        cb.group.position.copy(cb.pos);
      });
      this.highlightLaunchFn = () => {
        ball.vel.set((Math.random() - 0.5) * 1.4, 1.55, 1.2);
        ball.kickCooldown = 0.05;
      };
      return;
    }

    if (kind === 'cutback_finish') {
      const fromRight = Math.random() < 0.5;
      const bx = fromRight ? 13.5 : -13.5;
      const bz = -48.2;
      const userX = fromRight ? -1.2 : 1.2;
      const userZ = -42.2;
      const targetX = userX + (fromRight ? 0.35 : -0.35);
      const targetZ = userZ - 0.85;
      const winger = this.homeAI.find((p) => p.slot.role === 'FW') ?? this.homeAI[0];
      if (winger) {
        winger.pos.set(bx, 0, bz);
        winger.group.position.copy(winger.pos);
        winger.group.rotation.y = Math.atan2(targetX - bx, targetZ - bz);
        winger.setActionCooldown(2.5);
      }
      // Realistic GK guarding the near post on a cutback so the FAR CORNER is genuinely open!
      if (awayGk) {
        awayGk.pos.set(fromRight ? 2.15 : -2.15, 0, -51.4);
        awayGk.group.position.copy(awayGk.pos);
      }
      // Clear the entire cutback lane so defenders guard the posts/far side — zero instant block!
      awayCbs.forEach((cb, i) => {
        cb.pos.set(i === 0 ? (fromRight ? -7.8 : 7.8) : (fromRight ? 7.6 : -7.6), 0, i === 0 ? -47.2 : -49.4);
        cb.group.position.copy(cb.pos);
      });
      player.reset(userX, userZ, fromRight ? -0.58 : 0.58, -0.06);
      ball.reset(bx, bz);
      ball.pos.y = 0.22;
      this.highlightIntroTitle = '측면 컷백 찬스';
      this.highlightIntroSub = '낮은 패스 도착 순간 원터치 슈팅! (SPACE)';
      this.highlightMomentTimer = 11.5;
      this.highlightLaunchFn = () => {
        if (winger) winger.triggerKickAnim(0.85);
        const flightSec = 0.88;
        this.setPieceProtectTimer = flightSec + 0.12;
        this.launchExactArcBall(ball, bx, bz, 0.25, targetX, targetZ, 0.45, flightSec);
        this.lastPasser = winger ?? null;
        this.lastTouchTeam = 'home';
        this.volleyStyle = 'volley';
        this.volleyActive = true;
        this.volleyIsScripted = true;
        this.volleyElapsed = 0;
        this.volleyProgress = 0;
        this.volleyDuration = flightSec;
        this.volleyStartDist = Math.hypot(targetX - bx, targetZ - bz);
        this.volleyTargetX = targetX;
        this.volleyTargetZ = targetZ;
        this.volleySweetStart = 0.72;
        this.volleySweetEnd = 0.96;
      };
      return;
    }

    if (kind === 'acrobatic_volley') {
      const fromRight = Math.random() < 0.5;
      const crossX = fromRight ? 16.8 : -16.8;
      const crossZ = -40.5;
      const userX = fromRight ? -0.8 : 0.8;
      const userZ = -42.5;
      const targetX = userX + (fromRight ? 0.18 : -0.18);
      const targetZ = userZ - 0.45;
      const winger = this.homeAI.find((p) => p.slot.role === 'FW') ?? this.homeAI[0];
      if (winger) {
        winger.pos.set(crossX, 0, crossZ);
        winger.group.position.copy(winger.pos);
        winger.group.rotation.y = Math.atan2(targetX - crossX, targetZ - crossZ);
        winger.setActionCooldown(2.8);
      }
      // Keep defenders slightly deeper so the looping aerial cross flies cleanly over their heads!
      awayCbs.forEach((cb, i) => {
        cb.pos.set((i === 0 ? -5.8 : 5.8), 0, -47.2 + (i % 2) * 1.4);
        cb.group.position.copy(cb.pos);
      });
      const yawToGoal = Math.atan2(userX - 0, userZ - -52.5);
      const yawToWinger = fromRight ? -0.58 : 0.58;
      player.reset(userX, userZ, yawToGoal * 0.35 + yawToWinger * 0.65, 0.04);
      ball.reset(crossX, crossZ);
      ball.pos.y = 0.45;
      this.highlightIntroTitle = '아크로바틱 발리';
      this.highlightIntroSub = '높은 크로스 도착 순간 시저스 발리! (SPACE)';
      this.highlightMomentTimer = 11.5;
      this.highlightLaunchFn = () => {
        if (winger) winger.triggerKickAnim(0.95);
        const flightSec = 1.45;
        this.setPieceProtectTimer = flightSec + 0.12;
        // Crisp driven whip cross landing right in front of the player at scissor height (1.25m)
        this.launchExactArcBall(ball, crossX, crossZ, 0.4, targetX, targetZ, 1.25, flightSec);
        this.lastPasser = winger ?? null;
        this.lastTouchTeam = 'home';
        this.volleyStyle = 'scissor';
        this.volleyActive = true;
        this.volleyIsScripted = true;
        this.volleyElapsed = 0;
        this.volleyProgress = 0;
        this.volleyDuration = flightSec;
        this.volleyStartDist = Math.hypot(targetX - crossX, targetZ - crossZ);
        this.volleyTargetX = targetX;
        this.volleyTargetZ = targetZ;
        this.volleySweetStart = 0.56;
        this.volleySweetEnd = 1.02;
      };
      return;
    }

    if (kind === 'corner_header') {
      const sideSign: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
      const spotX = sideSign * (MATCH_PITCH.HALF_WIDTH - 0.8);
      const spotZ = MATCH_PITCH.MIN_Z + 0.8;
      // Right inside the 6-yard box (~5.2m from the goal line!) so the goal frame fills your view!
      const userX = -sideSign * 1.1;
      const userZ = -47.2;
      const targetX = userX + sideSign * 0.16;
      const targetZ = userZ - 0.35;
      const taker = this.homeAI.find((p) => p.slot.role === 'MF') ?? this.homeAI[0];
      if (taker) {
        taker.pos.set(spotX, 0, spotZ);
        taker.group.position.copy(taker.pos);
        taker.group.rotation.y = Math.atan2(targetX - spotX, targetZ - spotZ);
        taker.setActionCooldown(3.0);
      }
      // Pack teammates & defenders inside the penalty box for authentic corner chaos!
      const homeRunners = this.homeAI.filter((p) => p !== taker && p.slot.role !== 'GK').slice(0, 3);
      homeRunners.forEach((m, i) => {
        m.pos.set(-3.8 + i * 3.8, 0, -45.5 - (i % 2) * 1.5);
        m.group.position.copy(m.pos);
      });
      awayCbs.forEach((cb, i) => {
        cb.pos.set(-4.6 + i * 3.2, 0, -48.6 + (i % 2) * 1.2);
        cb.group.position.copy(cb.pos);
      });
      if (awayGk) {
        awayGk.pos.set(sideSign * 0.8, 0, -51.4);
        awayGk.group.position.copy(awayGk.pos);
      }
      player.reset(userX, userZ, sideSign * -0.62, 0.08);
      ball.reset(spotX, spotZ);
      ball.pos.y = 0.42;
      this.highlightIntroTitle = '코너킥 헤더';
      this.highlightIntroSub = '골대 앞 6야드 박스! 낙하 순간 헤더! (SPACE)';
      this.highlightMomentTimer = 12.0;
      this.highlightLaunchFn = () => {
        if (taker) taker.triggerKickAnim(0.95);
        const flightSec = 1.75;
        // Whipped dipping corner arc dropping straight onto your forehead inside the 6-yard box!
        this.setPieceProtectTimer = flightSec + 0.12;
        this.launchExactArcBall(ball, spotX, spotZ, 0.42, targetX, targetZ, 1.28, flightSec);
        this.lastTouchTeam = 'home';
        this.volleyStyle = 'header';
        this.volleyActive = true;
        this.volleyIsScripted = true;
        this.volleyElapsed = 0;
        this.volleyProgress = 0;
        this.volleyDuration = flightSec;
        this.volleyStartDist = Math.hypot(targetX - spotX, targetZ - spotZ);
        this.volleyTargetX = targetX;
        this.volleyTargetZ = targetZ;
        this.volleySweetStart = 0.56;
        this.volleySweetEnd = 1.02;
      };
      return;
    }

    if (kind === 'defend_counter') {
      // REAL opponent counterattack storming toward YOUR South goal (+Z)!
      const fromRight = Math.random() < 0.5;
      const attX = fromRight ? 10.5 : -10.5;
      const attZ = 18.0;
      const attacker = this.awayAI.find((p) => p.slot.role === 'FW') ?? this.awayAI.find((p) => p.slot.role !== 'GK') ?? this.awayAI[0];
      const homeGk = this.homeAI.find((p) => p.slot.role === 'GK');
      if (homeGk) {
        homeGk.pos.set(0, 0, 51.2);
        homeGk.group.position.copy(homeGk.pos);
      }
      if (attacker) {
        attacker.pos.set(attX, 0, attZ);
        attacker.group.position.copy(attacker.pos);
        attacker.group.rotation.y = 0; // facing +Z toward Home goal!
      }
      // Pull Home CBs slightly back so it's a tense real threat in your final third!
      const homeCbs = this.homeAI.filter((p) => p.slot.role === 'DF');
      homeCbs.forEach((cb, i) => {
        cb.pos.set((i === 0 ? -5.5 : 5.5), 0, 34.0 + (i % 2) * 2.5);
        cb.group.position.copy(cb.pos);
      });
      // Place YOU chasing back just ahead/beside the counter so you can tackle (V) or press!
      const ux = fromRight ? 3.5 : -3.5;
      const uz = 25.5;
      player.reset(ux, uz, Math.atan2(ux - attX, uz - attZ), -0.08);
      ball.reset(attX, attZ + 0.9);
      this.currentCarrier = attacker ?? null;
      this.possessionTeam = 'away';
      this.lastTouchTeam = 'away';
      this.carrierLockTimer = 0.6;
      this.highlightIntroTitle = '상대 역습 위기';
      this.highlightIntroSub = '압박 · 태클(V)로 실점을 막으세요!';
      this.highlightMomentTimer = 11.5;
      this.highlightLaunchFn = () => {
        this.currentCarrier = attacker ?? null;
        this.possessionTeam = 'away';
        ball.vel.set(fromRight ? -1.4 : 1.4, 0, 6.2);
      };
      return;
    }

    if (kind === 'breakaway') {
      player.reset((Math.random() - 0.5) * 6, -26.5, 0, -0.14);
      ball.reset(player.pos.x, -27.9);
      this.currentCarrier = 'user';
      this.possessionTeam = 'home';
      this.userPossessGrace = 1.3;
      awayCbs.forEach((cb, i) => {
        cb.pos.set((i === 0 ? -4.8 : 4.8), 0, -19.5 - i * 1.2);
        cb.group.position.copy(cb.pos);
      });
      this.highlightIntroTitle = '1:1 역습 찬스';
      this.highlightIntroSub = '수비를 등지고 돌파해 골키퍼와 1:1 마무리!';
      this.highlightMomentTimer = 11.5;
      this.highlightLaunchFn = () => {
        ball.vel.set(0, 0, -7.8);
      };
      return;
    }

    if (kind === 'defend_box_cross') {
      const fromRight = Math.random() < 0.5;
      const crossX = fromRight ? 18.5 : -18.5;
      const crossZ = 38.5;
      const striker = this.awayAI.find((p) => p.slot.role === 'FW') ?? this.awayAI[0];
      const winger = this.awayAI.find((p) => p !== striker && p.slot.role !== 'GK') ?? this.awayAI[1];
      if (winger) {
        winger.pos.set(crossX, 0, crossZ);
        winger.group.position.copy(winger.pos);
        winger.setActionCooldown(2.4);
      }
      if (striker) {
        striker.pos.set(fromRight ? -2.2 : 2.2, 0, 41.0);
        striker.group.position.copy(striker.pos);
        striker.setActionCooldown(1.25);
      }
      player.reset(0, 42.5, Math.PI, -0.06);
      ball.reset(crossX, crossZ);
      ball.pos.y = 0.35;
      this.possessionTeam = 'away';
      this.highlightIntroTitle = '박스 크로스 수비';
      this.highlightIntroSub = '측면 크로스 차단! 공격수보다 먼저 커트 (V 태클)';
      this.highlightMomentTimer = 11.5;
      this.highlightLaunchFn = () => {
        if (winger) winger.triggerKickAnim(0.9);
        const flightSec = 1.25;
        this.setPieceProtectTimer = 0.85;
        this.lastKickerAI = winger ?? null;
        this.lastKickerGraceTimer = 0.28;
        this.launchExactArcBall(ball, crossX, crossZ, 0.35, fromRight ? -1.0 : 1.0, 41.3, 1.35, flightSec);
        this.lastTouchTeam = 'away';
      };
      return;
    }

    if (kind === 'defend_one_on_one') {
      const striker = this.awayAI.find((p) => p.slot.role === 'FW') ?? this.awayAI[0];
      const startX = (Math.random() - 0.5) * 6.0;
      const startZ = 24.0;
      if (striker) {
        striker.pos.set(startX, 0, startZ);
        striker.vel.set(0, 0, 5.5);
        striker.group.position.copy(striker.pos);
        striker.group.rotation.y = 0;
        striker.setActionCooldown(0);
      }
      this.currentCarrier = striker ?? null;
      this.possessionTeam = 'away';
      this.lastTouchTeam = 'away';
      const userOffX = Math.random() < 0.5 ? -3.2 : 3.2;
      player.reset(startX + userOffX, startZ + 5.8, Math.atan2(userOffX, -5.8), -0.1);
      ball.reset(startX, startZ + 1.0);
      this.highlightIntroTitle = '1대1 역습 저지';
      this.highlightIntroSub = '단독 돌파하는 상대 FW를 따라잡아 막으세요! (V 태클)';
      this.highlightMomentTimer = 11.0;
      return;
    }

    if (kind === 'long_range_finesse') {
      const side = Math.random() < 0.5 ? -1 : 1;
      const ux = side * (3.5 + Math.random() * 4.5);
      const uz = -26.5 - Math.random() * 2.5;
      player.reset(ux, uz, Math.atan2(ux, 52.5 + uz) * 0.72, -0.06);
      ball.reset(ux, uz - 0.75);
      this.currentCarrier = 'user';
      this.possessionTeam = 'home';
      awayCbs.forEach((cb, i) => {
        cb.pos.set((i === 0 ? -5.2 : 5.2), 0, -40.5);
        cb.group.position.copy(cb.pos);
      });
      this.highlightIntroTitle = '중거리 감아차기';
      this.highlightIntroSub = side < 0 ? 'E/우측 스와이프로 먼 포스트 감아차기!' : 'Q/좌측 스와이프로 먼 포스트 감아차기!';
      this.highlightMomentTimer = 11.0;
      return;
    }

    if (kind === 'through_run') {
      const side = Math.random() < 0.5 ? -1 : 1;
      const passer = this.homeAI.find((p) => p.slot.role === 'MF') ?? this.homeAI[0];
      const px = side * 6.5;
      const pz = -18.5;
      const ux = -side * 1.5;
      const uz = -28.0;
      if (passer) {
        passer.pos.set(px, 0, pz);
        passer.group.position.copy(passer.pos);
        passer.setActionCooldown(2.4);
      }
      awayCbs.forEach((cb, i) => {
        cb.pos.set(i === 0 ? -7.2 : 7.2, 0, -28.8);
        cb.group.position.copy(cb.pos);
        cb.setActionCooldown(1.25);
      });
      player.reset(ux, uz, 0, -0.08);
      ball.reset(px, pz);
      this.highlightIntroTitle = '침투 1대1 찬스';
      this.highlightIntroSub = '수비 뒷공간 스루패스! 앞 공간으로 달려가 마무리하세요';
      this.highlightMomentTimer = 12.0;
      this.highlightLaunchFn = () => {
        if (passer) passer.triggerKickAnim(0.85);
        // Lead the through ball well ahead into open space so the striker runs onto it clear of defenders!
        const tx = Math.max(-MATCH_PITCH.HALF_WIDTH + 6, Math.min(MATCH_PITCH.HALF_WIDTH - 6, player.pos.x - side * 1.2));
        const tz = Math.max(-MATCH_PITCH.HALF_LENGTH + 11.5, player.pos.z - 6.8);
        const flightSec = 0.84;
        this.currentCarrier = null;
        this.setPieceProtectTimer = 0.72;
        this.lastKickerAI = passer ?? null;
        this.lastKickerGraceTimer = 0.25;
        this.launchExactArcBall(ball, px, pz, 0.35, tx, tz, 0.24, flightSec);
        this.lastPasser = passer ?? null;
        this.lastTouchTeam = 'home';
      };
      return;
    }

    // 'free_kick': crisp curling angle right outside the penalty arc (20-23m!)
    const side = Math.random() < 0.5 ? -1 : 1;
    const fx = side * (4.5 + Math.random() * 4.5);
    const fz = -30.5 - Math.random() * 2.0;
    const yawToFar = Math.atan2(fx + side * 2.2, 52.5 + fz);
    player.reset(fx, fz + 1.5, yawToFar * 0.75, -0.06);
    ball.reset(fx, fz);
    this.foulRestart = {
      kind: 'free_kick',
      side: 'home',
      timer: 0.4,
      spotX: fx,
      spotZ: fz,
      taker: 'user',
    };
    this.setupFreeKickWall(fx, fz);
    this.currentCarrier = 'user';
    this.highlightIntroTitle = '박스 앞 프리킥';
    this.highlightIntroSub = side < 0 ? 'E로 감아차기! 수비벽 너머 먼 포스트 공략' : 'Q로 감아차기! 수비벽 너머 먼 포스트 공략';
    this.highlightMomentTimer = 11.5;
  }

  private lastHighlightBgEvent: string | null = null;

  consumeHighlightBgEvent(): string | null {
    const msg = this.lastHighlightBgEvent;
    this.lastHighlightBgEvent = null;
    return msg;
  }

  private freeKickWall: MatchAIPlayer[] = [];
  private freeKickWallSlots: Array<{ x: number; z: number; rotY: number }> = [];
  private freeKickWallJumpTimer = 0;
  onPostHit?: (speed: number) => void;
  onNetHit?: (speed: number) => void;

  /** Lines up 4–5 Away outfield defenders as a real 9.15m free-kick wall facing the ball! */
  private setupFreeKickWall(fx: number, fz: number): void {
    const goalZ = MATCH_PITCH.MIN_Z; // North goal (Home attacks -Z)
    const distToGoal = Math.hypot(fx, goalZ - fz);
    if (distToGoal > 38) {
      this.freeKickWall = [];
      this.freeKickWallSlots = [];
      return;
    }
    const wallCount = Math.abs(fx) < 8 && distToGoal < 26 ? 5 : 4;
    // Shade the wall toward the near side of the goal relative to the ball
    const shadeX = Math.max(-2.2, Math.min(2.2, fx * 0.25));
    const dx = shadeX - fx;
    const dz = goalZ - fz;
    const dl = Math.hypot(dx, dz) || 1;
    const dirX = dx / dl;
    const dirZ = dz / dl;
    // Perpendicular unit vector (shoulder-to-shoulder line)
    const perpX = -dirZ;
    const perpZ = dirX;
    const wallDist = Math.min(9.15, Math.max(6.2, distToGoal - 4.2));
    const centerX = fx + dirX * wallDist;
    const centerZ = fz + dirZ * wallDist;
    const spacing = 0.66;

    const candidates = this.awayAI
      .filter((p) => p.slot.role !== 'GK')
      .sort((a, b) => Math.hypot(a.pos.x - centerX, a.pos.z - centerZ) - Math.hypot(b.pos.x - centerX, b.pos.z - centerZ))
      .slice(0, wallCount);

    this.freeKickWall = candidates;
    this.freeKickWallSlots = candidates.map((def, i) => {
      const offset = (i - (candidates.length - 1) / 2) * spacing;
      const wx = Math.max(-MATCH_PITCH.HALF_WIDTH + 2, Math.min(MATCH_PITCH.HALF_WIDTH - 2, centerX + perpX * offset));
      const wz = Math.max(goalZ + 1.8, Math.min(MATCH_PITCH.HALF_LENGTH - 2, centerZ + perpZ * offset));
      const rotY = Math.atan2(fx - wx, fz - wz);
      def.pos.set(wx, 0, wz);
      def.vel.set(0, 0, 0);
      def.group.position.copy(def.pos);
      def.group.rotation.y = rotY;
      def.setActionCooldown(0.4);
      return { x: wx, z: wz, rotY };
    });
  }

  private advanceHighlightOrFinish(player: PlayerController, ball: SoccerBall): boolean {
    if (this.playStyle !== 'highlights') return false;
    this.highlightIndex += 1;
    this.lastHighlightBgEvent = null;
    // Realistic background match momentum between highlights (weighted by real club OVR!)
    if (this.highlightIndex < this.highlightTotal) {
      if (Math.random() < 0.36) {
        const diff = this.homeClub.ovr - this.awayClub.ovr;
        const homeProb = Math.max(0.28, Math.min(0.72, 0.5 + diff * 0.025));
        const evMin = Math.max(this.getMatchMinute() - 5, 1);
        if (Math.random() < homeProb) {
          this.homeScore += 1;
          this.lastHighlightBgEvent = `${evMin}' ${this.homeClub.shortCode} 득점 (${this.homeScore}:${this.awayScore})`;
        } else {
          this.awayScore += 1;
          this.lastHighlightBgEvent = `${evMin}' ${this.awayClub.shortCode} 득점 (${this.homeScore}:${this.awayScore})`;
        }
      }
      this.launchHighlightMoment(player, ball);
      return false;
    }
    this.finished = true;
    return true;
  }

  triggerCelebration(move: CelebrationMoveId): void {
    if (this.postGoalStage !== 'celebration') return;
    // Only the user controls their own celebration when THEY scored!
    if (!this.lastGoalByUser) return;
    this.celebrationMove = move;
    // During the run-up, queue the chosen move so it launches right after sprinting!
    // Once in the pose phase, switch immediately.
    if (this.celebElapsed >= this.celebRunupDuration) {
      this.celebMoveTimer = 0;
    }
  }

  private enterReplayStage(): void {
    if (this.replayClip.length < 4) {
      this.postGoalStage = 'none';
      this.postGoalTimer = 0;
      return;
    }
    this.postGoalStage = 'replay';
    this.replayCursor = 0;
    this.replayLookInit = false;
    const midFrame = this.replayClip[Math.floor(this.replayClip.length * 0.6)];
    this.replayCamSide = midFrame.ballX >= 0 ? -1 : 1;
    this.replayPreHoldTimer = this.lastGoalWasFreeKick ? 2.2 : 0;
    this.postGoalTimer =
      this.replayPreHoldTimer + Math.max(1.2, (this.replayClip.length * this.replaySampleInterval) / 0.52);
  }

  skipPostGoal(player: PlayerController, ball: SoccerBall): void {
    if (this.postGoalStage === 'celebration') {
      if (this.replayClip.length < 4) {
        this.finishReplayAndKickoff(player, ball);
      } else {
        this.enterReplayStage();
      }
      return;
    }
    if (this.postGoalStage === 'replay') {
      this.finishReplayAndKickoff(player, ball);
    }
  }

  startReplayExport(onFinish: () => void): boolean {
    if (this.postGoalStage !== 'replay' || this.replayClip.length < 4) return false;
    this.replayExportActive = true;
    this.replayExportAngle = 'first';
    this.onReplayExportFinish = onFinish;
    this.replayCursor = 0;
    this.replayPreHoldTimer = 0;
    this.replayLookInit = false;
    this.postGoalTimer = 999;
    return true;
  }

  cancelReplayExport(): void {
    this.replayExportActive = false;
    this.replayExportAngle = 'first';
    this.onReplayExportFinish = undefined;
  }

  private finishReplayAndKickoff(player: PlayerController, ball: SoccerBall): void {
    this.replayExportActive = false;
    this.replayExportAngle = 'first';
    this.onReplayExportFinish = undefined;
    this.postGoalStage = 'none';
    this.postGoalTimer = 0;
    this.celebrationMove = null;
    this.celebMoveTimer = 0;
    this.celebElapsed = 0;
    this.celebScorerAI = null;
    this.replayRing = [];
    this.replayClip = [];
    if (this.userAvatar) {
      this.userAvatar.group.visible = false;
    }
    if (this.playStyle === 'highlights') {
      const done = this.advanceHighlightOrFinish(player, ball);
      if (done) {
        this.finished = true;
      }
      return;
    }
    this.resetKickoff(player, ball, this.pendingKickoffTeam);
  }

  /** Drives cinematic aerial drone camera: high diving run-up -> low hero orbit -> crane lift finale! */
  applyCelebrationCamera(camera: THREE.PerspectiveCamera, player: PlayerController): boolean {
    if (this.postGoalStage !== 'celebration') return false;
    const smooth = (x: number) => {
      const c = Math.max(0, Math.min(1, x));
      return c * c * (3 - 2 * c);
    };

    const runT = Math.min(1, this.celebElapsed / this.celebRunupDuration);
    const inRunup = this.celebElapsed < this.celebRunupDuration;
    // Focus the drone camera on whoever ACTUALLY scored the goal!
    const focusX = this.celebScorerAI ? this.celebScorerAI.pos.x : player.pos.x;
    const focusZ = this.celebScorerAI ? this.celebScorerAI.pos.z : player.pos.z;
    const focusYaw = this.celebScorerAI ? this.celebRunYaw : player.yaw;
    const fwdX = -Math.sin(focusYaw);
    const fwdZ = -Math.cos(focusYaw);
    const rightX = Math.cos(focusYaw);
    const rightZ = -Math.sin(focusYaw);

    let distFront: number;
    let orbitAngle: number;
    let camH: number;
    let lookH: number;
    let targetFov: number;

    if (inRunup) {
      // Drone swoop: starts high & wide at rear-side, dives smoothly toward front 3/4 hero angle!
      const dive = smooth(runT);
      distFront = 11.2 - dive * 4.4;
      orbitAngle = (1 - dive) * 1.45 + Math.sin(runT * Math.PI) * 0.28;
      camH = 7.4 - dive * 4.9;
      lookH = 1.05;
      targetFov = 62 - dive * 10;
    } else {
      // Pose showcase: low sweeping hero orbit -> dramatic crane pull-out at the end!
      const pt = this.celebMoveTimer;
      const craneStart = 2.4;
      const crane = smooth((pt - craneStart) / 1.35);
      const isSlide = this.celebrationMove === 'slide' || this.celebrationMove === 'mask_slide';
      const baseDist = isSlide ? 6.2 : 6.9;
      const baseH = isSlide ? 1.85 : this.celebrationMove === 'siuuu' ? 2.25 : 2.15;
      distFront = baseDist + crane * 3.8;
      orbitAngle = Math.sin(pt * 0.68) * 0.72;
      camH = baseH + crane * 3.9;
      lookH = (isSlide ? 0.8 : 1.1) + crane * 0.15;
      targetFov = 50 + crane * 8;
    }

    const dirX = fwdX * Math.cos(orbitAngle) + rightX * Math.sin(orbitAngle);
    const dirZ = fwdZ * Math.cos(orbitAngle) + rightZ * Math.sin(orbitAngle);
    const targetX = focusX + dirX * distFront;
    const targetZ = focusZ + dirZ * distFront;

    camera.position.lerp(new THREE.Vector3(targetX, camH, targetZ), inRunup ? 0.14 : 0.1);
    camera.lookAt(focusX, lookH, focusZ);
    if (Math.abs(camera.fov - targetFov) > 0.2) {
      camera.fov += (targetFov - camera.fov) * 0.12;
      camera.updateProjectionMatrix();
    }
    return true;
  }

  private animateUserAvatarCelebration(player: PlayerController): void {
    if (!this.userAvatar) return;
    const av = this.userAvatar;
    av.group.visible = true;
    av.group.position.set(player.pos.x, 0, player.pos.z);
    av.group.rotation.y = player.yaw + Math.PI; // avatar front is +Z (facing camera!)

    const t = this.celebMoveTimer;
    av.setShirtless(this.celebrationMove === 'roar' || this.celebrationMove === 'jersey');
    if (this.celebrationMove === 'jersey' && this.celebElapsed >= this.celebRunupDuration) {
      av.heldJersey.visible = true;
      av.heldJersey.position.set(0, 0.72, 0.44);
      av.heldJersey.rotation.set(0, 0, 0);
      av.heldJersey.scale.set(1, 1, 1);
    } else if (this.celebrationMove === 'roar' && this.celebElapsed >= this.celebRunupDuration) {
      // Holding the jersey crumpled in the right hand while roaring shirtless!
      av.heldJersey.visible = true;
      av.heldJersey.position.set(0.46, 0.34, 0.24);
      av.heldJersey.rotation.set(0.35, -0.45, -0.55);
      av.heldJersey.scale.set(0.62, 0.72, 0.72);
    } else {
      av.heldJersey.visible = false;
    }
    av.body.position.set(0, 0, 0);
    av.body.rotation.set(0, 0, 0);
    av.upperBody.rotation.set(0, 0, 0);
    av.leftLeg.rotation.set(0, 0, 0);
    av.rightLeg.rotation.set(0, 0, 0);
    av.leftShin.rotation.set(0, 0, 0);
    av.rightShin.rotation.set(0, 0, 0);
    av.leftArm.rotation.set(0, 0, 0);
    av.rightArm.rotation.set(0, 0, 0);
    av.leftFore.rotation.set(0, 0, 0);
    av.rightFore.rotation.set(0, 0, 0);

    // Local axes (avatar front = +Z, leftArm x=-0.228, rightArm x=+0.228):
    // - Hanging limb (0,-1,0): rotation.x < 0 swings FORWARD (+Z); > 0 swings BACKWARD (-Z)
    // - Upright torso (0,+1,0): rotation.x > 0 leans FORWARD (+Z); < 0 leans BACKWARD (-Z)
    // - leftArm:  rotation.z < 0 swings OUTWARD left (-X);  rightArm: rotation.z > 0 swings OUTWARD right (+X)
    const smooth = (x: number) => {
      const c = Math.max(0, Math.min(1, x));
      return c * c * (3 - 2 * c);
    };
    // Phase 1: Jubilant sprint run-up while the player queues their signature move!
    if (this.celebElapsed < this.celebRunupDuration) {
      const run = this.celebElapsed * 10.5;
      const bounce = Math.abs(Math.sin(run));
      av.body.position.y = bounce * 0.08;
      av.upperBody.rotation.set(0.22, Math.sin(run * 0.5) * 0.12, Math.sin(run * 0.5) * 0.06);
      av.leftLeg.rotation.set(-Math.sin(run) * 0.65, 0, -0.05);
      av.rightLeg.rotation.set(Math.sin(run) * 0.65, 0, 0.05);
      av.leftShin.rotation.set(Math.max(0.14, Math.cos(run) * 0.58), 0, 0);
      av.rightShin.rotation.set(Math.max(0.14, -Math.cos(run) * 0.58), 0, 0);
      // Celebratory wide open sprint arms!
      av.leftArm.rotation.set(0.18 + Math.sin(run) * 0.24, 0, -1.08);
      av.rightArm.rotation.set(0.18 - Math.sin(run) * 0.24, 0, 1.08);
      av.leftFore.rotation.set(-0.35, 0, 0);
      av.rightFore.rotation.set(-0.35, 0, 0);
      return;
    }

    switch (this.celebrationMove) {
      case 'slide': {
        // Knee slide: keep hips low over turf, lean UPPER torso proudly back, shins flat on grass!
        const ease = smooth(t / 0.28);
        av.body.position.y = -0.36 * ease;
        av.upperBody.rotation.set(-0.28 * ease, 0, 0);
        av.leftLeg.rotation.set(-0.04 * ease, 0, -0.09 * ease);
        av.rightLeg.rotation.set(-0.04 * ease, 0, 0.09 * ease);
        av.leftShin.rotation.x = 1.52 * ease;
        av.rightShin.rotation.x = 1.52 * ease;
        av.leftArm.rotation.set(0.28 * ease, 0, -1.16 * ease);
        av.rightArm.rotation.set(0.28 * ease, 0, 1.16 * ease);
        av.leftFore.rotation.set(-0.32 * ease, 0, 0);
        av.rightFore.rotation.set(-0.32 * ease, 0, 0);
        break;
      }
      case 'siuuu': {
        // CR7 SIUUU: athletic jump + full 360° spin -> crisp wide power landing facing camera!
        const p = Math.min(1, t / 0.92);
        const hop = p < 0.62 ? Math.sin((p / 0.62) * Math.PI) : 0;
        const spin = p < 0.62 ? smooth(p / 0.62) * Math.PI * 2 : Math.PI * 2;
        const land = smooth((p - 0.56) / 0.16);
        av.body.position.y = hop * 0.78;
        av.body.rotation.y = spin;
        if (land < 0.5) {
          const tuck = Math.sin(Math.min(1, p / 0.6) * Math.PI);
          av.upperBody.rotation.x = 0.08 * tuck;
          av.leftArm.rotation.set(-1.1 * tuck, 0, -0.22 * tuck);
          av.rightArm.rotation.set(-1.1 * tuck, 0, 0.22 * tuck);
          av.leftFore.rotation.set(-0.85 * tuck, 0, 0);
          av.rightFore.rotation.set(-0.85 * tuck, 0, 0);
          av.leftLeg.rotation.x = -0.32 * tuck;
          av.rightLeg.rotation.x = -0.24 * tuck;
          av.leftShin.rotation.x = 0.68 * tuck;
          av.rightShin.rotation.x = 0.54 * tuck;
        } else {
          // Iconic wide X landing facing camera with proud chest out!
          const k = smooth((land - 0.5) * 2);
          av.upperBody.rotation.x = -0.14 * k;
          av.leftLeg.rotation.set(-0.04 * k, 0, -0.26 * k);
          av.rightLeg.rotation.set(-0.04 * k, 0, 0.26 * k);
          av.leftShin.rotation.x = 0.16 * k;
          av.rightShin.rotation.x = 0.16 * k;
          av.leftArm.rotation.set(0.36 * k, 0, -0.78 * k);
          av.rightArm.rotation.set(0.36 * k, 0, 0.78 * k);
          av.leftFore.rotation.set(-0.12 * k, 0, 0);
          av.rightFore.rotation.set(-0.12 * k, 0, 0);
        }
        break;
      }
      case 'ears': {
        // Ear-cup: upper arms raised out horizontally, forearms bent straight in to touch both ears!
        const sway = Math.sin(t * 2.2) * 0.08;
        av.body.rotation.y = sway;
        av.upperBody.rotation.x = -0.04;
        av.leftArm.rotation.set(0.17, 0, -2.6);
        av.rightArm.rotation.set(0.17, 0, 2.6);
        av.leftFore.rotation.set(2.97, 0, -1.0);
        av.rightFore.rotation.set(2.97, 0, 1.0);
        av.leftLeg.rotation.set(-0.04, 0, -0.08);
        av.rightLeg.rotation.set(0.04, 0, 0.08);
        av.leftShin.rotation.x = 0.08;
        av.rightShin.rotation.x = 0.08;
        break;
      }
      case 'arms': {
        // Calm crossed-arms superstar stare (Mbappé style): forearms cleanly horizontal across chest!
        const nod = Math.sin(t * 2.1) * 0.04;
        av.upperBody.rotation.set(-0.08 + nod, Math.sin(t * 1.4) * 0.06, 0);
        av.leftArm.rotation.set(-0.92, 0, 0.14);
        av.rightArm.rotation.set(-0.88, 0, -0.14);
        av.leftFore.rotation.set(0, 0, 1.52);
        av.rightFore.rotation.set(0, 0, -1.52);
        av.leftLeg.rotation.set(-0.04, 0, -0.12);
        av.rightLeg.rotation.set(0.04, 0, 0.12);
        av.leftShin.rotation.x = 0.06;
        av.rightShin.rotation.x = 0.06;
        break;
      }
      case 'heart': {
        // Two-handed raised heart cleanly in front of upper chest!
        const pulse = Math.sin(t * 4.5) * 0.04;
        av.upperBody.rotation.x = -0.05;
        av.body.position.y = Math.abs(pulse) * 0.9;
        av.leftArm.rotation.set(1.47 + pulse, 0, 3.1);
        av.rightArm.rotation.set(1.47 + pulse, 0, -3.1);
        av.leftFore.rotation.set(1.66, 0, -1.13);
        av.rightFore.rotation.set(1.66, 0, 1.13);
        av.leftLeg.rotation.set(-0.04, 0, -0.09);
        av.rightLeg.rotation.set(0.04, 0, 0.09);
        av.leftShin.rotation.x = 0.08;
        av.rightShin.rotation.x = 0.08;
        break;
      }
      case 'pray': {
        // Kneeling gracefully looking up with hands pressed together in front of chest!
        const ease = smooth(t / 0.36);
        av.body.position.y = -0.4 * ease;
        av.upperBody.rotation.x = -0.16 * ease;
        av.leftLeg.rotation.set(-0.04 * ease, 0, -0.1 * ease);
        av.rightLeg.rotation.set(-0.04 * ease, 0, 0.1 * ease);
        av.leftShin.rotation.x = 1.54 * ease;
        av.rightShin.rotation.x = 1.54 * ease;
        av.leftArm.rotation.set(-0.88 * ease, 0, 0.12 * ease);
        av.rightArm.rotation.set(-0.88 * ease, 0, -0.12 * ease);
        av.leftFore.rotation.set(-0.18 * ease, 0, 1.12 * ease);
        av.rightFore.rotation.set(-0.18 * ease, 0, -1.12 * ease);
        break;
      }
      case 'plane': {
        // Soaring jet run: upper torso leans forward & banks side-to-side, feet stay grounded on stride!
        const bank = Math.sin(t * 2.8) * 0.22;
        const run = t * 8.5;
        av.body.position.y = Math.abs(Math.sin(run)) * 0.07;
        av.upperBody.rotation.set(0.28, Math.sin(t * 2.2) * 0.1, bank);
        av.leftArm.rotation.set(0.08, 0, -1.48);
        av.rightArm.rotation.set(0.08, 0, 1.48);
        av.leftFore.rotation.set(-0.08, 0, 0);
        av.rightFore.rotation.set(-0.08, 0, 0);
        av.leftLeg.rotation.x = -Math.sin(run) * 0.55;
        av.rightLeg.rotation.x = Math.sin(run) * 0.55;
        av.leftShin.rotation.x = Math.max(0.12, Math.cos(run) * 0.42);
        av.rightShin.rotation.x = Math.max(0.12, -Math.cos(run) * 0.42);
        break;
      }
      case 'camera': {
        // Son Heung-min camera snap: elbows high out, both hands directly in front of eyes framing a lens!
        const snap = Math.sin(t * 5.2) * 0.03;
        av.upperBody.rotation.set(-0.06, Math.sin(t * 1.4) * 0.07, 0);
        av.leftArm.rotation.set(0.79 + snap, 0, -3.08);
        av.rightArm.rotation.set(0.79 + snap, 0, 3.08);
        av.leftFore.rotation.set(1.25, 0, -1.43);
        av.rightFore.rotation.set(1.24, 0, 1.43);
        av.leftLeg.rotation.set(-0.04, 0, -0.09);
        av.rightLeg.rotation.set(0.04, 0, 0.09);
        break;
      }
      case 'olise': {
        // Olise cold celebration: right elbow high with hand right at temple, left hand right on lips (shush)!
        const tilt = Math.sin(t * 1.8) * 0.04;
        av.upperBody.rotation.set(-0.04, tilt, 0);
        av.rightArm.rotation.set(0.32, 0, 2.6);
        av.rightFore.rotation.set(3.09, 0, 1.14);
        av.leftArm.rotation.set(1.57, 0, 2.6);
        av.leftFore.rotation.set(1.41, 0, -0.69);
        av.leftLeg.rotation.set(-0.03, 0, -0.1);
        av.rightLeg.rotation.set(0.03, 0, 0.1);
        break;
      }
      case 'mask': {
        // Dybala gladiator mask: right hand pressed directly across nose/mouth, left arm extended out!
        av.upperBody.rotation.set(-0.05, -0.06 + Math.sin(t * 1.6) * 0.04, 0);
        av.rightArm.rotation.set(-2.03, 0, -0.27);
        av.rightFore.rotation.set(-1.15, 0, -1.06);
        av.leftArm.rotation.set(0.06, 0, -0.82);
        av.leftFore.rotation.set(-0.12, 0, 0);
        av.leftLeg.rotation.set(-0.04, 0, -0.11);
        av.rightLeg.rotation.set(0.04, 0, 0.11);
        break;
      }
      case 'mask_slide': {
        // Mask Slide: knee slide low on turf while putting BOTH hands over eyes/face covering the whole face!
        const ease = smooth(t / 0.28);
        av.body.position.y = -0.36 * ease;
        av.upperBody.rotation.set(-0.22 * ease, Math.sin(t * 1.4) * 0.04, 0);
        av.leftLeg.rotation.set(-0.04 * ease, 0, -0.09 * ease);
        av.rightLeg.rotation.set(-0.04 * ease, 0, 0.09 * ease);
        av.leftShin.rotation.x = 1.52 * ease;
        av.rightShin.rotation.x = 1.52 * ease;
        av.leftArm.rotation.set(-2.22 * ease, 0, 0.22 * ease);
        av.leftFore.rotation.set(-1.12 * ease, 0, 0.96 * ease);
        av.rightArm.rotation.set(-2.22 * ease, 0, -0.22 * ease);
        av.rightFore.rotation.set(-1.12 * ease, 0, -0.96 * ease);
        break;
      }
      case 'ring': {
        // Ahn Jung-hwan ring kiss: left hand pressed directly against center of the lips!
        const nod = Math.sin(t * 2.2) * 0.04;
        av.upperBody.rotation.set(-0.08 + nod, 0.08, 0);
        av.leftArm.rotation.set(1.13, 0, 2.9);
        av.leftFore.rotation.set(1.24, 0, -1.18);
        av.rightArm.rotation.set(0.18, 0, 0.28);
        av.rightFore.rotation.set(-0.42, 0, -0.08);
        av.leftLeg.rotation.set(-0.04, 0, -0.09);
        av.rightLeg.rotation.set(0.04, 0, 0.09);
        break;
      }
      case 'calma': {
        // Ronaldo "Calma, Calma": both hands pressing calmly downward twice with proud swagger!
        const press = Math.sin(t * 3.8) * 0.16;
        av.upperBody.rotation.set(-0.06, Math.sin(t * 1.4) * 0.08, 0);
        av.leftArm.rotation.set(-0.72 + press, 0, -0.42);
        av.rightArm.rotation.set(-0.72 + press, 0, 0.42);
        av.leftFore.rotation.set(-0.58 - press * 0.45, 0, 0.28);
        av.rightFore.rotation.set(-0.58 - press * 0.45, 0, -0.28);
        av.leftLeg.rotation.set(-0.04, 0, -0.1);
        av.rightLeg.rotation.set(0.04, 0, 0.1);
        break;
      }
      case 'shush': {
        // Provocative "Shush": right hand raised directly over center of the lips!
        av.upperBody.rotation.set(-0.05, Math.sin(t * 1.2) * 0.05, 0);
        av.rightArm.rotation.set(1.64, 0, -2.52);
        av.rightFore.rotation.set(1.42, 0, 0.6);
        av.leftArm.rotation.set(0.08, 0, -0.2);
        av.leftFore.rotation.set(-0.2, 0, 0.08);
        av.leftLeg.rotation.set(-0.04, 0, -0.1);
        av.rightLeg.rotation.set(0.04, 0, 0.1);
        break;
      }
      case 'louder': {
        // Provocative "Can't hear you!": right hand cupped directly behind the right ear, left arm out!
        const wave = Math.sin(t * 4.2) * 0.14;
        av.body.rotation.y = Math.sin(t * 1.8) * 0.12;
        av.upperBody.rotation.set(-0.04, 0, 0.05);
        av.rightArm.rotation.set(0.17, 0, 2.6);
        av.rightFore.rotation.set(2.97, 0, 1.0);
        av.leftArm.rotation.set(0.05 + wave * 0.5, 0, -0.68);
        av.leftFore.rotation.set(-0.15, 0, 0);
        av.leftLeg.rotation.set(-0.04, 0, -0.1);
        av.rightLeg.rotation.set(0.04, 0, 0.1);
        break;
      }
      case 'roar': {
        // Shirtless Roar: wide power stance, chest thrown forward, both fists clenched tight flexing hard!
        const shake = Math.sin(t * 16.0) * 0.032;
        av.upperBody.rotation.set(0.22 + shake, 0, 0);
        av.leftArm.rotation.set(-0.38, 0, -0.78);
        av.rightArm.rotation.set(-0.38, 0, 0.78);
        av.leftFore.rotation.set(-1.38, 0, 0.28);
        av.rightFore.rotation.set(-1.38, 0, -0.28);
        av.leftLeg.rotation.set(-0.14, 0, -0.24);
        av.rightLeg.rotation.set(-0.14, 0, 0.24);
        av.leftShin.rotation.x = 0.24;
        av.rightShin.rotation.x = 0.24;
        break;
      }
      case 'jersey': {
        // Shirtless Messi Bernabeu jersey hold: both arms raised holding the displayed jersey straight at the crowd!
        const sway = Math.sin(t * 1.3) * 0.04;
        av.upperBody.rotation.set(-0.05, sway, 0);
        av.leftArm.rotation.set(-1.82, 0, -0.35);
        av.rightArm.rotation.set(-1.82, 0, 0.35);
        av.leftFore.rotation.set(-0.22, 0, 0.08);
        av.rightFore.rotation.set(-0.22, 0, -0.08);
        av.leftLeg.rotation.set(-0.04, 0, -0.11);
        av.rightLeg.rotation.set(0.04, 0, 0.11);
        break;
      }
      case 'point': {
        // Haaland crouch & finger point: leaning low forward, left arm pointing dead-straight at camera!
        av.body.position.y = -0.22;
        av.upperBody.rotation.set(0.34, 0.08, 0);
        av.leftArm.rotation.set(-1.58, 0, -0.04);
        av.leftFore.rotation.set(0, 0, 0);
        av.rightArm.rotation.set(0.22, 0, 0.42);
        av.rightFore.rotation.set(-0.25, 0, -0.1);
        av.leftLeg.rotation.set(-0.38, 0, -0.14);
        av.rightLeg.rotation.set(-0.38, 0, 0.14);
        av.leftShin.rotation.x = 0.48;
        av.rightShin.rotation.x = 0.48;
        break;
      }
      case 'fist':
      default: {
        // Energetic skyward fist-pump hops!
        const bounce = Math.abs(Math.sin(t * 6.5));
        av.body.position.y = bounce * 0.16;
        av.upperBody.rotation.set(-0.06, -0.14, 0);
        av.rightArm.rotation.set(-2.55 - bounce * 0.25, 0, 0.22);
        av.rightFore.rotation.set(-0.28, 0, 0);
        av.leftArm.rotation.set(0.32 + bounce * 0.18, 0, -0.28);
        av.leftFore.rotation.set(-0.45, 0, 0);
        av.leftLeg.rotation.set(-bounce * 0.16, 0, -0.06);
        av.rightLeg.rotation.set(-bounce * 0.1, 0, 0.06);
        av.leftShin.rotation.x = 0.08 + bounce * 0.3;
        av.rightShin.rotation.x = 0.08 + bounce * 0.24;
        break;
      }
    }
  }

  getCelebrationCameraOffset(): { yaw: number; pitch: number; roll: number; height: number; fovBoost: number } {
    const t = this.celebMoveTimer;
    if (this.postGoalStage !== 'celebration' || !this.celebrationMove) {
      return { yaw: 0, pitch: 0, roll: 0, height: 0, fovBoost: 0 };
    }
    switch (this.celebrationMove) {
      case 'slide':
      case 'mask_slide': {
        // Knee slide: dramatic low turf glide + slight tilt!
        const ease = Math.min(1, t / 0.35);
        return {
          yaw: Math.sin(t * 2.2) * 0.14,
          pitch: 0.08 * ease,
          roll: -0.09 * ease,
          height: -0.78 * ease,
          fovBoost: 6.5 * ease,
        };
      }
      case 'siuuu': {
        // Iconic leap + 180° spin + chest-out landing!
        const p = Math.min(1, t / 0.78);
        const hop = p < 0.72 ? Math.sin((p / 0.72) * Math.PI) : 0;
        const spin = p < 0.65 ? (p / 0.65) * Math.PI : Math.PI;
        return {
          yaw: spin,
          pitch: hop * 0.14 - (p > 0.7 ? 0.08 : 0),
          roll: 0,
          height: hop * 0.85,
          fovBoost: hop * 7.5 + (p > 0.72 ? 3.5 : 0),
        };
      }
      case 'arms':
      case 'heart':
        return {
          yaw: Math.sin(t * 1.4) * 0.06,
          pitch: -0.02,
          roll: 0,
          height: 0.04,
          fovBoost: -1.5,
        };
      case 'pray':
        return {
          yaw: 0,
          pitch: 0.12,
          roll: 0,
          height: -0.52,
          fovBoost: -2.5,
        };
      case 'plane':
        return {
          yaw: Math.sin(t * 2.2) * 0.18,
          pitch: 0.04,
          roll: Math.sin(t * 2.8) * 0.14,
          height: 0.08,
          fovBoost: 5.5,
        };
      case 'fist': {
        // Rhythmic fist-pump hops!
        const bounce = Math.abs(Math.sin(t * 7.5));
        return {
          yaw: Math.sin(t * 4.5) * 0.08,
          pitch: bounce * 0.08,
          roll: Math.sin(t * 7.5) * 0.055,
          height: bounce * 0.24,
          fovBoost: bounce * 3.5,
        };
      }
      case 'ears': {
        // Calm confident ear-cup strut!
        return {
          yaw: Math.sin(t * 1.8) * 0.48,
          pitch: 0.04,
          roll: Math.sin(t * 1.8) * 0.04,
          height: 0.06,
          fovBoost: -2.0,
        };
      }
      case 'camera':
      case 'olise':
      case 'mask':
      case 'ring':
      case 'calma':
      case 'shush':
      case 'louder':
      case 'roar':
      case 'jersey':
      case 'point': {
        // Signature close-up pose camera!
        return {
          yaw: Math.sin(t * 1.3) * 0.16,
          pitch: 0.03,
          roll: Math.sin(t * 1.3) * 0.02,
          height: 0.04,
          fovBoost: -3.2,
        };
      }
    }
  }

  /** Drives the TV broadcast side-angle camera (or 1st-person during replay export) */
  applyReplayCamera(camera: THREE.PerspectiveCamera, ball: SoccerBall): boolean {
    if (this.postGoalStage !== 'replay' || this.replayClip.length < 2) return false;
    if (this.userAvatar) {
      this.userAvatar.setShirtless(false);
      this.userAvatar.heldJersey.visible = false;
    }
    if (this.replayExportActive && this.replayExportAngle === 'first') {
      const idx = Math.max(0, Math.min(this.replayClip.length - 1, Math.floor(this.replayCursor)));
      const f0 = this.replayClip[idx];
      const f1 = this.replayClip[Math.min(this.replayClip.length - 1, idx + 1)];
      const frac = Math.max(0, Math.min(1, this.replayCursor - idx));
      const ux = f0.userX + (f1.userX - f0.userX) * frac;
      const uz = f0.userZ + (f1.userZ - f0.userZ) * frac;
      if (this.userAvatar) this.userAvatar.group.visible = false;
      const desiredPos = new THREE.Vector3(ux, 1.65, uz);
      const desiredLook = new THREE.Vector3(
        ux * 0.25 + ball.pos.x * 0.75,
        Math.max(0.95, ball.pos.y * 0.6 + 0.7),
        uz * 0.15 + ball.pos.z * 0.85
      );
      if (!this.replayLookInit) {
        camera.position.copy(desiredPos);
        this.replayLookTarget.copy(desiredLook);
        this.replayLookInit = true;
      } else {
        camera.position.lerp(desiredPos, 0.28);
        this.replayLookTarget.lerp(desiredLook, 0.12);
      }
      camera.lookAt(this.replayLookTarget);
      if (Math.abs(camera.fov - 72) > 0.2) {
        camera.fov = 72;
        camera.updateProjectionMatrix();
      }
      return true;
    }
    if (this.userAvatar) this.userAvatar.group.visible = true;
    const endSide = this.lastGoalByHome ? -1 : 1; // north (-Z) or south (+Z)
    const camX = this.replayCamSide * 15.5;
    const targetCamZ = Math.max(
      -MATCH_PITCH.HALF_LENGTH - 6,
      Math.min(MATCH_PITCH.HALF_LENGTH + 6, ball.pos.z - endSide * 11.5)
    );
    const desiredPos = new THREE.Vector3(camX, 6.6, targetCamZ);
    const desiredLook = new THREE.Vector3(
      ball.pos.x * 0.72,
      Math.max(0.9, ball.pos.y * 0.55 + 0.7),
      ball.pos.z
    );
    if (!this.replayLookInit) {
      camera.position.copy(desiredPos);
      this.replayLookTarget.copy(desiredLook);
      this.replayLookInit = true;
    } else {
      camera.position.lerp(desiredPos, 0.08);
      this.replayLookTarget.lerp(desiredLook, 0.1);
    }
    camera.lookAt(this.replayLookTarget);
    if (Math.abs(camera.fov - 56) > 0.2) {
      camera.fov = 56;
      camera.updateProjectionMatrix();
    }
    return true;
  }

  private applyReplayAvatarPose(
    av: UserAvatarRig,
    actualSpeedMs: number,
    action: ReplayFrame['userAction'],
    p: number,
    side: 1 | -1,
    dt: number
  ): void {
    av.body.position.set(0, 0, 0);
    av.body.rotation.set(0, 0, 0);
    av.upperBody.rotation.set(0, 0, 0);
    av.leftLeg.rotation.set(0, 0, 0);
    av.rightLeg.rotation.set(0, 0, 0);
    av.leftShin.rotation.set(0, 0, 0);
    av.rightShin.rotation.set(0, 0, 0);
    av.leftArm.rotation.set(0, 0, 0);
    av.rightArm.rotation.set(0, 0, 0);
    av.leftFore.rotation.set(0, 0, 0);
    av.rightFore.rotation.set(0, 0, 0);

    const domLeg = side > 0 ? av.rightLeg : av.leftLeg;
    const domShin = side > 0 ? av.rightShin : av.leftShin;
    const offLeg = side > 0 ? av.leftLeg : av.rightLeg;
    const offShin = side > 0 ? av.leftShin : av.rightShin;
    const domArm = side > 0 ? av.rightArm : av.leftArm;
    const offArm = side > 0 ? av.leftArm : av.rightArm;
    const sgn = side > 0 ? 1 : -1;
    const smooth = (x: number) => {
      const c = Math.max(0, Math.min(1, x));
      return c * c * (3 - 2 * c);
    };
    const bell = Math.sin(p * Math.PI);

    // Right-handed local axes: front=+Z, hanging limb rx<0 forward / rx>0 backward, shin rx>0 bends knee back,
    // upperBody rx>0 leans forward / rx<0 leans back, leftArm rz<0 outward left, rightArm rz>0 outward right!
    if (action === 'scissor') {
      // Proper sideways scissor kick facing the goal (NOT an inverted backward overhead kick!)
      const rise = smooth(p / 0.28);
      const snap = p > 0.26 ? smooth((p - 0.26) / 0.34) : 0;
      const land = p > 0.62 ? smooth((p - 0.62) / 0.38) : 0;
      const airArc = Math.sin(Math.min(1, p / 0.92) * Math.PI);
      av.body.position.y = 0.56 * airArc * (1 - land * 0.25);
      // Lean sharply SIDEWAYS while keeping torso & eyes aimed forward toward the goal (+Z)!
      av.body.rotation.set(-0.14 * airArc, sgn * (-0.28 * rise + 0.46 * snap), -sgn * 1.12 * airArc);
      av.upperBody.rotation.set(-0.08 * airArc, sgn * (-0.22 * rise + 0.34 * snap), -sgn * 0.14 * airArc);
      // Support leg tucks/swaps opposite the striking leg (clean lateral scissor swap)
      offLeg.rotation.set(-0.68 * rise + 0.52 * snap, 0, -sgn * 0.22 * airArc);
      offShin.rotation.set(0.55 * rise + 0.35 * (1 - snap), 0, 0);
      // Striking leg coils back then lashes forward & laterally across toward goal!
      domLeg.rotation.set(0.42 * rise - 1.56 * snap + 0.58 * land, -sgn * 0.22 * snap, sgn * (0.48 * rise + 0.38 * snap));
      domShin.rotation.set(0.86 * rise * (1 - snap) + 0.1 * snap + 0.32 * land, 0, 0);
      // Wide outstretched balance arms
      offArm.rotation.set(-0.14 * airArc, 0, -sgn * (0.28 + 1.18 * airArc));
      domArm.rotation.set(0.24 * airArc, 0, sgn * (0.22 + 0.88 * airArc));
      av.leftFore.rotation.set(-0.28, 0, 0);
      av.rightFore.rotation.set(-0.28, 0, 0);
      return;
    }

    if (action === 'volley') {
      // Zidane 2002 Champions League iconic hip-torque side-volley!
      const wind = p < 0.3 ? smooth(p / 0.3) : 1 - smooth((p - 0.3) / 0.2);
      const whip = p >= 0.24 ? smooth((p - 0.24) / 0.36) : 0;
      const hold = p > 0.6 ? Math.sin(Math.min(1, (p - 0.6) / 0.4) * Math.PI * 0.5) : 0;
      const lean = Math.sin(Math.min(1, p / 0.88) * Math.PI);
      av.body.position.y = 0.2 * lean;
      // Dramatic sideways body tilt with wide outstretched balance arms!
      av.body.rotation.set(-0.18 * lean, sgn * (-0.34 * wind + 0.62 * whip), -sgn * 0.62 * lean);
      av.upperBody.rotation.set(-0.12 * lean, sgn * (-0.28 * wind + 0.48 * whip), -sgn * 0.18 * lean);
      // Striking leg coils back sideways then whips horizontally across hip height!
      domLeg.rotation.set(0.62 * wind - 1.56 * whip + 0.42 * hold, -sgn * 0.24 * whip, sgn * (0.48 * wind + 0.34 * whip));
      domShin.rotation.set(1.18 * wind * (1 - whip) + 0.1 * whip + 0.28 * hold, 0, 0);
      // Planted support leg bent slightly beneath tilted torso
      offLeg.rotation.set(-0.18 * lean, 0, -sgn * 0.16 * lean);
      offShin.rotation.set(0.42 * lean, 0, 0);
      // Iconic horizontal outstretched balance arms!
      offArm.rotation.set(-0.16 * lean, 0, -sgn * (0.28 + 1.24 * lean));
      domArm.rotation.set(0.24 * lean, 0, sgn * (0.24 + 0.92 * lean));
      av.leftFore.rotation.set(-0.28, 0, 0);
      av.rightFore.rotation.set(-0.28, 0, 0);
      return;
    }

    if (action === 'header') {
      // Towering leaping power header!
      const jump = Math.sin(p * Math.PI);
      av.body.position.y = 0.54 * jump;
      av.upperBody.rotation.set(p < 0.45 ? -0.34 * smooth(p / 0.45) : 0.42 * smooth((p - 0.45) / 0.35), 0, 0);
      av.leftLeg.rotation.set(0.28 * jump, 0, -0.08);
      av.rightLeg.rotation.set(0.28 * jump, 0, 0.08);
      av.leftShin.rotation.set(0.75 * jump, 0, 0);
      av.rightShin.rotation.set(0.75 * jump, 0, 0);
      av.leftArm.rotation.set(-0.4 * jump, 0, -0.78 * jump);
      av.rightArm.rotation.set(-0.4 * jump, 0, 0.78 * jump);
      av.leftFore.rotation.set(-0.65, 0, 0);
      av.rightFore.rotation.set(-0.65, 0, 0);
      return;
    }

    if (action === 'kick') {
      let legX = 0;
      let shinX = 0.14;
      if (p < 0.32) {
        const e = smooth(p / 0.32);
        legX = e * 1.18;
        shinX = 0.14 + e * 1.48;
      } else if (p < 0.60) {
        const e = smooth((p - 0.32) / 0.28);
        legX = 1.18 - e * 2.62;
        shinX = 1.62 - e * 1.56;
      } else {
        const e = smooth((p - 0.60) / 0.40);
        legX = -1.44 * (1 - e);
        shinX = 0.06 + e * 0.10;
      }
      domLeg.rotation.set(legX, 0, 0);
      domShin.rotation.set(shinX, 0, 0);
      offLeg.rotation.set(-0.12, 0, -sgn * 0.08);
      offShin.rotation.set(0.24, 0, 0);
      offArm.rotation.set(-0.40 * bell, 0, -sgn * (0.24 + 0.96 * bell));
      domArm.rotation.set(0.42 * bell, 0, sgn * (0.18 + 0.34 * bell));
      av.leftFore.rotation.set(-0.82, 0, 0);
      av.rightFore.rotation.set(-0.72, 0, 0);
      av.upperBody.rotation.set(p < 0.32 ? 0.20 * smooth(p / 0.32) : -0.20 * bell, sgn * (p < 0.36 ? -0.28 : 0.32) * bell, -sgn * 0.16 * bell);
      av.body.position.y = computeGroundShiftY(av.leftLeg.rotation.x, av.leftShin.rotation.x, av.rightLeg.rotation.x, av.rightShin.rotation.x);
      return;
    }

    if (action === 'tackle') {
      // Slide tackle: hips drop low, ONLY upperBody leans back, lead leg extends straight forward!
      const ease = bell;
      av.body.position.y = -0.34 * ease;
      av.upperBody.rotation.set(-0.48 * ease, 0, 0);
      domLeg.rotation.set(-1.18 * ease, 0, 0);
      domShin.rotation.set(0.08, 0, 0);
      offLeg.rotation.set(0.18 * ease, 0, 0);
      offShin.rotation.set(1.25 * ease, 0, 0);
      av.leftArm.rotation.set(0.20 * ease, 0, -0.95 * ease - 0.12);
      av.rightArm.rotation.set(0.20 * ease, 0, 0.95 * ease + 0.12);
      av.leftFore.rotation.set(-0.4, 0, 0);
      av.rightFore.rotation.set(-0.4, 0, 0);
      return;
    }

    if (action === 'roulette') {
      // Big 360 Marseille Roulette: deep knee bend, sweeping sole-drag pivot, wide balance arms!
      av.body.rotation.y = smooth(p) * Math.PI * 2 * sgn;
      const drag = Math.sin(p * Math.PI);
      const wave = Math.sin(p * Math.PI * 2);
      domLeg.rotation.set(-0.28 + 0.54 * wave, 0, sgn * 0.14 * drag);
      domShin.rotation.set(0.24 + 0.62 * drag, 0, 0);
      offLeg.rotation.set(-0.28 - 0.54 * wave, 0, -sgn * 0.14 * drag);
      offShin.rotation.set(0.24 + 0.58 * (1 - drag * 0.45), 0, 0);
      av.upperBody.rotation.set(0.24 * drag, sgn * 0.18 * wave, 0);
      av.leftArm.rotation.set(-0.28 * drag, 0, -0.22 - 0.96 * drag);
      av.rightArm.rotation.set(-0.28 * drag, 0, 0.22 + 0.96 * drag);
      av.leftFore.rotation.set(-0.52, 0, 0);
      av.rightFore.rotation.set(-0.52, 0, 0);
      av.body.position.y = computeGroundShiftY(av.leftLeg.rotation.x, av.leftShin.rotation.x, av.rightLeg.rotation.x, av.rightShin.rotation.x);
      return;
    }

    if (action === 'croqueta') {
      // Big La Croqueta: wide side lunge & crisp inside-foot L -> R shift!
      const w1 = Math.sin(Math.min(1, p * 2) * Math.PI);
      const w2 = p > 0.4 ? Math.sin(Math.min(1, (p - 0.4) / 0.6) * Math.PI) : 0;
      av.upperBody.rotation.set(0.22 * bell, sgn * (w2 - w1) * 0.24, sgn * (w1 - w2) * 0.26);
      offLeg.rotation.set(-0.52 * w1, 0, sgn * 0.34 * w1);
      offShin.rotation.set(0.14 + 0.54 * w1, 0, 0);
      domLeg.rotation.set(-0.68 * w2, 0, -sgn * 0.38 * w2);
      domShin.rotation.set(0.14 + 0.46 * w2, 0, 0);
      av.leftArm.rotation.set(-0.28 * bell, 0, -0.2 - 0.72 * bell);
      av.rightArm.rotation.set(-0.28 * bell, 0, 0.2 + 0.72 * bell);
      av.leftFore.rotation.set(-0.56, 0, 0);
      av.rightFore.rotation.set(-0.56, 0, 0);
      av.body.position.y = computeGroundShiftY(av.leftLeg.rotation.x, av.leftShin.rotation.x, av.rightLeg.rotation.x, av.rightShin.rotation.x);
      return;
    }

    if (action === 'elastico') {
      // Explosive Elastico: huge outside feint -> sharp inside whip & deep lean!
      const sway = Math.sin(p * Math.PI * 2);
      av.upperBody.rotation.set(0.24 * bell, -sgn * sway * 0.26, sgn * sway * 0.28);
      domLeg.rotation.set(-0.68 * bell, 0, sgn * sway * 0.56);
      domShin.rotation.set(0.16 + 0.56 * bell, 0, 0);
      offLeg.rotation.set(-0.18 * bell, 0, -sgn * 0.16 * bell);
      offShin.rotation.set(0.26 * bell + 0.08, 0, 0);
      offArm.rotation.set(-0.32 * bell, 0, -sgn * (0.2 + 0.88 * bell));
      domArm.rotation.set(-0.24 * bell, 0, sgn * (0.2 + 0.68 * bell));
      av.leftFore.rotation.set(-0.58, 0, 0);
      av.rightFore.rotation.set(-0.58, 0, 0);
      av.body.position.y = computeGroundShiftY(av.leftLeg.rotation.x, av.leftShin.rotation.x, av.rightLeg.rotation.x, av.rightShin.rotation.x);
      return;
    }

    if (action === 'ronaldo_chop') {
      // Athletic Ronaldo Chop: high hop + sharp behind-the-leg heel chop!
      const hop = bell;
      av.upperBody.rotation.set(0.24 * hop, sgn * 0.34 * hop, -sgn * 0.24 * hop);
      offLeg.rotation.set(-0.52 * hop, 0, -sgn * 0.14);
      offShin.rotation.set(0.16 + 0.48 * hop, 0, 0);
      domLeg.rotation.set(0.42 * hop, 0, sgn * 0.28 * hop);
      domShin.rotation.set(0.18 + 1.04 * hop, 0, 0);
      av.leftArm.rotation.set(-0.28 * hop, 0, -0.22 - 0.96 * hop);
      av.rightArm.rotation.set(-0.28 * hop, 0, 0.22 + 0.96 * hop);
      av.leftFore.rotation.set(-0.54, 0, 0);
      av.rightFore.rotation.set(-0.54, 0, 0);
      av.body.position.y = hop * 0.3;
      return;
    }

    if (action === 'rainbow') {
      // Dramatic Rainbow Flick: deep crouch clamp -> soaring back-heel flick!
      const prep = smooth(p / 0.32) * (1 - smooth((p - 0.30) / 0.20));
      const flick = p > 0.26 ? Math.sin(Math.min(1, (p - 0.26) / 0.74) * Math.PI) : 0;
      av.upperBody.rotation.set(0.32 * prep + 0.34 * flick, 0, 0);
      domLeg.rotation.set(0.38 * prep + 1.12 * flick, 0, 0);
      domShin.rotation.set(0.56 * prep + 1.32 * flick, 0, 0);
      offLeg.rotation.set(-0.28 * prep - 0.32 * flick, 0, -sgn * 0.1);
      offShin.rotation.set(0.38 * prep + 0.34 * flick, 0, 0);
      av.leftArm.rotation.set(-0.38 * (prep + flick), 0, -0.2 - 0.84 * flick);
      av.rightArm.rotation.set(-0.38 * (prep + flick), 0, 0.2 + 0.84 * flick);
      av.leftFore.rotation.set(-0.56, 0, 0);
      av.rightFore.rotation.set(-0.56, 0, 0);
      av.body.position.y =
        Math.max(0, flick * 0.22) +
        computeGroundShiftY(av.leftLeg.rotation.x, av.leftShin.rotation.x, av.rightLeg.rotation.x, av.rightShin.rotation.x);
      return;
    }

    if (action === 'stepover') {
      // Big sweeping double scissors over the ball -> explosive burst!
      const s1 = p < 0.35 ? Math.sin((p / 0.35) * Math.PI) : 0;
      const s2 = p >= 0.30 && p < 0.68 ? Math.sin(((p - 0.30) / 0.38) * Math.PI) : 0;
      const burst = p >= 0.62 ? Math.sin(((p - 0.62) / 0.38) * Math.PI) : 0;
      av.upperBody.rotation.set(0.24 * bell, sgn * (s2 - s1) * 0.24, sgn * (s1 - s2) * 0.24);
      offLeg.rotation.set(-0.78 * s1 - 0.16 * burst, 0, -sgn * 0.46 * s1);
      offShin.rotation.set(0.16 + 0.72 * s1 + 0.24 * burst, 0, 0);
      domLeg.rotation.set(-0.78 * s2 - 0.92 * burst, 0, sgn * (0.46 * s2 + 0.2 * burst));
      domShin.rotation.set(0.16 + 0.72 * s2 + 0.28 * burst, 0, 0);
      av.leftArm.rotation.set(-0.34 * bell, 0, -0.2 - 0.78 * bell);
      av.rightArm.rotation.set(-0.34 * bell, 0, 0.2 + 0.78 * bell);
      av.leftFore.rotation.set(-0.56, 0, 0);
      av.rightFore.rotation.set(-0.56, 0, 0);
      av.body.position.y = computeGroundShiftY(av.leftLeg.rotation.x, av.leftShin.rotation.x, av.rightLeg.rotation.x, av.rightShin.rotation.x);
      return;
    }

    // (dribble_tap is smoothly blended INTO the running cycle below — never snaps/interrupts the stride!)
    if (action === 'knock_on') {
      // Explosive forward knock-on sprint burst!
      const punch = bell;
      domLeg.rotation.set(-1.02 * punch, 0, 0);
      domShin.rotation.set(0.18 + 0.24 * punch, 0, 0);
      offLeg.rotation.set(0.52 * punch, 0, 0);
      offShin.rotation.set(0.14 + 0.28 * punch, 0, 0);
      av.upperBody.rotation.set(0.34 * punch, sgn * 0.2 * punch, 0);
      av.leftArm.rotation.set(-0.78 * punch, 0, -0.2);
      av.rightArm.rotation.set(0.68 * punch, 0, 0.2);
      av.leftFore.rotation.set(-0.85, 0, 0);
      av.rightFore.rotation.set(-0.85, 0, 0);
      av.body.position.y = computeGroundShiftY(av.leftLeg.rotation.x, av.leftShin.rotation.x, av.rightLeg.rotation.x, av.rightShin.rotation.x);
      return;
    }

    // Keyframe-based slow-mo WALK / RUN using TRUE recorded player velocity!
    if (actualSpeedMs > 0.35) {
      const probe = sampleLocomotionPose(this.replayStridePhase, actualSpeedMs, false);
      this.replayStridePhase += dt * probe.cadenceCyclesPerSec;
      const pose = sampleLocomotionPose(this.replayStridePhase, actualSpeedMs, false);
      const tapBlend = action === 'dribble_tap' ? bell * 0.18 : 0;
      const lTap = side < 0 ? tapBlend : 0;
      const rTap = side > 0 ? tapBlend : 0;
      av.leftLeg.rotation.set(pose.leftLegRx - lTap, 0, -0.045);
      av.rightLeg.rotation.set(pose.rightLegRx - rTap, 0, 0.045);
      av.leftShin.rotation.set(Math.max(0.08, pose.leftShinRx - lTap * 0.45), 0, 0);
      av.rightShin.rotation.set(Math.max(0.08, pose.rightShinRx - rTap * 0.45), 0, 0);
      av.leftArm.rotation.set(pose.leftArmRx, 0, -0.12);
      av.rightArm.rotation.set(pose.rightArmRx, 0, 0.12);
      av.leftFore.rotation.set(pose.leftForeRx, 0, 0);
      av.rightFore.rotation.set(pose.rightForeRx, 0, 0);
      av.upperBody.rotation.set(pose.torsoLeanX, pose.torsoTwistY, pose.torsoRollZ);
      av.body.position.y = pose.groundShiftY;
    } else {
      av.upperBody.rotation.set(0.03, 0, 0);
      av.leftLeg.rotation.set(-0.03, 0, -0.04);
      av.rightLeg.rotation.set(0.03, 0, 0.04);
      av.leftShin.rotation.x = 0.08;
      av.rightShin.rotation.x = 0.08;
      av.leftFore.rotation.x = -0.24;
      av.rightFore.rotation.x = -0.24;
      av.body.position.y = computeGroundShiftY(-0.03, 0.08, 0.03, 0.08);
    }
  }

  private recordReplayFrame(dt: number, player: PlayerController, ball: SoccerBall): void {
    this.replayAccum += dt;
    if (this.replayAccum < this.replaySampleInterval) return;
    this.replayAccum = Math.min(this.replaySampleInterval * 0.5, this.replayAccum - this.replaySampleInterval);

    const n = this.allAI.length;
    const aiX = new Float32Array(n);
    const aiZ = new Float32Array(n);
    const aiRotY = new Float32Array(n);
    const aiAct = new Int8Array(n);
    const aiActProg = new Float32Array(n);
    const aiSpeed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      aiX[i] = this.allAI[i].pos.x;
      aiZ[i] = this.allAI[i].pos.z;
      aiRotY[i] = this.allAI[i].group.rotation.y;
      const snap = this.allAI[i].getReplayActionSnapshot();
      aiAct[i] = snap.code;
      aiActProg[i] = snap.progress;
      aiSpeed[i] = Math.hypot(this.allAI[i].vel.x, this.allAI[i].vel.z);
    }
    const uAct = player.getReplayActionState();
    this.replayRing.push({
      ballX: ball.pos.x,
      ballY: ball.pos.y,
      ballZ: ball.pos.z,
      userX: player.pos.x,
      userZ: player.pos.z,
      userYaw: player.yaw,
      uSpeed: Math.hypot(player.vel.x, player.vel.z),
      userAction: uAct.action,
      userActionProgress: uAct.progress,
      userActionSide: uAct.side,
      aiX,
      aiZ,
      aiRotY,
      aiAct,
      aiActProg,
      aiSpeed,
    });
    if (this.replayRing.length > this.maxReplayFrames) {
      this.replayRing.shift();
    }
  }

  adjustRating(delta: number, label: string): void {
    // Diminishing returns above 7.0 so high ratings (8.5+, 9.0+) must truly be earned!
    let eff = delta;
    if (delta > 0) {
      if (this.matchRating >= 9.0) eff *= 0.32;
      else if (this.matchRating >= 8.0) eff *= 0.55;
      else if (this.matchRating >= 7.0) eff *= 0.78;
    }
    const roundedDelta = Math.round(eff * 100) / 100;
    this.matchRating = Math.max(3.0, Math.min(10.0, Math.round((this.matchRating + roundedDelta) * 100) / 100));
    this.ratingEventSeq += 1;
    const ev: RatingEvent = { delta: roundedDelta, label, id: this.ratingEventSeq };
    this.lastRatingEvent = ev;
    this.recentRatingEvents.push(ev);
    if (this.recentRatingEvents.length > 6) {
      this.recentRatingEvents.shift();
    }
  }

  private isInsidePenaltyBox(x: number, z: number, defendingSide: 'home' | 'away'): boolean {
    const halfW = MATCH_PITCH.PENALTY_BOX_WIDTH * 0.5;
    if (Math.abs(x) > halfW) return false;
    if (defendingSide === 'home') {
      return z >= MATCH_PITCH.MAX_Z - MATCH_PITCH.PENALTY_BOX_DEPTH && z <= MATCH_PITCH.MAX_Z;
    }
    return z <= MATCH_PITCH.MIN_Z + MATCH_PITCH.PENALTY_BOX_DEPTH && z >= MATCH_PITCH.MIN_Z;
  }
  private setPieceProtectTimer = 0;
  private lastOutCooldown = 0;
  private currentCarrier: MatchAIPlayer | 'user' | null = null;
  private possessionTeam: 'home' | 'away' | null = null;
  private carrierLockTimer = 0;
  private userDispossessCooldown = 0;
  private userPossessGrace = 0;
  private userInterceptClearTimer = 0;
  private lastUserTouchTimer = 0;
  private lastThreatDist = 99;
  private lastKickerAI: MatchAIPlayer | null = null;
  private lastKickerGraceTimer = 0;
  private userKickGraceTimer = 0;
  private readonly prevBallPos = new THREE.Vector3();

  private userSlotId = 'h_st';
  private readonly homeGroup = new THREE.Group();
  private readonly awayGroup = new THREE.Group();

  constructor() {
    this.group.add(this.stadium.group);
    this.group.add(this.homeGroup);
    this.group.add(this.awayGroup);

    this.rebuildTeams('h_st', this.homeClub.id, this.awayClub.id);
    this.group.visible = false;
  }

  getPossessionLabel(): 'user' | 'home' | 'away' | 'loose' {
    if (this.currentCarrier === 'user') return 'user';
    if (this.possessionTeam === 'home') return 'home';
    if (this.possessionTeam === 'away') return 'away';
    return 'loose';
  }

  private lastOwnerName: string | null = null;
  private lastOwnerOvr: number | null = null;

  getCarrierInfo(): { name: string | null; ovr: number | null } {
    if (this.currentCarrier && this.currentCarrier !== 'user') {
      this.lastOwnerName = this.currentCarrier.slot.playerName ?? null;
      this.lastOwnerOvr = this.currentCarrier.slot.ovr ?? null;
      return { name: this.lastOwnerName, ovr: this.lastOwnerOvr };
    }
    if (this.currentCarrier === null && this.possessionTeam !== null) {
      return { name: this.lastOwnerName, ovr: this.lastOwnerOvr };
    }
    return { name: null, ovr: null };
  }

  getThreatDist(): number {
    return this.lastThreatDist;
  }

  private numToCss(hex: number): string {
    return '#' + hex.toString(16).padStart(6, '0');
  }

  private rebuildTeams(userSlotId: string, homeClubId: string, awayClubId: string, isLeagueMatch = false): void {
    this.userSlotId = userSlotId;
    this.homeClub = getClubById(homeClubId);
    this.awayClub = getClubById(awayClubId);

    // Match stadium scale to league tier (K League/early = low, mid European = mid, Big-5 = Allianz-style elite!)
    const tierRank = (t: StadiumTier) => (t === 'elite' ? 2 : t === 'mid' ? 1 : 0);
    const homeTier = getStadiumTierForLeague(this.homeClub.league, this.homeClub.ovr);
    const awayTier = getStadiumTierForLeague(this.awayClub.league, this.awayClub.ovr);
    const chosenTier =
      isLeagueMatch || tierRank(homeTier) >= tierRank(awayTier) ? homeTier : awayTier;
    this.stadium.setTier(chosenTier);

    const kits = resolveTeamKits(this.homeClub, this.awayClub);
    this.homeTactics = getClubTactics(this.homeClub.id, this.homeClub.ovr);
    this.awayTactics = getClubTactics(this.awayClub.id, this.awayClub.ovr);
    this.refStrictness = 0.65 + Math.random() * 0.7;
    this.homeColorCss = this.numToCss(kits.home.jersey);
    this.awayColorCss = this.numToCss(kits.away.jersey);
    const homeMats = createTeamKitMats(kits.home);
    const awayMats = createTeamKitMats(kits.away);

    const homeSlots = buildClubFormation(this.homeClub, 'home', kits.home, this.homeTactics.formation, 0);
    const awaySlots = buildClubFormation(this.awayClub, 'away', kits.away, this.awayTactics.formation, kits.awaySwitched ? 1 : 0);

    while (this.homeGroup.children.length > 0) {
      this.homeGroup.remove(this.homeGroup.children[0]);
    }
    while (this.awayGroup.children.length > 0) {
      this.awayGroup.remove(this.awayGroup.children[0]);
    }
    this.homeAI.length = 0;
    this.awayAI.length = 0;
    this.allAI.length = 0;

    if (this.userAvatar) {
      this.group.remove(this.userAvatar.group);
    }
    this.userAvatar = buildUserAvatarRig(
      kits.home.jersey,
      kits.home.shorts,
      kits.home.sock,
      this.userBootHex,
      this.userName,
      this.homeClub.league,
      9,
      getClubKitUrl(this.homeClub.id, 0)
    );
    this.group.add(this.userAvatar.group);

    const replaceId = homeSlots.some((s) => s.id === userSlotId)
      ? userSlotId
      : (homeSlots.find((s) => s.isUser)?.id ?? homeSlots[homeSlots.length - 1]?.id);
    for (const slot of homeSlots) {
      if (slot.id === replaceId) continue; // human player replaces this slot!
      const p = new MatchAIPlayer(slot, homeMats);
      this.homeAI.push(p);
      this.allAI.push(p);
      this.homeGroup.add(p.group);
    }
    for (const slot of awaySlots) {
      const p = new MatchAIPlayer(slot, awayMats);
      this.awayAI.push(p);
      this.allAI.push(p);
      this.awayGroup.add(p.group);
    }
  }

  startMatch(
    player: PlayerController,
    ball: SoccerBall,
    userSlotId = 'h_st',
    homeClubId = this.homeClub.id,
    awayClubId = this.awayClub.id,
    isLeagueMatch = false,
    squadRoleInfo?: SquadRoleInfo,
    bootHex = 0xff5a1f,
    userName = 'Striker',
    playStyle: MatchPlayStyle = 'full'
  ): void {
    this.userBootHex = bootHex;
    this.userName = userName || 'Striker';
    this.playStyle = playStyle;
    this.rebuildTeams(userSlotId, homeClubId, awayClubId, isLeagueMatch);
    this.active = true;
    this.isLeagueMatch = isLeagueMatch;
    this.group.visible = true;
    this.homeScore = 0;
    this.awayScore = 0;
    this.userGoals = 0;
    this.lastKickByUser = false;
    this.squadRole = isLeagueMatch && squadRoleInfo ? squadRoleInfo.role : 'starter';
    this.entryMinute = isLeagueMatch && squadRoleInfo ? squadRoleInfo.entryMinute : 0;
    this.preMatchSimText = null;
    this.half = 1;
    this.halftime = false;
    this.halfElapsedSec = 0;
    this.stoppageAccumSec = 0;
    this.addedMinutes = 0;
    this.durationSec = 100;
    this.timeRemainingSec = 100;
    this.cornerKick = null;
    this.offsideTrap = null;
    this.volleyActive = false;
    this.volleyResult = 'none';
    this.volleyResultTimer = 0;
    this.volleyCooldown = 0;
    this.clutchIntensity = 0;
    this.recentYawSwipe = 0;
    this.yawSwipeDir = 0;
    this.yawSwipeTimer = 0;

    // Realistic Become-a-Legend Bench / Rotation substitute entry (starts in 2nd half!)
    if (isLeagueMatch && squadRoleInfo && squadRoleInfo.role !== 'starter' && playStyle === 'full') {
      const [simH, simA] = simulateScore(this.homeClub.ovr, this.awayClub.ovr);
      const frac = Math.min(0.65, squadRoleInfo.entryMinute / 90);
      this.homeScore = Math.random() < frac * 1.15 ? Math.min(2, simH) : 0;
      this.awayScore = Math.random() < frac * 1.15 ? Math.min(2, simA) : 0;
      this.half = 2;
      this.halfElapsedSec = Math.max(0, ((squadRoleInfo.entryMinute - 45) / 45) * this.halfDurationSec);
      this.timeRemainingSec = Math.max(18, this.halfDurationSec - this.halfElapsedSec);
    }

    this.finished = false;
    this.finishedEmitted = false;
    this.lastGoalWasFreeKick = false;
    this.userLastKickWasFreeKick = false;
    this.replayPreHoldTimer = 0;
    this.callPassTimer = 0;
    this.lastOutCooldown = 0;
    this.matchRating = 6.0;
    this.yellowCards = 0;
    this.redCard = false;
    this.userFouls = 0;
    this.userAssists = 0;
    this.userPassesCompleted = 0;
    this.userTurnovers = 0;
    this.lastRatingEvent = null;
    this.recentRatingEvents = [];
    this.userPassPendingTimer = 0;
    this.userAssistWindowTimer = 0;
    this.userShotPendingTimer = 0;
    this.userKeyPassAwarded = false;
    this.posCheckTimer = 3.5;
    this.foulRestart = null;
    this.postGoalStage = 'none';
    this.postGoalTimer = 0;
    this.celebrationMove = null;
    this.celebMoveTimer = 0;
    this.celebElapsed = 0;
    this.celebScorerAI = null;
    this.replayRing = [];
    this.replayClip = [];

    if (playStyle === 'highlights') {
      const [simH, simA] = simulateScore(this.homeClub.ovr, this.awayClub.ovr);
      this.homeScore = Math.min(1, Math.floor(simH * 0.5));
      this.awayScore = Math.min(1, Math.floor(simA * 0.5));
      this.highlightIndex = 0;
      this.highlightKinds = this.buildHighlightPlaylist();
      this.highlightTotal = this.highlightKinds.length;
      this.launchHighlightMoment(player, ball);
    } else {
      this.resetKickoff(player, ball, 'home');
    }
  }

  stopMatch(): void {
    this.active = false;
    this.group.visible = false;
    this.homeGroup.visible = true;
    this.awayGroup.visible = true;
    if (this.userAvatar) {
      this.userAvatar.group.visible = false;
    }
  }

  /** Shows ONLY the regulation stadium architecture behind a 3D cinematic cutscene podium */
  setCutsceneStadium(visible: boolean, tier?: StadiumTier): void {
    if (visible) {
      if (tier) this.stadium.setTier(tier);
      this.group.visible = true;
      this.homeGroup.visible = false;
      this.awayGroup.visible = false;
      if (this.userAvatar) this.userAvatar.group.visible = false;
    } else {
      this.homeGroup.visible = true;
      this.awayGroup.visible = true;
      this.group.visible = this.active;
    }
  }

  resetKickoff(player: PlayerController, ball: SoccerBall, kickoffTeam: 'home' | 'away' = 'home'): void {
    for (const ai of this.allAI) {
      ai.reset();
    }
    this.kickoffTeam = kickoffTeam;
    const mySlot = HOME_433.find((s) => s.id === this.userSlotId) ?? HOME_433[9];

    if (kickoffTeam === 'home') {
      const taker =
        this.homeAI.find((p) => p.slot.role === 'FW') ??
        this.homeAI.find((p) => p.slot.role === 'MF') ??
        this.homeAI[0] ??
        null;
      if (taker) {
        taker.pos.set(0, 0, 0.95);
        taker.vel.set(0, 0, 0);
        taker.group.position.copy(taker.pos);
        taker.group.rotation.y = Math.PI;
      }

      if (mySlot.id === 'h_st') {
        player.reset(2.4, 3.6, 0.35, -0.18);
      } else {
        player.reset(mySlot.x * 0.72, Math.max(3.2, mySlot.z), 0, -0.18);
      }

      for (const opp of this.awayAI) {
        if (opp.pos.z > -1.5) {
          opp.pos.z = -1.5;
          opp.group.position.copy(opp.pos);
        }
      }
      this.kickoffTaker = taker;
      this.kickoffPending = taker !== null;
    } else {
      // Opponent kicks off after Home scores!
      const taker =
        this.awayAI.find((p) => p.slot.role === 'FW') ??
        this.awayAI.find((p) => p.slot.role === 'MF') ??
        this.awayAI[0] ??
        null;
      if (taker) {
        taker.pos.set(0, 0, -0.95);
        taker.vel.set(0, 0, 0);
        taker.group.position.copy(taker.pos);
        taker.group.rotation.y = 0;
      }

      // Keep human user & Home team strictly on Home half (z >= 4.5) outside center circle!
      if (mySlot.id === 'h_st') {
        player.reset(0, 9.6, 0, -0.16);
      } else {
        player.reset(mySlot.x * 0.72, Math.max(9.8, mySlot.z), 0, -0.16);
      }
      for (const mate of this.homeAI) {
        if (mate.pos.z < 2.2) {
          mate.pos.z = 2.2;
          mate.group.position.copy(mate.pos);
        }
        if (Math.hypot(mate.pos.x, mate.pos.z) < 9.5 && mate.pos.z < 9.5) {
          mate.pos.z = 9.8;
          mate.group.position.copy(mate.pos);
        }
      }
      this.kickoffTaker = taker;
      this.kickoffPending = taker !== null;
    }

    ball.reset(0, 0);
    this.prevBallPos.copy(ball.pos);
    this.kickoffFreezeTimer = 0.75;
    this.goalKick = null;
    this.throwIn = null;
    this.foulRestart = null;
    this.lastTouchTeam = kickoffTeam;
    this.setPieceProtectTimer = 0;
    this.currentCarrier = null;
    this.possessionTeam = null;
    this.lastOwnerName = null;
    this.lastOwnerOvr = null;
    this.lastKickByUser = false;
    this.userPassPendingTimer = 0;
    this.userAssistWindowTimer = 0;
    this.userShotPendingTimer = 0;
    this.userKeyPassAwarded = false;
    this.carrierLockTimer = 0;
    if (this.userAvatar) {
      this.userAvatar.group.visible = false;
    }
    this.userDispossessCooldown = 0;
    this.userPossessGrace = 0;
    this.userInterceptClearTimer = 0;
    this.lastUserTouchTimer = 0;
    this.lastThreatDist = 99;
    this.lastKickerAI = null;
    this.lastKickerGraceTimer = 0;
    this.userKickGraceTimer = 0;
  }

  /** Manual user lunge tackle: steals ball, can whiff (-rating), or commit a foul/card/PK! */
  attemptUserTackle(
    player: PlayerController,
    ball: SoccerBall
  ): {
    hit: boolean;
    victimName?: string;
    foul?: boolean;
    yellow?: boolean;
    red?: boolean;
    penalty?: boolean;
  } {
    if (!this.active || this.finished || this.isSetPieceLocked()) {
      return { hit: false };
    }
    let fwdX = -Math.sin(player.yaw);
    let fwdZ = -Math.cos(player.yaw);

    // Subtle tackle aim-assist toward the closest Away ball carrier or loose ball in front cone!
    let assistTargetX: number | null = null;
    let assistTargetZ: number | null = null;
    if (this.currentCarrier && this.currentCarrier !== 'user' && this.currentCarrier.slot.team === 'away') {
      const c = this.currentCarrier;
      const cd = Math.hypot(c.pos.x - player.pos.x, c.pos.z - player.pos.z);
      if (cd <= 4.3 && cd > 0.2) {
        const dot = ((c.pos.x - player.pos.x) * fwdX + (c.pos.z - player.pos.z) * fwdZ) / cd;
        if (dot > 0.35) {
          assistTargetX = c.pos.x;
          assistTargetZ = c.pos.z;
        }
      }
    } else if (this.currentCarrier === null) {
      const bd = Math.hypot(ball.pos.x - player.pos.x, ball.pos.z - player.pos.z);
      if (bd <= 4.3 && bd > 0.2) {
        const dot = ((ball.pos.x - player.pos.x) * fwdX + (ball.pos.z - player.pos.z) * fwdZ) / bd;
        if (dot > 0.35) {
          assistTargetX = ball.pos.x;
          assistTargetZ = ball.pos.z;
        }
      }
    }
    if (assistTargetX !== null && assistTargetZ !== null) {
      const ax = assistTargetX - player.pos.x;
      const az = assistTargetZ - player.pos.z;
      const al = Math.hypot(ax, az) || 1;
      fwdX = fwdX * 0.35 + (ax / al) * 0.65;
      fwdZ = fwdZ * 0.35 + (az / al) * 0.65;
      const fl = Math.hypot(fwdX, fwdZ) || 1;
      fwdX /= fl;
      fwdZ /= fl;
    }

    // Responsive forward lunge step
    player.vel.x = fwdX * 11.8;
    player.vel.z = fwdZ * 11.8;
    player.pos.x += fwdX * 0.65;
    player.pos.z += fwdZ * 0.65;

    if (ball.pos.y > 1.85) {
      this.adjustRating(-0.08, '태클 실패');
      return { hit: false };
    }

    const ballDist = Math.hypot(ball.pos.x - player.pos.x, ball.pos.z - player.pos.z);

    // 1. Check contact with Away ball carrier (generous, responsive hitbox!)
    if (this.currentCarrier && this.currentCarrier !== 'user' && this.currentCarrier.slot.team === 'away') {
      const carrier = this.currentCarrier;
      const carrierDist = Math.hypot(carrier.pos.x - player.pos.x, carrier.pos.z - player.pos.z);
      if (carrierDist <= 3.7 || ballDist <= 3.55) {
        // Compute if tackle genuinely came from BEHIND opponent
        const oppFwdX = Math.sin(carrier.group.rotation.y);
        const oppFwdZ = Math.cos(carrier.group.rotation.y);
        const toCarrierX = carrier.pos.x - player.pos.x;
        const toCarrierZ = carrier.pos.z - player.pos.z;
        const isBehindOpp = toCarrierX * oppFwdX + toCarrierZ * oppFwdZ > 0.32;
        const fromBehind = isBehindOpp && fwdX * oppFwdX + fwdZ * oppFwdZ > 0.42;
        const ballFurther = ballDist > carrierDist + 0.85;
        const foulChance = fromBehind ? 0.42 : ballFurther ? 0.20 : 0.03;

        if (Math.random() < foulChance) {
          return this.commitUserFoul(player, ball, carrier, fromBehind);
        }

        carrier.onDispossessed(player.pos.x, player.pos.z, 1.55);
        carrier.stun(1.2);
        this.currentCarrier = 'user';
        this.possessionTeam = 'home';
        this.lastTouchTeam = 'home';
        this.userPossessGrace = 0.95;
        this.userInterceptClearTimer = 1.6;
        this.userDispossessCooldown = 0;
        this.lastUserTouchTimer = 2.8;
        this.adjustRating(0.15, '태클 성공');
        ball.pos.set(player.pos.x + fwdX * 1.15, BALL.RADIUS, player.pos.z + fwdZ * 1.15);
        ball.vel.set(fwdX * 5.2, 0.25, fwdZ * 5.2);
        ball.kickCooldown = 0.12;
        return { hit: true, victimName: carrier.slot.playerName };
      }
    }

    // 2. Check late reckless clip on ANY nearby Away outfield player (only when genuinely far from ball!)
    for (const opp of this.awayAI) {
      if (opp.slot.role === 'GK') continue;
      const d = Math.hypot(opp.pos.x - player.pos.x, opp.pos.z - player.pos.z);
      if (d < 1.55 && ballDist > 3.25) {
        const oppFwdX = Math.sin(opp.group.rotation.y);
        const oppFwdZ = Math.cos(opp.group.rotation.y);
        const toOppX = opp.pos.x - player.pos.x;
        const toOppZ = opp.pos.z - player.pos.z;
        const fromBehind =
          toOppX * oppFwdX + toOppZ * oppFwdZ > 0.25 && fwdX * oppFwdX + fwdZ * oppFwdZ > 0.35;
        return this.commitUserFoul(player, ball, opp, fromBehind);
      }
    }

    // 3. Lunge-win a loose ball!
    if (this.currentCarrier === null && ballDist <= 3.85) {
      this.currentCarrier = 'user';
      this.possessionTeam = 'home';
      this.lastTouchTeam = 'home';
      this.userPossessGrace = 0.85;
      this.userInterceptClearTimer = 1.6;
      this.userDispossessCooldown = 0;
      this.lastUserTouchTimer = 2.8;
      this.adjustRating(0.09, '볼 탈취');
      ball.vel.set(fwdX * 4.8, 0.2, fwdZ * 4.8);
      return { hit: true };
    }

    // Whiffed tackle!
    this.adjustRating(-0.08, '태클 실패');
    return { hit: false };
  }

  private commitUserFoul(
    _player: PlayerController,
    ball: SoccerBall,
    victim: MatchAIPlayer,
    fromBehind: boolean
  ): {
    hit: boolean;
    victimName?: string;
    foul: boolean;
    yellow: boolean;
    red: boolean;
    penalty: boolean;
  } {
    this.userFouls += 1;
    victim.stun(1.2);
    const inHomeBox = this.isInsidePenaltyBox(victim.pos.x, victim.pos.z, 'home');
    const giveCard = fromBehind || this.userFouls >= 2;
    let yellow = false;
    let red = false;

    if (giveCard) {
      this.yellowCards += 1;
      if (this.yellowCards >= 2) {
        red = true;
        this.redCard = true;
        this.adjustRating(-1.4, '경고 누적 퇴장');
        this.finished = true;
      } else {
        yellow = true;
        this.adjustRating(-0.7, '옐로카드 반칙');
      }
    } else {
      this.adjustRating(-0.35, '반칙');
    }

    const spotX = inHomeBox ? 0 : Math.max(-MATCH_PITCH.HALF_WIDTH + 2, Math.min(MATCH_PITCH.HALF_WIDTH - 2, victim.pos.x));
    const spotZ = inHomeBox ? MATCH_PITCH.MAX_Z - 11 : Math.max(-MATCH_PITCH.HALF_LENGTH + 4, Math.min(MATCH_PITCH.HALF_LENGTH - 4, victim.pos.z));
    const taker = this.awayAI.find((p) => p.slot.role === 'FW') ?? this.awayAI.find((p) => p.slot.role !== 'GK') ?? this.awayAI[0];

    this.currentCarrier = null;
    this.possessionTeam = 'away';
    this.foulRestart = {
      kind: inHomeBox ? 'penalty' : 'free_kick',
      side: 'away',
      timer: 1.25,
      spotX,
      spotZ,
      taker,
    };
    ball.reset(spotX, spotZ);
    this.prevBallPos.copy(ball.pos);

    return {
      hit: false,
      victimName: victim.slot.playerName,
      foul: true,
      yellow,
      red,
      penalty: inHomeBox,
    };
  }

  private triggerAwayFoul(spotX: number, spotZ: number, ball: SoccerBall, player: PlayerController): MatchTickOutcome['toast'] {
    const inAwayBox = this.isInsidePenaltyBox(spotX, spotZ, 'away');
    const fx = inAwayBox ? 0 : Math.max(-MATCH_PITCH.HALF_WIDTH + 2, Math.min(MATCH_PITCH.HALF_WIDTH - 2, spotX));
    const fz = inAwayBox ? MATCH_PITCH.MIN_Z + 11 : Math.max(-MATCH_PITCH.HALF_LENGTH + 4, Math.min(MATCH_PITCH.HALF_LENGTH - 4, spotZ));

    this.currentCarrier = 'user';
    this.possessionTeam = 'home';
    this.foulRestart = {
      kind: inAwayBox ? 'penalty' : 'free_kick',
      side: 'home',
      timer: 0.4,
      spotX: fx,
      spotZ: fz,
      taker: 'user',
    };
    ball.reset(fx, fz);
    player.pos.set(fx, 0, fz + 1.55);
    player.vel.set(0, 0, 0);
    player.yaw = 0;
    this.prevBallPos.copy(ball.pos);
    if (!inAwayBox) {
      this.setupFreeKickWall(fx, fz);
    } else {
      this.freeKickWall = [];
      this.freeKickWallSlots = [];
    }
    return {
      msg: inAwayBox ? '상대 반칙! 페널티킥(PK) 획득! (좌클릭/Space로 슛)' : '상대 반칙! 프리킥 획득! (수비벽 설치)',
      tone: 'good',
      dur: 2.2,
    };
  }

  callForPass(): void {
    this.callPassTimer = 4.0;
  }

  notifyUserKick(isPass = false, isClearance = false, volleyStyle?: VolleyStyle): void {
    if (this.currentCarrier === 'user') {
      this.currentCarrier = null;
    }
    const wasFreeKick = this.foulRestart?.kind === 'free_kick' && this.foulRestart.taker === 'user';
    if (this.foulRestart && this.foulRestart.taker === 'user') {
      this.foulRestart = null;
      if (wasFreeKick && this.freeKickWall.length > 0) {
        // Trigger synchronized defensive wall jump right as the free kick is struck!
        this.freeKickWallJumpTimer = 0.72;
      } else {
        this.freeKickWall = [];
        this.freeKickWallSlots = [];
      }
    }
    this.lastKickByUser = true;
    this.userLastKickWasFreeKick = wasFreeKick;
    this.lastTouchTeam = 'home';
    this.lastKickerAI = null;
    this.userKickGraceTimer = 0.24;
    const effectiveClearance =
      isClearance || (isPass && this.userInterceptClearTimer > 0);
    this.userInterceptClearTimer = 0;
    if (isPass && !effectiveClearance) {
      this.lastUserTouchTimer = 2.6;
      this.userPassPendingTimer = 3.2;
      this.userKeyPassAwarded = false;
    } else if (effectiveClearance) {
      // Defensive clearance: NEVER penalize as a turnover!
      this.lastUserTouchTimer = 0;
      this.userPassPendingTimer = 0;
      this.userKeyPassAwarded = false;
    } else {
      // Shot attempt: track for valid-shot/save/post rating, NEVER penalize a block as a turnover!
      this.lastUserTouchTimer = 0;
      this.userPassPendingTimer = 0;
      this.userShotPendingTimer = 3.4;
    }
    this.userDispossessCooldown = Math.max(this.userDispossessCooldown, 0.2);
    // Guarantee the shot / volley / scissor / header frame is captured cleanly in the replay ring!
    this.replayAccum = this.replaySampleInterval;
    const desiredAction = volleyStyle ?? 'kick';
    const last = this.replayRing[this.replayRing.length - 1];
    if (last && last.userAction !== desiredAction) {
      last.userAction = desiredAction;
      last.userActionProgress = 0.08;
    }
  }

  /** Commands the best forward/midfield teammate ahead of you to sprint in behind the defense! */
  triggerUserRunCommand(player: PlayerController): string | null {
    const candidates = this.homeAI
      .filter((p) => p.slot.role !== 'GK' && p.slot.role !== 'DF')
      .map((p) => ({
        p,
        dist: Math.hypot(p.pos.x - player.pos.x, p.pos.z - player.pos.z),
        isFw: p.slot.role === 'FW',
        ahead: player.pos.z - p.pos.z,
      }))
      .sort((a, b) => {
        const scoreA = (a.isFw ? 12 : 0) + (a.ahead > -4 ? 8 : 0) - a.dist * 0.35;
        const scoreB = (b.isFw ? 12 : 0) + (b.ahead > -4 ? 8 : 0) - b.dist * 0.35;
        return scoreB - scoreA;
      });
    const pick = candidates[0]?.p;
    if (!pick) return null;
    pick.commandMakeRun(3.4);
    return pick.slot.playerName ?? (pick.slot.role === 'FW' ? '스트라이커' : '미드필더');
  }

  /**
   * Responsive skill-move reaction: shakes off both approaching (1.8m–5.2m) AND chasing/pressing
   * defenders right on the user's heels (< 1.8m) so Ronaldo chop / cutbacks / feints work cleanly.
   */
  notifyUserSkillMove(playerX: number, playerZ: number): number {
    this.userPossessGrace = Math.max(this.userPossessGrace, 0.42);
    let fooled = 0;
    for (const opp of this.awayAI) {
      if (opp.slot.role === 'GK' || opp.isStunned) continue;
      const dx = opp.pos.x - playerX;
      const dz = opp.pos.z - playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist <= 5.2) {
        if (dist < 2.2 && dist > 0.01) {
          // Physically create separation when chopping/cutting past a tightly-marking defender
          opp.pos.x += (dx / dist) * 0.9;
          opp.pos.z += (dz / dist) * 0.9;
        }
        opp.stun(dist < 2.2 ? 1.05 : 0.9);
        fooled += 1;
      }
    }
    if (fooled > 0) {
      this.adjustRating(0.1, `드리블 돌파 (${fooled}명)`);
    }
    return fooled;
  }

  getRadarPlayers(): Array<{ x: number; z: number; team: 'home' | 'away'; isGk: boolean }> {
    return this.allAI.map((p) => ({
      x: p.pos.x,
      z: p.pos.z,
      team: p.slot.team,
      isGk: p.slot.role === 'GK',
    }));
  }

  update(
    dt: number,
    elapsed: number,
    player: PlayerController,
    ball: SoccerBall,
    dribbleStat: number,
    skillOverridingBall: boolean
  ): MatchTickOutcome {
    const out: MatchTickOutcome = {};
    this.stadium.update(dt, elapsed);

    if (this.redCard) {
      out.finished = true;
      out.redCard = true;
      out.whistle = 'complete';
      return out;
    }

    if (!this.active) return out;
    if (this.finished) {
      if (!this.finishedEmitted) {
        this.finishedEmitted = true;
        out.finished = true;
        out.whistle = 'complete';
      }
      return out;
    }

    // === POST-GOAL INTERACTIVE CELEBRATION STAGE (clock paused!) ===
    if (this.postGoalStage === 'celebration') {
      this.postGoalTimer = Math.max(0, this.postGoalTimer - dt);
      this.celebElapsed += dt;
      const scorerAI = this.celebScorerAI;
      const fx = -Math.sin(this.celebRunYaw);
      const fz = -Math.cos(this.celebRunYaw);
      const celebCenterX = scorerAI ? scorerAI.pos.x : player.pos.x;
      const celebCenterZ = scorerAI ? scorerAI.pos.z : player.pos.z;

      if (this.celebElapsed < this.celebRunupDuration) {
        const runSpd = 6.0;
        if (scorerAI) {
          scorerAI.pos.x = Math.max(
            -MATCH_PITCH.HALF_WIDTH + 1.8,
            Math.min(MATCH_PITCH.HALF_WIDTH - 1.8, scorerAI.pos.x + fx * runSpd * dt)
          );
          scorerAI.pos.z = Math.max(
            -MATCH_PITCH.HALF_LENGTH + 2.2,
            Math.min(MATCH_PITCH.HALF_LENGTH - 2.2, scorerAI.pos.z + fz * runSpd * dt)
          );
          scorerAI.group.position.copy(scorerAI.pos);
          scorerAI.group.rotation.y = this.celebRunYaw + Math.PI;
          const run = this.celebElapsed * 10.5;
          scorerAI.body.position.y = Math.abs(Math.sin(run)) * 0.08;
          scorerAI.upperBody.rotation.set(0.22, Math.sin(run * 0.5) * 0.12, 0);
          scorerAI.leftLeg.rotation.set(-Math.sin(run) * 0.65, 0, 0);
          scorerAI.rightLeg.rotation.set(Math.sin(run) * 0.65, 0, 0);
          scorerAI.leftShin.rotation.set(Math.max(0.14, Math.cos(run) * 0.58), 0, 0);
          scorerAI.rightShin.rotation.set(Math.max(0.14, -Math.cos(run) * 0.58), 0, 0);
          scorerAI.leftArm.rotation.set(0.18 + Math.sin(run) * 0.24, 0, -1.08);
          scorerAI.rightArm.rotation.set(0.18 - Math.sin(run) * 0.24, 0, 1.08);
        } else {
          player.yaw = this.celebRunYaw;
          player.pos.x = Math.max(
            -MATCH_PITCH.HALF_WIDTH + 1.8,
            Math.min(MATCH_PITCH.HALF_WIDTH - 1.8, player.pos.x + fx * runSpd * dt)
          );
          player.pos.z = Math.max(
            -MATCH_PITCH.HALF_LENGTH + 2.2,
            Math.min(MATCH_PITCH.HALF_LENGTH - 2.2, player.pos.z + fz * runSpd * dt)
          );
        }
      } else if (this.celebrationMove) {
        this.celebMoveTimer += dt;
        if (scorerAI) {
          // Teammate celebrates with energetic fist-pump hops facing the camera!
          const bounce = Math.abs(Math.sin(this.celebMoveTimer * 6.5));
          scorerAI.body.position.y = bounce * 0.16;
          scorerAI.upperBody.rotation.set(-0.06, -0.14, 0);
          scorerAI.rightArm.rotation.set(-2.5 - bounce * 0.22, 0, 0.22);
          scorerAI.leftArm.rotation.set(0.28 + bounce * 0.16, 0, -0.28);
          scorerAI.leftLeg.rotation.set(-bounce * 0.14, 0, -0.06);
          scorerAI.rightLeg.rotation.set(-bounce * 0.1, 0, 0.06);
          scorerAI.leftShin.rotation.x = 0.08 + bounce * 0.26;
          scorerAI.rightShin.rotation.x = 0.08 + bounce * 0.22;
        } else if (this.celebrationMove === 'slide' || this.celebrationMove === 'mask_slide' || this.celebrationMove === 'plane') {
          const spd = this.celebrationMove === 'plane' ? 5.2 : 4.6 * Math.max(0.22, 1 - this.celebMoveTimer * 0.42);
          player.pos.x = Math.max(
            -MATCH_PITCH.HALF_WIDTH + 1.5,
            Math.min(MATCH_PITCH.HALF_WIDTH - 1.5, player.pos.x + fx * spd * dt)
          );
          player.pos.z = Math.max(
            -MATCH_PITCH.HALF_LENGTH + 1.5,
            Math.min(MATCH_PITCH.HALF_LENGTH - 1.5, player.pos.z + fz * spd * dt)
          );
        }
      }

      // Scoring team teammates sprint toward the scorer to celebrate together!
      const runners = this.homeAI
        .filter((m) => m !== scorerAI && m.slot.role !== 'GK')
        .sort((a, b) => Math.hypot(a.pos.x - celebCenterX, a.pos.z - celebCenterZ) - Math.hypot(b.pos.x - celebCenterX, b.pos.z - celebCenterZ))
        .slice(0, 5);
      for (let i = 0; i < runners.length; i++) {
        const mate = runners[i];
        const ang = (i - (runners.length - 1) / 2) * 0.72 + Math.PI * 0.15;
        const tx = celebCenterX + Math.sin(ang) * 2.4;
        const tz = celebCenterZ + Math.cos(ang) * 2.4;
        const dx = tx - mate.pos.x;
        const dz = tz - mate.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.65) {
          const spd = Math.min(5.4, d * 2.4);
          mate.pos.x += (dx / d) * spd * dt;
          mate.pos.z += (dz / d) * spd * dt;
          mate.group.position.copy(mate.pos);
          mate.group.rotation.y = Math.atan2(dx, dz);
          const r = this.celebElapsed * 9.5 + i;
          mate.body.position.y = Math.abs(Math.sin(r)) * 0.06;
          mate.upperBody.rotation.set(0.16, 0, 0);
          mate.leftLeg.rotation.set(-Math.sin(r) * 0.52, 0, 0);
          mate.rightLeg.rotation.set(Math.sin(r) * 0.52, 0, 0);
          mate.leftShin.rotation.set(Math.max(0.1, Math.cos(r) * 0.45), 0, 0);
          mate.rightShin.rotation.set(Math.max(0.1, -Math.cos(r) * 0.45), 0, 0);
          mate.leftArm.rotation.set(-2.2, 0, -0.35);
          mate.rightArm.rotation.set(-2.2, 0, 0.35);
        } else {
          // Arrived: bounce & cheer with both arms raised!
          const hop = Math.abs(Math.sin(this.celebElapsed * 6.2 + i * 1.1));
          mate.group.rotation.y = Math.atan2(celebCenterX - mate.pos.x, celebCenterZ - mate.pos.z);
          mate.body.position.y = hop * 0.14;
          mate.upperBody.rotation.set(-0.08, 0, 0);
          mate.leftLeg.rotation.set(0, 0, -0.06);
          mate.rightLeg.rotation.set(0, 0, 0.06);
          mate.leftArm.rotation.set(-2.45 - hop * 0.2, 0, -0.32);
          mate.rightArm.rotation.set(-2.45 - hop * 0.2, 0, 0.32);
        }
      }

      // Conceding team players slump in disappointment (hands on head / shoulders dropped)!
      for (let i = 0; i < this.awayAI.length; i++) {
        const opp = this.awayAI[i];
        const shake = Math.sin(this.celebElapsed * 2.1 + i * 0.9) * 0.14;
        opp.body.position.y = -0.06;
        opp.upperBody.rotation.set(0.32, shake, 0);
        opp.leftLeg.rotation.set(-0.06, 0, -0.08);
        opp.rightLeg.rotation.set(0.06, 0, 0.08);
        opp.leftShin.rotation.set(0.12, 0, 0);
        opp.rightShin.rotation.set(0.12, 0, 0);
        if (i % 2 === 0) {
          // Hands on head in disbelief
          opp.leftArm.rotation.set(-2.25, 0, -0.42);
          opp.rightArm.rotation.set(-2.25, 0, 0.42);
          opp.leftFore.rotation.set(-0.18, 0, 1.32);
          opp.rightFore.rotation.set(-0.18, 0, -1.32);
        } else {
          // Slumped hands on hips / knees
          opp.leftArm.rotation.set(0.18, 0, -0.36);
          opp.rightArm.rotation.set(0.18, 0, 0.36);
          opp.leftFore.rotation.set(-0.55, 0, 0.45);
          opp.rightFore.rotation.set(-0.55, 0, -0.45);
        }
      }

      // Keep ball softly settling in goal net & animate your 3rd-person celebrating avatar ONLY if YOU scored!
      if (!scorerAI) {
        this.animateUserAvatarCelebration(player);
      } else if (this.userAvatar) {
        this.userAvatar.group.visible = false;
      }
      ball.vel.multiplyScalar(Math.max(0, 1 - dt * 5));
      ball.pos.addScaledVector(ball.vel, dt);
      if (ball.pos.y < BALL.RADIUS) ball.pos.y = BALL.RADIUS;
      if (this.postGoalTimer <= 0) {
        if (this.replayClip.length < 4) {
          this.finishReplayAndKickoff(player, ball);
          if (this.finished && !this.finishedEmitted) {
            this.finishedEmitted = true;
            out.finished = true;
            out.whistle = 'complete';
            return out;
          }
        } else {
          this.enterReplayStage();
        }
      }
      out.possession = this.getPossessionLabel();
      out.threatDist = 99;
      return out;
    }

    // === POST-GOAL SLOW-MO TV BROADCAST REPLAY (0.52x speed, + 2.2s pre-kick hold for free kicks!) ===
    if (this.postGoalStage === 'replay') {
      if (this.replayPreHoldTimer > 0) {
        this.replayPreHoldTimer = Math.max(0, this.replayPreHoldTimer - dt);
      } else {
        this.replayCursor += (dt * 0.52) / this.replaySampleInterval;
      }
      const idx = Math.floor(this.replayCursor);
      if (idx >= this.replayClip.length - 1) {
        if (this.replayExportActive) {
          if (this.replayExportAngle === 'first') {
            this.replayExportAngle = 'third';
            this.replayCursor = 0;
            this.replayLookInit = false;
            return out;
          }
          const cb = this.onReplayExportFinish;
          this.onReplayExportFinish = undefined;
          this.replayExportActive = false;
          this.replayExportAngle = 'first';
          if (cb) cb();
        }
        this.finishReplayAndKickoff(player, ball);
        if (this.finished && !this.finishedEmitted) {
          this.finishedEmitted = true;
          out.finished = true;
          out.whistle = 'complete';
          return out;
        }
        out.possession = this.getPossessionLabel();
        out.threatDist = 99;
        return out;
      }
      const frac = this.replayCursor - idx;
      const f0 = this.replayClip[idx];
      const f1 = this.replayClip[Math.min(this.replayClip.length - 1, idx + 1)];
      ball.pos.set(
        f0.ballX + (f1.ballX - f0.ballX) * frac,
        f0.ballY + (f1.ballY - f0.ballY) * frac,
        f0.ballZ + (f1.ballZ - f0.ballZ) * frac
      );
      ball.vel.set(0, 0, 0);
      // Sync YOUR 3D avatar during Slow-Mo Replay with EXACT recorded kicks, tackles & skill moves!
      const lerpAngle = (a: number, b: number, t: number) => {
        let d = b - a;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        return a + d * t;
      };
      const slowDt = dt * 0.52;
      if (this.userAvatar) {
        const av = this.userAvatar;
        av.group.visible = true;
        const ux = f0.userX + (f1.userX - f0.userX) * frac;
        const uz = f0.userZ + (f1.userZ - f0.userZ) * frac;
        av.group.position.set(ux, 0, uz);
        av.group.rotation.y = lerpAngle(f0.userYaw, f1.userYaw, frac) + Math.PI;
        const uSpd = f0.uSpeed + (f1.uSpeed - f0.uSpeed) * frac;
        const uProg =
          f0.userAction === f1.userAction && f1.userActionProgress >= f0.userActionProgress
            ? f0.userActionProgress + (f1.userActionProgress - f0.userActionProgress) * frac
            : f0.userActionProgress;
        this.applyReplayAvatarPose(av, uSpd, f0.userAction, uProg, f0.userActionSide, slowDt);
      }
      for (let i = 0; i < this.allAI.length && i < f0.aiX.length; i++) {
        const ai = this.allAI[i];
        const moveDist = Math.hypot(f1.aiX[i] - f0.aiX[i], f1.aiZ[i] - f0.aiZ[i]);
        ai.pos.set(
          f0.aiX[i] + (f1.aiX[i] - f0.aiX[i]) * frac,
          0,
          f0.aiZ[i] + (f1.aiZ[i] - f0.aiZ[i]) * frac
        );
        ai.group.position.copy(ai.pos);
        ai.group.rotation.y = lerpAngle(f0.aiRotY[i], f1.aiRotY[i], frac);
        const c0 = f0.aiAct[i] ?? 0;
        const c1 = f1.aiAct[i] ?? c0;
        const p0 = f0.aiActProg[i] ?? 0;
        const p1 = f1.aiActProg[i] ?? p0;
        const pInterp = c0 !== 0 && c0 === c1 && p1 >= p0 ? p0 + (p1 - p0) * frac : p0;
        const aiSpd = f0.aiSpeed ? (f0.aiSpeed[i] + ((f1.aiSpeed?.[i] ?? f0.aiSpeed[i]) - f0.aiSpeed[i]) * frac) : moveDist / this.replaySampleInterval;
        ai.applyReplayPose(aiSpd * this.replaySampleInterval, c0, pInterp, slowDt, this.replaySampleInterval);
      }
      this.postGoalTimer =
        this.replayPreHoldTimer +
        Math.max(0, ((this.replayClip.length - 1 - this.replayCursor) * this.replaySampleInterval) / 0.52);
      out.possession = this.getPossessionLabel();
      out.threatDist = 99;
      return out;
    }

    if (this.callPassTimer > 0) this.callPassTimer = Math.max(0, this.callPassTimer - dt);
    if (this.kickoffFreezeTimer > 0) this.kickoffFreezeTimer = Math.max(0, this.kickoffFreezeTimer - dt);
    if (this.setPieceProtectTimer > 0) this.setPieceProtectTimer = Math.max(0, this.setPieceProtectTimer - dt);
    if (this.lastOutCooldown > 0) this.lastOutCooldown = Math.max(0, this.lastOutCooldown - dt);
    if (this.carrierLockTimer > 0) this.carrierLockTimer = Math.max(0, this.carrierLockTimer - dt);
    if (this.userDispossessCooldown > 0) this.userDispossessCooldown = Math.max(0, this.userDispossessCooldown - dt);
    if (this.userPossessGrace > 0) this.userPossessGrace = Math.max(0, this.userPossessGrace - dt);
    if (this.userInterceptClearTimer > 0) {
      this.userInterceptClearTimer = Math.max(0, this.userInterceptClearTimer - dt);
    }
    if (this.lastUserTouchTimer > 0) this.lastUserTouchTimer = Math.max(0, this.lastUserTouchTimer - dt);
    if (this.lastKickerGraceTimer > 0) this.lastKickerGraceTimer = Math.max(0, this.lastKickerGraceTimer - dt);
    if (this.userKickGraceTimer > 0) this.userKickGraceTimer = Math.max(0, this.userKickGraceTimer - dt);
    if (this.userPassPendingTimer > 0) this.userPassPendingTimer = Math.max(0, this.userPassPendingTimer - dt);
    if (this.userAssistWindowTimer > 0) this.userAssistWindowTimer = Math.max(0, this.userAssistWindowTimer - dt);
    if (this.userShotPendingTimer > 0) this.userShotPendingTimer = Math.max(0, this.userShotPendingTimer - dt);

    // Reward clean dribble take-ons past an Away defender while carrying the ball!
    if (this.currentCarrier === 'user' && !this.isSetPieceLocked()) {
      for (const opp of this.awayAI) {
        if (opp.slot.role === 'GK') continue;
        const readyAt = this.userBeatenDefCooldown.get(opp) ?? 0;
        if (elapsed < readyAt) continue;
        const dx = opp.pos.x - player.pos.x;
        const dz = opp.pos.z - player.pos.z;
        const d = Math.hypot(dx, dz);
        // You surged past them toward the North goal (-Z) within tight battle distance!
        if (d < 2.8 && dz > 1.0 && player.vel.z < -3.0) {
          this.userBeatenDefCooldown.set(opp, elapsed + 9.0);
          this.adjustRating(0.06, '수비 돌파');
        }
      }
    }

    // If red card ended the match, emit immediately
    if (this.redCard) {
      out.finished = true;
      out.redCard = true;
      out.whistle = 'complete';
      return out;
    }

    // Periodic off-the-ball positioning check
    if (!this.isSetPieceLocked() && !this.foulRestart) {
      this.posCheckTimer -= dt;
      if (this.posCheckTimer <= 0) {
        this.posCheckTimer = 3.2;
        const mySlot = HOME_433.find((s) => s.id === this.userSlotId) ?? HOME_433[9];
        const anchorX = mySlot.x * 0.8 + ball.pos.x * 0.25;
        const anchorZ = Math.max(-46, Math.min(46, mySlot.z + ball.pos.z * 0.45));
        const drift = Math.hypot(player.pos.x - anchorX, player.pos.z - anchorZ);
        if (drift > 28 && this.currentCarrier !== 'user' && Math.hypot(player.pos.x - ball.pos.x, player.pos.z - ball.pos.z) > 9) {
          this.adjustRating(-0.04, '자리 이탈');
          out.toast = { msg: '포지션 이탈! (-0.04 평점)', tone: 'warn', dur: 1.2 };
        }
      }
    }

    // Animate synchronized free-kick wall jump right after a user free kick is struck!
    if (this.freeKickWallJumpTimer > 0) {
      this.freeKickWallJumpTimer = Math.max(0, this.freeKickWallJumpTimer - dt);
      const t = 1 - this.freeKickWallJumpTimer / 0.72;
      const jump = Math.sin(t * Math.PI);
      for (let i = 0; i < this.freeKickWall.length; i++) {
        const def = this.freeKickWall[i];
        const slot = this.freeKickWallSlots[i];
        if (!slot) continue;
        def.pos.set(slot.x, 0, slot.z);
        def.group.position.copy(def.pos);
        def.group.rotation.y = slot.rotY;
        def.body.position.y = jump * 0.72;
        def.leftLeg.rotation.set(0.18 * jump, 0, -0.06);
        def.rightLeg.rotation.set(0.18 * jump, 0, 0.06);
        def.leftShin.rotation.set(0.32 * jump, 0, 0);
        def.rightShin.rotation.set(0.32 * jump, 0, 0);
        def.leftArm.rotation.set(-0.95, 0, 0.14);
        def.rightArm.rotation.set(-0.95, 0, -0.14);
      }
      if (this.freeKickWallJumpTimer <= 0) {
        for (const def of this.freeKickWall) {
          def.body.position.y = 0;
        }
        this.freeKickWall = [];
        this.freeKickWallSlots = [];
      }
    }

    // Pause clock & gameplay cleanly during Halftime!
    if (this.halftime) {
      out.possession = this.getPossessionLabel();
      out.threatDist = 99;
      return out;
    }

    // Highlight Mode 3-2-1 situational briefing freeze (so you can read the play before the ball moves!)
    if (this.playStyle === 'highlights' && this.highlightIntroTimer > 0) {
      this.highlightIntroTimer = Math.max(0, this.highlightIntroTimer - dt);
      const countNow = Math.max(0, Math.ceil(this.highlightIntroTimer / 0.7));
      if (countNow > 0 && countNow < this.highlightLastCount) {
        this.highlightLastCount = countNow;
        out.kickSound = { power: 0.22, isPass: true };
      }
      if (this.highlightIntroTimer <= 0 && !this.highlightIntroLaunched) {
        this.highlightIntroLaunched = true;
        out.whistle = 'start';
        if (this.highlightLaunchFn) {
          const fn = this.highlightLaunchFn;
          this.highlightLaunchFn = null;
          fn();
        }
      }
      out.possession = this.getPossessionLabel();
      out.threatDist = 99;
      return out;
    }

    // Cooldowns for 1st-person mechanics
    if (this.volleyResultTimer > 0) {
      this.volleyResultTimer = Math.max(0, this.volleyResultTimer - dt);
      if (this.volleyResultTimer === 0) this.volleyResult = 'none';
    }
    if (this.volleyCooldown > 0) this.volleyCooldown = Math.max(0, this.volleyCooldown - dt);
    if (this.shieldBumpCooldown > 0) this.shieldBumpCooldown = Math.max(0, this.shieldBumpCooldown - dt);
    if (this.offsideTrap) {
      this.offsideTrap.timer -= dt;
      if (this.offsideTrap.timer <= 0) this.offsideTrap = null;
    }

    // === GAZE FAKE (시선 페이크 — silent! rapid mouse swipe + opposite cut fools nearest defender!) ===
    let yawDiff = player.yaw - this.prevMatchYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.prevMatchYaw = player.yaw;
    if (this.yawSwipeTimer > 0) this.yawSwipeTimer = Math.max(0, this.yawSwipeTimer - dt);
    if (Math.abs(yawDiff) > 0.055 && this.currentCarrier === 'user') {
      this.yawSwipeDir = yawDiff > 0 ? 1 : -1;
      this.recentYawSwipe = Math.min(1, this.recentYawSwipe + Math.abs(yawDiff) * 2.2);
      this.yawSwipeTimer = 0.42;
    } else if (this.yawSwipeTimer <= 0) {
      this.recentYawSwipe = 0;
      this.yawSwipeDir = 0;
    }
    if (this.currentCarrier === 'user' && this.yawSwipeTimer > 0 && this.recentYawSwipe > 0.38) {
      const rightX = Math.cos(player.yaw);
      const rightZ = -Math.sin(player.yaw);
      const latVel = player.vel.x * rightX + player.vel.z * rightZ;
      // Cut opposite direction of the gaze whip! (yawDiff > 0 is looking left, latVel > 0 is moving right)
      if ((this.yawSwipeDir > 0 && latVel > 1.8) || (this.yawSwipeDir < 0 && latVel < -1.8)) {
        for (const opp of this.awayAI) {
          if (opp.slot.role === 'GK' || opp.isStunned) continue;
          if (Math.hypot(opp.pos.x - player.pos.x, opp.pos.z - player.pos.z) <= 4.4) {
            opp.stun(0.78);
            this.recentYawSwipe = 0;
            this.yawSwipeTimer = 0;
            break;
          }
        }
      }
    }

    // === HIGHLIGHT MODE: PROMISE-BASED PLAY ENDING (never cuts off a live attack/counter!) ===
    if (this.playStyle === 'highlights') {
      if (this.highlightPendingAdvance && this.postGoalStage === 'none') {
        this.highlightAdvanceDelay -= dt;
        if (this.highlightAdvanceDelay <= 0) {
          const done = this.advanceHighlightOrFinish(player, ball);
          if (done) {
            out.finished = true;
            out.whistle = 'complete';
            return out;
          }
          out.toast = { msg: this.consumeHighlightBgEvent() ?? `${this.getMatchMinute()}'`, tone: 'info', dur: 1.5 };
          return out;
        }
      } else if (!this.highlightPendingAdvance && this.postGoalStage === 'none') {
        this.highlightLiveElapsed += dt;
        const kind = this.highlightKinds[this.highlightIndex] ?? 'wing_dribble';
        const isDefend = kind === 'defend_counter';

        // Decide whether the play still has genuine attacking/defending promise!
        const hasPromise = isDefend
          ? (this.possessionTeam === 'away' && ball.pos.z > 2) || ball.vel.z > 4.0
          : this.volleyActive ||
            this.foulRestart !== null ||
            (this.possessionTeam === 'home' && ball.pos.z < -2) ||
            (this.currentCarrier === null && (ball.vel.z < -2.5 || ball.pos.z < -16));

        if (this.highlightLiveElapsed < 3.2 || hasPromise) {
          this.highlightDeadTimer = 0;
        } else {
          this.highlightDeadTimer += dt;
        }

        // Only end after promise is clearly dead for 1.35s (or 32s hard safety cap)
        if (this.highlightDeadTimer >= 1.35 || this.highlightLiveElapsed >= Math.max(24.0, this.highlightMomentTimer)) {
          const done = this.advanceHighlightOrFinish(player, ball);
          if (done) {
            out.finished = true;
            out.whistle = 'complete';
            return out;
          }
          out.toast = { msg: this.consumeHighlightBgEvent() ?? `${this.getMatchMinute()}'`, tone: 'info', dur: 1.5 };
          return out;
        }
      }
    } else {
      // === ACCELERATED 90' MATCH CLOCK (50s per half + real stoppage time!) ===
      this.halfElapsedSec += dt;
      const inStoppage = this.halfElapsedSec >= this.halfDurationSec;
      const maxEndSec = this.halfDurationSec + this.addedMinutes * 2.6;
      const isBallDead = this.goalKick !== null || this.cornerKick !== null || this.throwIn !== null || this.foulRestart !== null;
      if (isBallDead && !inStoppage) {
        this.stoppageAccumSec += dt * 0.45;
      }
      this.addedMinutes = Math.min(4, Math.max(1, Math.round(this.stoppageAccumSec * 0.55)));
      this.timeRemainingSec = Math.max(0, (this.half === 1 ? this.halfDurationSec : 0) + Math.max(0, maxEndSec - this.halfElapsedSec));

      // Gradual realistic fatigue ceiling decay across the 90 minutes!
      const matchFrac = Math.min(1, this.getMatchMinute() / 90);
      player.maxStamina = Math.max(0.68, 1.0 - matchFrac * 0.28);

      // Real referee rule: never blow halftime/fulltime whistle during a shot, volley, or live attack in the final third!
      const shotInFlight =
        ball.lastKickWasShot ||
        (Math.abs(ball.pos.z) > 22 && Math.hypot(ball.vel.x, ball.vel.z) > 6.5 && ball.pos.z * ball.vel.z > 0);
      const liveAttackingChance =
        this.volleyActive ||
        (this.currentCarrier === 'user' && ball.pos.z < -14) ||
        (this.possessionTeam === 'home' && ball.pos.z < -18) ||
        (this.possessionTeam === 'away' && ball.pos.z > 18);
      const holdForLastPlay = (shotInFlight || liveAttackingChance) && this.halfElapsedSec < maxEndSec + 8.0;

      if (this.halfElapsedSec >= maxEndSec && !this.foulRestart && !this.cornerKick && !holdForLastPlay) {
        if (this.half === 1) {
          this.halftime = true;
          out.halftime = true;
          out.whistle = 'foul';
          out.possession = this.getPossessionLabel();
          out.threatDist = 99;
          return out;
        } else {
          this.finished = true;
          out.finished = true;
          out.whistle = 'complete';
          return out;
        }
      }
    }

    // === VOLLEY TIMING RING (physically synced to actual ball distance to the player!) ===
    if (this.volleyActive) {
      this.volleyElapsed += dt;
      // Track player's actual position slightly ahead of their face/boots so the cross arrives where YOU are!
      const fwdX = -Math.sin(player.yaw);
      const fwdZ = -Math.cos(player.yaw);
      if (this.volleyIsScripted) {
        const aimX = player.pos.x + fwdX * 0.45;
        const aimZ = player.pos.z + fwdZ * 0.45;
        this.volleyTargetX += (aimX - this.volleyTargetX) * Math.min(1, dt * 3.5);
        this.volleyTargetZ += (aimZ - this.volleyTargetZ) * Math.min(1, dt * 3.5);
        const remDist = Math.hypot(this.volleyTargetX - ball.pos.x, this.volleyTargetZ - ball.pos.z);
        // Gently magnet-guide incoming aerial cross to strike height & position inside the approach cone
        if (remDist > 0.35 && remDist < 8.5) {
          const pull = Math.min(1, dt * 4.5);
          const targetY = this.volleyStyle === 'header' ? 1.28 : 1.15;
          const timeLeft = Math.max(0.18, remDist / Math.max(6, Math.hypot(ball.vel.x, ball.vel.z)));
          const wantVx = (this.volleyTargetX - ball.pos.x) / timeLeft;
          const wantVz = (this.volleyTargetZ - ball.pos.z) / timeLeft;
          ball.vel.x += (wantVx - ball.vel.x) * pull;
          ball.vel.z += (wantVz - ball.vel.z) * pull;
          if (remDist < 3.6 && ball.pos.y < targetY + 0.6) {
            ball.vel.y += ((targetY - ball.pos.y) * 5.2 - ball.vel.y) * Math.min(1, dt * 3.2);
          }
        }
      } else {
        this.volleyTargetX = player.pos.x + fwdX * 0.45;
        this.volleyTargetZ = player.pos.z + fwdZ * 0.45;
      }

      const distToTarget = Math.hypot(this.volleyTargetX - ball.pos.x, this.volleyTargetZ - ball.pos.z);
      const timeFrac = this.volleyElapsed / Math.max(0.25, this.volleyDuration);
      const distFrac = 1 - Math.max(0, Math.min(1, distToTarget / Math.max(1, this.volleyStartDist)));
      this.volleyProgress = this.volleyIsScripted
        ? Math.max(0, Math.min(1.16, distFrac * 0.8 + timeFrac * 0.2))
        : Math.max(0, Math.min(1.16, distFrac * 0.7 + timeFrac * 0.3));
      // Only expire after ball actually passes or drops to ground!
      const passedAndGone = this.volleyProgress >= 1.15 || (this.volleyElapsed > 0.65 && ball.pos.y < 0.22);
      if (passedAndGone) {
        this.volleyActive = false;
        this.volleyIsScripted = false;
        if (this.playStyle === 'highlights') {
          this.highlightVolleyLocked = true;
        }
        this.volleyCooldown = 1.4;
      }
    } else if (
      this.playStyle !== 'highlights' &&
      !this.highlightVolleyLocked &&
      !ball.lastKickWasShot &&
      this.volleyCooldown <= 0 &&
      this.currentCarrier === null &&
      ball.pos.y >= 1.05 &&
      ball.pos.z < -24 &&
      Math.hypot(ball.vel.x, ball.vel.z) >= 7.5 &&
      Math.hypot(ball.pos.x - player.pos.x, ball.pos.z - player.pos.z) <= 11.5
    ) {
      // Only activate when the ball is ACTUALLY traveling toward the player!
      const toPx = player.pos.x - ball.pos.x;
      const toPz = player.pos.z - ball.pos.z;
      const distB = Math.hypot(toPx, toPz) || 1;
      const approachDot = (ball.vel.x * toPx + ball.vel.z * toPz) / distB;
      if (approachDot > 2.0) {
        this.volleyStyle = ball.pos.y > 1.8 ? 'header' : Math.random() < 0.3 ? 'scissor' : 'volley';
        this.volleyActive = true;
        this.volleyIsScripted = false;
        this.volleyElapsed = 0;
        this.volleyProgress = 0.05;
        this.volleyStartDist = distB;
        this.volleyTargetX = player.pos.x;
        this.volleyTargetZ = player.pos.z;
        this.volleyDuration = Math.max(0.6, Math.min(1.5, distB / approachDot));
        this.volleySweetStart = 0.56;
        this.volleySweetEnd = 1.02;
        out.volleyPrompted = true;
      }
    }

    // === CLUTCH FOCUS INTENSITY (only kicks in on FINAL approach so crosses never crawl!) ===
    const inOppBox = player.pos.z < -33 && Math.abs(player.pos.x) < 18;
    const isOneOnOne = this.currentCarrier === 'user' && inOppBox && this.lastThreatDist > 2.4;
    const isLateTight = this.getMatchMinute() >= 82 && Math.abs(this.homeScore - this.awayScore) <= 1 && player.pos.z < -20;
    const targetClutch =
      this.volleyActive && this.volleyProgress >= 0.54
        ? 0.85
        : isOneOnOne
          ? 0.68
          : isLateTight
            ? 0.45
            : 0;
    this.clutchIntensity += (targetClutch - this.clutchIntensity) * Math.min(1, dt * 6);
    if (this.clutchIntensity > 0.42) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = this.volleyActive ? 0.72 : 0.92;
      }
    }

    // Clamp human player inside full 105x68m pitch + apron
    player.pos.x = Math.max(-MATCH_PITCH.HALF_WIDTH - 2, Math.min(MATCH_PITCH.HALF_WIDTH + 2, player.pos.x));
    player.pos.z = Math.max(-MATCH_PITCH.HALF_LENGTH - 2, Math.min(MATCH_PITCH.HALF_LENGTH + 2, player.pos.z));

    this.prevBallPos.copy(ball.pos);

    if (ball.kickCooldown > 0) ball.kickCooldown = Math.max(0, ball.kickCooldown - dt);
    if (ball.dribbleSoundCooldown > 0) ball.dribbleSoundCooldown = Math.max(0, ball.dribbleSoundCooldown - dt);
    if (ball.dribbleTouchTimer > 0) ball.dribbleTouchTimer = Math.max(0, ball.dribbleTouchTimer - dt);

    // === 1A. ACTIVE CORNER KICK PROTECTION (crowded penalty box + curved aerial cross!) ===
    if (this.cornerKick) {
      const ck = this.cornerKick;
      ck.timer -= dt;
      ball.inControl = false;
      ball.pos.set(ck.spotX, BALL.RADIUS, ck.spotZ);
      ball.vel.set(0, 0, 0);
      ball.spin.set(0, 0, 0);
      this.currentCarrier = null;
      this.possessionTeam = ck.side;
      this.lastThreatDist = 99;

      const isNorth = ck.side === 'home';
      const boxZ = isNorth ? MATCH_PITCH.MIN_Z + 9.5 : MATCH_PITCH.MAX_Z - 9.5;
      ck.taker.pos.set(ck.spotX, 0, ck.spotZ + (isNorth ? 0.65 : -0.65));
      ck.taker.vel.set(0, 0, 0);
      ck.taker.group.position.copy(ck.taker.pos);
      ck.taker.group.rotation.y = Math.atan2(-ck.spotX, boxZ - ck.spotZ);

      if (ck.timer <= 0) {
        const targetX = isNorth ? Math.max(-5, Math.min(5, player.pos.x)) : (Math.random() - 0.5) * 6;
        const targetZ = isNorth ? Math.max(-47, Math.min(-39, player.pos.z - 0.5)) : boxZ + (Math.random() - 0.5) * 4.0;
        const flightSec = 1.9;
        this.launchExactArcBall(ball, ck.spotX, ck.spotZ, 0.32, targetX, targetZ, isNorth ? 1.55 : 1.75, flightSec);
        ck.taker.triggerKickAnim(0.92);
        ck.taker.setActionCooldown(0.8);
        this.lastTouchTeam = ck.side;
        this.setPieceProtectTimer = 0.25;
        this.cornerKick = null;
        this.lastOutCooldown = 0.9;
        if (isNorth) {
          this.volleyStyle = Math.random() < 0.35 ? 'scissor' : 'header';
          this.volleyActive = true;
          this.volleyIsScripted = true;
          this.volleyElapsed = 0;
          this.volleyProgress = 0;
          this.volleyDuration = flightSec;
          this.volleyStartDist = Math.hypot(targetX - ck.spotX, targetZ - ck.spotZ);
          this.volleyTargetX = targetX;
          this.volleyTargetZ = targetZ;
          this.volleySweetStart = 0.74;
          this.volleySweetEnd = 0.96;
          this.volleyCooldown = 0.1;
        }
        out.kickSound = { power: 0.78, isPass: false };
        out.toast = { msg: isNorth ? '코너킥!' : '상대 코너킥!', tone: isNorth ? 'good' : 'warn', dur: 1.0 };
      }
      out.possession = this.getPossessionLabel();
      out.threatDist = this.lastThreatDist;
      return out;
    }

    // === 1. ACTIVE GOAL KICK PROTECTION (no stealing before GK takes it!) ===
    if (this.goalKick) {
      const gk = this.goalKick;
      gk.timer -= dt;
      ball.inControl = false;
      ball.pos.set(gk.spotX, BALL.RADIUS, gk.spotZ);
      ball.vel.set(0, 0, 0);
      ball.spin.set(0, 0, 0);
      this.currentCarrier = null;
      this.possessionTeam = gk.side;
      this.lastThreatDist = 99;

      const isNorth = gk.side === 'away';
      const boxEdgeZ = isNorth
        ? MATCH_PITCH.MIN_Z + MATCH_PITCH.PENALTY_BOX_DEPTH + 1.2
        : MATCH_PITCH.MAX_Z - MATCH_PITCH.PENALTY_BOX_DEPTH - 1.2;
      const gkStandZ = isNorth ? gk.spotZ - 0.9 : gk.spotZ + 0.9;
      gk.gk.pos.set(gk.spotX, 0, gkStandZ);
      gk.gk.vel.set(0, 0, 0);
      gk.gk.group.position.copy(gk.gk.pos);
      gk.gk.group.rotation.y = isNorth ? 0 : Math.PI;

      // Keep human user strictly outside the penalty box during an opponent's goal kick!
      if (isNorth && player.pos.z < boxEdgeZ && Math.abs(player.pos.x) < MATCH_PITCH.PENALTY_BOX_WIDTH * 0.5 + 1) {
        player.pos.z = boxEdgeZ;
        player.vel.z = Math.max(0, player.vel.z);
      } else if (!isNorth && player.pos.z > boxEdgeZ && Math.abs(player.pos.x) < MATCH_PITCH.PENALTY_BOX_WIDTH * 0.5 + 1) {
        player.pos.z = boxEdgeZ;
        player.vel.z = Math.min(0, player.vel.z);
      }

      // Also push opposing AI players cleanly outside the penalty box
      const opps = isNorth ? this.homeAI : this.awayAI;
      for (const op of opps) {
        if (op.slot.role === 'GK') continue;
        if (Math.abs(op.pos.x) < MATCH_PITCH.PENALTY_BOX_WIDTH * 0.5 + 1) {
          if (isNorth && op.pos.z < boxEdgeZ) op.pos.z = boxEdgeZ;
          if (!isNorth && op.pos.z > boxEdgeZ) op.pos.z = boxEdgeZ;
          op.group.position.copy(op.pos);
        }
      }

      if (gk.timer <= 0) {
        const mates = (isNorth ? this.awayAI : this.homeAI).filter(
          (p) => p.slot.role === 'MF' || p.slot.role === 'DF'
        );
        const wideTarget =
          mates.sort((a, b) => Math.abs(b.pos.x) - Math.abs(a.pos.x))[Math.random() < 0.5 ? 0 : Math.min(1, mates.length - 1)] ?? null;
        const outward = isNorth ? 1 : -1;
        let dirX = (Math.random() - 0.5) * 0.55;
        let dirZ = outward;
        let power = 24.5;
        let lift = 7.8;
        if (wideTarget) {
          const dx = wideTarget.pos.x - gk.spotX;
          const dz = wideTarget.pos.z - gk.spotZ;
          const d = Math.hypot(dx, dz) || 1;
          dirX = dx / d;
          dirZ = dz / d;
          power = Math.max(19.5, Math.min(26.5, d * 0.85));
          lift = d > 22 ? 5.6 : 3.9;
        }
        ball.kick(dirX, dirZ, power, lift, ball.pos, false, elapsed, 0);
        gk.gk.setActionCooldown(0.65);
        this.lastTouchTeam = gk.side;
        this.setPieceProtectTimer = 0.45;
        this.goalKick = null;
        this.lastOutCooldown = 1.0;
        out.kickSound = { power: 0.72, isPass: false };
        out.toast = {
          msg: isNorth ? '상대 골킥!' : '우리 팀 골킥!',
          tone: 'info',
          dur: 1.0,
        };
      }
      out.possession = this.getPossessionLabel();
      out.threatDist = this.lastThreatDist;
      return out;
    }

    // === 1B. ACTIVE THROW-IN PROTECTION (overhead hold -> real two-handed throw-in!) ===
    if (this.throwIn) {
      const ti = this.throwIn;
      ti.timer -= dt;
      ball.inControl = false;
      ball.vel.set(0, 0, 0);
      ball.spin.set(0, 0, 0);
      this.currentCarrier = null;
      this.possessionTeam = ti.side;
      this.lastThreatDist = 99;

      const sideSign = Math.sign(ti.spotX) || 1;
      const inwardX = -sideSign;
      ti.taker.pos.set(ti.spotX, 0, ti.spotZ);
      ti.taker.vel.set(0, 0, 0);
      ti.taker.group.position.copy(ti.taker.pos);
      ti.taker.group.rotation.y = Math.atan2(inwardX, 0);
      // Hold ball visibly overhead before throwing!
      ball.pos.set(ti.spotX + inwardX * 0.25, 2.02, ti.spotZ);

      // Keep opposing players back (~4.5m) from the touchline thrower
      const opps = ti.side === 'home' ? this.awayAI : this.homeAI;
      for (const op of opps) {
        if (op.slot.role === 'GK') continue;
        const dx = op.pos.x - ti.spotX;
        const dz = op.pos.z - ti.spotZ;
        const d = Math.hypot(dx, dz);
        if (d < 4.5) {
          const push = 4.5 - d;
          const nx = d > 0.01 ? dx / d : inwardX;
          const nz = d > 0.01 ? dz / d : 0;
          op.pos.x += nx * push;
          op.pos.z += nz * push;
          op.group.position.copy(op.pos);
        }
      }
      if (ti.side === 'away') {
        const dx = player.pos.x - ti.spotX;
        const dz = player.pos.z - ti.spotZ;
        const d = Math.hypot(dx, dz);
        if (d < 4.2) {
          const push = 4.2 - d;
          const nx = d > 0.01 ? dx / d : inwardX;
          const nz = d > 0.01 ? dz / d : 0;
          player.pos.x += nx * push;
          player.pos.z += nz * push;
        }
      }

      if (ti.timer <= 0) {
        // Pick an open nearby teammate (prefer human user if close & on Home team!)
        const mates = (ti.side === 'home' ? this.homeAI : this.awayAI).filter(
          (p) => p !== ti.taker && p.slot.role !== 'GK'
        );
        let targetX = ti.spotX + inwardX * 10;
        let targetZ = ti.spotZ;
        const userDist = Math.hypot(player.pos.x - ti.spotX, player.pos.z - ti.spotZ);
        if (ti.side === 'home' && userDist >= 3.5 && userDist <= 18) {
          targetX = player.pos.x;
          targetZ = player.pos.z;
        } else if (mates.length > 0) {
          const nearestMate = mates.sort(
            (a, b) =>
              Math.hypot(a.pos.x - ti.spotX, a.pos.z - ti.spotZ) -
              Math.hypot(b.pos.x - ti.spotX, b.pos.z - ti.spotZ)
          )[0];
          targetX = nearestMate.pos.x;
          targetZ = nearestMate.pos.z;
        }

        const dx = targetX - ball.pos.x;
        const dz = targetZ - ball.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        const throwSpeed = Math.max(12.5, Math.min(16.8, d * 1.15));
        const throwLift = 3.2;
        ball.kick(dx / d, dz / d, throwSpeed, throwLift, ball.pos, false, elapsed, 0);
        ti.taker.setActionCooldown(0.65);
        this.lastTouchTeam = ti.side;
        this.lastPasser = ti.taker;
        this.setPieceProtectTimer = 0.28;
        this.throwIn = null;
        this.lastOutCooldown = 0.9;
        out.kickSound = { power: 0.25, isPass: true };
        out.toast = {
          msg: ti.side === 'home' ? '우리 팀 스로인!' : '상대 스로인!',
          tone: ti.side === 'home' ? 'good' : 'info',
          dur: 1.0,
        };
      }
      out.possession = this.getPossessionLabel();
      out.threatDist = this.lastThreatDist;
      return out;
    }

    // === 1C. ACTIVE FOUL RESTART (Free Kick / Penalty Kick) ===
    if (this.foulRestart) {
      const fr = this.foulRestart;
      fr.timer = Math.max(0, fr.timer - dt);
      ball.pos.set(fr.spotX, BALL.RADIUS, fr.spotZ);
      ball.vel.set(0, 0, 0);
      ball.spin.set(0, 0, 0);

      if (fr.taker === 'user') {
        // Keep the defensive free-kick wall locked shoulder-to-shoulder at 9.15m!
        if (fr.kind === 'free_kick' && this.freeKickWall.length === 0) {
          this.setupFreeKickWall(fr.spotX, fr.spotZ);
        }
        const wallSet = new Set(this.freeKickWall);
        for (let i = 0; i < this.freeKickWall.length; i++) {
          const def = this.freeKickWall[i];
          const slot = this.freeKickWallSlots[i];
          if (!slot) continue;
          def.pos.set(slot.x, 0, slot.z);
          def.vel.set(0, 0, 0);
          def.group.position.copy(def.pos);
          def.group.rotation.y = slot.rotY;
        }
        // Keep non-wall Away outfield defenders back so user can shoot free kick / PK cleanly!
        for (const opp of this.awayAI) {
          if (opp.slot.role === 'GK' || wallSet.has(opp)) continue;
          const d = Math.hypot(opp.pos.x - fr.spotX, opp.pos.z - fr.spotZ);
          if (d < 9.5) {
            const dx = opp.pos.x - fr.spotX;
            const dz = opp.pos.z - fr.spotZ;
            const dl = Math.hypot(dx, dz) || 1;
            opp.pos.x = fr.spotX + (dx / dl) * 9.5;
            opp.pos.z = fr.spotZ + (dz / dl) * 9.5;
            opp.group.position.copy(opp.pos);
          }
        }
        // Record the live free-kick setup frame so goal replays start right from the pre-kick stance & wall!
        this.recordReplayFrame(dt, player, ball);
        // Let the user aim & shoot immediately (notifyUserKick clears foulRestart)!
        ball.inControl = true;
        this.currentCarrier = 'user';
        this.possessionTeam = 'home';
        out.possession = 'user';
        out.threatDist = 99;
        return out;
      }

      // Away Free Kick / Penalty Kick countdown
      ball.inControl = false;
      this.currentCarrier = null;
      this.possessionTeam = 'away';
      const taker = fr.taker;
      taker.pos.set(fr.spotX, 0, fr.spotZ - 0.95);
      taker.group.position.copy(taker.pos);
      taker.group.rotation.y = 0;

      // Push Home players & user away from spot (guard zero-vector!)
      const minClear = fr.kind === 'penalty' ? 9.5 : 7.5;
      if (Math.hypot(player.pos.x - fr.spotX, player.pos.z - fr.spotZ) < minClear) {
        const dx = player.pos.x - fr.spotX;
        const dz = player.pos.z - fr.spotZ;
        const dl = Math.hypot(dx, dz);
        const nx = dl > 0.001 ? dx / dl : 0;
        const nz = dl > 0.001 ? dz / dl : -1;
        player.pos.x = fr.spotX + nx * minClear;
        player.pos.z = fr.spotZ + nz * minClear;
      }
      for (const mate of this.homeAI) {
        if (mate.slot.role === 'GK') continue;
        if (Math.hypot(mate.pos.x - fr.spotX, mate.pos.z - fr.spotZ) < minClear) {
          const dx = mate.pos.x - fr.spotX;
          const dz = mate.pos.z - fr.spotZ;
          const dl = Math.hypot(dx, dz);
          const nx = dl > 0.001 ? dx / dl : 1;
          const nz = dl > 0.001 ? dz / dl : -1;
          mate.pos.x = fr.spotX + nx * minClear;
          mate.pos.z = fr.spotZ + nz * minClear;
          mate.group.position.copy(mate.pos);
        }
      }

      if (fr.timer <= 0) {
        if (fr.kind === 'penalty') {
          const cornerX = Math.random() < 0.5 ? -2.2 : 2.2;
          const dx = cornerX - fr.spotX;
          const dz = MATCH_PITCH.MAX_Z - fr.spotZ;
          const d = Math.hypot(dx, dz) || 1;
          ball.kick(dx / d, dz / d, 27.5, 2.35, ball.pos, true, elapsed, 0);
          out.kickSound = { power: 0.85, isPass: false };
          out.toast = { msg: '상대 페널티킥!', tone: 'warn', dur: 1.2 };
        } else {
          // Away free kick pass to open teammate or shoot if close
          const distGoal = Math.hypot(fr.spotX, MATCH_PITCH.MAX_Z - fr.spotZ);
          if (distGoal < 24) {
            const dx = (Math.random() < 0.5 ? -2.4 : 2.4) - fr.spotX;
            const dz = MATCH_PITCH.MAX_Z - fr.spotZ;
            const d = Math.hypot(dx, dz) || 1;
            ball.kick(dx / d, dz / d, 25.0, 4.1, ball.pos, true, elapsed, 2.2);
            out.kickSound = { power: 0.72, isPass: false };
          } else {
            // Pick the clearest, open Away teammate (never pass straight to a Home player!)
            const mates = this.awayAI
              .filter((p) => p !== taker && p.slot.role !== 'GK')
              .sort((a, b) => {
                const blockedA = this.homeAI.some((h) => Math.hypot(h.pos.x - a.pos.x, h.pos.z - a.pos.z) < 4.5) ? 1 : 0;
                const blockedB = this.homeAI.some((h) => Math.hypot(h.pos.x - b.pos.x, h.pos.z - b.pos.z) < 4.5) ? 1 : 0;
                if (blockedA !== blockedB) return blockedA - blockedB;
                return Math.hypot(a.pos.x - fr.spotX, a.pos.z - fr.spotZ) - Math.hypot(b.pos.x - fr.spotX, b.pos.z - fr.spotZ);
              });
            const mate = mates[0] ?? null;
            const tx = mate ? mate.pos.x : 0;
            const tz = mate ? mate.pos.z : Math.max(-36, fr.spotZ - 12);
            const dx = tx - fr.spotX;
            const dz = tz - fr.spotZ;
            const d = Math.hypot(dx, dz) || 1;
            const lift = d > 18 ? 3.2 : 0.35;
            ball.kick(dx / d, dz / d, Math.min(28, 12 + d * 1.1), lift, ball.pos, false, elapsed, 0);
            out.kickSound = { power: 0.48, isPass: true };
          }
          out.toast = { msg: '상대 프리킥!', tone: 'info', dur: 1.0 };
        }
        taker.setActionCooldown(0.65);
        this.lastTouchTeam = 'away';
        this.possessionTeam = 'away';
        this.lastKickByUser = false;
        this.userAssistWindowTimer = 0;
        this.foulRestart = null;
        this.setPieceProtectTimer = 0.45;
      }
      out.possession = this.getPossessionLabel();
      out.threatDist = 99;
      return out;
    }

    // === 2. MANDATORY KICKOFF PASS (always opens play with a crisp ground pass by the kickoff team!) ===
    if (this.kickoffPending) {
      ball.inControl = false;
      ball.pos.set(0, BALL.RADIUS, 0);
      ball.vel.set(0, 0, 0);
      this.currentCarrier = null;
      this.possessionTeam = this.kickoffTeam;

      if (this.kickoffTeam === 'home') {
        for (const opp of this.awayAI) {
          if (opp.pos.z > -1.5) {
            opp.pos.z = -1.5;
            opp.group.position.copy(opp.pos);
          }
        }
        if (player.pos.z < 1.8) {
          player.pos.z = 1.8;
        }
      } else {
        for (const mate of this.homeAI) {
          if (mate.pos.z < 1.8) {
            mate.pos.z = 1.8;
            mate.group.position.copy(mate.pos);
          }
        }
        if (player.pos.z < 2.4) {
          player.pos.z = 2.4;
        }
      }

      if (this.kickoffFreezeTimer <= 0 && this.kickoffTaker) {
        const taker = this.kickoffTaker;
        if (this.kickoffTeam === 'home') {
          const mySlot = HOME_433.find((s) => s.id === this.userSlotId) ?? HOME_433[9];
          const passToUser = mySlot.role === 'FW' || mySlot.role === 'MF';
          const fallbackMate =
            this.homeAI.find((p) => p !== taker && p.slot.role === 'MF') ??
            this.homeAI.find((p) => p !== taker && p.slot.role !== 'GK') ??
            null;
          const tx = passToUser || !fallbackMate ? player.pos.x + player.vel.x * 0.15 : fallbackMate.pos.x;
          const tz = passToUser || !fallbackMate ? player.pos.z + player.vel.z * 0.15 : fallbackMate.pos.z;
          const dx = tx - ball.pos.x;
          const dz = tz - ball.pos.z;
          const d = Math.hypot(dx, dz) || 1;
          const speed = Math.min(30.0, Math.max(20.0, 9.5 + d * 1.3));
          ball.kick(dx / d, dz / d, speed, 0.2, ball.pos, false, elapsed, 0);
          out.toast = { msg: '우리 팀 킥오프!', tone: 'good', dur: 0.95 };
        } else {
          // Always pass strictly BACKWARD into the Away half to the closest Away MF/DF!
          const backMates = this.awayAI
            .filter((p) => p !== taker && p.slot.role !== 'GK' && p.pos.z < -2.0)
            .sort((a, b) => Math.hypot(a.pos.x, a.pos.z) - Math.hypot(b.pos.x, b.pos.z));
        const awayMate = backMates[0] ?? null;
        if (awayMate) {
          // Place a clean receiving teammate right behind the center spot inside the Away half
          awayMate.pos.set(1.8, 0, -6.8);
          awayMate.vel.set(0, 0, 0);
          awayMate.group.position.copy(awayMate.pos);
          awayMate.group.rotation.y = 0;
          awayMate.setActionCooldown(0);
          const dx = awayMate.pos.x - ball.pos.x;
          const dz = awayMate.pos.z - ball.pos.z;
          const d = Math.hypot(dx, dz) || 1;
          ball.kick(dx / d, dz / d, 11.5, 0.14, ball.pos, false, elapsed, 0);
          // Hand clean immediate control to the Away receiver so the kickoff NEVER deflects to Home!
          this.currentCarrier = awayMate;
        } else {
          ball.kick(0, -1, 13.0, 0.16, ball.pos, false, elapsed, 0);
        }
        this.lastTouchTeam = 'away';
        this.possessionTeam = 'away';
        this.setPieceProtectTimer = 0.6;
        out.toast = { msg: '상대 킥오프!', tone: 'info', dur: 1.05 };
        }
        taker.setActionCooldown(0.65);
        this.kickoffPending = false;
        this.kickoffTaker = null;
        this.setPieceProtectTimer = 0.28;
        this.lastKickByUser = false;
        out.kickSound = { power: 0.42, isPass: true };
      }
      out.possession = this.getPossessionLabel();
      out.threatDist = 99;
      return out;
    }

    const dxToBall = ball.pos.x - player.pos.x;
    const dzToBall = ball.pos.z - player.pos.z;
    const distXZ = Math.hypot(dxToBall, dzToBall);

    // Clear stale carrier if ball flew away, bounced high, or carrier just kicked/stunned
    if (this.currentCarrier && this.currentCarrier !== 'user') {
      const c = this.currentCarrier;
      const cd = Math.hypot(c.pos.x - ball.pos.x, c.pos.z - ball.pos.z);
      if (c.isStunned || c.hasActionCooldown || cd > 2.4 || ball.pos.y > 1.35 || ball.kickCooldown > 0.08) {
        this.currentCarrier = null;
      }
    } else if (this.currentCarrier === 'user') {
      if (distXZ > 2.65 || ball.pos.y > 1.35 || ball.kickCooldown > 0.08) {
        this.currentCarrier = null;
      }
    }

    // Track closest active Away defender threatening the ball
    let closestAwayThreat: MatchAIPlayer | null = null;
    let closestAwayThreatDist = 99;
    for (const opp of this.awayAI) {
      if (opp.slot.role === 'GK' || opp.isStunned) continue;
      const d = Math.hypot(opp.pos.x - ball.pos.x, opp.pos.z - ball.pos.z);
      if (d < closestAwayThreatDist) {
        closestAwayThreatDist = d;
        closestAwayThreat = opp;
      }
    }
    this.lastThreatDist = closestAwayThreatDist;

    // Responsive first-person rhythmic foot-touch dribble (NEVER flattens incoming scripted aerial crosses/corners!)
    const userCanMagnet =
      !this.volleyIsScripted &&
      this.userDispossessCooldown <= 0 &&
      (this.currentCarrier === 'user' || this.currentCarrier === null);
    ball.inControl =
      skillOverridingBall ||
      (userCanMagnet && distXZ <= BALL.CONTROL_RADIUS && ball.pos.y < 1.25);

    if (!skillOverridingBall && userCanMagnet && ball.kickCooldown <= 0 && ball.pos.y < 1.3) {
      const pSpeed = Math.hypot(player.vel.x, player.vel.z);
      const lookDirX = -Math.sin(player.yaw);
      const lookDirZ = -Math.cos(player.yaw);
      if (distXZ <= BALL.CONTROL_RADIUS) {
        if (pSpeed > 0.35) {
          const moveDirX = player.vel.x / pSpeed;
          const moveDirZ = player.vel.z / pSpeed;
          let tX = moveDirX;
          let tZ = moveDirZ;
          if (moveDirX * lookDirX + moveDirZ * lookDirZ > 0.15) {
            tX = moveDirX * 0.48 + lookDirX * 0.52;
            tZ = moveDirZ * 0.48 + lookDirZ * 0.52;
            const l = Math.hypot(tX, tZ) || 1;
            tX /= l;
            tZ /= l;
          }
          const rightX = -tZ;
          const rightZ = tX;
          const minLead = player.isSprinting ? 0.58 : 0.46;
          const perpErr = dxToBall * rightX + dzToBall * rightZ;
          const fwdErr = dxToBall * tX + dzToBall * tZ;
          const touchReach = player.isSprinting ? 1.32 : 1.08;
          const statCadenceBonus = Math.max(0, (dribbleStat - 60) * 0.002);

          // Crisp rhythmic foot push: accounts for friction so the ball ALWAYS stays ahead of your stride!
          if (ball.dribbleTouchTimer <= 0 && (distXZ <= touchReach || fwdErr <= minLead + 0.1)) {
            const side = ball.dribbleFootSide;
            ball.dribbleFootSide = (side === 1 ? -1 : 1) as 1 | -1;
            const extraPush = player.isSprinting ? 2.4 : 1.5;
            const tapSpeed = Math.max(2.6, pSpeed * 1.18 + extraPush);
            const weave = side * (player.isSprinting ? 0.04 : 0.06);
            const dirX = tX + rightX * weave;
            const dirZ = tZ + rightZ * weave;
            const dl = Math.hypot(dirX, dirZ) || 1;
            ball.vel.x = (dirX / dl) * tapSpeed;
            ball.vel.z = (dirZ / dl) * tapSpeed;
            if (ball.pos.y <= BALL.RADIUS + 0.22 && Math.abs(ball.vel.y) < 1.5) {
              ball.vel.y = player.isSprinting ? 0.12 : 0.04;
            }
            ball.spin.set((dirZ / dl) * 8.0, ball.spin.y * 0.5, -(dirX / dl) * 8.0);
            ball.dribbleTouchTimer = Math.max(0.22, (player.isSprinting ? 0.3 : 0.38) - statCadenceBonus);
            player.triggerDribbleTap(side, player.isSprinting);
            this.lastUserTouchTimer = 2.6;
            if (ball.dribbleSoundCooldown <= 0 && pSpeed > 1.1) {
              out.dribbleTouch = pSpeed + extraPush * 0.3;
              ball.dribbleSoundCooldown = 0.28;
            }
          } else {
            // Between touches: crisp lateral guidance so cuts never drop the ball behind you!
            const steerRate = 9.0 + Math.max(0, dribbleStat - 50) * 0.14;
            if (Math.abs(perpErr) > 0.14) {
              ball.vel.x += -rightX * perpErr * steerRate * dt;
              ball.vel.z += -rightZ * perpErr * steerRate * dt;
            }
            // Never let the player outrun the ball — match pace immediately when ball approaches front foot!
            if (fwdErr < minLead + 0.12) {
              const targetFwdVel = pSpeed + (minLead + 0.18 - fwdErr) * 9.5;
              const curFwdVel = ball.vel.x * tX + ball.vel.z * tZ;
              if (curFwdVel < targetFwdVel) {
                const boost = (targetFwdVel - curFwdVel) * Math.min(1, dt * 22);
                ball.vel.x += tX * boost;
                ball.vel.z += tZ * boost;
              }
            }
            if (ball.pos.y <= BALL.RADIUS + 0.22 && Math.abs(ball.vel.y) < 1.8) {
              ball.vel.y *= Math.max(0, 1 - dt * 10);
            }
            this.lastUserTouchTimer = 2.6;
          }

          // Hard front-pocket guard so sprinting at high speed NEVER leaves the ball behind your heels!
          const curFwd = (ball.pos.x - player.pos.x) * tX + (ball.pos.z - player.pos.z) * tZ;
          if (curFwd < minLead * 0.65) {
            const pushFwd = minLead * 0.65 - curFwd;
            ball.pos.x += tX * pushFwd;
            ball.pos.z += tZ * pushFwd;
          }
        } else {
          // Standing still / aiming: cushion & hold ball cleanly right in front of your boots!
          const targetX = player.pos.x + lookDirX * BALL.DRIBBLE_LEAD;
          const targetZ = player.pos.z + lookDirZ * BALL.DRIBBLE_LEAD;
          ball.vel.x += ((targetX - ball.pos.x) * 8.5 - ball.vel.x) * Math.min(1, dt * 10);
          ball.vel.z += ((targetZ - ball.pos.z) * 8.5 - ball.vel.z) * Math.min(1, dt * 10);
          ball.vel.y *= Math.max(0, 1 - dt * 8);
        }
        // Generous soft leash ahead so pushed balls roll out nicely without ever escaping control
        const leadMax = player.isSprinting ? BALL.DRIBBLE_LEAD_SPRINT + 0.68 : BALL.DRIBBLE_LEAD + 0.48;
        const ldx = ball.pos.x - player.pos.x;
        const ldz = ball.pos.z - player.pos.z;
        const ld = Math.hypot(ldx, ldz);
        if (ld > leadMax && ld > 0.01) {
          const pull = (ld - leadMax) * 18 * dt;
          ball.vel.x -= (ldx / ld) * pull;
          ball.vel.z -= (ldz / ld) * pull;
          if (ld > leadMax + 0.42) {
            ball.pos.x = player.pos.x + (ldx / ld) * (leadMax + 0.42);
            ball.pos.z = player.pos.z + (ldz / ld) * (leadMax + 0.42);
          }
        }
      } else if (distXZ < PLAYER.RADIUS + BALL.RADIUS + 0.08 && distXZ > 0.001) {
        const nx = dxToBall / distXZ;
        const nz = dzToBall / distXZ;
        ball.pos.x = player.pos.x + nx * (PLAYER.RADIUS + BALL.RADIUS + 0.08);
        ball.pos.z = player.pos.z + nz * (PLAYER.RADIUS + BALL.RADIUS + 0.08);
        ball.vel.x = player.vel.x * 0.82 + nx * 1.4;
        ball.vel.z = player.vel.z * 0.82 + nz * 1.4;
      }
    }

    // Ball integration (sub-stepped at high speeds for crisp post/net hits!)
    const estSpeed = ball.vel.length();
    const subSteps = !skillOverridingBall && estSpeed > 15 ? Math.min(4, Math.ceil((estSpeed * dt) / 0.16)) : 1;
    const subDt = dt / subSteps;
    for (let sIdx = 0; sIdx < subSteps; sIdx++) {
      if (!skillOverridingBall) {
        ball.vel.y -= BALL.GRAVITY * subDt;
        if (Math.abs(ball.spin.y) > 0.25) {
          const airBoost = ball.pos.y > BALL.RADIUS + 0.03 ? 1.0 : 0.28;
          const curveAccel = ball.spin.y * 0.028 * airBoost;
          ball.vel.x += ball.vel.z * curveAccel * subDt;
          ball.vel.z += -ball.vel.x * curveAccel * subDt;
          ball.spin.y *= Math.max(0, 1 - subDt * 0.58);
        }
        const airFactor = Math.max(0, 1 - BALL.AIR_DRAG * subDt);
        ball.vel.x *= airFactor;
        ball.vel.z *= airFactor;
        const spd = ball.vel.length();
        if (spd > BALL.MAX_SPEED) ball.vel.multiplyScalar(BALL.MAX_SPEED / spd);
        ball.pos.addScaledVector(ball.vel, subDt);
      }

      if (ball.pos.y <= BALL.RADIUS) {
        ball.pos.y = BALL.RADIUS;
        ball.vel.y = ball.vel.y < -BALL.MIN_BOUNCE_VEL ? -ball.vel.y * BALL.RESTITUTION : 0;
        const fr = Math.max(0, 1 - BALL.GROUND_FRICTION * subDt);
        ball.vel.x *= fr;
        ball.vel.z *= fr;
        ball.spin.y *= fr;
      }

      // Both goal frames & nets collision
      this.collideGoalFrame(ball, MATCH_PITCH.MIN_Z);
      this.collideGoalFrame(ball, MATCH_PITCH.MAX_Z);
      this.collideGoalNets(ball, MATCH_PITCH.MIN_Z, -1);
      this.collideGoalNets(ball, MATCH_PITCH.MAX_Z, 1);
    }

    // Physical ball-vs-player body block/deflection (NEVER block scripted highlight crosses/cutbacks/through balls mid-flight!)
    const flightSpeed = ball.vel.length();
    if (!skillOverridingBall && !this.volleyIsScripted && this.setPieceProtectTimer <= 0 && this.currentCarrier === null && (ball.lastKickWasShot || flightSpeed > 17.5)) {
      const hitRadius = 0.46 + BALL.RADIUS;
      const segDx = ball.pos.x - this.prevBallPos.x;
      const segDz = ball.pos.z - this.prevBallPos.z;
      const segLenSq = segDx * segDx + segDz * segDz;
      for (const ai of this.allAI) {
        if (ai.slot.role === 'GK') continue;
        if (ai === this.lastKickerAI && this.lastKickerGraceTimer > 0) continue;
        if (ball.pos.y > 1.92 + BALL.RADIUS) continue;
        // Closest point along swept ball segment to prevent fast shots tunneling through bodies!
        const t = segLenSq > 0.0001
          ? Math.max(0, Math.min(1, ((ai.pos.x - this.prevBallPos.x) * segDx + (ai.pos.z - this.prevBallPos.z) * segDz) / segLenSq))
          : 1;
        const cx = this.prevBallPos.x + segDx * t;
        const cz = this.prevBallPos.z + segDz * t;
        const dx = cx - ai.pos.x;
        const dz = cz - ai.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < hitRadius) {
          const nx = d > 0.001 ? dx / d : -ball.vel.x / Math.max(1, flightSpeed);
          const nz = d > 0.001 ? dz / d : -ball.vel.z / Math.max(1, flightSpeed);
          ball.pos.x = ai.pos.x + nx * (hitRadius + 0.04);
          ball.pos.z = ai.pos.z + nz * (hitRadius + 0.04);
          const vn = ball.vel.x * nx + ball.vel.z * nz;
          if (vn < 0) {
            const tx = -nz;
            const tz = nx;
            const vt = ball.vel.x * tx + ball.vel.z * tz;
            const bounceOut = Math.max(2.6, Math.abs(vn) * 0.46);
            ball.vel.x = nx * bounceOut + tx * vt * 0.48;
            ball.vel.z = nz * bounceOut + tz * vt * 0.48;
            ball.vel.y = Math.max(0.8, Math.min(3.8, Math.abs(ball.vel.y) * 0.45 + 0.9));
            ball.spin.y *= 0.25;
            ball.lastKickWasShot = false;
            ball.kickCooldown = 0.08;
            ai.setActionCooldown(0.2);
            this.lastTouchTeam = ai.slot.team;
            this.lastKickerAI = ai;
            this.lastKickerGraceTimer = 0.22;
            out.kickSound = { power: 0.48, isPass: false };
            if (this.lastKickByUser && !out.toast) {
              const nm = ai.slot.playerName ? `${ai.slot.playerName} ` : '';
              out.toast = {
                msg: ai.slot.team === 'home' ? `${nm}몸에 맞고 굴절!` : `${nm}슈팅 블록!`,
                tone: 'warn',
                dur: 1.15,
              };
            }
            break;
          }
        }
      }
      // Also check AI shot hitting the human user body
      if (ball.lastKickWasShot && this.userKickGraceTimer <= 0 && ball.pos.y <= 1.85 + BALL.RADIUS) {
        const dx = ball.pos.x - player.pos.x;
        const dz = ball.pos.z - player.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < hitRadius) {
          const nx = d > 0.001 ? dx / d : 0;
          const nz = d > 0.001 ? dz / d : -1;
          ball.pos.x = player.pos.x + nx * (hitRadius + 0.04);
          ball.pos.z = player.pos.z + nz * (hitRadius + 0.04);
          ball.vel.x = nx * Math.max(2.6, flightSpeed * 0.42);
          ball.vel.z = nz * Math.max(2.6, flightSpeed * 0.42);
          ball.vel.y = Math.max(0.8, ball.vel.y * 0.4 + 0.8);
          ball.lastKickWasShot = false;
          this.lastTouchTeam = 'home';
          this.userKickGraceTimer = 0.22;
          out.kickSound = { power: 0.45, isPass: false };
        }
      }
    }

    // Stadium outer perimeter boards clamp (soft cushioned stop — NEVER bounces shanked balls back to you!)
    const maxBallX = MATCH_PITCH.HALF_WIDTH + 4.8;
    const maxBallZ = MATCH_PITCH.HALF_LENGTH + 5.8;
    if (ball.pos.x < -maxBallX + BALL.RADIUS) {
      ball.pos.x = -maxBallX + BALL.RADIUS;
      ball.vel.x = Math.abs(ball.vel.x) * 0.1;
    } else if (ball.pos.x > maxBallX - BALL.RADIUS) {
      ball.pos.x = maxBallX - BALL.RADIUS;
      ball.vel.x = -Math.abs(ball.vel.x) * 0.1;
    }
    if (ball.pos.z < -maxBallZ + BALL.RADIUS) {
      ball.pos.z = -maxBallZ + BALL.RADIUS;
      ball.vel.z = Math.abs(ball.vel.z) * 0.1;
    } else if (ball.pos.z > maxBallZ - BALL.RADIUS) {
      ball.pos.z = maxBallZ - BALL.RADIUS;
      ball.vel.z = -Math.abs(ball.vel.z) * 0.1;
    }

    // === EXCLUSIVE POSSESSION & TACKLE RESOLUTION (zero ping-pong loops!) ===
    const postDistXZ = Math.hypot(ball.pos.x - player.pos.x, ball.pos.z - player.pos.z);

    let closestAI: MatchAIPlayer | null = null;
    let closestAIDist = 999;
    let closestAIReach = 1.55;
    for (const ai of this.allAI) {
      if (ai.slot.role === 'GK' || !ai.canTackle) continue;
      const dx = ball.pos.x - ai.pos.x;
      const dz = ball.pos.z - ai.pos.z;
      const d = Math.hypot(dx, dz);
      // Defenders with their back turned to the ball CANNOT magically intercept through passes!
      let reach = 1.55;
      if (this.currentCarrier === null && ai.slot.team !== this.lastTouchTeam && d > 0.05) {
        const faceX = Math.sin(ai.group.rotation.y);
        const faceZ = Math.cos(ai.group.rotation.y);
        const facingDot = (faceX * dx + faceZ * dz) / d;
        if (facingDot < 0.25) {
          reach = 0.58; // back turned: ball slips cleanly past unless it hits their heels!
        } else if (facingDot < 0.65) {
          reach = 0.95; // side-on: reduced intercept reach
        }
      }
      if (d <= reach && d < closestAIDist) {
        closestAIDist = d;
        closestAI = ai;
        closestAIReach = reach;
      }
    }

    // Do NOT hijack a highlight cross/corner mid-flight with auto-trap or AI interception!
    if (this.currentCarrier === null && !this.volleyIsScripted && ball.kickCooldown <= 0 && this.setPieceProtectTimer <= 0) {
      if (this.userDispossessCooldown <= 0 && postDistXZ < 2.6 && ball.pos.y < 2.55) {
        const isAerialTrap = ball.pos.y >= 1.25;
        const wasAwayBall =
          (this.lastTouchTeam === 'away' || this.possessionTeam === 'away') &&
          !this.lastKickByUser &&
          this.userKickGraceTimer <= 0;
        this.currentCarrier = 'user';
        this.possessionTeam = 'home';
        this.lastTouchTeam = 'home';
        this.userPossessGrace = 0.62;
        this.lastUserTouchTimer = 2.8;
        if (wasAwayBall) {
          this.userInterceptClearTimer = 1.6;
          this.adjustRating(0.14, isAerialTrap ? '공중 인터셉트' : '인터셉트');
          out.wonBall = true;
          out.toast = { msg: isAerialTrap ? '공중 커트!' : '인터셉트!', tone: 'good', dur: 0.95 };
        }
        const lookX = -Math.sin(player.yaw);
        const lookZ = -Math.cos(player.yaw);
        if (isAerialTrap) {
          ball.pos.x = player.pos.x + lookX * BALL.DRIBBLE_LEAD;
          ball.pos.z = player.pos.z + lookZ * BALL.DRIBBLE_LEAD;
          ball.pos.y = Math.min(ball.pos.y, 1.05);
          ball.vel.set(player.vel.x * 0.85, -1.6, player.vel.z * 0.85);
          ball.spin.set(0, 0, 0);
          if (!wasAwayBall) {
            out.toast = { msg: '가슴 트래핑!', tone: 'good', dur: 0.9 };
          }
        } else {
          // Instant first-touch cushion so fast incoming passes STICK right at your feet!
          ball.pos.x += (player.pos.x + lookX * BALL.DRIBBLE_LEAD - ball.pos.x) * 0.55;
          ball.pos.z += (player.pos.z + lookZ * BALL.DRIBBLE_LEAD - ball.pos.z) * 0.55;
          ball.vel.x = player.vel.x * 0.9 + ball.vel.x * 0.14;
          ball.vel.z = player.vel.z * 0.9 + ball.vel.z * 0.14;
          ball.vel.y = Math.min(ball.vel.y, 0.35);
          ball.spin.y *= 0.25;
        }
      } else if (closestAI && closestAIDist < closestAIReach && ball.pos.y < 1.15) {
        // Real OFFSIDE whistle if a flagged attacker touches the ball first!
        if (this.offsideTrap && this.offsideTrap.team === closestAI.slot.team && this.offsideTrap.flaggedPlayers.has(closestAI)) {
          const defSide: 'home' | 'away' = closestAI.slot.team === 'home' ? 'away' : 'home';
          const sx = Math.max(-MATCH_PITCH.HALF_WIDTH + 3, Math.min(MATCH_PITCH.HALF_WIDTH - 3, closestAI.pos.x));
          const sz = Math.max(-MATCH_PITCH.HALF_LENGTH + 6, Math.min(MATCH_PITCH.HALF_LENGTH - 6, closestAI.pos.z));
          const taker = (defSide === 'home' ? this.homeAI : this.awayAI).find((p) => p.slot.role === 'DF') ?? (defSide === 'home' ? this.homeAI[0] : this.awayAI[0]);
          this.offsideTrap = null;
          this.currentCarrier = null;
          this.possessionTeam = defSide;
          if (taker) {
            this.foulRestart = {
              kind: 'free_kick',
              side: defSide,
              timer: 1.0,
              spotX: sx,
              spotZ: sz,
              taker: defSide === 'home' ? 'user' : taker,
            };
          }
          ball.reset(sx, sz);
          out.whistle = 'foul';
          out.toast = { msg: '오프사이드', tone: 'warn', dur: 1.35 };
          out.possession = this.getPossessionLabel();
          out.threatDist = 99;
          return out;
        }
        this.offsideTrap = null;

        const interceptedUserPass = this.userPassPendingTimer > 0 && closestAI.slot.team === 'away';
        const completedUserPass = this.userPassPendingTimer > 0 && closestAI.slot.team === 'home';
        this.currentCarrier = closestAI;
        closestAI.triggerReceiveAnim(ball.pos.y >= 1.1);
        this.possessionTeam = closestAI.slot.team;
        this.lastTouchTeam = closestAI.slot.team;
        this.carrierLockTimer = 0.72;
        closestAI.onWonTackle(0.18);

        // Silent human heavy first touch on fast passes under tight pressure!
        const incomingSpd = Math.hypot(ball.vel.x, ball.vel.z);
        const defNear = (closestAI.slot.team === 'home' ? this.awayAI : this.homeAI).some(
          (o) => o.slot.role !== 'GK' && Math.hypot(o.pos.x - closestAI.pos.x, o.pos.z - closestAI.pos.z) < 2.8
        );
        if (incomingSpd > 14 && defNear) {
          const skillNorm = ((closestAI.slot.dribbling ?? 68) - 55) / 40;
          if (Math.random() < Math.max(0.06, 0.24 - skillNorm * 0.16)) {
            ball.vel.x = (Math.random() - 0.5) * 4.2;
            ball.vel.z = (closestAI.slot.team === 'home' ? -1 : 1) * (2.6 + Math.random() * 2.0);
            ball.vel.y = 0.65;
            this.currentCarrier = null;
          }
        }
        if (completedUserPass) {
          this.userPassPendingTimer = 0;
          this.userAssistWindowTimer = 6.5;
          this.userPassesCompleted += 1;
          if (closestAI.pos.z < -22 && !this.userKeyPassAwarded) {
            this.userKeyPassAwarded = true;
            this.adjustRating(0.16, '찬스 창출 (키패스)');
          } else {
            this.adjustRating(0.03, '패스 성공');
          }
        } else if (interceptedUserPass) {
          this.lastUserTouchTimer = 0;
          this.userPassPendingTimer = 0;
          this.userAssistWindowTimer = 0;
          this.userTurnovers += 1;
          if (ball.pos.z < -16) {
            this.adjustRating(-0.06, '패스 차단 (전진)');
          } else {
            this.adjustRating(-0.1, '턴오버 (패스 차단)');
          }
          out.dispossessed = 'intercept';
        }
      }
    } else if (this.currentCarrier === 'user') {
      // B. Zone-aware tackling reach: calm in your own safe half, urgent & unforgiving inside Away's box!
      const dribbleShield = Math.max(0, (dribbleStat - 60) * 0.0085);
      const fatigueBonusReach = player.exhausted ? 0.20 : player.stamina < 0.28 ? 0.10 : 0;
      const awayPressBonus = Math.max(0, (this.awayClub.ovr - 64) * 0.007);
      const zoneReachBonus =
        ball.pos.z < -32 && Math.abs(ball.pos.x) < 21.5
          ? 0.15 // penalty box alert (fair reach)
          : ball.pos.z < -16
            ? 0.06 // attacking final third
            : ball.pos.z > 12
              ? -0.22 // safe build-up half
              : 0;
      const shieldBonus = player.isShielding ? -0.46 : 0;
      const tackleReach = Math.max(
        0.35,
        Math.min(1.04, 0.72 + zoneReachBonus - dribbleShield + fatigueBonusReach + awayPressBonus + shieldBonus - (player.isSprinting ? 0.04 : 0))
      );
      // Physical shoulder bump while shielding against pressing/chasing defender!
      if (player.isShielding && this.shieldBumpCooldown <= 0 && closestAwayThreat && closestAwayThreatDist < 2.05) {
        const bx = closestAwayThreat.pos.x - player.pos.x;
        const bz = closestAwayThreat.pos.z - player.pos.z;
        const bl = Math.hypot(bx, bz) || 1;
        closestAwayThreat.pos.x += (bx / bl) * 1.3;
        closestAwayThreat.pos.z += (bz / bl) * 1.3;
        closestAwayThreat.stun(0.8);
        this.shieldBumpCooldown = 0.6;
        out.bodyBump = true;
      }
      if (
        !skillOverridingBall &&
        this.userPossessGrace <= 0 &&
        ball.kickCooldown <= 0 &&
        ball.pos.y < 1.05 &&
        closestAwayThreat &&
        closestAwayThreat.canTackle &&
        closestAwayThreatDist < tackleReach
      ) {
        // Referee strictness subtly scales foul frequency!
        if (Math.random() < 0.12 * this.refStrictness) {
          out.whistle = 'foul';
          out.toast = this.triggerAwayFoul(player.pos.x, player.pos.z, ball, player);
        } else {
          // Opponent cleanly wins the ball from user!
          this.currentCarrier = closestAwayThreat;
          this.possessionTeam = 'away';
          this.carrierLockTimer = 0.95;
          this.userDispossessCooldown = 0.95;
          this.lastUserTouchTimer = 0;
          this.userAssistWindowTimer = 0;
          const inOppBox = ball.pos.z < -32 && Math.abs(ball.pos.x) < 21.5;
          const inFinalThird = ball.pos.z < -16;
          if (inOppBox) {
            this.adjustRating(-0.03, '박스 내 경합');
          } else if (inFinalThird) {
            this.userTurnovers += 1;
            this.adjustRating(-0.06, '볼 경합 패배');
          } else {
            this.userTurnovers += 1;
            this.adjustRating(-0.1, '턴오버 (볼 빼앗김)');
          }
          closestAwayThreat.onWonTackle(0.28);

          const awayDirX = closestAwayThreat.pos.x - player.pos.x;
          const awayDirZ = Math.max(0.4, closestAwayThreat.pos.z - player.pos.z);
          const al = Math.hypot(awayDirX, awayDirZ) || 1;
          ball.pos.x = closestAwayThreat.pos.x + (awayDirX / al) * 0.75;
          ball.pos.z = closestAwayThreat.pos.z + 0.85;
          ball.vel.set((awayDirX / al) * 3.8, 0.35, 5.2);
          ball.kickCooldown = 0.14;
          out.dispossessed = 'tackle';
        }
      } else {
        this.lastUserTouchTimer = 2.6;
      }
    } else if (this.currentCarrier !== null) {
      const carrier = this.currentCarrier;
      // C. Human user takes over smoothly from a Home teammate OR tackles an Away carrier (respecting lock timer!)
      const canStealAway =
        carrier.slot.team === 'away' && this.carrierLockTimer <= 0 && postDistXZ < 1.28;
      const canTakeTeammate =
        carrier.slot.team === 'home' && postDistXZ < 1.35;
      if (
        this.userDispossessCooldown <= 0 &&
        ball.kickCooldown <= 0 &&
        ball.pos.y < 1.2 &&
        (canTakeTeammate || canStealAway)
      ) {
        const stoleFromAway = carrier.slot.team === 'away';
        carrier.onDispossessed(player.pos.x, player.pos.z, stoleFromAway ? 1.25 : 0.7);
        this.currentCarrier = 'user';
        this.possessionTeam = 'home';
        this.userPossessGrace = 0.62;
        this.lastUserTouchTimer = 2.8;
        if (stoleFromAway) {
          this.userInterceptClearTimer = 1.6;
          this.adjustRating(0.12, '볼 탈취');
          out.wonBall = true;
        }
      } else if (this.carrierLockTimer <= 0 && ball.kickCooldown <= 0 && ball.pos.y < 1.15) {
        // D. AI vs AI clean tackle: reachable past the 1.08m body separation while cooldowns prevent any loop-steal!
        const oppTeam = carrier.slot.team === 'home' ? this.awayAI : this.homeAI;
        const isHomeStealing = carrier.slot.team === 'away';
        let tackler: MatchAIPlayer | null = null;
        let tacklerDist = isHomeStealing ? 1.18 : 1.26;
        for (const opp of oppTeam) {
          if (opp.slot.role === 'GK' || !opp.canTackle) continue;
          const d = Math.hypot(opp.pos.x - ball.pos.x, opp.pos.z - ball.pos.z);
          if (d < tacklerDist) {
            tacklerDist = d;
            tackler = opp;
          }
        }
        if (tackler) {
          const attackDir = tackler.slot.team === 'home' ? -1 : 1;
          carrier.onDispossessed(tackler.pos.x, tackler.pos.z, 1.35);
          tackler.onWonTackle(0.32);
          this.currentCarrier = tackler;
          this.possessionTeam = tackler.slot.team;
          this.carrierLockTimer = 0.95;
          // Nudge ball cleanly ahead of tackler so possession resolves decisively!
          ball.pos.x = tackler.pos.x;
          ball.pos.z = tackler.pos.z + attackDir * 0.85;
          ball.vel.set(tackler.vel.x * 0.35, 0.2, attackDir * 4.2);
          ball.kickCooldown = 0.14;
          if (isHomeStealing) {
            out.wonBall = true;
            const who = tackler.slot.playerName ? `${tackler.slot.playerName} ` : '우리 팀 ';
            out.toast = { msg: `${who}볼 탈취!`, tone: 'good', dur: 1.2 };
          }
        }
      }
    }

    const userHasBall = this.currentCarrier === 'user';
    const ballCarrier = this.currentCarrier;
    const possession = this.currentCarrier
      ? this.currentCarrier === 'user'
        ? 'home'
        : this.currentCarrier.slot.team
      : null;

    // Update 21 AI players with structured Press / Cover / Shape roles (preferring players off tackle cooldown!)
    if (this.kickoffFreezeTimer <= 0) {
      // On fast loose balls (e.g. through passes!), pick the runner closest to the BALL'S LANDING PATH!
      const ballSpd = Math.hypot(ball.vel.x, ball.vel.z);
      const leadSec = possession === null && ballSpd > 3.5 ? Math.min(0.68, ballSpd * 0.032) : 0;
      const targetBallX = ball.pos.x + ball.vel.x * leadSec;
      const targetBallZ = ball.pos.z + ball.vel.z * leadSec;
      const sortByBall = (arr: MatchAIPlayer[]) =>
        arr
          .filter((p) => p.slot.role !== 'GK' && !p.isStunned)
          .sort(
            (a, b) =>
              Math.hypot(a.pos.x - targetBallX, a.pos.z - targetBallZ) -
              Math.hypot(b.pos.x - targetBallX, b.pos.z - targetBallZ)
          );
      const homeSorted = sortByBall(this.homeAI);
      const awaySorted = sortByBall(this.awayAI);
      const homeReady = homeSorted.filter((p) => p.canTackle);
      const awayReady = awaySorted.filter((p) => p.canTackle);

      // Strict positional & lane eligibility: NO opposite fullbacks, NO strikers dropping into defense, NO line-breaking sprints!
      const pickBestPresser = (
        candidates: MatchAIPlayer[],
        defTeam: 'home' | 'away'
      ): MatchAIPlayer | null => {
        const dangerZ = defTeam === 'away' ? -targetBallZ : targetBallZ;
        const inDefBox = dangerZ >= 32 && Math.abs(targetBallX) < 21.5;
        const isLoose = possession === null;

        const eligible = candidates.filter((p) => {
          const d = Math.hypot(p.pos.x - targetBallX, p.pos.z - targetBallZ);
          if (isLoose) return d < 24;

          const isFB = p.slot.role === 'DF' && Math.abs(p.slot.x) > 16;
          const isCB = p.slot.role === 'DF' && Math.abs(p.slot.x) <= 16;
          const isFW = p.slot.role === 'FW';

          // Never drag the OPPOSITE fullback across the pitch to the ball wing!
          if (isFB && Math.abs(targetBallX) > 6 && Math.sign(p.slot.x) !== Math.sign(targetBallX)) {
            return false;
          }
          // Never drag a striker back into midfield/defense to cling to the ball carrier!
          if (isFW && dangerZ > 6 && d > 6.5) {
            return false;
          }
          // Never pull a CB out to the deep sideline unless the ball is inside the box!
          if (isCB && Math.abs(targetBallX) > 19 && !inDefBox && d > 8.0) {
            return false;
          }
          // Enforce horizontal zone leash & total reach
          const maxHoriz = isCB ? 14 : 18;
          if (Math.abs(p.slot.x - targetBallX) > maxHoriz && d > 7.5) {
            return false;
          }
          return d < (inDefBox ? 16 : 15);
        });
        return eligible[0] ?? null;
      };

      const pickBestCover = (
        candidates: MatchAIPlayer[],
        presser: MatchAIPlayer | null,
        defTeam: 'home' | 'away'
      ): MatchAIPlayer | null => {
        const dangerZ = defTeam === 'away' ? -targetBallZ : targetBallZ;
        // Only deploy a secondary cover defender in dangerous areas (final third / box), never dogpile in midfield!
        if (dangerZ < 12) return null;
        const inDefBox = dangerZ >= 32 && Math.abs(targetBallX) < 21.5;

        const eligible = candidates.filter((p) => {
          if (p === presser || p.slot.role === 'FW') return false;
          const isFB = p.slot.role === 'DF' && Math.abs(p.slot.x) > 16;
          if (isFB && Math.abs(targetBallX) > 6 && Math.sign(p.slot.x) !== Math.sign(targetBallX)) {
            return false;
          }
          const d = Math.hypot(p.pos.x - targetBallX, p.pos.z - targetBallZ);
          return d < (inDefBox ? 14 : 13) && Math.abs(p.slot.x - targetBallX) < 16;
        });
        return (
          eligible.find((p) => p.slot.role === 'MF') ??
          eligible.find((p) => p.slot.role === 'DF' && Math.abs(p.slot.x) <= 16) ??
          eligible[0] ??
          null
        );
      };

      const homePool = homeReady.length > 0 ? homeReady : homeSorted;
      const awayPool = awayReady.length > 0 ? awayReady : awaySorted;
      const homePresser = possession === 'home' ? null : pickBestPresser(homePool, 'home');
      const homeCover = possession === 'home' ? null : pickBestCover(homePool, homePresser, 'home');
      const awayPresser = possession === 'away' ? null : pickBestPresser(awayPool, 'away');
      const awayCover = possession === 'away' ? null : pickBestCover(awayPool, awayPresser, 'away');

      // Defense is 100% BALL-driven: press & cover ONLY track the actual ball/carrier within their zone!
      const homeMarkTarget =
        awaySorted[0] && awaySorted[0].pos.z > 0
          ? { x: awaySorted[0].pos.x, z: awaySorted[0].pos.z }
          : null;
      const awayMarkTarget = { x: ball.pos.x, z: ball.pos.z };

      for (const ai of this.allAI) {
        let role: 'press' | 'cover' | 'shape' = 'shape';
        let markTarget: { x: number; z: number } | null = null;

        if (ai.slot.team === 'home') {
          if (ai === homePresser && !userHasBall) role = 'press';
          else if (ai === homeCover && possession !== 'home') {
            role = 'cover';
            markTarget = homeMarkTarget;
          }
        } else {
          if (ai === awayPresser && possession !== 'away') role = 'press';
          else if (ai === awayCover && possession !== 'away') {
            role = 'cover';
            markTarget = awayMarkTarget;
          }
        }

        const isHome = ai.slot.team === 'home';
        const ev = ai.update(dt, elapsed, ball, {
          possession,
          ballCarrier,
          userPos: player.pos,
          userVel: player.vel,
          userHasBall,
          homePlayers: this.homeAI,
          awayPlayers: this.awayAI,
          allPlayers: this.allAI,
          role,
          markTarget,
          userCalledPass: this.callPassTimer > 0,
          lastPasser: this.lastPasser,
          elapsedTotal: elapsed,
          teamTactics: isHome ? this.homeTactics : this.awayTactics,
          scoreDiff: isHome ? this.homeScore - this.awayScore : this.awayScore - this.homeScore,
          matchMinute: this.getMatchMinute(),
        });

        if (ev) {
          this.lastTouchTeam = ev.team;
          if (ev.kind === 'pass') {
            this.snapshotOffside(ev.team, ai, ball.pos.z);
          }
          if (ev.kind === 'pass' || ev.kind === 'shot' || ev.kind === 'clear') {
            this.lastKickerAI = ai;
            this.lastKickerGraceTimer = 0.28;
          }
          if (ev.kind === 'pass') {
            this.lastKickByUser = false;
            this.lastPasser = ai;
            if (this.currentCarrier === ai) this.currentCarrier = null;
            if (ev.team === 'home') {
              const passer = ai.slot.playerName ? `${ai.slot.playerName} ` : '동료 ';
              if (this.callPassTimer > 0) {
                this.callPassTimer = 0;
                out.toast = { msg: `${passer}${ev.isThrough ? '킬러 스루패스!' : '패스 연결!'}`, tone: 'good', dur: 1.2 };
              } else if (ev.isThrough && ev.toUser) {
                out.toast = { msg: `${passer}스루패스!`, tone: 'good', dur: 1.05 };
              }
            }
            out.kickSound = { power: 0.36, isPass: true };
          } else if (ev.kind === 'shot') {
            this.lastKickByUser = false;
            if (ev.team === 'home' && this.userAssistWindowTimer > 0 && !this.userKeyPassAwarded) {
              this.userKeyPassAwarded = true;
              this.adjustRating(0.14, '찬스 창출 (슈팅 연결)');
            }
            if (this.currentCarrier === ai) this.currentCarrier = null;
            out.kickSound = { power: 0.78, isPass: false };
          } else if (ev.kind === 'save') {
            this.lastKickByUser = false;
            this.currentCarrier = null;
            if (this.playStyle === 'highlights' && !this.highlightPendingAdvance) {
              this.highlightPendingAdvance = true;
              this.highlightAdvanceDelay = 1.35;
            }
            if (ev.team === 'away' && this.userShotPendingTimer > 0) {
              this.userShotPendingTimer = 0;
              this.adjustRating(0.12, '유효 슈팅');
            }
            out.kickSound = { power: 0.7, isPass: false };
            const gkName = ai.slot.playerName ? `${ai.slot.playerName} ` : '';
            out.toast = {
              msg:
                ev.team === 'home'
                  ? `${gkName}슈퍼 세이브!`
                  : `${gkName}선방!`,
              tone: ev.team === 'home' ? 'good' : 'warn',
              dur: 1.35,
            };
          }
        }
      }

      // Hard physical body separation so NO two players ever overlap!
      this.resolvePlayerCollisions(player);
    }

    out.possession = this.getPossessionLabel();
    out.threatDist = this.lastThreatDist;

    // Record rolling replay frame during live open play!
    this.recordReplayFrame(dt, player, ball);

    // Strict dual-goal detection (NEVER triggers outside posts!)
    const scored = this.checkGoals(ball);
    if (scored) {
      const speedKmh = Math.min(132, Math.max(18, Math.round((ball.lastKickSpeed || ball.vel.length()) * 3.6)));
      const goalZ = scored === 'home' ? MATCH_PITCH.MIN_Z : MATCH_PITCH.MAX_Z;
      const distanceM = Math.max(
        1,
        Math.round(Math.hypot(goalZ - ball.lastKickOrigin.z, ball.pos.x - ball.lastKickOrigin.x) * 10) / 10
      );

      if (scored === 'home') {
        this.homeScore += 1;
        if (this.lastKickByUser) {
          this.userGoals += 1;
          this.adjustRating(0.68, '골 득점!');
        } else if (this.userAssistWindowTimer > 0) {
          this.userAssists += 1;
          this.userAssistWindowTimer = 0;
          this.adjustRating(0.48, '어시스트!');
        }
        this.stadium.flashGoalNet('north');
        this.onNetHit?.(Math.max(12, ball.vel.length()));
      } else {
        this.awayScore += 1;
        this.adjustRating(-0.1, '팀 실점');
        this.stadium.flashGoalNet('south');
        this.onNetHit?.(Math.max(12, ball.vel.length()));
      }

      // Freeze replay clip immediately on the goal crossing frame!
      // Guarantee a full, unmistakable kick/volley/scissor/header swing plays in slow-mo on user goals!
      this.replayClip = [...this.replayRing];
      if (scored === 'home' && this.lastKickByUser && this.replayClip.length >= 6) {
        const isKickAct = (a: ReplayFrame['userAction']) =>
          a === 'kick' || a === 'volley' || a === 'scissor' || a === 'header';
        let firstKickIdx = -1;
        for (let i = 0; i < this.replayClip.length; i++) {
          if (isKickAct(this.replayClip[i].userAction)) {
            firstKickIdx = i;
            break;
          }
        }
        // Pick the kick action to show (existing recorded kick or fallback 'kick')
        const kickAct: ReplayFrame['userAction'] =
          firstKickIdx >= 0 ? this.replayClip[firstKickIdx].userAction : 'kick';
        const span = Math.min(18, Math.max(12, Math.floor(this.replayClip.length * 0.34)));
        // Align foot-impact (p ≈ 0.44) RIGHT onto firstKickIdx so leg winds back BEFORE the ball launches!
        const impactOffset = Math.round(span * 0.44);
        const startIdx =
          firstKickIdx >= 0
            ? Math.max(0, firstKickIdx - impactOffset)
            : Math.max(0, this.replayClip.length - span - 4);
        const endIdx = Math.min(this.replayClip.length - 1, startIdx + span);
        const total = Math.max(1, endIdx - startIdx);
        for (let i = startIdx; i <= endIdx; i++) {
          const prog = (i - startIdx) / total;
          // Only overwrite idle/dribble/short frames so we never clobber a recorded skill move
          if (
            this.replayClip[i].userAction === 'none' ||
            this.replayClip[i].userAction === 'dribble_tap' ||
            isKickAct(this.replayClip[i].userAction)
          ) {
            this.replayClip[i].userAction = kickAct;
            this.replayClip[i].userActionProgress = prog;
          }
        }
        // For free-kick goals, start the replay cleanly right at the pre-kick ready stance (facing ball & wall)!
        if (this.userLastKickWasFreeKick && startIdx > 12) {
          this.replayClip = this.replayClip.slice(Math.max(0, startIdx - 12));
        }
      }
      this.lastGoalByHome = scored === 'home';
      this.lastGoalByUser = scored === 'home' && this.lastKickByUser;
      this.lastGoalWasFreeKick = scored === 'home' && this.lastKickByUser && this.userLastKickWasFreeKick;
      this.lastGoalSpeedKmh = speedKmh;
      this.lastGoalDistM = distanceM;
      this.pendingKickoffTeam = scored === 'home' ? 'away' : 'home';
      this.celebrationMove = scored === 'home' ? 'fist' : null;
      this.celebMoveTimer = 0;
      this.celebElapsed = 0;
      // If a teammate scored (not the user), THAT teammate celebrates instead of you!
      this.celebScorerAI =
        scored === 'home' && !this.lastKickByUser ? (this.lastKickerAI ?? null) : null;
      // Sprint diagonally away from goal toward the nearest open sideline / crowd stand!
      const refX = this.celebScorerAI ? this.celebScorerAI.pos.x : player.pos.x;
      const toRightSide = refX >= 0 ? 1 : -1;
      this.celebRunYaw = toRightSide > 0 ? -Math.PI * 0.72 : Math.PI * 0.72;

      if (scored === 'home') {
        this.postGoalStage = 'celebration';
        this.postGoalTimer = 5.4;
      } else {
        this.enterReplayStage();
      }

      out.goal = {
        scoredBy: scored,
        scoredByUser: scored === 'home' && this.lastKickByUser,
        speedKmh,
        distanceM,
      };
      out.whistle = 'goal';
      return out;
    }

    // Out-of-bounds quick restart (touchlines & goal lines outside the posts!)
    if (this.lastOutCooldown <= 0) {
      const outX = Math.abs(ball.pos.x) > MATCH_PITCH.HALF_WIDTH + 0.6;
      const outZ = Math.abs(ball.pos.z) > MATCH_PITCH.HALF_LENGTH + 0.8;
      if (outX || outZ) {
        this.lastOutCooldown = 1.0;
        this.currentCarrier = null;
        this.possessionTeam = null;
        // In Highlight Mode, going out of bounds cleanly queues the next moment after a brief beat!
        if (this.playStyle === 'highlights') {
          if (!this.highlightPendingAdvance) {
            this.highlightPendingAdvance = true;
            this.highlightAdvanceDelay = 1.05;
          }
          this.prevBallPos.copy(ball.pos);
          return out;
        }
        if (outX) {
          // Real protected throw-in awarded to the team that did NOT touch the ball last!
          const side: 'home' | 'away' = this.lastTouchTeam === 'home' ? 'away' : 'home';
          const sideSign = Math.sign(ball.pos.x) || 1;
          const spotX = sideSign * (MATCH_PITCH.HALF_WIDTH - 0.15);
          const spotZ = Math.max(-MATCH_PITCH.HALF_LENGTH + 3.0, Math.min(MATCH_PITCH.HALF_LENGTH - 3.0, ball.pos.z));
          const pool = (side === 'home' ? this.homeAI : this.awayAI).filter((p) => p.slot.role !== 'GK');
          const taker = pool.sort(
            (a, b) =>
              Math.hypot(a.pos.x - spotX, a.pos.z - spotZ) -
              Math.hypot(b.pos.x - spotX, b.pos.z - spotZ)
          )[0];
          if (taker) {
            this.throwIn = { side, timer: 0.95, spotX, spotZ, taker };
            this.possessionTeam = side;
            ball.pos.set(spotX - sideSign * 0.25, 2.02, spotZ);
            ball.vel.set(0, 0, 0);
            out.toast = {
              msg: side === 'home' ? '라인 아웃! 우리 팀 스로인 준비' : '라인 아웃! 상대 스로인 준비',
              tone: 'info',
              dur: 1.05,
            };
          } else {
            ball.pos.x = sideSign * (MATCH_PITCH.HALF_WIDTH - 2.2);
            ball.vel.set(0, 0, 0);
          }
        } else {
          // Goal-line out: award CORNER KICK if defending team touched it last, else GOAL KICK!
          const isNorth = ball.pos.z < 0;
          const defendingTeam: 'home' | 'away' = isNorth ? 'away' : 'home';
          const attackingTeam: 'home' | 'away' = isNorth ? 'home' : 'away';
          const isCorner = this.lastTouchTeam === defendingTeam;

          if (isCorner) {
            const cornerXSign: 1 | -1 = ball.pos.x >= 0 ? 1 : -1;
            const spotX = cornerXSign * (MATCH_PITCH.HALF_WIDTH - 0.5);
            const spotZ = isNorth ? MATCH_PITCH.MIN_Z + 0.5 : MATCH_PITCH.MAX_Z - 0.5;
            const pool = (attackingTeam === 'home' ? this.homeAI : this.awayAI).filter((p) => p.slot.role !== 'GK');
            const taker =
              pool.find((p) => p.slot.role === 'MF') ??
              pool[0];
            if (taker) {
              this.cornerKick = { side: attackingTeam, cornerXSign, timer: 1.15, spotX, spotZ, taker };
              this.possessionTeam = attackingTeam;
              ball.reset(spotX, spotZ);
              out.toast = {
                msg: attackingTeam === 'home' ? '코너킥 획득!' : '상대 코너킥',
                tone: attackingTeam === 'home' ? 'good' : 'warn',
                dur: 1.1,
              };
            }
          } else {
            const side: 'home' | 'away' = defendingTeam;
            const gkList = isNorth ? this.awayAI : this.homeAI;
            const gk = gkList.find((p) => p.slot.role === 'GK') ?? gkList[0];
            const spotZ = isNorth ? MATCH_PITCH.MIN_Z + 5.5 : MATCH_PITCH.MAX_Z - 5.5;
            ball.reset(0, spotZ);
            if (gk) {
              this.goalKick = { side, timer: 1.05, spotX: 0, spotZ, gk };
              this.possessionTeam = side;
            }
            out.toast = {
              msg: isNorth ? '상대 골킥' : '우리 팀 골킥',
              tone: 'info',
              dur: 1.0,
            };
          }
        }
        this.prevBallPos.copy(ball.pos);
      }
    }

    return out;
  }

  /** Hard circle collision solver so AI-AI and AI-User bodies NEVER overlap inside each other! */
  private resolvePlayerCollisions(player: PlayerController): void {
    const minDistAI = 1.24;
    const n = this.allAI.length;
    for (let i = 0; i < n; i++) {
      const a = this.allAI[i];
      for (let j = i + 1; j < n; j++) {
        const b = this.allAI[j];
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < minDistAI) {
          const overlap = minDistAI - d;
          const nx = d > 0.001 ? dx / d : Math.cos(i * 1.7 + j);
          const nz = d > 0.001 ? dz / d : Math.sin(i * 1.7 + j);
          // Give the current ball carrier solid footing (pushes non-carrier out more!)
          const aIsCarrier = this.currentCarrier === a;
          const bIsCarrier = this.currentCarrier === b;
          const aShare = aIsCarrier ? 0.2 : bIsCarrier ? 0.8 : 0.5;
          const bShare = 1 - aShare;
          a.pos.x -= nx * overlap * aShare;
          a.pos.z -= nz * overlap * aShare;
          b.pos.x += nx * overlap * bShare;
          b.pos.z += nz * overlap * bShare;
        }
      }
    }

    // Separate every AI from the human user camera with realistic personal space (prevents clinging!)
    const minDistUser = 1.12;
    for (const ai of this.allAI) {
      const dx = ai.pos.x - player.pos.x;
      const dz = ai.pos.z - player.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < minDistUser) {
        const overlap = minDistUser - d;
        const nx = d > 0.001 ? dx / d : 0;
        const nz = d > 0.001 ? dz / d : -1;
        ai.pos.x += nx * overlap * 0.88;
        ai.pos.z += nz * overlap * 0.88;
        player.pos.x -= nx * overlap * 0.12;
        player.pos.z -= nz * overlap * 0.12;
      }
    }

    // Keep all AIs inside the playable pitch after pushing apart & sync meshes immediately
    for (const ai of this.allAI) {
      const zPad = ai.slot.role === 'GK' ? 0.55 : 1.0;
      ai.pos.x = Math.max(-MATCH_PITCH.HALF_WIDTH + 1.0, Math.min(MATCH_PITCH.HALF_WIDTH - 1.0, ai.pos.x));
      ai.pos.z = Math.max(-MATCH_PITCH.HALF_LENGTH + zPad, Math.min(MATCH_PITCH.HALF_LENGTH - zPad, ai.pos.z));
      ai.group.position.copy(ai.pos);
    }
  }

  private collideGoalNets(ball: SoccerBall, lineZ: number, depthDir: -1 | 1): void {
    const backZ = lineZ + depthDir * MATCH_PITCH.GOAL_DEPTH;
    const minZ = Math.min(lineZ, backZ);
    const maxZ = Math.max(lineZ, backZ);
    const insideX = Math.abs(ball.pos.x) < GOAL.HALF_WIDTH + 0.05;
    const insideY = ball.pos.y < GOAL.HEIGHT + 0.05;
    const insideZ = ball.pos.z >= minZ - 0.15 && ball.pos.z <= maxZ + 0.15;

    if (insideX && insideY) {
      if (depthDir === -1 && ball.pos.z < backZ + BALL.RADIUS && ball.pos.z > backZ - 0.8 && ball.vel.z < 0) {
        const impact = Math.abs(ball.vel.z);
        ball.pos.z = backZ + BALL.RADIUS;
        ball.vel.z = Math.abs(ball.vel.z) * 0.15;
        ball.vel.x *= 0.48;
        ball.vel.y *= 0.45;
        if (impact > 1.2) {
          this.stadium.flashGoalNet('north');
          this.onNetHit?.(impact);
        }
      } else if (depthDir === 1 && ball.pos.z > backZ - BALL.RADIUS && ball.pos.z < backZ + 0.8 && ball.vel.z > 0) {
        const impact = Math.abs(ball.vel.z);
        ball.pos.z = backZ - BALL.RADIUS;
        ball.vel.z = -Math.abs(ball.vel.z) * 0.15;
        ball.vel.x *= 0.48;
        ball.vel.y *= 0.45;
        if (impact > 1.2) {
          this.stadium.flashGoalNet('south');
          this.onNetHit?.(impact);
        }
      }
    }
    if (insideZ && insideY) {
      const innerL = -GOAL.HALF_WIDTH + BALL.RADIUS;
      const innerR = GOAL.HALF_WIDTH - BALL.RADIUS;
      if (ball.pos.x < innerL && ball.pos.x > -GOAL.HALF_WIDTH - 0.2 && ball.vel.x < 0) {
        ball.pos.x = innerL;
        ball.vel.x = Math.abs(ball.vel.x) * 0.18;
        ball.vel.z *= 0.55;
      } else if (ball.pos.x > innerR && ball.pos.x < GOAL.HALF_WIDTH + 0.2 && ball.vel.x > 0) {
        ball.pos.x = innerR;
        ball.vel.x = -Math.abs(ball.vel.x) * 0.18;
        ball.vel.z *= 0.55;
      }
    }
    if (insideX && insideZ && ball.pos.y > GOAL.HEIGHT - BALL.RADIUS && ball.pos.y < GOAL.HEIGHT + 0.22 && ball.vel.y > 0) {
      ball.pos.y = GOAL.HEIGHT - BALL.RADIUS;
      ball.vel.y = -Math.abs(ball.vel.y) * 0.16;
      ball.vel.z *= 0.55;
    }
  }

  private collideGoalFrame(ball: SoccerBall, lineZ: number): void {
    const minDist = BALL.RADIUS + GOAL.POST_RADIUS;
    const hw = GOAL.HALF_WIDTH;

    if (ball.pos.y <= GOAL.HEIGHT + BALL.RADIUS) {
      for (const px of [-hw, hw]) {
        const dx = ball.pos.x - px;
        const dz = ball.pos.z - lineZ;
        const d = Math.hypot(dx, dz);
        if (d < minDist && d > 0.0001) {
          const nx = dx / d;
          const nz = dz / d;
          ball.pos.x = px + nx * minDist;
          ball.pos.z = lineZ + nz * minDist;
          const vn = ball.vel.x * nx + ball.vel.z * nz;
          if (vn < 0) {
            ball.vel.x -= 1.7 * vn * nx;
            ball.vel.z -= 1.7 * vn * nz;
            this.onPostHit?.(Math.abs(vn));
            if (lineZ === MATCH_PITCH.MIN_Z && this.userShotPendingTimer > 0) {
              this.userShotPendingTimer = 0;
              this.adjustRating(0.18, '골대 강타 (유효 찬스)');
            }
          }
        }
      }
    }

    if (Math.abs(ball.pos.x) <= hw + BALL.RADIUS) {
      const dy = ball.pos.y - GOAL.HEIGHT;
      const dz = ball.pos.z - lineZ;
      const d = Math.hypot(dy, dz);
      if (d < minDist && d > 0.0001) {
        const ny = dy / d;
        const nz = dz / d;
        ball.pos.y = GOAL.HEIGHT + ny * minDist;
        ball.pos.z = lineZ + nz * minDist;
        const vn = ball.vel.y * ny + ball.vel.z * nz;
        if (vn < 0) {
          ball.vel.y -= 1.7 * vn * ny;
          ball.vel.z -= 1.7 * vn * nz;
          this.onPostHit?.(Math.abs(vn));
        }
      }
    }
  }

  /** Strict FIFA ray-plane check on BOTH goals: returns 'home' (scored north) or 'away' (scored south) or null */
  private checkGoals(ball: SoccerBall): 'home' | 'away' | null {
    const maxInnerX = GOAL.HALF_WIDTH - GOAL.POST_RADIUS - BALL.RADIUS * 0.72;
    const maxInnerY = GOAL.HEIGHT - GOAL.POST_RADIUS - BALL.RADIUS * 0.72;

    // 1. North Goal (-52.5m) -> Home scores!
    const nCross = MATCH_PITCH.MIN_Z - BALL.RADIUS * 0.75;
    if (this.prevBallPos.z >= nCross && ball.pos.z < nCross && ball.vel.z < -0.05) {
      const dz = this.prevBallPos.z - ball.pos.z;
      const t = dz > 0.0001 ? Math.max(0, Math.min(1, (this.prevBallPos.z - nCross) / dz)) : 1;
      const hitX = this.prevBallPos.x + (ball.pos.x - this.prevBallPos.x) * t;
      const hitY = this.prevBallPos.y + (ball.pos.y - this.prevBallPos.y) * t;
      if (Math.abs(hitX) <= maxInnerX && hitY >= 0 && hitY <= maxInnerY) {
        return 'home';
      }
    }

    // 2. South Goal (+52.5m) -> Away scores!
    const sCross = MATCH_PITCH.MAX_Z + BALL.RADIUS * 0.75;
    if (this.prevBallPos.z <= sCross && ball.pos.z > sCross && ball.vel.z > 0.05) {
      const dz = ball.pos.z - this.prevBallPos.z;
      const t = dz > 0.0001 ? Math.max(0, Math.min(1, (sCross - this.prevBallPos.z) / dz)) : 1;
      const hitX = this.prevBallPos.x + (ball.pos.x - this.prevBallPos.x) * t;
      const hitY = this.prevBallPos.y + (ball.pos.y - this.prevBallPos.y) * t;
      if (Math.abs(hitX) <= maxInnerX && hitY >= 0 && hitY <= maxInnerY) {
        return 'away';
      }
    }

    return null;
  }
}
