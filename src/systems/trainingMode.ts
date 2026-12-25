import * as THREE from 'three';
import { BALL, CONE, GOAL, SHOT } from '../core/constants';
import { EventBus, type GameEvents } from '../core/eventBus';
import { SoundEngine } from '../core/audio';
import { InputManager } from '../core/input';
import { GameEngine } from '../core/engine';
import type {
  DrillConfig,
  DrillId,
  GamePhase,
  GoalInfo,
  HudSnapshot,
  PlayerStats,
} from '../core/types';
import { DRILLS, getDrillById } from '../data/drills';
import { PitchEnvironment } from '../world/pitch';
import { SoccerGoal } from '../world/goal';
import { ConeCourse } from '../world/cones';
import { SoccerBall } from '../entities/ball';
import { PlayerController } from '../entities/player';
import { PhysicsSystem } from './physics';
import { SkillMoveSystem } from './skillMoves';
import { PassTargetVisual } from '../world/passTarget';
import { DefenderAI, GoalkeeperAI } from '../entities/aiPlayers';
import { MatchModeSystem } from './matchMode';
import {
  getPlayStyleBonus,
  getSlotIdForPosition,
  loadProfile,
  saveProfile,
  type PlayerProfile,
} from '../core/profile';
import { getClubById, getDefaultRivalClub, getLeagueDisplayName } from '../data/realTeams';
import {
  attemptTransfer,
  calcMarketValueM,
  calcWageK,
  createInitialCareer,
  getCoachCampCostK,
  getNextUserFixture,
  getStatUpgradeCost,
  getUserRank,
  loadCareerState,
  MAX_COACH_CAMPS_PER_SEASON,
  quickSimCurrentRound,
  recordCareerMatch,
  saveCareerState,
  startNextSeason,
  syncUserScorerMeta,
  type CareerState,
} from '../core/career';
import type { SkillMoveId } from '../core/types';

const STATS_STORAGE_KEY = 'soccer3d_career_v2';

function defaultStats(): PlayerStats {
  return {
    level: 1,
    xp: 0,
    xpToNext: 180,
    dribble: 64,
    shooting: 63,
    speed: 65,
    control: 62,
    totalGoals: 0,
    totalConesPassed: 0,
    bestTimes: {},
  };
}

function loadStats(): PlayerStats {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return defaultStats();
    const parsed = JSON.parse(raw) as Partial<PlayerStats>;
    return { ...defaultStats(), ...parsed };
  } catch {
    return defaultStats();
  }
}

function saveStats(stats: PlayerStats): void {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

/**
 * Coordinates the entire 3D first-person soccer training mode:
 * - Drill loading & resets
 * - Shot charging / pass execution
 * - Slalom cone gate tracking & combos
 * - Goal detection, target rings, XP & stat progression
 * - Live menu camera showcase orbit
 */
export class TrainingGame {
  readonly engine: GameEngine;
  readonly bus = new EventBus<GameEvents>();
  readonly audio = new SoundEngine();
  readonly input: InputManager;
  readonly pitch: PitchEnvironment;
  readonly goal: SoccerGoal;
  readonly cones: ConeCourse;
  readonly ball: SoccerBall;
  readonly player: PlayerController;
  readonly physics: PhysicsSystem;
  readonly skills = new SkillMoveSystem();
  readonly passVisual = new PassTargetVisual();
  readonly keeper = new GoalkeeperAI();
  readonly match = new MatchModeSystem();
  private readonly defenderGroup = new THREE.Group();
  private defenders: DefenderAI[] = [];

  private phase: GamePhase = 'menu';
  private activeDrill: DrillConfig = DRILLS[0];
  private stats: PlayerStats = loadStats();
  private profile: PlayerProfile = loadProfile();
  private career: CareerState = loadCareerState(this.profile.clubId);
  private lastMatchSummary: HudSnapshot['lastMatchSummary'] = null;
  private elapsedDrillSec = 0;
  private goalsInSet = 0;
  private conesPassed = 0;
  private conesKnocked = 0;
  private skillsUsedCount = 0;
  private styleXpBonus = 0;
  private combo = 0;
  private nextGateIndex = 0;
  private passTargetIndex = 0;
  private passRecallTimer = 0;
  private lastShotSpeedKmh = 0;
  private lastKickCurved = false;
  private currentCurveInput = 0;
  private lastGoal: GoalInfo | null = null;
  private goalCooldownTimer = 0;
  private readonly prevBallPos = new THREE.Vector3();
  private leveledUp = false;
  private toastMessage: string | null = null;
  private toastTone: 'good' | 'warn' | 'info' = 'info';
  private toastTimer = 0;
  private dispossessFlash = 0;

  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpForward = new THREE.Vector3();
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private hudEmitAccum = 0;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.onHudUpdate = onHudUpdate;
    this.engine = new GameEngine(container);
    this.pitch = new PitchEnvironment();
    this.goal = new SoccerGoal();
    this.cones = new ConeCourse();
    this.ball = new SoccerBall();
    this.player = new PlayerController(this.engine.scene);
    this.physics = new PhysicsSystem(this.bus);

    this.engine.scene.add(this.pitch.group);
    this.engine.scene.add(this.goal.group);
    this.engine.scene.add(this.cones.group);
    this.engine.scene.add(this.passVisual.group);
    this.engine.scene.add(this.keeper.group);
    this.engine.scene.add(this.defenderGroup);
    this.engine.scene.add(this.match.group);
    this.engine.scene.add(this.ball.group);

    this.input = new InputManager(this.engine.canvas, {
      onPauseToggle: () => this.togglePause(),
      onFirstInteract: () => this.audio.unlock(),
    });

    this.wireEvents();
    this.applyProfile(this.profile);
    this.loadDrill(this.activeDrill.id, false);
    this.emitHud();
    this.engine.start((dt, elapsed) => this.update(dt, elapsed));
  }

  private getOvr(): number {
    return Math.round(
      (this.stats.dribble + this.stats.shooting + this.stats.speed + this.stats.control) / 4
    );
  }

  private applyProfile(p: PlayerProfile): void {
    this.player.setBootColor(p.bootColor);
    this.player.setPreferredFoot(p.foot);
  }

  getProfile(): PlayerProfile {
    return { ...this.profile };
  }

  private refreshMarketValue(): void {
    const avgR = this.career.ratingCount > 0 ? this.career.ratingSum / this.career.ratingCount : 6.8;
    const club = getClubById(this.career.clubId);
    this.career.marketValueM = calcMarketValueM(
      this.getOvr(),
      this.career.careerGoals,
      this.career.trophies.length,
      avgR,
      this.career.league
    );
    this.career.wageK = Math.max(this.career.wageK, calcWageK(this.career.marketValueM, club.ovr, this.career.league));
  }

  updateProfile(next: PlayerProfile): void {
    const firstConfig = !this.profile.configured;
    const clubChanged = this.profile.clubId !== next.clubId;
    this.profile = { ...next, configured: true };
    saveProfile(this.profile);
    this.applyProfile(this.profile);

    // Apply initial playStyle stat bonus once on first character creation
    if (firstConfig) {
      const b = getPlayStyleBonus(this.profile.playStyle);
      this.stats.dribble = Math.min(99, this.stats.dribble + b.dribble);
      this.stats.shooting = Math.min(99, this.stats.shooting + b.shooting);
      this.stats.speed = Math.min(99, this.stats.speed + b.speed);
      this.stats.control = Math.min(99, this.stats.control + b.control);
      saveStats(this.stats);
      this.career = createInitialCareer(this.profile.clubId, this.profile.name);
      this.refreshMarketValue();
      saveCareerState(this.career);
    } else if (clubChanged && this.career.matchesPlayed === 0) {
      this.career = createInitialCareer(this.profile.clubId, this.profile.name);
      this.refreshMarketValue();
      saveCareerState(this.career);
    } else {
      syncUserScorerMeta(this.career, this.profile.name, this.profile.clubId);
      saveCareerState(this.career);
    }
    const clubName = getClubById(this.profile.clubId).displayName;
    this.showToast(`${clubName} · ${this.profile.name} (#${this.profile.number} ${this.profile.position}) 입단 완료!`, 'good', 1.8);
    this.emitHud();
  }

  allocateStat(stat: 'dribble' | 'shooting' | 'speed' | 'control'): void {
    const curVal = this.stats[stat];
    if (curVal >= 99) return;
    const cost = getStatUpgradeCost(curVal);
    if (this.career.sp < cost) {
      this.showToast(`SP 부족! 이 구간 강화에는 ${cost} SP가 필요합니다.`, 'warn', 1.5);
      this.emitHud();
      return;
    }
    this.stats[stat] = Math.min(99, curVal + 1);
    this.career.sp -= cost;
    this.refreshMarketValue();
    saveStats(this.stats);
    saveCareerState(this.career);
    const labelMap = {
      dribble: '드리블',
      shooting: '슈팅',
      speed: '스피드',
      control: '패스/컨트롤',
    } as const;
    this.audio.playConePass(Math.min(10, this.stats[stat] - 60));
    this.showToast(`${labelMap[stat]} +1! (${this.stats[stat]}) · -${cost} SP`, 'good', 1.2);
    this.emitHud();
  }

  buyCoachCamp(): void {
    if (this.career.coachCampsUsed >= MAX_COACH_CAMPS_PER_SEASON) {
      this.showToast('이번 시즌 전담 코치 캠프를 모두 사용했습니다.', 'warn', 1.6);
      this.emitHud();
      return;
    }
    const costK = getCoachCampCostK(this.career.coachCampsUsed);
    if (this.career.cashK < costK) {
      this.showToast(`자금 부족! €${costK}K가 필요합니다.`, 'warn', 1.6);
      this.emitHud();
      return;
    }
    this.career.cashK -= costK;
    this.career.coachCampsUsed += 1;
    const leveled = this.grantXp(90, 0, false);
    this.audio.playConePass(6);
    this.showToast(
      leveled ? `전담 코치 캠프 완료! +90 XP · 레벨 업! (+2 SP)` : `전담 코치 캠프 완료! +90 XP (-€${costK}K)`,
      'good',
      2.0
    );
    this.emitHud();
  }

  acceptTransfer(clubId: string): void {
    const res = attemptTransfer(this.career, clubId, this.getOvr(), this.profile.name);
    if (!res.ok) {
      this.audio.playDispossess('tackle');
      this.showToast(res.reason, 'warn', 3.0);
      this.emitHud();
      return;
    }
    const target = res.club!;
    this.profile = {
      ...this.profile,
      clubId: target.id,
      opponentClubId: getDefaultRivalClub(target.id).id,
    };
    saveProfile(this.profile);
    this.audio.playWhistle('goal');
    this.showToast(
      `${res.reason}${res.seasonResetNote ? ` · ${res.seasonResetNote}` : ''}`,
      'good',
      3.2
    );
    this.emitHud();
  }

  quickSimRound(): void {
    const res = quickSimCurrentRound(this.career, this.getOvr());
    if (!res) return;
    this.stats.totalGoals += res.userGoals;
    const xp = res.homeGoals > res.awayGoals ? 32 : res.homeGoals === res.awayGoals ? 18 : 10;
    this.grantXp(xp, 0, false);
    this.audio.playKick(0.45, true);
    this.showToast(
      `시뮬: ${res.homeGoals}:${res.awayGoals} (${res.oppName}) · ${res.userGoals}골 · +${xp}XP · +€${res.wagePaidK}K`,
      res.homeGoals >= res.awayGoals ? 'good' : 'warn',
      2.4
    );
    this.emitHud();
  }

  dismissSeasonSummary(): void {
    this.career.pendingSeasonSummary = null;
    saveCareerState(this.career);
    this.emitHud();
  }

  advanceNextSeason(): void {
    startNextSeason(this.career, this.profile.name);
    this.showToast(`시즌 ${this.career.season} (${getLeagueDisplayName(this.career.league)}) 개막!`, 'good', 2.2);
    this.emitHud();
  }

  resetFullCareer(): void {
    this.stats = defaultStats();
    saveStats(this.stats);
    this.career = createInitialCareer(this.profile.clubId, this.profile.name);
    saveCareerState(this.career);
    this.lastMatchSummary = null;
    this.showToast('새 커리어를 시작했습니다! (+2 SP 지급)', 'info', 2.0);
    this.emitHud();
  }

  private wireEvents(): void {
    this.bus.on('kick', ({ power, isPass }) => this.audio.playKick(power, isPass));
    this.bus.on('dribbleTouch', ({ speed }) => this.audio.playDribble(speed));
    this.bus.on('skillMove', ({ id, name }) => {
      this.audio.playSkillMove(id);
      this.showToast(`개인기! ${name}`, 'good', 1.15);
    });
    this.bus.on('conePass', ({ combo }) => this.audio.playConePass(combo));
    this.bus.on('coneHit', ({ speed }) => {
      this.audio.playConeHit(speed);
      this.conesKnocked += 1;
      this.combo = 0;
      this.showToast('콘 충돌!', 'warn', 1.15);
    });
    this.bus.on('postHit', ({ speed }) => {
      this.audio.playPostHit(speed);
      if (speed > 4) {
        this.showToast('골대 강타!', 'warn', 1.3);
      }
    });
    this.bus.on('netHit', ({ speed }) => this.audio.playNetSwish(speed));
    this.bus.on('whistle', ({ kind }) => this.audio.playWhistle(kind));
  }

  getStats(): PlayerStats {
    return { ...this.stats };
  }

  getActiveDrill(): DrillConfig {
    return this.activeDrill;
  }

  loadDrill(id: DrillId, resetSet = true): void {
    this.activeDrill = getDrillById(id);
    this.cones.load(this.activeDrill.cones);
    this.goal.setTargets(this.activeDrill.targetZones);
    this.keeper.configure(
      this.activeDrill.hasKeeper === true,
      this.activeDrill.keeperLevel ?? 'normal'
    );
    this.rebuildDefenders();
    if (resetSet) {
      this.goalsInSet = 0;
    }
    this.resetAttempt();
  }

  private rebuildDefenders(): void {
    while (this.defenderGroup.children.length > 0) {
      this.defenderGroup.remove(this.defenderGroup.children[0]);
    }
    this.defenders = (this.activeDrill.defenders ?? []).map((spawn) => {
      const def = new DefenderAI(spawn);
      this.defenderGroup.add(def.group);
      return def;
    });
  }

  private setTrainingVisible(visible: boolean): void {
    this.pitch.group.visible = visible;
    this.goal.group.visible = visible;
    this.cones.group.visible = visible;
    this.passVisual.group.visible = visible && this.activeDrill.mode === 'pass';
    this.keeper.group.visible = visible && this.activeDrill.hasKeeper === true;
    this.defenderGroup.visible = visible;
  }

  startLeagueMatch(): void {
    const next = getNextUserFixture(this.career);
    if (!next) {
      this.advanceNextSeason();
      const fresh = getNextUserFixture(this.career);
      if (!fresh) return;
      this.profile = { ...this.profile, opponentClubId: fresh.oppClubId };
      saveProfile(this.profile);
      this.startMatch(true);
      return;
    }
    this.profile = { ...this.profile, opponentClubId: next.oppClubId };
    saveProfile(this.profile);
    this.startMatch(true);
  }

  startMatch(isLeague = false): void {
    this.audio.unlock();
    this.setTrainingVisible(false);
    this.lastMatchSummary = null;
    const slotId = getSlotIdForPosition(this.profile.position);
    const homeClub = getClubById(this.profile.clubId);
    const oppClub =
      this.profile.opponentClubId && this.profile.opponentClubId !== homeClub.id
        ? getClubById(this.profile.opponentClubId)
        : getDefaultRivalClub(homeClub.id);
    this.match.startMatch(this.player, this.ball, slotId, homeClub.id, oppClub.id, isLeague);
    this.phase = 'playing';
    this.input.setLookEnabled(true);
    this.bus.emit('whistle', { kind: 'start' });
    this.showToast(
      isLeague
        ? `${getLeagueDisplayName(this.career.league)} R${this.career.round}! ${homeClub.displayName} vs ${oppClub.displayName}`
        : `친선전! ${homeClub.displayName} vs ${oppClub.displayName}`,
      'good',
      2.8
    );
    this.emitHud();
  }

  callForPass(): void {
    if (!this.match.active || this.phase !== 'playing') return;
    this.match.callForPass();
    this.showToast('패스 요청! ✋', 'info', 1.1);
  }

  startDrill(id?: DrillId): void {
    this.audio.unlock();
    this.match.stopMatch();
    this.setTrainingVisible(true);
    if (id && id !== this.activeDrill.id) {
      this.loadDrill(id, true);
    } else {
      this.goalsInSet = 0;
      this.cones.load(this.activeDrill.cones);
      this.goal.setTargets(this.activeDrill.targetZones);
      this.keeper.configure(
        this.activeDrill.hasKeeper === true,
        this.activeDrill.keeperLevel ?? 'normal'
      );
      this.rebuildDefenders();
      this.resetAttempt();
    }
    this.phase = 'playing';
    this.input.setLookEnabled(true);
    this.bus.emit('whistle', { kind: 'start' });
    const startMsg =
      this.activeDrill.id === 'free_shoot'
        ? '자유 훈련 시작! R키로 공 가져오기'
        : this.activeDrill.id === 'pass_training'
          ? '빛나는 패스 링 안으로 공을 정확히 굴려 넣으세요!'
          : this.activeDrill.id === 'vs_keeper'
            ? '코너 슛·감아차기(Q/E)로 골키퍼를 뚫으세요!'
            : this.activeDrill.id === 'vs_def_keeper'
              ? '개인기·치달(K)로 수비수를 제치고 골키퍼까지 뚫으세요!'
              : '콘을 피해 돌파한 뒤 슈팅!';
    this.showToast(startMsg, 'info', 2.4);
    this.emitHud();
  }

  nextAttempt(): void {
    this.audio.unlock();
    if (this.match.active) {
      if (this.phase === 'complete') {
        const homeClub = getClubById(this.profile.clubId);
        const oppClub =
          this.profile.opponentClubId && this.profile.opponentClubId !== homeClub.id
            ? getClubById(this.profile.opponentClubId)
            : getDefaultRivalClub(homeClub.id);
        this.match.startMatch(this.player, this.ball, getSlotIdForPosition(this.profile.position), homeClub.id, oppClub.id);
      }
      this.phase = 'playing';
      this.input.setLookEnabled(true);
      this.emitHud();
      return;
    }
    if (this.phase === 'complete') {
      this.goalsInSet = 0;
    }
    this.resetAttempt();
    this.phase = 'playing';
    this.input.setLookEnabled(true);
    this.emitHud();
  }

  nextDrill(): void {
    const idx = DRILLS.findIndex((d) => d.id === this.activeDrill.id);
    const next = DRILLS[(idx + 1) % DRILLS.length];
    this.startDrill(next.id);
  }

  returnToMenu(): void {
    this.match.stopMatch();
    this.setTrainingVisible(true);
    this.phase = 'menu';
    this.input.setLookEnabled(false);
    this.resetAttempt();
    this.emitHud();
  }

  togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.input.setLookEnabled(false);
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.resume();
    }
  }

  resume(): void {
    this.audio.unlock();
    if (this.phase === 'paused') {
      this.phase = 'playing';
      this.input.setLookEnabled(true);
      this.emitHud();
    }
  }

  toggleMute(): boolean {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    return next;
  }

  private resetAttempt(): void {
    this.cones.resetStates();
    this.skills.reset();
    this.keeper.reset();
    for (const def of this.defenders) {
      def.reset();
    }
    this.player.reset(
      this.activeDrill.playerStart.x,
      this.activeDrill.playerStart.z,
      0,
      -0.22
    );
    this.ball.reset(this.activeDrill.ballStart.x, this.activeDrill.ballStart.z);
    this.prevBallPos.copy(this.ball.pos);
    this.elapsedDrillSec = 0;
    this.conesPassed = 0;
    this.conesKnocked = 0;
    this.skillsUsedCount = 0;
    this.styleXpBonus = 0;
    this.combo = 0;
    this.nextGateIndex = this.findNextGateIndex();
    this.passRecallTimer = 0;
    if (this.activeDrill.mode === 'pass' && this.activeDrill.passTargets?.length) {
      this.passTargetIndex = Math.min(this.goalsInSet, this.activeDrill.passTargets.length - 1);
      this.passVisual.setTarget(this.activeDrill.passTargets[this.passTargetIndex]);
    } else {
      this.passTargetIndex = 0;
      this.passVisual.setTarget(null);
    }
    this.lastGoal = null;
    this.lastKickCurved = false;
    this.currentCurveInput = 0;
    this.goalCooldownTimer = 0;
    this.leveledUp = false;
    this.dispossessFlash = 0;
  }

  triggerSkill(id: SkillMoveId): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.input.triggerSkill(id);
  }

  recallBallToFeet(): void {
    if (this.match.active) {
      return; // Never teleport the ball during a live 11:11 match!
    }
    this.skills.reset();
    const fwd = this.player.getForward(this.tmpForward);
    const targetX = this.player.pos.x + fwd.x * 1.65;
    const targetZ = this.player.pos.z + fwd.z * 1.65;
    this.ball.reset(targetX, targetZ);
    this.prevBallPos.copy(this.ball.pos);
    this.showToast('공을 발 앞으로 가져왔습니다', 'info', 1.1);
  }

  emitInitialHud(): void {
    this.emitHud();
  }

  private findNextGateIndex(): number {
    for (const c of this.cones.cones) {
      if (c.config.isGate && !c.passed) {
        return c.index;
      }
    }
    return -1;
  }

  private showToast(msg: string, tone: 'good' | 'warn' | 'info', duration = 1.4): void {
    this.toastMessage = msg;
    this.toastTone = tone;
    this.toastTimer = duration;
  }

  private grantXp(amount: number, passedCones: number, scored: boolean): boolean {
    this.stats.xp += amount;
    if (scored) {
      this.stats.totalGoals += 1;
    }
    this.stats.totalConesPassed += passedCones;

    let didLevelUp = false;
    while (this.stats.xp >= this.stats.xpToNext) {
      this.stats.xp -= this.stats.xpToNext;
      this.stats.level += 1;
      this.stats.xpToNext = Math.round(this.stats.xpToNext * 1.28);
      // Award +2 manual Stat Points (SP) per level so every upgrade feels earned!
      this.career.sp += 2;
      didLevelUp = true;
      this.bus.emit('levelUp', { level: this.stats.level });
    }
    this.refreshMarketValue();
    saveStats(this.stats);
    saveCareerState(this.career);
    return didLevelUp;
  }

  triggerLoftPass(): void {
    this.input.triggerLoftPass();
  }

  private handleLoftPass(strafeRight: number, curveDir: number, elapsed: number): void {
    if (this.match.active && this.match.isSetPieceLocked()) {
      this.showToast('세트피스 진행 중입니다', 'info', 0.9);
      return;
    }
    const dist = Math.hypot(
      this.ball.pos.x - this.player.pos.x,
      this.ball.pos.z - this.player.pos.z
    );
    if (dist > BALL.KICK_RADIUS || this.ball.pos.y > 1.35) {
      this.showToast(this.match.active ? '공 가까이에서 차세요' : '공 가까이에서 차세요 (R: 공 가져오기)', 'info', 1.2);
      return;
    }

    const passBonus = Math.max(0.9, 1 + ((this.stats.control - 60) / 100) * 1.05);
    const fwd = this.player.getForward(this.tmpForward);
    const pitchLift = Math.max(-0.4, Math.min(1.6, (this.player.pitch + 0.22) * 2.4));
    const effectiveCurve = curveDir !== 0 ? curveDir : strafeRight * 0.55;
    const hSpeed = SHOT.LOFT_PASS_SPEED * passBonus;
    const liftY = Math.max(5.2, Math.min(10.2, SHOT.LOFT_PASS_LIFT + pitchLift * 1.4));
    const curveSpin = -effectiveCurve * 3.8;

    this.lastKickCurved = false;
    this.ball.kick(fwd.x, fwd.z, hSpeed, liftY, this.ball.pos, false, elapsed, curveSpin);
    if (this.match.active) {
      this.match.notifyUserKick();
    }
    this.player.triggerKickAnim(0.55);
    this.lastShotSpeedKmh = Math.round(Math.hypot(hSpeed, liftY) * 3.6);
    this.bus.emit('kick', { power: 0.52, isPass: true });
    this.showToast('공중패스 ▲', 'good', 0.9);
  }

  private handleShotOrPass(
    durationSec: number,
    strafeRight: number,
    curveDir: number,
    elapsed: number
  ): void {
    if (this.match.active && this.match.isSetPieceLocked()) {
      this.showToast('세트피스 진행 중입니다', 'info', 0.9);
      return;
    }
    const dist = Math.hypot(
      this.ball.pos.x - this.player.pos.x,
      this.ball.pos.z - this.player.pos.z
    );
    const isAerialStrike = this.ball.pos.y > 1.35;
    if (dist > BALL.KICK_RADIUS || this.ball.pos.y > 2.55) {
      this.showToast(this.match.active ? '공 가까이에서 차세요' : '공 가까이에서 차세요 (R: 공 가져오기)', 'info', 1.3);
      return;
    }

    const isPass = durationSec < SHOT.PASS_THRESHOLD_SEC;
    const linearRatio = isPass
      ? 0
      : Math.min(1, (durationSec - SHOT.PASS_THRESHOLD_SEC) / (SHOT.MAX_CHARGE_SEC - SHOT.PASS_THRESHOLD_SEC));
    const rawRatio = isPass ? 0 : Math.pow(linearRatio, 0.8);

    const shootBonus = Math.max(0.86, 1 + ((this.stats.shooting - 60) / 100) * 1.15);
    const passBonus = Math.max(0.9, 1 + ((this.stats.control - 60) / 100) * 1.05);
    const curveStatMult = Math.max(0.88, 1 + ((this.stats.shooting - 60) / 100) * 0.95);
    const fwd = this.player.getForward(this.tmpForward);

    const pitchLift = Math.max(-0.35, Math.min(0.85, (this.player.pitch + 0.22) * 1.9));

    // Easier finesse curve: latched Q/E OR strong strafe (A/D) while shooting!
    const autoStrafeCurve = !isPass && Math.abs(strafeRight) >= 0.55 ? Math.sign(strafeRight) * 0.8 : 0;
    const effectiveCurve = curveDir !== 0 ? curveDir : autoStrafeCurve !== 0 ? autoStrafeCurve : strafeRight * 0.45;
    const isCurved = Math.abs(curveDir) > 0 || (!isPass && Math.abs(strafeRight) >= 0.55);

    let hSpeed: number;
    let liftY: number;
    let curveSpin = 0;

    if (isPass) {
      // Crisp low ground pass that hugs the grass!
      hSpeed = SHOT.PASS_SPEED * passBonus;
      liftY = isAerialStrike ? -0.8 : SHOT.PASS_LIFT;
      curveSpin = -effectiveCurve * 2.8 * curveStatMult;
    } else {
      hSpeed = (SHOT.MIN_SHOT_SPEED + (SHOT.MAX_SHOT_SPEED - SHOT.MIN_SHOT_SPEED) * rawRatio) * shootBonus;
      liftY =
        SHOT.BASE_SHOT_LIFT +
        rawRatio * (SHOT.MAX_SHOT_LIFT - SHOT.BASE_SHOT_LIFT) * 0.82 +
        pitchLift * 2.2;
      if (isCurved) {
        hSpeed *= 0.96;
        liftY += 0.35;
      }
      if (isAerialStrike) {
        // Keep headers/volleys driven downward crisply toward goal!
        hSpeed *= 1.05;
        liftY = Math.min(liftY, 2.6);
      }
      liftY = Math.max(-1.2, Math.min(7.8, liftY));
      const spinStrength = Math.abs(curveDir) > 0 ? 6.1 + rawRatio * 2.2 : 4.2 + rawRatio * 1.6;
      curveSpin = -Math.sign(effectiveCurve) * Math.min(1, Math.abs(effectiveCurve)) * spinStrength * curveStatMult;
    }

    this.lastKickCurved = isCurved && !isPass;
    this.ball.kick(fwd.x, fwd.z, hSpeed, liftY, this.ball.pos, !isPass, elapsed, curveSpin);
    if (this.match.active) {
      this.match.notifyUserKick();
    }
    this.player.triggerKickAnim(isPass ? 0.35 : 0.45 + rawRatio * 0.55);
    this.lastShotSpeedKmh = Math.round(Math.hypot(hSpeed, liftY) * 3.6);
    this.bus.emit('kick', { power: isPass ? 0.32 : 0.4 + rawRatio * 0.6, isPass });
    if (isAerialStrike && !isPass) {
      this.showToast(this.ball.pos.y > 1.75 ? '헤딩 슛!' : '발리 슛!', 'good', 0.95);
    } else if (this.lastKickCurved) {
      this.showToast(effectiveCurve < 0 ? '감아차기! ◀' : '감아차기! ▶', 'good', 0.95);
    } else if (isPass) {
      this.showToast('바닥패스', 'info', 0.65);
    }
  }

  private checkConeProgression(): void {
    const nextIdx = this.nextGateIndex;
    if (nextIdx < 0) return;
    const cone = this.cones.cones[nextIdx];
    if (!cone || cone.passed) return;

    // Player crossed behind (past) the cone toward the goal
    const passedZ = this.player.pos.z < cone.pos.z - 0.12;
    const ballNear = this.ball.pos.z < cone.pos.z + 0.55;
    const dx = Math.abs(this.player.pos.x - cone.pos.x);

    if (passedZ && ballNear && dx <= CONE.PASS_CHECK_RADIUS) {
      cone.passed = true;
      if (!cone.knocked) {
        this.conesPassed += 1;
        this.combo += 1;
        this.bus.emit('conePass', { index: cone.index, combo: this.combo });
        const totalGates = this.cones.cones.filter((c) => c.config.isGate).length;
        if (this.conesPassed === totalGates) {
          this.showToast('모든 콘 클리어! 이제 슛하세요!', 'good', 1.6);
        } else {
          this.showToast(`콘 통과! ${this.combo} 콤보`, 'good', 0.9);
        }
      }
      this.nextGateIndex = this.findNextGateIndex();
    }
  }

  private checkPassTargetHit(): void {
    if (this.activeDrill.mode !== 'pass') return;
    const targets = this.activeDrill.passTargets;
    if (!targets || !targets.length) return;
    if (this.passRecallTimer > 0) return;

    const target = targets[this.passTargetIndex];
    if (!target) return;

    const distXZ = Math.hypot(this.ball.pos.x - target.x, this.ball.pos.z - target.z);
    const speed = this.ball.vel.length();
    // Trigger hit when ball enters the pass ring cleanly on the ground or low bounce
    if (distXZ <= target.radius + 0.14 && this.ball.pos.y <= 0.95 && speed > 0.4) {
      this.passVisual.flashHit();
      this.goalsInSet += 1;
      this.combo += 1;
      this.bus.emit('conePass', { index: this.passTargetIndex, combo: this.combo });

      const xpEarned = Math.max(8, Math.round(target.bonusXp * 0.35)) + Math.min(8, Math.round(this.styleXpBonus * 0.25));
      this.leveledUp = this.grantXp(xpEarned, 1, false);
      this.showToast(`패스 성공! ${target.label} (+${xpEarned} XP)`, 'good', 1.5);

      if (this.goalsInSet >= targets.length) {
        const speedKmh = Math.max(12, Math.round((this.ball.lastKickSpeed || speed) * 3.6));
        this.lastGoal = {
          shotSpeedKmh: speedKmh,
          shotDistanceM: Math.round(
            Math.hypot(target.x - this.ball.lastKickOrigin.x, target.z - this.ball.lastKickOrigin.z) * 10
          ) / 10,
          elapsedSec: this.elapsedDrillSec,
          conesPassed: this.goalsInSet,
          totalCones: targets.length,
          conesKnocked: this.conesKnocked,
          targetHit: null,
          xpEarned,
          isCleanRun: this.conesKnocked === 0,
        };
        this.phase = 'complete';
        this.input.setLookEnabled(false);
        this.bus.emit('whistle', { kind: 'complete' });
        this.emitHud();
        return;
      }

      // Advance to next pass target & smoothly recall ball to feet shortly
      this.passTargetIndex = this.goalsInSet;
      this.passRecallTimer = 0.55;
    }
  }

  private checkGoalScored(): void {
    if (this.activeDrill.mode === 'pass') return;
    if (this.goalCooldownTimer > 0) return;

    // Strict FIFA-style ray-plane crossing check past the inner goal line
    const crossZ = GOAL.LINE_Z - BALL.RADIUS * 0.75;
    if (this.prevBallPos.z < crossZ || this.ball.pos.z >= crossZ) return;
    if (this.ball.vel.z >= -0.35) return;
    // Must actually be inside the goal cage pocket (not behind the back net)
    if (this.ball.pos.z < GOAL.BACK_Z - 0.15) return;

    const dz = this.prevBallPos.z - this.ball.pos.z;
    if (dz <= 0.0001) return;
    const t = Math.max(0, Math.min(1, (this.prevBallPos.z - crossZ) / dz));
    const hitX = this.prevBallPos.x + (this.ball.pos.x - this.prevBallPos.x) * t;
    const hitY = this.prevBallPos.y + (this.ball.pos.y - this.prevBallPos.y) * t;

    const maxInnerX = GOAL.HALF_WIDTH - GOAL.POST_RADIUS - BALL.RADIUS * 0.75;
    const maxInnerY = GOAL.HEIGHT - GOAL.POST_RADIUS - BALL.RADIUS * 0.75;

    // Require BOTH crossing point AND current ball position strictly inside the goal mouth!
    const withinPosts = Math.abs(hitX) <= maxInnerX && Math.abs(this.ball.pos.x) <= maxInnerX + 0.05;
    const underCrossbar = hitY >= 0 && hitY <= maxInnerY && this.ball.pos.y <= maxInnerY + 0.1;

    if (withinPosts && underCrossbar) {
      const targetHit = this.goal.checkTargetHit(hitX, hitY);
      const speedKmh = Math.max(
        18,
        Math.round((this.ball.lastKickSpeed || this.ball.vel.length()) * 3.6)
      );
      const distanceM = Math.max(
        1,
        Math.round(
          Math.hypot(
            GOAL.LINE_Z - this.ball.lastKickOrigin.z,
            hitX - this.ball.lastKickOrigin.x
          ) * 10
        ) / 10
      );

      const totalGates = this.cones.cones.filter((c) => c.config.isGate).length;
      const isCleanRun = this.conesKnocked === 0 && (totalGates === 0 || this.conesPassed >= totalGates);

      // Tight, earned XP curve (~35-65 XP per solid drill run instead of ~250 XP!)
      let xpEarned = 14; // base goal XP
      xpEarned += this.conesPassed * 3;
      xpEarned += Math.min(12, Math.round(this.styleXpBonus * 0.25));
      if (this.lastKickCurved) xpEarned += 6;
      if (isCleanRun && totalGates > 0) xpEarned += 8;
      if (targetHit) xpEarned += Math.round(targetHit.bonusXp * 0.3);
      if (distanceM >= 16) xpEarned += 5;
      if (this.activeDrill.parTimeSec > 0 && this.elapsedDrillSec <= this.activeDrill.parTimeSec) {
        xpEarned += 6;
      }

      this.goalsInSet += 1;
      this.leveledUp = this.grantXp(xpEarned, this.conesPassed, true);

      // Record best time for this drill
      if (this.activeDrill.targetGoals > 0) {
        const prevBest = this.stats.bestTimes[this.activeDrill.id];
        if (prevBest === undefined || this.elapsedDrillSec < prevBest) {
          this.stats.bestTimes[this.activeDrill.id] = Math.round(this.elapsedDrillSec * 10) / 10;
          saveStats(this.stats);
        }
      }

      this.lastGoal = {
        shotSpeedKmh: speedKmh,
        shotDistanceM: distanceM,
        elapsedSec: this.elapsedDrillSec,
        conesPassed: this.conesPassed,
        totalCones: totalGates,
        conesKnocked: this.conesKnocked,
        targetHit,
        xpEarned,
        isCleanRun,
        isCurved: this.lastKickCurved,
      };

      this.goalCooldownTimer = 1.5;
      this.lastShotSpeedKmh = speedKmh;
      this.input.setLookEnabled(false);

      const setFinished =
        this.activeDrill.targetGoals > 0 && this.goalsInSet >= this.activeDrill.targetGoals;
      if (setFinished) {
        this.phase = 'complete';
        this.bus.emit('whistle', { kind: 'complete' });
      } else {
        this.phase = 'goal';
        this.bus.emit('whistle', { kind: 'goal' });
      }
      this.bus.emit('goal', { speedKmh, distanceM });
      this.emitHud();
    }
  }

  private update(dt: number, elapsed: number): void {
    this.pitch.update(elapsed);
    this.goal.update(dt, elapsed);
    this.passVisual.update(dt, elapsed);

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer === 0) {
        this.toastMessage = null;
      }
    }
    if (this.dispossessFlash > 0) {
      this.dispossessFlash = Math.max(0, this.dispossessFlash - dt * 1.9);
    }

    if (this.goalCooldownTimer > 0) {
      this.goalCooldownTimer = Math.max(0, this.goalCooldownTimer - dt);
    }

    // Live sweeping showcase orbit behind menu overlay
    if (this.phase === 'menu') {
      const cam = this.engine.camera;
      const angle = Math.sin(elapsed * 0.2) * 0.42;
      cam.position.set(Math.sin(angle) * 16, 4.2 + Math.sin(elapsed * 0.35) * 0.4, 8.5 + Math.cos(angle) * 4);
      cam.lookAt(0, 1.0, -14);
      this.cones.update(dt, elapsed, 0);
      this.ball.syncVisuals(dt, false, false);
      return;
    }

    // Slow camera drift while celebrating a goal so ball settles dynamically in the net!
    if (this.phase === 'goal' || this.phase === 'complete') {
      this.physics.step(dt, this.player, this.ball, this.goal, this.cones, this.stats.dribble);
      this.cones.update(dt, elapsed, -1);
      this.ball.syncVisuals(dt, false, false);
      return;
    }

    if (this.phase === 'paused') {
      this.input.sample(dt); // flush pending deltas
      return;
    }

    // === PLAYING ===
    this.elapsedDrillSec += dt;
    const inputState = this.input.sample(dt);
    this.currentCurveInput = inputState.curveDir;

    if (this.passRecallTimer > 0) {
      this.passRecallTimer = Math.max(0, this.passRecallTimer - dt);
      if (this.passRecallTimer === 0 && this.activeDrill.mode === 'pass' && this.activeDrill.passTargets) {
        const nextTarget = this.activeDrill.passTargets[this.passTargetIndex];
        if (nextTarget) {
          this.passVisual.setTarget(nextTarget);
          this.recallBallToFeet();
        }
      }
    }

    if (inputState.resetBallPressed) {
      this.recallBallToFeet();
    }

    if (inputState.callPassPressed && this.match.active) {
      this.callForPass();
    }

    // Trigger skill move on , . / ; ' K L (works with or without Shift held!)
    if (inputState.skillRequested) {
      const result = this.skills.tryTrigger(
        inputState.skillRequested,
        this.player,
        this.ball,
        inputState.right,
        inputState.sprint
      );
      if (result.ok) {
        this.skillsUsedCount += 1;
        this.styleXpBonus += result.meta.styleXp;
        if (result.meta.id === 'knock_on') {
          this.audio.playKick(0.55, false);
          this.showToast('치달! 가속 돌파!', 'good', 1.25);
        } else {
          this.player.triggerSkillAnim(result.meta.duration);
          this.bus.emit('skillMove', { id: result.meta.id, name: result.meta.shortName });
        }

        // Fool nearby AI defenders (Training mode OR 11v11 Match mode!)
        if (this.match.active) {
          const fooled = this.match.notifyUserSkillMove(this.player.pos.x, this.player.pos.z);
          if (fooled > 0) {
            this.styleXpBonus += 25 * fooled;
            this.showToast(`페인트 성공! 수비 ${fooled}명 제쳤습니다!`, 'good', 1.35);
          }
        } else {
          for (const def of this.defenders) {
            if (def.notifySkillMove(this.player.pos.x, this.player.pos.z)) {
              this.styleXpBonus += 25;
              this.showToast('페인트 성공! 수비수 제쳤습니다! (+25 XP)', 'good', 1.45);
            }
          }
        }
      } else if (result.reason) {
        this.showToast(result.reason, 'info', 1.15);
      }
    }

    // Advance active skill move before player/physics integration
    const skillOverrideBall = this.skills.update(dt, this.player, this.ball);

    // Charge visual windup on right 3D boot
    const distToBall = Math.hypot(
      this.ball.pos.x - this.player.pos.x,
      this.ball.pos.z - this.player.pos.z
    );
    const canKick = distToBall <= BALL.KICK_RADIUS && this.ball.pos.y <= 1.5;
    const rawCharge = inputState.chargePressed
      ? Math.min(1, Math.max(0, (inputState.chargeDuration - SHOT.PASS_THRESHOLD_SEC * 0.35) / (SHOT.MAX_CHARGE_SEC - SHOT.PASS_THRESHOLD_SEC * 0.35)))
      : 0;
    const chargeRatio = rawCharge > 0 ? Math.pow(rawCharge, 0.8) : 0;
    this.player.setChargeWindup(canKick && !this.skills.isActive ? chargeRatio : 0);

    if (inputState.loftPassPressed) {
      this.skills.reset();
      this.handleLoftPass(inputState.right, inputState.curveDir, elapsed);
    }

    if (inputState.chargeJustReleased) {
      this.skills.reset();
      this.handleShotOrPass(inputState.chargeDuration, inputState.right, inputState.curveDir, elapsed);
    }

    this.prevBallPos.copy(this.ball.pos);

    this.player.update(
      dt,
      inputState,
      this.engine.camera,
      this.stats.speed,
      this.ball.inControl,
      !this.skills.isActive,
      this.skills.getCameraOffset()
    );

    if (this.match.active) {
      const mOut = this.match.update(
        dt,
        elapsed,
        this.player,
        this.ball,
        this.stats.dribble,
        skillOverrideBall
      );
      if (mOut.dribbleTouch) this.audio.playDribble(mOut.dribbleTouch);
      if (mOut.kickSound) this.audio.playKick(mOut.kickSound.power, mOut.kickSound.isPass);
      if (mOut.whistle) this.bus.emit('whistle', { kind: mOut.whistle });
      if (mOut.dispossessed) {
        const isTackle = mOut.dispossessed === 'tackle';
        this.dispossessFlash = isTackle ? 1.0 : 0.65;
        this.audio.playDispossess(mOut.dispossessed);
        this.player.triggerDispossessShake(isTackle ? 1.0 : 0.45);
        this.showToast(
          isTackle ? '공을 뺏겼습니다! (태클)' : '상대 인터셉트! 패스 차단됨',
          'warn',
          1.75
        );
      } else if (mOut.wonBall) {
        this.audio.playWinBall();
        this.showToast(mOut.toast?.msg ?? '볼 탈취 성공!', 'good', mOut.toast?.dur ?? 1.15);
      } else if (mOut.toast) {
        this.showToast(mOut.toast.msg, mOut.toast.tone, mOut.toast.dur ?? 1.4);
      }

      if (mOut.goal) {
        const isHome = mOut.goal.scoredBy === 'home';
        const byUser = mOut.goal.scoredByUser === true;
        const leagueMult = this.match.isLeagueMatch ? 1.0 : 0.5;
        const rawXp = isHome
          ? byUser
            ? 35 + Math.min(10, Math.round(this.styleXpBonus * 0.2))
            : 10
          : 4;
        const xp = Math.max(2, Math.round(rawXp * leagueMult));
        this.leveledUp = this.grantXp(xp, 0, byUser);
        this.showToast(
          isHome
            ? byUser
              ? `GOAL!! ${this.profile.name} 득점! ${this.match.homeScore} - ${this.match.awayScore} (+${xp} XP)`
              : `GOAL!! ${this.match.homeClub.displayName} 득점! ${this.match.homeScore} - ${this.match.awayScore} (+${xp} XP)`
            : `${this.match.awayClub.displayName} 득점... ${this.match.homeScore} - ${this.match.awayScore}`,
          isHome ? 'good' : 'warn',
          2.6
        );
        this.bus.emit('goal', { speedKmh: mOut.goal.speedKmh, distanceM: mOut.goal.distanceM });
      }

      if (mOut.finished) {
        const res = recordCareerMatch(
          this.career,
          this.match.homeClub.id,
          this.match.awayClub.id,
          this.match.homeScore,
          this.match.awayScore,
          this.match.userGoals,
          this.getOvr(),
          this.match.isLeagueMatch
        );
        const matchXpBase =
          this.match.homeScore > this.match.awayScore
            ? 75
            : this.match.homeScore === this.match.awayScore
              ? 40
              : 20;
        const matchXp = Math.round(matchXpBase * (this.match.isLeagueMatch ? 1.0 : 0.5));
        this.lastMatchSummary = {
          homeName: this.match.homeClub.displayName,
          awayName: this.match.awayClub.displayName,
          homeScore: this.match.homeScore,
          awayScore: this.match.awayScore,
          userGoals: this.match.userGoals,
          rating: res.rating,
          spEarned: res.spEarned,
          isLeague: this.match.isLeagueMatch,
          rank: getUserRank(this.career),
          seasonEnded: res.seasonEnded,
          wonTitle: res.wonTitle,
          leagueName: getLeagueDisplayName(this.career.league),
          wagePaidK: res.wagePaidK,
        };
        this.lastGoal = {
          shotSpeedKmh: this.lastShotSpeedKmh,
          shotDistanceM: 0,
          elapsedSec: this.match.durationSec,
          conesPassed: this.match.homeScore,
          totalCones: this.match.awayScore,
          conesKnocked: 0,
          targetHit: null,
          xpEarned: matchXp,
          isCleanRun: this.match.homeScore > this.match.awayScore,
        };
        this.leveledUp = this.grantXp(matchXp, 0, false);
        this.phase = 'complete';
        this.input.setLookEnabled(false);
        this.emitHud();
        return;
      }

      this.ball.syncVisuals(dt, canKick, inputState.chargePressed && canKick);
    } else {
      this.physics.step(
        dt,
        this.player,
        this.ball,
        this.goal,
        this.cones,
        this.stats.dribble,
        skillOverrideBall
      );

      // Active AI Goalkeeper & Defender updates
      const keeperRes = this.keeper.update(dt, this.ball, this.player);
      if (keeperRes.saved) {
        this.audio.playKick(Math.min(1, keeperRes.speed / 26), false);
        this.showToast('골키퍼 선방! 코너나 감아차기(Q/E)를 노려보세요', 'warn', 1.7);
      }

      for (const def of this.defenders) {
        const res = def.update(dt, elapsed, this.player, this.ball);
        if (res.tackled) {
          this.dispossessFlash = 0.9;
          this.audio.playDispossess('tackle');
          this.player.triggerDispossessShake(0.85);
          this.showToast('공을 뺏겼습니다! 개인기나 치달(K)로 돌파하세요', 'warn', 1.55);
        } else if (res.beatCleanly) {
          this.styleXpBonus += 25;
          this.showToast('수비수 돌파! 이제 슛하세요! (+25 XP)', 'good', 1.45);
        }
      }

      this.ball.syncVisuals(dt, canKick, inputState.chargePressed && canKick);
      this.cones.update(dt, elapsed, this.nextGateIndex);

      this.checkConeProgression();
      this.checkPassTargetHit();
      this.checkGoalScored();
    }

    // Throttle HUD DOM updates to ~30Hz for silky performance
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.032) {
      this.hudEmitAccum = 0;
      this.emitHud(inputState.chargePressed && canKick, chargeRatio, inputState.pointerLocked);
    }
  }

  private emitHud(isCharging = false, chargeRatio = 0, pointerLocked = false): void {
    const ballDist = Math.hypot(
      this.ball.pos.x - this.player.pos.x,
      this.ball.pos.z - this.player.pos.z
    );

    // Project ball position into NDC to power the subtle off-screen ball directional indicator
    this.tmpVec.copy(this.ball.pos);
    this.tmpVec.project(this.engine.camera);
    const inFront = this.tmpVec.z < 1 && this.tmpVec.z > -1;
    const onScreen =
      inFront &&
      this.tmpVec.x >= -0.9 &&
      this.tmpVec.x <= 0.9 &&
      this.tmpVec.y >= -0.9 &&
      this.tmpVec.y <= 0.9;

    const totalGates = this.cones.cones.filter((c) => c.config.isGate).length;
    const activePassTarget =
      this.activeDrill.mode === 'pass' && this.activeDrill.passTargets
        ? this.activeDrill.passTargets[this.passTargetIndex] ?? null
        : null;

    const snapshot: HudSnapshot = {
      phase: this.phase,
      drill: this.activeDrill,
      elapsedSec: this.elapsedDrillSec,
      goalsInSet: this.goalsInSet,
      targetGoals: this.activeDrill.targetGoals,
      conesPassed: this.conesPassed,
      totalCones: totalGates,
      conesKnocked: this.conesKnocked,
      nextConeIndex: this.nextGateIndex,
      ballDistanceM: ballDist,
      hasBall: this.ball.inControl,
      isCharging,
      chargeRatio,
      curveInput: this.currentCurveInput,
      stamina: this.player.stamina,
      isSprinting: this.player.isSprinting,
      speedBoostRatio: this.player.getSpeedBoostRatio(),
      lastShotSpeedKmh: this.lastShotSpeedKmh,
      combo: this.combo,
      pointerLocked,
      stats: { ...this.stats },
      profile: { ...this.profile },
      career: { ...this.career, table: { ...this.career.table }, recentResults: [...this.career.recentResults] },
      lastMatchSummary: this.lastMatchSummary ? { ...this.lastMatchSummary } : null,
      lastGoal: this.lastGoal,
      activeSkillId: this.skills.activeId,
      activeSkillName: this.skills.activeName,
      skillCooldownRatio: this.skills.cooldownRatio,
      skillsUsedCount: this.skillsUsedCount,
      playerX: this.player.pos.x,
      playerZ: this.player.pos.z,
      playerYaw: this.player.yaw,
      ballX: this.ball.pos.x,
      ballZ: this.ball.pos.z,
      coneStates: this.match.active
        ? []
        : this.cones.cones.map((c) => ({
            x: c.pos.x,
            z: c.pos.z,
            passed: c.passed,
            knocked: c.knocked,
            isNext: c.config.isGate === true && c.index === this.nextGateIndex && !c.passed,
          })),
      keeperState: !this.match.active && this.keeper.active
        ? { x: this.keeper.pos.x, z: this.keeper.pos.z }
        : null,
      defenderStates: this.match.active
        ? []
        : this.defenders.map((d) => ({
            x: d.pos.x,
            z: d.pos.z,
            stunned: d.isStunned,
          })),
      matchState: this.match.active
        ? {
            active: true,
            homeScore: this.match.homeScore,
            awayScore: this.match.awayScore,
            timeRemainingSec: this.match.timeRemainingSec,
            durationSec: this.match.durationSec,
            userGoals: this.match.userGoals,
            players: this.match.getRadarPlayers(),
            finished: this.match.finished,
            possession: this.match.getPossessionLabel(),
            threatDist: this.match.getThreatDist(),
            homeShort: this.match.homeClub.shortCode,
            awayShort: this.match.awayClub.shortCode,
            homeName: this.match.homeClub.displayName,
            awayName: this.match.awayClub.displayName,
            homeColor: this.match.homeColorCss,
            awayColor: this.match.awayColorCss,
            carrierName: this.match.getCarrierInfo().name,
            carrierOvr: this.match.getCarrierInfo().ovr,
          }
        : null,
      dispossessFlash: this.dispossessFlash,
      passTargetState: !this.match.active && activePassTarget
        ? {
            x: activePassTarget.x,
            z: activePassTarget.z,
            radius: activePassTarget.radius,
            label: activePassTarget.label,
          }
        : null,
      ballIndicatorVisible: this.phase === 'playing' && !onScreen,
      ballScreenX: this.tmpVec.x,
      ballScreenY: this.tmpVec.y,
      ballInFront: inFront,
      toastMessage: this.toastMessage,
      toastTone: this.toastTone,
      leveledUp: this.leveledUp,
    };
    this.onHudUpdate(snapshot);
  }

  dispose(): void {
    this.input.dispose();
    this.engine.dispose();
    this.bus.clear();
  }
}
