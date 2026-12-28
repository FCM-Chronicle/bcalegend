import * as THREE from 'three';
import { BALL, CONE, GOAL, PLAYER, SHOT } from '../core/constants';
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
  MatchPlayStyle,
  PlayerStats,
} from '../core/types';
import { DRILLS, getDrillById } from '../data/drills';
import { PitchEnvironment } from '../world/pitch';
import type { SkyPreset } from '../world/textures';
import { WeatherSystem, type WeatherPreset } from '../world/weather';
import { SoccerGoal } from '../world/goal';
import { ConeCourse } from '../world/cones';
import { SoccerBall } from '../entities/ball';
import { PlayerController } from '../entities/player';
import { PhysicsSystem } from './physics';
import { SkillMoveSystem } from './skillMoves';
import { PassTargetVisual } from '../world/passTarget';
import { DefenderAI, GoalkeeperAI } from '../entities/aiPlayers';
import { MatchModeSystem } from './matchMode';
import { CinematicCutscenePlayer, type CutsceneData } from './cutscene';
import {
  getPlayStyleBonus,
  getSlotIdForPosition,
  loadProfile,
  saveProfile,
  type PlayerProfile,
} from '../core/profile';
import {
  applyWorldPlayerAgingForSeason,
  getClubById,
  getDefaultRivalClub,
  getLeagueDisplayName,
  getStadiumTierForLeague,
  getStadiumTierLabel,
} from '../data/realTeams';
import {
  acceptIncomingOffer,
  attemptCounterOffer,
  attemptTransfer,
  calcMarketValueM,
  calcWageK,
  createInitialCareer,
  ensureAutoCampaigns,
  formatMoneyK,
  getAgePhaseInfo,
  getRetirementChance,
  getCoachCampCostK,
  getExtraTrainingCostK,
  getNextUserFixture,
  getOwnedItemBonuses,
  getRecoveryCareCostK,
  getSkillSessionCostK,
  getSquadRoleInfo,
  getStatUpgradeCost,
  getUserRank,
  loadCareerState,
  MAX_COACH_CAMPS_PER_SEASON,
  MAX_EXTRA_TRAININGS_PER_ROUND,
  MAX_SKILL_SESSIONS_PER_SEASON,
  quickSimCurrentRound,
  recordCareerMatch,
  awardUclTrophyIfChampion,
  awardInternationalTrophyIfChampion,
  generateSeasonBallonDor,
  generateSeasonNxgn50,
  startInternationalCampaign,
  startUclCampaign,
  renewCurrentContract,
  saveCareerState,
  SHOP_ITEMS,
  STARTING_PLAYER_AGE,
  startNextSeason,
  syncUserScorerMeta,
  type CareerState,
} from '../core/career';
import {
  buildSavePayload,
  defaultStats,
  deleteSaveSlot as removeSaveSlot,
  exportSaveToFile,
  listSaveSlots,
  loadControlsSettings,
  loadFromSlot as readSaveSlot,
  loadStats,
  parseSaveFileText,
  saveControlsSettings,
  saveStats,
  saveToSlot as writeSaveSlot,
  type SaveFilePayload,
  type SaveSlotSummary,
} from '../core/saveManager';
import type { SkillMoveId } from '../core/types';
import {
  getNextUserUclFixture,
  getUclPhaseLabel,
  isEuropeanUclLeague,
  isUclMatchDue,
  recordUserUclMatchResult,
} from '../core/ucl';
import {
  getIntlPhaseLabel,
  getNextUserIntlFixture,
  getOrCreateNationalTeamClub,
  isUserCalledUpToNationalTeam,
  recordUserIntlMatchResult,
} from '../core/international';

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
  private readonly cutscene = new CinematicCutscenePlayer();
  private readonly weather = new WeatherSystem();
  private cutsceneHudAccum = 0;
  private skyPreset: SkyPreset = 'day';
  private weatherPreset: WeatherPreset = 'clear';
  private matchPlayStyle: MatchPlayStyle = 'full';
  private hitstopTimer = 0;
  private heartbeatCooldown = 0;
  private pendingRetireReset = false;
  private readonly defenderGroup = new THREE.Group();
  private defenders: DefenderAI[] = [];

  private phase: GamePhase = 'menu';
  private activeDrill: DrillConfig = DRILLS[0];
  private stats: PlayerStats = loadStats();
  private profile: PlayerProfile = loadProfile();
  private career: CareerState = loadCareerState(this.profile.clubId);
  private lastMatchSummary: HudSnapshot['lastMatchSummary'] = null;
  private pkShootoutHandler:
    | ((req: {
        title: string;
        homeName: string;
        awayName: string;
        homeScore: number;
        awayScore: number;
        homeColor: string;
        awayColor: string;
        onComplete: (userWon: boolean, userPk: number, oppPk: number) => void;
      }) => void)
    | null = null;

  setPkShootoutHandler(
    handler: (req: {
      title: string;
      homeName: string;
      awayName: string;
      homeScore: number;
      awayScore: number;
      homeColor: string;
      awayColor: string;
      onComplete: (userWon: boolean, userPk: number, oppPk: number) => void;
    }) => void
  ): void {
    this.pkShootoutHandler = handler;
  }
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
  private userTackleCooldown = 0;
  private drillTimeLimitSec = 0;
  private maxDrillAttempts = -1;
  private attemptsLeft = -1;
  private drillFailedReason: 'timeout' | 'attempts' | null = null;
  private pendingAttemptEndTimer = 0;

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
    this.engine.scene.add(this.cutscene.group);
    this.engine.scene.add(this.weather.group);
    this.engine.scene.add(this.ball.group);

    const controls = loadControlsSettings();
    this.skyPreset = controls.skyPreset;
    this.weatherPreset = controls.weatherPreset;
    this.applyEnvironmentPresets();
    this.input = new InputManager(
      this.engine.canvas,
      {
        onPauseToggle: () => this.togglePause(),
        onFirstInteract: () => this.audio.unlock(),
      },
      controls.mouseSensitivity
    );

    this.match.onPostHit = (speed) => this.audio.playPostHit(speed);
    this.match.onNetHit = (speed) => this.audio.playNetSwish(speed);
    this.wireEvents();
    window.addEventListener('keydown', this.handleGlobalKeyDown);
    this.applyProfile(this.profile);
    this.loadDrill(this.activeDrill.id, false);
    this.emitHud();
    this.engine.start((dt, elapsed) => this.update(dt, elapsed));
  }

  private readonly handleGlobalKeyDown = (e: KeyboardEvent): void => {
    if (this.match.active && this.match.postGoalStage === 'celebration') {
      if (e.code === 'Digit6') this.triggerCelebration('heart');
      else if (e.code === 'Digit7') this.triggerCelebration('pray');
      else if (e.code === 'Digit8') this.triggerCelebration('plane');
      else if (e.code === 'Digit9') this.triggerCelebration('camera');
      else if (e.code === 'Digit0') this.triggerCelebration('olise');
      else if (e.code === 'KeyQ') this.triggerCelebration('mask');
      else if (e.code === 'KeyE') this.triggerCelebration('ring');
      else if (e.code === 'KeyR') this.triggerCelebration('calma');
      else if (e.code === 'KeyT') this.triggerCelebration('shush');
      else if (e.code === 'KeyY') this.triggerCelebration('louder');
      else if (e.code === 'KeyU') this.triggerCelebration('roar');
      else if (e.code === 'KeyI') this.triggerCelebration('jersey');
      else if (e.code === 'KeyO') this.triggerCelebration('point');
    }
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (this.cutscene.isActive() && (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape')) {
      e.preventDefault();
      this.skipCutscene();
      return;
    }
    if (e.code === 'F9') {
      e.preventDefault();
      this.activateCheatOvr88();
    }
  };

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
    const mvMult = getOwnedItemBonuses(this.career).marketValueMult;
    this.career.marketValueM = Math.round(
      calcMarketValueM(
        this.getOvr(),
        this.career.careerGoals,
        this.career.trophies.length,
        avgR,
        this.career.league,
        this.career.age
      ) * mvMult * 10
    ) / 10;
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
      // Preserve player-earned resources/items when switching club before first match!
      const prev = this.career;
      this.career = createInitialCareer(this.profile.clubId, this.profile.name);
      this.career.sp = Math.max(this.career.sp, prev.sp);
      this.career.cashK = Math.max(this.career.cashK, prev.cashK);
      this.career.ownedItems = [...(prev.ownedItems ?? [])];
      this.career.coachCampsUsed = prev.coachCampsUsed;
      this.career.extraTrainingsBought = prev.extraTrainingsBought;
      this.career.recoveryBuffActive = prev.recoveryBuffActive;
      this.career.trainingSessionsLeft = prev.trainingSessionsLeft;
      this.refreshMarketValue();
      saveCareerState(this.career);
    } else {
      syncUserScorerMeta(this.career, this.profile.name, this.profile.clubId);
      saveCareerState(this.career);
    }
    const clubName = getClubById(this.profile.clubId).displayName;
    this.showToast(`${clubName} · ${this.profile.name} (#${this.profile.number} ${this.profile.position}) 입단 완료`, 'good', 1.8);
    this.emitHud();
  }

  allocateStat(stat: 'dribble' | 'shooting' | 'speed' | 'control'): void {
    const curVal = this.stats[stat];
    if (curVal >= 99) return;
    const cost = getStatUpgradeCost(curVal);
    if (this.career.sp < cost) {
      this.showToast(`SP 부족 · 이 구간 강화에는 ${cost} SP가 필요합니다`, 'warn', 1.5);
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
    this.showToast(`${labelMap[stat]} +1 (${this.stats[stat]}) · -${cost} SP`, 'good', 1.2);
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
      this.showToast(`자금 부족 · €${costK}K가 필요합니다`, 'warn', 1.6);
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

  buyExtraTraining(): void {
    const bought = this.career.extraTrainingsBought ?? 0;
    if (bought >= MAX_EXTRA_TRAININGS_PER_ROUND) {
      this.showToast(`이번 라운드 추가 훈련 대관을 모두 사용했습니다. (최대 ${MAX_EXTRA_TRAININGS_PER_ROUND}회)`, 'warn', 1.6);
      this.emitHud();
      return;
    }
    const costK = getExtraTrainingCostK(bought);
    if (this.career.cashK < costK) {
      this.showToast(`자금 부족 · ${formatMoneyK(costK)}가 필요합니다`, 'warn', 1.6);
      this.emitHud();
      return;
    }
    this.career.cashK -= costK;
    this.career.extraTrainingsBought = bought + 1;
    this.career.trainingSessionsLeft = (this.career.trainingSessionsLeft ?? 0) + 1;
    saveCareerState(this.career);
    this.audio.playConePass(4);
    this.showToast(`추가 훈련 시설 대관 완료! 잔여 훈련 ${this.career.trainingSessionsLeft}회 (-${formatMoneyK(costK)})`, 'good', 1.8);
    this.emitHud();
  }

  buyRecoveryCare(): void {
    if (this.career.recoveryBuffActive) {
      this.showToast('이미 다음 경기 회복 케어가 적용되어 있습니다.', 'info', 1.5);
      this.emitHud();
      return;
    }
    const costK = getRecoveryCareCostK();
    if (this.career.cashK < costK) {
      this.showToast(`자금 부족 · ${formatMoneyK(costK)}가 필요합니다`, 'warn', 1.6);
      this.emitHud();
      return;
    }
    this.career.cashK -= costK;
    this.career.recoveryBuffActive = true;
    saveCareerState(this.career);
    this.audio.playConePass(5);
    this.showToast(`회복 케어 완료! 다음 경기 XP +35% · 최상 컨디션 (-${formatMoneyK(costK)})`, 'good', 2.0);
    this.emitHud();
  }

  buySkillSession(): void {
    const used = this.career.skillSessionsUsed ?? 0;
    if (used >= MAX_SKILL_SESSIONS_PER_SEASON) {
      this.showToast(`이번 시즌 집중 스킬 세션을 모두 사용했습니다. (최대 ${MAX_SKILL_SESSIONS_PER_SEASON}회)`, 'warn', 1.6);
      this.emitHud();
      return;
    }
    const costK = getSkillSessionCostK(used);
    if (this.career.cashK < costK) {
      this.showToast(`자금 부족 · ${formatMoneyK(costK)}가 필요합니다`, 'warn', 1.6);
      this.emitHud();
      return;
    }
    this.career.cashK -= costK;
    this.career.skillSessionsUsed = used + 1;
    this.career.sp += 1;
    saveCareerState(this.career);
    this.audio.playConePass(8);
    this.showToast(`스킬 트레이너 집중 세션 완료! +1 SP (-${formatMoneyK(costK)})`, 'good', 2.0);
    this.emitHud();
  }

  buyShopItem(itemId: string): void {
    const item = SHOP_ITEMS.find((it) => it.id === itemId);
    if (!item) return;
    const owned = this.career.ownedItems ?? [];
    if (owned.includes(item.id)) {
      if (item.bootColor !== undefined) {
        this.equipBootItem(item.id);
      }
      return;
    }
    if (this.career.cashK < item.costK) {
      this.showToast(`자금 부족 · ${formatMoneyK(item.costK)}가 필요합니다`, 'warn', 1.6);
      this.emitHud();
      return;
    }
    this.career.cashK -= item.costK;
    this.career.ownedItems = [...owned, item.id];
    if (item.bootColor !== undefined) {
      this.profile.bootColor = item.bootColor;
      this.player.setBootColor(item.bootColor);
      saveProfile(this.profile);
    }
    this.refreshMarketValue();
    saveCareerState(this.career);
    this.audio.playConePass(9);
    this.showToast(`${item.name} 구매 완료! (${item.summary})`, 'good', 2.4);
    this.emitHud();
  }

  equipBootItem(itemId: string): void {
    const item = SHOP_ITEMS.find((it) => it.id === itemId);
    if (!item || item.bootColor === undefined) return;
    if (!(this.career.ownedItems ?? []).includes(item.id)) return;
    this.profile.bootColor = item.bootColor;
    this.player.setBootColor(item.bootColor);
    saveProfile(this.profile);
    this.audio.playConePass(3);
    this.showToast(`${item.name} 장착 완료!`, 'good', 1.4);
    this.emitHud();
  }

  private cssHexToNum(css: string, fallback = 0x1e6de6): number {
    const clean = css.replace('#', '').trim();
    const num = parseInt(clean, 16);
    return Number.isFinite(num) ? num : fallback;
  }

  private playCutsceneSequence(items: CutsceneData[], stadiumTier: 'low' | 'mid' | 'elite'): void {
    if (items.length === 0) return;
    this.audio.unlock();
    this.setTrainingVisible(false);
    this.ball.group.visible = false;
    this.match.setCutsceneStadium(true, stadiumTier);
    this.cutscene.enqueue(items);
    this.input.setLookEnabled(false);
    this.audio.startCrowdAmbience();
    this.audio.playWhistle('goal', true);
    this.emitHud();
  }

  private finishCutscenes(): void {
    this.cutscene.stopAll();
    this.match.setCutsceneStadium(false);
    this.ball.group.visible = true;
    this.setTrainingVisible(!this.match.active);
    if (!this.match.active) {
      this.audio.stopCrowdAmbience();
    }
    this.engine.camera.fov = PLAYER.BASE_FOV;
    this.engine.camera.updateProjectionMatrix();
    if (this.pendingRetireReset) {
      this.pendingRetireReset = false;
      this.match.stopMatch();
      this.setTrainingVisible(true);
      this.resetFullCareer();
      this.showToast('전설적인 커리어를 마치고 은퇴했습니다! 명예의 전당 등재 · 새 커리어가 시작됩니다.', 'good', 4.5);
    }
    this.emitHud();
  }

  retireCareer(): void {
    if (this.cutscene.isActive()) return;
    const club = getClubById(this.career.clubId);
    const tier = getStadiumTierForLeague(club.league, club.ovr);
    const seasonsPlayed = Math.max(1, this.career.season);
    const totalGoals = this.career.careerGoals;
    const totalAssists = this.career.careerAssists ?? 0;
    const trophyCount = this.career.trophies.length;
    this.pendingRetireReset = true;
    this.playCutsceneSequence(
      [
        {
          kind: 'retire',
          kicker: 'LEGENDARY RETIREMENT · THANK YOU',
          title: `${this.profile.name} 은퇴식`,
          subtitle: `만 ${this.career.age}세 · ${seasonsPlayed}시즌 · 통산 ${totalGoals}골 ${totalAssists}도움 · 트로피 ${trophyCount}개`,
          badge: `FAREWELL · ${club.displayName}`,
          clubJerseyHex: this.cssHexToNum(club.kit.jersey, 0x1e6de6),
          clubShortsHex: this.cssHexToNum(club.kit.shorts, 0xf4f7f2),
          clubSockHex: this.cssHexToNum(club.kit.sock, 0x1e6de6),
          clubColorCss: club.kit.jersey,
          accentHex: 0xffd147,
          accentCss: '#ffd147',
          league: club.league,
          userName: this.profile.name,
          bootHex: this.profile.bootColor,
          durationSec: 8.5,
        },
      ],
      tier
    );
  }

  private applyEnvironmentPresets(): void {
    this.engine.applySkyPreset(this.skyPreset);
    this.pitch.setSkyPreset(this.skyPreset);
    this.match.stadium.setSkyPreset(this.skyPreset);
    this.weather.setPreset(this.weatherPreset);
    this.weather.applyFogAdjustment(this.engine.scene, this.engine.getBaseFogDensity());
  }

  setSkyPreset(preset: SkyPreset): void {
    this.skyPreset = preset;
    this.applyEnvironmentPresets();
    saveControlsSettings({
      mouseSensitivity: this.input.getMouseSensitivity(),
      skyPreset: this.skyPreset,
      weatherPreset: this.weatherPreset,
    });
    const labels: Record<SkyPreset, string> = {
      day: '낮 (맑은 하늘)',
      sunset: '노을 (골든아워)',
      night: '밤 (야간 조명)',
      incursion: '인커전 (붉은 차원 충돌)',
    };
    this.showToast(`하늘 테마 변경: ${labels[preset]}`, preset === 'incursion' ? 'warn' : 'info', 2.0);
    this.emitHud();
  }

  setGraphicsQuality(tier: 'ultra_low' | 'low' | 'medium' | 'high'): void {
    this.engine.applyQualityTier(tier, true);
    const labels = {
      ultra_low: '초저전력 (30fps · 발열 최소)',
      low: '낮음 (30fps · 저발열)',
      medium: this.engine.isMobileTouch ? '보통 (40fps)' : '보통 (60fps)',
      high: '높음 (60fps)',
    } as const;
    this.showToast(`그래픽 품질: ${labels[tier]}`, 'info', 1.8);
    this.emitHud();
  }

  setWeatherPreset(preset: WeatherPreset): void {
    this.weatherPreset = preset;
    this.applyEnvironmentPresets();
    saveControlsSettings({
      mouseSensitivity: this.input.getMouseSensitivity(),
      skyPreset: this.skyPreset,
      weatherPreset: this.weatherPreset,
    });
    const labels: Record<WeatherPreset, string> = {
      clear: '화창',
      rain: '비',
      snow: '눈',
      fog: '안개',
    };
    this.showToast(`날씨 변경: ${labels[preset]}`, 'info', 1.8);
    this.engine.requestRender();
    this.emitHud();
  }

  devSetStadiumTier(tier: 'low' | 'mid' | 'elite'): void {
    this.match.stadium.setTier(tier);
    if (!this.match.active) {
      this.setTrainingVisible(false);
      this.match.setCutsceneStadium(true, tier);
    }
    const label = getStadiumTierLabel(tier);
    this.showToast(`개발자 옵션: 경기장 → ${label}`, 'good', 2.0);
    this.engine.requestRender();
    this.emitHud();
  }

  devBumpAge(delta: number): void {
    this.career.age = Math.max(16, Math.min(45, (this.career.age ?? 18) + delta));
    this.refreshMarketValue();
    saveCareerState(this.career);
    this.showToast(`개발자 옵션: 선수 나이 → 만 ${this.career.age}세`, 'info', 1.8);
    this.emitHud();
  }

  devPreviewCutscene(
    kind:
      | 'transfer'
      | 'title'
      | 'golden_boot'
      | 'assist_king'
      | 'retire'
      | 'treble'
      | 'ballon_dor'
      | 'nxgn'
      | 'intl_title'
  ): void {
    const club = getClubById(this.career.clubId);
    const tier = getStadiumTierForLeague(club.league, club.ovr);
    const base = {
      clubJerseyHex: this.cssHexToNum(club.kit.jersey, 0x1e6de6),
      clubShortsHex: this.cssHexToNum(club.kit.shorts, 0xf4f7f2),
      clubSockHex: this.cssHexToNum(club.kit.sock, 0x1e6de6),
      clubColorCss: club.kit.jersey,
      league: club.league,
      userName: this.profile.name,
      bootHex: this.profile.bootColor,
      badge: `DEV PREVIEW · S${this.career.season}`,
    };

    if (kind === 'ballon_dor') {
      this.playBallonDor3DCutscene(
        this.profile.name,
        this.career.clubId,
        this.career.season,
        `시즌 ${Math.max(20, this.career.seasonGoals)}골 ${Math.max(10, this.career.seasonAssists ?? 0)}도움 · 세계 최고의 선수 (미리보기)`
      );
      return;
    }

    if (kind === 'nxgn') {
      this.playNxgn3DCutscene(
        this.profile.name,
        this.career.clubId,
        this.career.season,
        1,
        this.career.age,
        this.getOvr()
      );
      return;
    }

    if (kind === 'intl_title') {
      this.playIntlTitle3DCutscene('FIFA 월드컵', 'KOR', this.career.season, 5, 3);
      return;
    }

    if (kind === 'transfer') {
      const target = getClubById('Bundesliga::FC Bayern München');
      this.playCutsceneSequence(
        [
          {
            kind: 'transfer',
            kicker: 'OFFICIAL TRANSFER · DEV PREVIEW',
            title: `WELCOME TO ${target.displayName}`,
            subtitle: `${this.profile.name} (#${this.profile.number} ${this.profile.position}) · OVR ${this.getOvr()} · 메가 아레나 입성`,
            badge: 'DEV PREVIEW · BUNDESLIGA',
            clubJerseyHex: this.cssHexToNum(target.kit.jersey, 0xdc052d),
            clubShortsHex: this.cssHexToNum(target.kit.shorts, 0xf4f7f2),
            clubSockHex: this.cssHexToNum(target.kit.sock, 0xdc052d),
            clubColorCss: target.kit.jersey,
            accentHex: 0xffd147,
            accentCss: '#ffd147',
            league: target.league,
            userName: this.profile.name,
            bootHex: this.profile.bootColor,
            durationSec: 6.8,
          },
        ],
        'elite'
      );
      return;
    }

    if (kind === 'retire') {
      this.pendingRetireReset = false;
      this.playCutsceneSequence(
        [
          {
            ...base,
            kind: 'retire',
            kicker: 'LEGENDARY RETIREMENT · DEV PREVIEW',
            title: `${this.profile.name} 은퇴식`,
            subtitle: `만 ${this.career.age}세 · ${this.career.season}시즌 · 통산 ${this.career.careerGoals}골 ${this.career.careerAssists ?? 0}도움 · 트로피 ${this.career.trophies.length}개`,
            accentHex: 0xffd147,
            accentCss: '#ffd147',
            durationSec: 8.5,
          },
        ],
        tier
      );
      return;
    }

    const items: CutsceneData[] = [];
    if (kind === 'title' || kind === 'treble') {
      items.push({
        ...base,
        kind: 'title',
        kicker: '리그 우승',
        title: `${getLeagueDisplayName(this.career.league)} 우승`,
        subtitle: `${club.displayName} · S${this.career.season} 챔피언 등극 (미리보기)`,
        accentHex: 0xffd147,
        accentCss: '#ffd147',
        durationSec: 7.2,
      });
    }
    if (kind === 'golden_boot' || kind === 'treble') {
      items.push({
        ...base,
        kind: 'golden_boot',
        kicker: '득점왕',
        title: `${getLeagueDisplayName(this.career.league)} 득점왕`,
        subtitle: `${this.profile.name} (#${this.profile.number}) · 시즌 ${Math.max(12, this.career.seasonGoals)}골 달성`,
        accentHex: 0xffb703,
        accentCss: '#ffb703',
        durationSec: 6.2,
      });
    }
    if (kind === 'assist_king' || kind === 'treble') {
      items.push({
        ...base,
        kind: 'assist_king',
        kicker: '도움왕',
        title: `${getLeagueDisplayName(this.career.league)} 도움왕`,
        subtitle: `${this.profile.name} (#${this.profile.number}) · 시즌 ${Math.max(10, this.career.seasonAssists ?? 0)}도움 달성`,
        accentHex: 0x38bdf8,
        accentCss: '#38bdf8',
        durationSec: 6.2,
      });
    }
    this.playCutsceneSequence(items, tier);
  }

  playBallonDor3DCutscene(
    winnerName: string,
    clubId: string,
    season: number,
    subtitle: string
  ): void {
    const club = getClubById(clubId);
    this.playCutsceneSequence(
      [
        {
          kind: 'ballon_dor',
          kicker: "BALLON D'OR WINNER",
          title: `${winnerName}`,
          subtitle,
          badge: `S${season} · BALLON D'OR`,
          clubJerseyHex: this.cssHexToNum(club.kit.jersey, 0x111827),
          clubShortsHex: this.cssHexToNum(club.kit.shorts, 0x111827),
          clubSockHex: this.cssHexToNum(club.kit.sock, 0xffd147),
          clubColorCss: club.kit.jersey,
          accentHex: 0xffd166,
          accentCss: '#ffd166',
          league: club.league,
          userName: winnerName,
          bootHex: this.profile.bootColor,
          durationSec: 7.5,
        },
      ],
      'elite'
    );
  }

  playNxgn3DCutscene(
    entryName: string,
    clubId: string,
    season: number,
    rank: number,
    age: number,
    ovr: number
  ): void {
    const club = getClubById(clubId);
    this.playCutsceneSequence(
      [
        {
          kind: 'nxgn',
          kicker: `NXGN 50 · WORLD #${rank}`,
          title: `${entryName}`,
          subtitle: `${club.displayName} · 만 ${age}세 · OVR ${ovr} · 차세대 월드클래스 유망주`,
          badge: `S${season} · NXGN WONDERKID`,
          clubJerseyHex: this.cssHexToNum(club.kit.jersey, 0x10b981),
          clubShortsHex: this.cssHexToNum(club.kit.shorts, 0x111827),
          clubSockHex: this.cssHexToNum(club.kit.sock, 0x34d399),
          clubColorCss: club.kit.jersey,
          accentHex: 0x34d399,
          accentCss: '#34d399',
          league: club.league,
          userName: entryName,
          bootHex: this.profile.bootColor,
          durationSec: 6.5,
        },
      ],
      'elite'
    );
  }

  playIntlTitle3DCutscene(
    competitionName: string,
    nationCode: string,
    season: number,
    userGoals: number,
    userAssists: number
  ): void {
    const natClub = getOrCreateNationalTeamClub(nationCode);
    this.playCutsceneSequence(
      [
        {
          kind: 'intl_title',
          kicker: `${competitionName} CHAMPION`,
          title: `${natClub.displayName} 우승!`,
          subtitle: `${this.profile.name} (#${this.profile.number}) · 대회 ${userGoals}골 ${userAssists}도움 · 정상 등극`,
          badge: `S${season} · ${competitionName}`,
          clubJerseyHex: this.cssHexToNum(natClub.kit.jersey, 0xd61f38),
          clubShortsHex: this.cssHexToNum(natClub.kit.shorts, 0x151922),
          clubSockHex: this.cssHexToNum(natClub.kit.sock, 0xd61f38),
          clubColorCss: natClub.kit.jersey,
          accentHex: 0xffd147,
          accentCss: '#ffd147',
          league: 'International',
          userName: this.profile.name,
          bootHex: this.profile.bootColor,
          durationSec: 8.2,
        },
      ],
      'elite'
    );
  }

  skipCutscene(): void {
    if (!this.cutscene.isActive()) return;
    const stillActive = this.cutscene.skipCurrent();
    if (!stillActive) {
      this.finishCutscenes();
    } else {
      this.audio.playWhistle('goal');
      this.emitHud();
    }
  }

  private buildSeasonAwardCutscenes(summary: NonNullable<CareerState['pendingSeasonSummary']>): CutsceneData[] {
    const club = getClubById(this.career.clubId);
    const items: CutsceneData[] = [];
    const jerseyHex = this.cssHexToNum(club.kit.jersey, 0x1e6de6);
    const shortsHex = this.cssHexToNum(club.kit.shorts, 0xf4f7f2);
    const sockHex = this.cssHexToNum(club.kit.sock, 0x1e6de6);
    const base = {
      clubJerseyHex: jerseyHex,
      clubShortsHex: shortsHex,
      clubSockHex: sockHex,
      clubColorCss: club.kit.jersey,
      league: club.league,
      userName: this.profile.name,
      bootHex: this.profile.bootColor,
      badge: `S${summary.season} · ${summary.leagueName}`,
    };

    if (summary.wonTitle) {
      items.push({
        ...base,
        kind: 'title',
        kicker: '리그 우승',
        title: `${summary.leagueName} 우승`,
        subtitle: `${club.displayName} · ${summary.w}승 ${summary.d}무 ${summary.l}패 (승점 ${summary.pts}) · 평점 ${summary.avgRating.toFixed(1)}`,
        accentHex: 0xffd147,
        accentCss: '#ffd147',
        durationSec: 7.2,
      });
    }
    if (summary.wonGoldenBoot) {
      items.push({
        ...base,
        kind: 'golden_boot',
        kicker: '득점왕',
        title: `${summary.leagueName} 득점왕`,
        subtitle: `${this.profile.name} (#${this.profile.number}) · 시즌 ${summary.userGoals}골 달성`,
        accentHex: 0xffb703,
        accentCss: '#ffb703',
        durationSec: 6.2,
      });
    }
    if (summary.wonAssistKing) {
      items.push({
        ...base,
        kind: 'assist_king',
        kicker: '도움왕',
        title: `${summary.leagueName} 도움왕`,
        subtitle: `${this.profile.name} (#${this.profile.number}) · 시즌 ${summary.userAssists}도움 달성`,
        accentHex: 0x38bdf8,
        accentCss: '#38bdf8',
        durationSec: 6.2,
      });
    }
    return items;
  }

  private playTransferMoveResult(res: ReturnType<typeof attemptTransfer>): void {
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

    // Launch dramatic 3D Transfer Unveiling cutscene in the NEW club's stadium!
    const tier = getStadiumTierForLeague(this.career.league, target.ovr);
    this.playCutsceneSequence(
      [
        {
          kind: 'transfer',
          kicker: 'OFFICIAL TRANSFER · HERE WE GO',
          title: `WELCOME TO ${target.displayName}`,
          subtitle: `${this.profile.name} (#${this.profile.number} ${this.profile.position}) · OVR ${this.getOvr()} · 계약금 €${res.signingBonusK ?? 0}K · 주급 €${this.career.wageK}K`,
          badge: `${getLeagueDisplayName(this.career.league)} · ${getStadiumTierLabel(tier)}`,
          clubJerseyHex: this.cssHexToNum(target.kit.jersey, 0x1e6de6),
          clubShortsHex: this.cssHexToNum(target.kit.shorts, 0xf4f7f2),
          clubSockHex: this.cssHexToNum(target.kit.sock, 0x1e6de6),
          clubColorCss: target.kit.jersey,
          accentHex: 0xffd147,
          accentCss: '#ffd147',
          league: this.career.league,
          userName: this.profile.name,
          bootHex: this.profile.bootColor,
          durationSec: 6.8,
        },
      ],
      tier
    );
    this.showToast(
      `${res.reason}${res.seasonResetNote ? ` · ${res.seasonResetNote}` : ''}`,
      'good',
      3.5
    );
    this.emitHud();
  }

  acceptTransfer(clubId: string): void {
    const res = acceptIncomingOffer(this.career, clubId, this.getOvr(), this.profile.name);
    this.playTransferMoveResult(res);
  }

  sendCounterOffer(clubId: string): void {
    const res = attemptCounterOffer(this.career, clubId, this.getOvr(), this.profile.name);
    this.playTransferMoveResult(res);
  }

  renewContract(): void {
    const res = renewCurrentContract(this.career, this.getOvr());
    if (!res.ok) {
      this.showToast(res.reason, 'warn', 2.2);
      this.emitHud();
      return;
    }
    this.audio.playWinBall();
    this.showToast(res.reason, 'good', 3.0);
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
      `시뮬: ${res.homeGoals}:${res.awayGoals} (${res.oppName}) · ${res.userGoals}골 ${res.userAssists}도움 · +${xp}XP · +€${res.wagePaidK}K`,
      res.homeGoals >= res.awayGoals ? 'good' : 'warn',
      2.4
    );
    if (res.seasonSummary) {
      const awards = this.buildSeasonAwardCutscenes(res.seasonSummary);
      if (awards.length > 0) {
        const homeClub = getClubById(this.career.clubId);
        this.playCutsceneSequence(awards, getStadiumTierForLeague(homeClub.league, homeClub.ovr));
      }
    }
    this.emitHud();
  }

  dismissSeasonSummary(): void {
    this.career.pendingSeasonSummary = null;
    saveCareerState(this.career);
    this.emitHud();
  }

  advanceNextSeason(): void {
    startNextSeason(this.career, this.profile.name, this.getOvr());
    const age = this.career.age;
    const phase = getAgePhaseInfo(age);

    // Random retirement OX check each season for older players
    const retireChance = getRetirementChance(age);
    if (retireChance > 0 && Math.random() < retireChance) {
      const pct = Math.round(retireChance * 100);
      this.showToast(
        `만 ${age}세 은퇴 심사 결과: 은퇴(O) 확정 (${pct}% 확률) · 은퇴식을 진행합니다.`,
        'info',
        3.8
      );
      this.emitHud();
      this.retireCareer();
      return;
    }

    let changeNote = '';
    const statKeys: Array<'speed' | 'dribble' | 'shooting' | 'control'> = [
      'speed',
      'dribble',
      'shooting',
      'control',
    ];
    const statLabels: Record<'speed' | 'dribble' | 'shooting' | 'control', string> = {
      speed: 'SPD',
      dribble: 'DRI',
      shooting: 'SHO',
      control: 'PAS',
    };

    if (age <= 25) {
      // Natural season growth for young/developing players
      const growthPoints = age <= 21 ? 2 + (Math.random() < 0.6 ? 1 : 0) : 1 + (Math.random() < 0.45 ? 1 : 0);
      const deltas: Partial<Record<'speed' | 'dribble' | 'shooting' | 'control', number>> = {};
      for (let i = 0; i < growthPoints; i++) {
        const k = statKeys[Math.floor(Math.random() * statKeys.length)];
        if (this.stats[k] < 99) {
          this.stats[k] += 1;
          deltas[k] = (deltas[k] ?? 0) + 1;
        }
      }
      const parts = statKeys
        .filter((k) => (deltas[k] ?? 0) > 0)
        .map((k) => `${statLabels[k]} +${deltas[k]}`);
      if (parts.length > 0) {
        changeNote = ` · ${phase.label} 성장 (${parts.join(', ')})`;
        saveStats(this.stats);
        this.refreshMarketValue();
        saveCareerState(this.career);
      }
    } else if (age >= 32) {
      // Aging decline for veterans and older players
      const beforeSpd = this.stats.speed;
      const beforeDri = this.stats.dribble;
      const beforeSho = this.stats.shooting;
      const beforeCtl = this.stats.control;

      const spdDrop = age >= 36 ? 2 : 1;
      this.stats.speed = Math.max(50, this.stats.speed - spdDrop);
      if (age >= 34) {
        this.stats.dribble = Math.max(50, this.stats.dribble - 1);
        this.stats.control = Math.max(50, this.stats.control - 1);
      }
      if (age >= 36) {
        this.stats.shooting = Math.max(50, this.stats.shooting - 1);
      }

      const parts: string[] = [];
      if (this.stats.speed < beforeSpd) parts.push(`SPD -${beforeSpd - this.stats.speed}`);
      if (this.stats.dribble < beforeDri) parts.push(`DRI -${beforeDri - this.stats.dribble}`);
      if (this.stats.shooting < beforeSho) parts.push(`SHO -${beforeSho - this.stats.shooting}`);
      if (this.stats.control < beforeCtl) parts.push(`PAS -${beforeCtl - this.stats.control}`);

      if (parts.length > 0) {
        changeNote = ` · ${age >= 34 ? '노화 하락' : '베테랑 에이징'} (${parts.join(', ')})`;
      }
      saveStats(this.stats);
      this.refreshMarketValue();
      saveCareerState(this.career);
    }

    const retireNote =
      retireChance > 0 ? ` · 은퇴 심사 통과(X, 현역 연장)` : '';

    this.showToast(
      `시즌 ${this.career.season} 개막! · ${age}세 (${phase.label})${changeNote}${retireNote}`,
      'good',
      3.0
    );
    this.emitHud();
  }

  activateCheatOvr88(): void {
    this.audio.unlock();
    this.stats.dribble = 88;
    this.stats.shooting = 88;
    this.stats.speed = 88;
    this.stats.control = 88;
    this.career.sp = Math.max(this.career.sp, 5);
    saveStats(this.stats);

    const homeClub = getClubById(this.career.clubId);
    const homeTier = getStadiumTierForLeague(homeClub.league, homeClub.ovr);
    let arenaNote = '';
    if (this.match.active) {
      this.match.stadium.setTier('elite');
      arenaNote = ' · 현재 경기장 메가 아레나로 전환!';
    } else if (homeTier !== 'elite') {
      this.profile = { ...this.profile, opponentClubId: 'Bundesliga::FC Bayern München' };
      saveProfile(this.profile);
      arenaNote = ' · 친선전 상대 → FC 바이에른 뮌헨 (메가 아레나)';
    }

    this.refreshMarketValue();
    saveCareerState(this.career);
    this.audio.playWhistle('goal');
    this.showToast(`치트 적용 · OVR 88 달성 (DRI/SHO/SPD/PAS 88)${arenaNote}`, 'good', 3.5);
    this.emitHud();
  }

  resetFullCareer(): void {
    this.stats = defaultStats();
    saveStats(this.stats);
    this.career = createInitialCareer(this.profile.clubId, this.profile.name);
    saveCareerState(this.career);
    this.lastMatchSummary = null;
    this.showToast('새 커리어를 시작했습니다 (+2 SP 지급)', 'info', 2.0);
    this.emitHud();
  }

  private applySavePayload(payload: SaveFilePayload): void {
    this.profile = { ...payload.profile, configured: true };
    this.stats = { ...payload.stats };
    this.career = {
      ...payload.career,
      age:
        typeof payload.career.age === 'number' && Number.isFinite(payload.career.age)
          ? Math.max(16, Math.round(payload.career.age))
          : STARTING_PLAYER_AGE + Math.max(0, (payload.career.season ?? 1) - 1),
    };
    saveProfile(this.profile);
    saveStats(this.stats);
    saveCareerState(this.career);
    this.applyProfile(this.profile);
    syncUserScorerMeta(this.career, this.profile.name, this.profile.clubId);
    this.refreshMarketValue();
    saveCareerState(this.career);
    this.lastMatchSummary = null;
    if (this.match.active) {
      this.match.stopMatch();
      this.setTrainingVisible(true);
    }
    this.phase = 'menu';
    this.input.setLookEnabled(false);
    this.resetAttempt();
  }

  exportSaveFile(): string {
    const payload = buildSavePayload(this.profile, this.stats, this.career);
    const filename = exportSaveToFile(payload);
    this.showToast(`세이브 파일 저장 완료 (${filename})`, 'good', 2.6);
    this.emitHud();
    return filename;
  }

  importSaveFileText(rawText: string): { ok: boolean; message: string } {
    const parsed = parseSaveFileText(rawText);
    if (!parsed.ok) {
      this.showToast(parsed.error, 'warn', 2.6);
      this.emitHud();
      return { ok: false, message: parsed.error };
    }
    this.applySavePayload(parsed.payload);
    const clubName = getClubById(this.career.clubId).displayName;
    const msg = `불러오기 완료! ${clubName} · ${this.profile.name} (S${this.career.season} R${this.career.round})`;
    this.showToast(msg, 'good', 2.8);
    this.emitHud();
    return { ok: true, message: msg };
  }

  getSaveSlots(): Array<SaveSlotSummary | null> {
    return listSaveSlots();
  }

  saveToSlot(slotIndex: number): SaveSlotSummary {
    const summary = writeSaveSlot(slotIndex, this.profile, this.stats, this.career);
    this.showToast(`슬롯 ${slotIndex + 1}에 저장했습니다`, 'good', 2.0);
    this.emitHud();
    return summary;
  }

  loadFromSlot(slotIndex: number): boolean {
    const payload = readSaveSlot(slotIndex);
    if (!payload) {
      this.showToast(`슬롯 ${slotIndex + 1}이 비어 있습니다.`, 'warn', 1.8);
      this.emitHud();
      return false;
    }
    this.applySavePayload(payload);
    const clubName = getClubById(this.career.clubId).displayName;
    this.showToast(`슬롯 ${slotIndex + 1} 불러오기 완료 (${clubName} · ${this.profile.name})`, 'good', 2.4);
    this.emitHud();
    return true;
  }

  deleteSaveSlot(slotIndex: number): void {
    removeSaveSlot(slotIndex);
    this.showToast(`슬롯 ${slotIndex + 1} 삭제됨`, 'info', 1.6);
    this.emitHud();
  }

  setMouseSensitivity(mult: number): void {
    const clamped = Math.max(0.4, Math.min(2.2, mult));
    this.input.setMouseSensitivity(clamped);
    saveControlsSettings({
      mouseSensitivity: clamped,
      skyPreset: this.skyPreset,
      weatherPreset: this.weatherPreset,
    });
    this.emitHud();
  }

  getMouseSensitivity(): number {
    return this.input.getMouseSensitivity();
  }

  private wireEvents(): void {
    this.bus.on('kick', ({ power, isPass }) => this.audio.playKick(power, isPass));
    this.bus.on('dribbleTouch', ({ speed }) => this.audio.playDribble(speed));
    this.bus.on('skillMove', ({ id, name }) => {
      this.audio.playSkillMove(id);
      this.showToast(`개인기 · ${name}`, 'good', 1.15);
    });
    this.bus.on('conePass', ({ combo }) => this.audio.playConePass(combo));
    this.bus.on('coneHit', ({ speed }) => {
      this.audio.playConeHit(speed);
      this.conesKnocked += 1;
      this.combo = 0;
      this.showToast('콘 충돌', 'warn', 1.15);
    });
    this.bus.on('postHit', ({ speed }) => {
      this.audio.playPostHit(speed);
      if (speed > 4) {
        this.audio.playCrowdReact('chance');
        this.showToast('골대 강타', 'warn', 1.3);
      }
    });
    this.bus.on('netHit', ({ speed }) => this.audio.playNetSwish(speed));
    this.bus.on('whistle', ({ kind, isHomeGoal }) => this.audio.playWhistle(kind, isHomeGoal ?? true));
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

  setMatchPlayStyle(style: MatchPlayStyle): void {
    this.matchPlayStyle = style;
    this.emitHud();
  }

  startSecondHalf(): void {
    if (!this.match.active || !this.match.halftime) return;
    this.match.startSecondHalf(this.player, this.ball);
    this.input.setLookEnabled(true);
    this.input.requestPointerLock();
    this.bus.emit('whistle', { kind: 'start' });
    this.emitHud();
  }

  startLeagueMatch(): void {
    this.activeUclFixtureId = null;
    this.activeIntlFixtureId = null;
    if (isEuropeanUclLeague(this.career.league) && isUclMatchDue(this.career.ucl, this.career.round, this.career.totalRounds)) {
      this.startUclMatch();
      return;
    }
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

  private activeUclFixtureId: string | null = null;
  private activeIntlFixtureId: string | null = null;

  startUcl(): void {
    startUclCampaign(this.career);
    this.emitHud();
  }

  startUclMatch(onBeforeFirstMatch?: (proceed: () => void) => void): void {
    if (!isEuropeanUclLeague(this.career.league)) {
      this.career.ucl = undefined;
      this.emitHud();
      return;
    }
    if (!this.career.ucl || this.career.ucl.completed || this.career.ucl.season !== this.career.season) {
      startUclCampaign(this.career);
    }
    const ucl = this.career.ucl;
    if (!ucl) {
      this.emitHud();
      return;
    }
    const fix = getNextUserUclFixture(ucl);
    if (!fix) {
      this.emitHud();
      return;
    }
    const oppId = fix.homeId === ucl.userClubId ? fix.awayId : fix.homeId;
    const isFirstUclMatch =
      ucl.phase === 'league' && ucl.leagueRound === 1 && ucl.recentLogs.length === 0;
    const launch = () => {
      this.activeIntlFixtureId = null;
      this.activeUclFixtureId = fix.id;
      this.profile = { ...this.profile, opponentClubId: oppId };
      saveProfile(this.profile);
      this.startMatch(false);
    };
    if (isFirstUclMatch && onBeforeFirstMatch) {
      onBeforeFirstMatch(launch);
    } else {
      launch();
    }
  }

  startDevInternationalCampaign(competition: 'asian_cup' | 'world_cup'): void {
    this.activateCheatOvr88();
    this.career.season = competition === 'asian_cup' ? 2 : 4;
    this.career.age =
      competition === 'asian_cup' ? STARTING_PLAYER_AGE + 1 : STARTING_PLAYER_AGE + 3;
    applyWorldPlayerAgingForSeason(this.career.season);
    this.career.globalSeasonSim = undefined;
    this.career.ballonDorRanking = undefined;
    this.career.ballonDorSeason = undefined;
    this.career.ballonDorCeremonyShownSeason = undefined;
    this.career.nxgnRanking = undefined;
    this.career.nxgnSeason = undefined;
    this.career.nxgnCeremonyShownSeason = undefined;
    const check = isUserCalledUpToNationalTeam(
      this.profile.position,
      Math.max(88, this.getOvr()),
      'KOR'
    );
    startInternationalCampaign(this.career, { ...check, calledUp: true });
    saveCareerState(this.career);
    this.emitHud();
  }

  startIntlMatch(): void {
    if (!this.career.international || this.career.international.season !== this.career.season) {
      ensureAutoCampaigns(this.career, this.profile.position, this.getOvr());
    }
    const intl = this.career.international;
    if (!intl || intl.completed || intl.season !== this.career.season) {
      this.showToast('진행 중인 국가대표 대회가 없습니다.', 'warn', 2.0);
      this.emitHud();
      return;
    }
    if (intl.userCalledUp === false) {
      this.showToast('이번 대회는 대표팀 미발탁 상태입니다. 시뮬레이션으로 진행하세요.', 'warn', 2.6);
      this.emitHud();
      return;
    }
    const fix = getNextUserIntlFixture(intl);
    if (!fix) {
      this.showToast('더 이상 남은 대표팀 경기가 없습니다.', 'info', 2.0);
      this.emitHud();
      return;
    }
    const oppCode = fix.homeCode === intl.userNationCode ? fix.awayCode : fix.homeCode;
    const userClub = getOrCreateNationalTeamClub(intl.userNationCode);
    const oppClub = getOrCreateNationalTeamClub(oppCode);
    const phaseLabel = getIntlPhaseLabel(intl.phase, intl.groupRound);
    this.activeUclFixtureId = null;
    this.activeIntlFixtureId = fix.id;
    this.startMatch(false, userClub.id, oppClub.id, `${intl.competitionName} · ${phaseLabel}`);
  }

  /** Picks a distinct sky/weather/turf mood per fixture so every match feels visually fresh! */
  private rollMatchAtmosphere(homeClub: { kit: { jersey: string } }, awayClub: { kit: { jersey: string } }): string {
    const seed =
      (this.career.season * 131 + this.career.round * 37 + Math.floor(Math.random() * 997)) % 100;
    const matchSky: SkyPreset = seed < 36 ? 'day' : seed < 66 ? 'sunset' : 'night';
    const wRoll = Math.random();
    const matchWeather: WeatherPreset =
      matchSky === 'night'
        ? (wRoll < 0.45 ? 'clear' : wRoll < 0.78 ? 'rain' : wRoll < 0.9 ? 'fog' : 'snow')
        : matchSky === 'sunset'
          ? (wRoll < 0.68 ? 'clear' : wRoll < 0.85 ? 'fog' : 'rain')
          : (wRoll < 0.64 ? 'clear' : wRoll < 0.82 ? 'rain' : wRoll < 0.92 ? 'snow' : 'fog');

    // Apply temporarily for this match without overwriting the user's saved default
    this.engine.applySkyPreset(matchSky);
    this.pitch.setSkyPreset(matchSky);
    this.match.stadium.setSkyPreset(matchSky);
    this.weather.setPreset(matchWeather);
    this.weather.applyFogAdjustment(this.engine.scene, this.engine.getBaseFogDensity());

    // Distinct turf hue & club-colored LED fascia ribbons!
    const turfTint =
      matchWeather === 'snow'
        ? 0xdcebe2
        : matchWeather === 'rain'
          ? 0x7cb88b
          : matchSky === 'sunset'
            ? 0xbfd493
            : matchSky === 'night'
              ? 0x89bfa0
              : [0xffffff, 0xe8f5dc, 0xd8f0e2, 0xf2f0d4][seed % 4];
    const parseCssHex = (css: string, fallback: number) => {
      const clean = css.replace('#', '');
      const val = parseInt(clean, 16);
      return Number.isFinite(val) ? val : fallback;
    };
    this.match.stadium.applyMatchTheme(
      turfTint,
      parseCssHex(homeClub.kit.jersey, 0x3d9dff),
      parseCssHex(awayClub.kit.jersey, 0xff5a1f)
    );

    const skyLabel = matchSky === 'night' ? '밤' : matchSky === 'sunset' ? '노을' : '낮';
    const wLabel =
      matchWeather === 'rain' ? '비' : matchWeather === 'snow' ? '눈' : matchWeather === 'fog' ? '안개' : '맑음';
    return `${skyLabel}·${wLabel}`;
  }

  startMatch(
    isLeague = false,
    homeClubIdOverride?: string,
    oppClubIdOverride?: string,
    customLabel?: string
  ): void {
    try {
      this.audio.unlock();
    } catch {
      /* ignore WebView audio unlock errors */
    }
    this.setTrainingVisible(false);
    this.lastMatchSummary = null;
    const slotId = getSlotIdForPosition(this.profile.position);
    const homeClub = getClubById(homeClubIdOverride ?? this.profile.clubId);
    const oppClub = oppClubIdOverride
      ? getClubById(oppClubIdOverride)
      : this.profile.opponentClubId && this.profile.opponentClubId !== homeClub.id
        ? getClubById(this.profile.opponentClubId)
        : getDefaultRivalClub(homeClub.id);
    const squadRoleInfo = getSquadRoleInfo(this.career, this.getOvr());
    this.match.startMatch(
      this.player,
      this.ball,
      slotId,
      homeClub.id,
      oppClub.id,
      isLeague,
      squadRoleInfo,
      this.profile.bootColor,
      this.profile.name,
      this.matchPlayStyle
    );
    const atmoTag = this.rollMatchAtmosphere(homeClub, oppClub);
    this.phase = 'playing';
    this.input.setLookEnabled(true);
    this.input.requestPointerLock();
    try {
      this.audio.startCrowdAmbience();
    } catch {
      /* ignore WebView audio ambience errors */
    }
    this.bus.emit('whistle', { kind: 'start' });
    const stadiumLabel = getStadiumTierLabel(this.match.stadium.getTier());
    const subBanner = this.match.preMatchSimText ? ` · ${this.match.preMatchSimText}` : '';
    this.showToast(
      customLabel
        ? `${customLabel} [${stadiumLabel} · ${atmoTag}] · ${homeClub.displayName} vs ${oppClub.displayName}`
        : isLeague
          ? `${getLeagueDisplayName(this.career.league)} R${this.career.round} [${stadiumLabel} · ${atmoTag}]${subBanner}`
          : `친선전 [${stadiumLabel} · ${atmoTag}] · ${homeClub.displayName} vs ${oppClub.displayName}`,
      'good',
      3.8
    );
    this.emitHud();
  }

  triggerCelebration(move: 'slide' | 'siuuu' | 'fist' | 'ears' | 'arms' | 'heart' | 'pray' | 'plane' | 'camera' | 'olise' | 'mask' | 'mask_slide' | 'ring' | 'calma' | 'shush' | 'louder' | 'roar' | 'jersey' | 'point'): void {
    if (!this.match.active || this.match.postGoalStage !== 'celebration') return;
    this.match.triggerCelebration(move);
    if (move === 'siuuu' || move === 'plane') {
      this.audio.playCrowdReact('chance');
    } else {
      this.audio.playCrowdReact('tackle');
    }
    this.emitHud();
  }

  skipPostGoal(): void {
    if (!this.match.active || this.match.postGoalStage === 'none') return;
    this.match.skipPostGoal(this.player, this.ball);
    this.emitHud();
  }

  private replayRecorder: MediaRecorder | null = null;
  private replayChunks: Blob[] = [];

  exportReplayVideo(): void {
    if (!this.match.active || this.match.postGoalStage !== 'replay') {
      this.showToast('리플레이 재생 중에만 저장할 수 있습니다.', 'warn', 1.8);
      return;
    }
    if (this.match.replayExportActive) {
      this.showToast('이미 리플레이 녹화 중입니다...', 'info', 1.4);
      return;
    }
    const canvas = this.engine.renderer.domElement;
    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      this.showToast('이 기기/브라우저에서는 영상 녹화를 지원하지 않습니다.', 'warn', 2.4);
      return;
    }
    let stream: MediaStream;
    try {
      stream = canvas.captureStream(30);
    } catch {
      this.showToast('화면 캡처를 시작하지 못했습니다.', 'warn', 2.2);
      return;
    }
    const mimeCandidates = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    let recorder: MediaRecorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      this.showToast('영상 인코더를 시작하지 못했습니다.', 'warn', 2.2);
      return;
    }

    this.replayChunks = [];
    this.replayRecorder = recorder;
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.replayChunks.push(ev.data);
      }
    };
    recorder.onstop = () => {
      try {
        const blob = new Blob(this.replayChunks, { type: mimeType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `bcalegend-goal-replay-${Date.now()}.webm`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        this.showToast('리플레이 영상 저장 완료! (1인칭 + 3인칭)', 'good', 2.6);
      } catch {
        this.showToast('영상 파일 저장에 실패했습니다.', 'warn', 2.2);
      }
      stream.getTracks().forEach((t) => t.stop());
      this.replayRecorder = null;
      this.replayChunks = [];
    };

    const started = this.match.startReplayExport(() => {
      if (this.replayRecorder && this.replayRecorder.state !== 'inactive') {
        this.replayRecorder.stop();
      }
    });
    if (!started) {
      stream.getTracks().forEach((t) => t.stop());
      this.replayRecorder = null;
      this.showToast('리플레이 클립이 너무 짧습니다.', 'warn', 1.8);
      return;
    }
    recorder.start(200);
    this.showToast('리플레이 녹화 중... (1인칭 → 3인칭 자동 전환)', 'info', 2.4);
  }

  callForPass(): void {
    if (!this.match.active || this.phase !== 'playing') return;
    this.match.callForPass();
    this.showToast('패스 요청', 'info', 1.1);
  }

  private getKickRadius(): number {
    return this.player.isSprinting || this.ball.inControl ? BALL.KICK_RADIUS + 0.5 : BALL.KICK_RADIUS;
  }

  startDrill(id?: DrillId): void {
    this.audio.unlock();
    const targetDrill = id ? getDrillById(id) : this.activeDrill;
    const isFree = targetDrill.id === 'free_shoot';

    // Limit non-free training drills per league round so progression isn't infinitely grindable!
    if (!isFree && (this.career.trainingSessionsLeft ?? 0) <= 0) {
      this.showToast('이번 라운드 훈련 횟수를 모두 사용했습니다. 리그 경기 후 충전됩니다 (자유 훈련은 상시 가능).', 'warn', 2.8);
      this.emitHud();
      return;
    }

    if (!isFree) {
      this.career.trainingSessionsLeft = Math.max(0, (this.career.trainingSessionsLeft ?? 2) - 1);
      saveCareerState(this.career);
    }

    this.match.stopMatch();
    this.setTrainingVisible(true);
    this.drillFailedReason = null;
    this.pendingAttemptEndTimer = 0;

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

    // Configure real countdown timer & shot/pass attempt limits per drill
    if (isFree) {
      this.drillTimeLimitSec = 0;
      this.maxDrillAttempts = -1;
      this.attemptsLeft = -1;
    } else {
      this.drillTimeLimitSec = Math.max(35, Math.round(this.activeDrill.parTimeSec * 2.4));
      this.maxAttemptsInit(this.activeDrill);
    }

    this.phase = 'playing';
    this.input.setLookEnabled(true);
    this.input.requestPointerLock();
    this.audio.stopCrowdAmbience();
    this.bus.emit('whistle', { kind: 'start' });
    const startMsg = isFree
      ? '자유 훈련 (경험치 없음)'
      : `훈련 시작! 제한 ${this.drillTimeLimitSec}초 · 기회 ${this.attemptsLeft}회 (남은 횟수 ${this.career.trainingSessionsLeft}회)`;
    this.showToast(startMsg, 'info', 2.8);
    this.emitHud();
  }

  private maxAttemptsInit(drill: DrillConfig): void {
    const base = drill.mode === 'pass' ? drill.targetGoals + 3 : drill.targetGoals * 2 + 2;
    this.maxDrillAttempts = Math.max(3, base);
    this.attemptsLeft = this.maxDrillAttempts;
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
        this.match.startMatch(
          this.player,
          this.ball,
          getSlotIdForPosition(this.profile.position),
          homeClub.id,
          oppClub.id,
          this.match.isLeagueMatch,
          getSquadRoleInfo(this.career, this.getOvr()),
          this.profile.bootColor,
          this.profile.name
        );
      }
      this.phase = 'playing';
      this.input.setLookEnabled(true);
      this.input.requestPointerLock();
      this.emitHud();
      return;
    }
    if (this.phase === 'complete') {
      this.goalsInSet = 0;
    }
    this.resetAttempt();
    this.phase = 'playing';
    this.input.setLookEnabled(true);
    this.input.requestPointerLock();
    this.emitHud();
  }

  nextDrill(): void {
    const idx = DRILLS.findIndex((d) => d.id === this.activeDrill.id);
    const next = DRILLS[(idx + 1) % DRILLS.length];
    this.startDrill(next.id);
  }

  returnToMenu(): void {
    this.activeUclFixtureId = null;
    this.activeIntlFixtureId = null;
    this.match.stopMatch();
    this.audio.stopCrowdAmbience();
    this.setTrainingVisible(true);
    this.applyEnvironmentPresets();
    this.phase = 'menu';
    this.input.setLookEnabled(false);
    this.resetAttempt();
    this.emitHud();
  }

  togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.input.setLookEnabled(false);
      this.audio.stopCrowdAmbience();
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
      this.input.requestPointerLock();
      if (this.match.active) {
        this.audio.startCrowdAmbience();
      }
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
    this.pendingAttemptEndTimer = 0;
    this.drillFailedReason = null;
    if (this.attemptsLeft <= 0 && this.maxDrillAttempts > 0) {
      this.attemptsLeft = this.maxDrillAttempts;
    }
    this.userTackleCooldown = 0;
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
    const ageMult = amount > 0 ? getAgePhaseInfo(this.career.age ?? STARTING_PLAYER_AGE).xpMult : 1;
    const itemXpMult = amount > 0 ? getOwnedItemBonuses(this.career).xpMult : 1;
    this.stats.xp += Math.round(amount * ageMult * itemXpMult);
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

  triggerTackle(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.input.triggerTackle();
  }

  private handleTackle(): void {
    if (this.userTackleCooldown > 0) return;
    if (this.player.exhausted || this.player.stamina < PLAYER.TACKLE_STAMINA_COST * 0.7) {
      this.showToast('체력이 부족해 태클할 수 없습니다', 'warn', 1.1);
      return;
    }
    this.skills.reset();
    this.player.stamina = Math.max(0, this.player.stamina - PLAYER.TACKLE_STAMINA_COST);
    if (this.player.stamina <= 0.01) this.player.exhausted = true;
    this.userTackleCooldown = PLAYER.TACKLE_COOLDOWN_SEC;
    this.player.triggerTackleAnim();

    if (this.match.active) {
      const res = this.match.attemptUserTackle(this.player, this.ball);
      if (res.foul) {
        this.audio.playTackle(true);
        this.bus.emit('whistle', { kind: 'foul' });
        if (res.red) {
          this.showToast('경고 누적 퇴장 (-1.2 평점)', 'warn', 3.0);
        } else if (res.yellow) {
          this.showToast(
            res.penalty
              ? '반칙 · 옐로카드 · 상대 페널티킥 (-0.6 평점)'
              : '반칙 · 옐로카드 · 상대 프리킥 (-0.6 평점)',
            'warn',
            2.6
          );
        } else {
          this.showToast(
            res.penalty ? '반칙 · 상대 페널티킥 (-0.3 평점)' : '반칙 · 상대 프리킥 (-0.3 평점)',
            'warn',
            2.2
          );
        }
      } else if (res.hit) {
        this.audio.playTackle(true);
        this.styleXpBonus += 15;
        this.showToast(
          res.victimName ? `태클 성공 (${res.victimName} 볼 탈취 · +0.15)` : '태클 볼 탈취 (+0.09)',
          'good',
          1.3
        );
      } else {
        this.audio.playTackle(false);
        this.showToast('태클 실패 (-0.08 평점)', 'warn', 0.95);
      }
      return;
    }

    // Training mode lunge tackle: generous lunge to stun nearby defender & reclaim loose ball
    const fwd = this.player.getForward(this.tmpForward);
    this.player.vel.set(fwd.x * 11.4, 0, fwd.z * 11.4);
    let hitAny = false;
    for (const def of this.defenders) {
      const d = Math.hypot(def.pos.x - this.player.pos.x, def.pos.z - this.player.pos.z);
      if (d <= 3.6 && def.notifySkillMove(this.player.pos.x, this.player.pos.z)) {
        hitAny = true;
      }
    }
    this.audio.playTackle(hitAny);
    if (hitAny) {
      this.showToast('태클 성공 · 수비 제침', 'good', 1.1);
    }
  }

  private handleLoftPass(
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
    if (dist > this.getKickRadius() || this.ball.pos.y > 1.55) {
      this.showToast('공 가까이에서 차세요', 'info', 1.2);
      return;
    }

    const linearRatio = Math.min(1, Math.max(0, durationSec / SHOT.MAX_CHARGE_SEC));
    const ratio = Math.pow(linearRatio, 1.15);
    const passBonus = Math.max(0.94, Math.min(1.12, 1 + ((this.stats.control - 60) / 100) * 0.45));
    const fwd = this.player.getForward(this.tmpForward);
    const pitchLift = Math.max(-0.35, Math.min(0.9, (this.player.pitch + 0.22) * 1.4));
    const effectiveCurve = curveDir !== 0 ? curveDir : strafeRight * 0.55;
    const hSpeed =
      (SHOT.LOFT_PASS_MIN_SPEED + (SHOT.LOFT_PASS_MAX_SPEED - SHOT.LOFT_PASS_MIN_SPEED) * ratio) *
      passBonus;
    const liftY = Math.max(
      3.1,
      Math.min(
        7.6,
        SHOT.LOFT_PASS_MIN_LIFT +
          (SHOT.LOFT_PASS_MAX_LIFT - SHOT.LOFT_PASS_MIN_LIFT) * ratio +
          pitchLift * 0.85
      )
    );
    const curveSpin = -effectiveCurve * (Math.abs(curveDir) > 0 ? 5.2 + ratio * 2.6 : 3.2 + ratio * 2.2);

    this.lastKickCurved = Math.abs(curveDir) > 0;
    this.ball.kick(fwd.x, fwd.z, hSpeed, liftY, this.ball.pos, false, elapsed, curveSpin);
    if (this.match.active) {
      const isClearance = this.ball.pos.z > 14 || (this.ball.pos.z > 6 && ratio > 0.55);
      this.match.notifyUserKick(true, isClearance);
    } else if (this.attemptsLeft > 0) {
      this.attemptsLeft -= 1;
      if (this.attemptsLeft === 0) {
        this.pendingAttemptEndTimer = 1.6;
      }
    }
    this.player.triggerKickAnim(0.4 + ratio * 0.45);
    this.lastShotSpeedKmh = Math.min(132, Math.round(Math.hypot(hSpeed, liftY) * 3.6));
    this.bus.emit('kick', { power: 0.4 + ratio * 0.5, isPass: true });
    const pct = Math.round(ratio * 100);
    if (this.lastKickCurved) {
      this.showToast(curveDir < 0 ? `공중 감아차기 ▲ ${pct}% ◀` : `공중 감아차기 ▲ ${pct}% ▶`, 'good', 0.95);
    } else {
      this.showToast(ratio > 0.65 ? `롱 크로스 ▲ ${pct}%` : `공중패스 ▲ ${pct}%`, 'good', 0.95);
    }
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
    if (dist > this.getKickRadius() || this.ball.pos.y > 2.55) {
      this.showToast('공 가까이에서 차세요', 'info', 1.3);
      return;
    }

    const isPass = durationSec < SHOT.PASS_THRESHOLD_SEC;
    const linearRatio = isPass
      ? 0
      : Math.min(1, (durationSec - SHOT.PASS_THRESHOLD_SEC) / (SHOT.MAX_CHARGE_SEC - SHOT.PASS_THRESHOLD_SEC));
    const rawRatio = isPass ? 0 : Math.pow(linearRatio, 0.8);

    const shootBonus = Math.max(0.84, 1 + ((this.stats.shooting - 60) / 100) * 1.4);
    const passBonus = Math.max(0.9, 1 + ((this.stats.control - 60) / 100) * 1.05);
    const curveStatMult = Math.max(0.95, 1 + ((this.stats.shooting - 60) / 100) * 1.05);
    const fwd = this.player.getForward(this.tmpForward);

    const pitchLift = Math.max(-0.35, Math.min(0.85, (this.player.pitch + 0.22) * 1.9));

    // Finesse curve works at ANY power (including short/weak passes via Q/E or mobile swipe!)
    const autoStrafeCurve = !isPass && Math.abs(strafeRight) >= 0.55 ? Math.sign(strafeRight) * 0.8 : 0;
    const effectiveCurve = curveDir !== 0 ? curveDir : autoStrafeCurve !== 0 ? autoStrafeCurve : strafeRight * 0.45;
    const isCurved = Math.abs(curveDir) > 0 || (!isPass && Math.abs(strafeRight) >= 0.55);

    let hSpeed: number;
    let liftY: number;
    let curveSpin = 0;

    if (isPass) {
      // Crisp low ground pass that hugs the grass — with unmistakable curled pass when Q/E or swipe held!
      hSpeed = SHOT.PASS_SPEED * passBonus;
      liftY = isAerialStrike ? -0.8 : isCurved ? SHOT.PASS_LIFT + 0.35 : SHOT.PASS_LIFT;
      const passSpinStrength = Math.abs(curveDir) > 0 ? 6.2 + Math.min(1, durationSec / SHOT.PASS_THRESHOLD_SEC) * 1.4 : 2.8;
      curveSpin = -Math.sign(effectiveCurve) * Math.min(1, Math.abs(effectiveCurve)) * passSpinStrength * curveStatMult;
    } else {
      hSpeed = (SHOT.MIN_SHOT_SPEED + (SHOT.MAX_SHOT_SPEED - SHOT.MIN_SHOT_SPEED) * rawRatio) * shootBonus;
      liftY =
        SHOT.BASE_SHOT_LIFT +
        rawRatio * (SHOT.MAX_SHOT_LIFT - SHOT.BASE_SHOT_LIFT) * 0.82 +
        pitchLift * 3.8;
      if (isCurved) {
        // Long-range finesse & curling free kicks carry clean whip-and-dip loft over the wall!
        const distFromGoal = this.match.active ? Math.max(0, 52.5 + this.ball.pos.z) : 16;
        hSpeed *= 0.96;
        liftY += distFromGoal > 16 ? 2.65 : 1.15;
      }
      if (isAerialStrike) {
        // Keep headers/volleys driven downward crisply toward goal!
        hSpeed *= 1.05;
        liftY = Math.min(liftY, 2.6);
      }
      liftY = Math.max(-1.2, Math.min(11.2, liftY));
      const spinStrength = Math.abs(curveDir) > 0 ? 7.8 + rawRatio * 2.8 : 4.8 + rawRatio * 1.8;
      curveSpin = -Math.sign(effectiveCurve) * Math.min(1, Math.abs(effectiveCurve)) * spinStrength * curveStatMult;
    }

    this.lastKickCurved = isCurved;
    // Strict center-crosshair aim with stat-based accuracy spread (no fake auto-aim!)
    const accStat = isPass ? this.stats.control : this.stats.shooting;
    const maxSpreadRad = Math.max(0.004, (99 - accStat) * (isPass ? 0.0007 : 0.00085));
    const spreadAngle = (Math.random() * 2 - 1) * maxSpreadRad * (isCurved ? 1.1 : 1.0);
    const cosS = Math.cos(spreadAngle);
    const sinS = Math.sin(spreadAngle);
    const shotDirX = fwd.x * cosS - fwd.z * sinS;
    const shotDirZ = fwd.x * sinS + fwd.z * cosS;
    this.ball.kick(shotDirX, shotDirZ, hSpeed, liftY, this.ball.pos, !isPass, elapsed, curveSpin);
    // Add matching topspin/dip when aiming higher (especially helpful for clearing free-kick walls and dropping under the bar!)
    if (!isPass && !isAerialStrike && pitchLift > 0.12) {
      const dipStrength = Math.min(1.0, pitchLift) * (isCurved ? 14.5 : 12.0);
      this.ball.spin.x += shotDirZ * dipStrength;
      this.ball.spin.z += -shotDirX * dipStrength;
    }
    if (this.match.active) {
      const isClearance = isPass && this.ball.pos.z > 18;
      this.match.notifyUserKick(isPass, isClearance);
    } else if (this.attemptsLeft > 0 && (!isPass || this.activeDrill.mode === 'pass')) {
      this.attemptsLeft -= 1;
      if (this.attemptsLeft === 0) {
        this.pendingAttemptEndTimer = 1.6;
      }
    }
    this.player.triggerKickAnim(isPass ? 0.35 : 0.45 + rawRatio * 0.55);
    this.lastShotSpeedKmh = Math.min(132, Math.round(Math.hypot(hSpeed, liftY) * 3.6));
    this.bus.emit('kick', { power: isPass ? 0.32 : 0.4 + rawRatio * 0.6, isPass });
    if (isAerialStrike && !isPass) {
      this.showToast(this.ball.pos.y > 1.75 ? '헤딩 슛!' : '발리 슛!', 'good', 0.95);
    } else if (this.lastKickCurved) {
      if (isPass) {
        this.showToast(effectiveCurve < 0 ? '감아차기 패스! ◀' : '감아차기 패스! ▶', 'good', 0.95);
      } else {
        this.showToast(effectiveCurve < 0 ? '감아차기! ◀' : '감아차기! ▶', 'good', 0.95);
      }
    } else if (isPass) {
      this.showToast('바닥패스', 'info', 0.65);
    }
  }

  private checkConeProgression(): void {
    const nextIdx = this.nextGateIndex;
    if (nextIdx < 0) return;
    const cone = this.cones.cones[nextIdx];
    if (!cone || cone.passed) return;

    // Player crossed behind (past) the cone toward the goal on the required side!
    const passedZ = this.player.pos.z < cone.pos.z - 0.12;
    const ballNear = this.ball.pos.z < cone.pos.z + 0.55;
    const dx = Math.abs(this.player.pos.x - cone.pos.x);
    const reqSide = cone.config.passSide;
    const rightSideOk =
      !reqSide ||
      reqSide === 'any' ||
      (reqSide === 'left' && this.player.pos.x < cone.pos.x + 0.35) ||
      (reqSide === 'right' && this.player.pos.x > cone.pos.x - 0.35);

    if (passedZ && ballNear && dx <= CONE.PASS_CHECK_RADIUS && rightSideOk) {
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

      const xpEarned =
        this.activeDrill.id === 'free_shoot'
          ? 0
          : Math.max(8, Math.round(target.bonusXp * 0.35)) + Math.min(8, Math.round(this.styleXpBonus * 0.25));
      this.leveledUp = xpEarned > 0 ? this.grantXp(xpEarned, 1, false) : false;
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

      // Free practice gives 0 XP so players can't infinitely farm levels in sandbox
      let xpEarned = 0;
      if (this.activeDrill.id !== 'free_shoot') {
        xpEarned = 14;
        xpEarned += this.conesPassed * 3;
        xpEarned += Math.min(12, Math.round(this.styleXpBonus * 0.25));
        if (this.lastKickCurved) xpEarned += 6;
        if (isCleanRun && totalGates > 0) xpEarned += 8;
        if (targetHit) xpEarned += Math.round(targetHit.bonusXp * 0.3);
        if (distanceM >= 16) xpEarned += 5;
        if (this.activeDrill.parTimeSec > 0 && this.elapsedDrillSec <= this.activeDrill.parTimeSec) {
          xpEarned += 6;
        }
      }

      this.goalsInSet += 1;
      this.pendingAttemptEndTimer = 0;
      this.leveledUp = xpEarned > 0 ? this.grantXp(xpEarned, this.conesPassed, true) : false;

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
    if (this.userTackleCooldown > 0) {
      this.userTackleCooldown = Math.max(0, this.userTackleCooldown - dt);
    }

    if (this.goalCooldownTimer > 0) {
      this.goalCooldownTimer = Math.max(0, this.goalCooldownTimer - dt);
    }

    this.weather.update(dt, elapsed, this.engine.camera.position);

    // 3D Cinematic Cutscene playback takes full camera priority!
    if (this.cutscene.isActive()) {
      this.engine.setRenderMode('active');
      this.match.stadium.update(dt, elapsed);
      const done = this.cutscene.update(dt, this.engine.camera);
      this.cutsceneHudAccum += dt;
      if (done) {
        this.finishCutscenes();
      } else if (this.cutsceneHudAccum >= (this.engine.isMobileTouch ? 0.08 : 0.04)) {
        this.cutsceneHudAccum = 0;
        this.emitHud();
      }
      return;
    }

    // Live sweeping showcase orbit behind menu overlay (capped at 15 FPS by engine idle mode)
    if (this.phase === 'menu') {
      this.engine.setRenderMode('idle');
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
      this.engine.setRenderMode('idle');
      this.physics.step(dt, this.player, this.ball, this.goal, this.cones, this.stats.dribble);
      this.cones.update(dt, elapsed, -1);
      this.ball.syncVisuals(dt, false, false);
      return;
    }

    if (this.phase === 'paused') {
      this.engine.setRenderMode('paused');
      this.input.sample(dt); // flush pending deltas
      return;
    }

    this.engine.setRenderMode('active');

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

    if (inputState.callPassPressed && this.match.active) {
      this.callForPass();
    }

    if (inputState.triggerRunPressed && this.match.active) {
      const name = this.match.triggerUserRunCommand(this.player);
      if (name) {
        this.showToast(`침투 요청! (${name} →)`, 'good', 1.25);
      }
    }

    if (inputState.tacklePressed) {
      this.handleTackle();
    }

    // During match goal celebration: 1-4 trigger celebrations, Space/Enter skips to Replay!
    if (this.match.active && this.match.postGoalStage === 'celebration') {
      if (inputState.skillRequested === 'roulette') this.triggerCelebration('slide');
      else if (inputState.skillRequested === 'croqueta') this.triggerCelebration('siuuu');
      else if (inputState.skillRequested === 'elastico') this.triggerCelebration('fist');
      else if (inputState.skillRequested === 'ronaldo_chop') this.triggerCelebration('ears');
      else if (inputState.skillRequested === 'rainbow') this.triggerCelebration('arms');
      if (inputState.chargeJustReleased) {
        this.skipPostGoal();
      }
    } else if (this.match.active && this.match.postGoalStage === 'replay') {
      if (inputState.chargeJustReleased) {
        this.skipPostGoal();
      }
    }

    // Trigger skill move on ergonomic left-hand keys (1-5, Z, X) or legacy aliases (, . / ; ' K L)
    if (inputState.skillRequested && !(this.match.active && this.match.postGoalStage !== 'none')) {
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
          this.player.triggerSkillAnim(0.28, 'knock_on', this.skills.activeSide);
          this.audio.playKick(0.55, false);
          this.showToast('치달! 가속 돌파!', 'good', 1.25);
        } else {
          this.player.triggerSkillAnim(result.meta.duration, result.meta.id, this.skills.activeSide);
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
    const canKick = distToBall <= this.getKickRadius() && this.ball.pos.y <= 1.55;
    const groundRaw = inputState.chargePressed
      ? Math.min(1, Math.max(0, (inputState.chargeDuration - SHOT.PASS_THRESHOLD_SEC * 0.35) / (SHOT.MAX_CHARGE_SEC - SHOT.PASS_THRESHOLD_SEC * 0.35)))
      : 0;
    const loftRaw = inputState.loftCharging
      ? Math.min(1, Math.max(0, inputState.loftDuration / SHOT.MAX_CHARGE_SEC))
      : 0;
    const isLoftCharging = inputState.loftCharging && !inputState.chargePressed;
    const activeChargeMode: 'ground' | 'loft' | null =
      canKick && !this.skills.isActive
        ? inputState.chargePressed
          ? 'ground'
          : isLoftCharging
            ? 'loft'
            : null
        : null;
    const chargeRatio =
      activeChargeMode === 'ground'
        ? Math.pow(groundRaw, 0.8)
        : activeChargeMode === 'loft'
          ? Math.pow(loftRaw, 0.85)
          : 0;
    this.player.setChargeWindup(chargeRatio);

    const canKickBall =
      Math.hypot(this.ball.pos.x - this.player.pos.x, this.ball.pos.z - this.player.pos.z) <= this.getKickRadius();
    if (inputState.loftPassPressed && !(this.match.active && this.match.postGoalStage !== 'none')) {
      if (canKickBall && this.skills.isActive) this.skills.reset();
      this.handleLoftPass(0.22, inputState.right, inputState.curveDir, elapsed);
    }

    if (inputState.loftJustReleased && !(this.match.active && this.match.postGoalStage !== 'none')) {
      if (canKickBall && this.skills.isActive) this.skills.reset();
      this.handleLoftPass(inputState.loftDuration, inputState.right, inputState.curveDir, elapsed);
    }

    // Trigger crisp timed VOLLEY / SCISSOR / HEADER immediately on press when timing ring is live!
    if (inputState.chargeJustPressed && this.match.active && this.match.volleyActive && !this.match.isSetPieceLocked()) {
      const vRes = this.match.tryConsumeVolleyShot();
      if (vRes) {
        // Missed timing: whiff cleanly and let the ball sail harmlessly past your head/boots!
        if (vRes.quality === 'miss') {
          this.player.triggerVolleyAnim(vRes.style, false);
          this.showToast('빗맞음!', 'warn', 0.85);
        } else {
          const fwd = this.player.getForward(this.tmpForward);
          // Strict center-crosshair aim! Shooting stat controls precision (no fake corner auto-aim!)
          const timingSpreadMult = vRes.quality === 'perfect' ? 0.4 : 1.05;
          const maxSpreadRad = Math.max(0.004, (99 - this.stats.shooting) * 0.00085) * timingSpreadMult;
          const spreadAngle = (Math.random() * 2 - 1) * maxSpreadRad;
          const cosS = Math.cos(spreadAngle);
          const sinS = Math.sin(spreadAngle);
          const dirX = fwd.x * cosS - fwd.z * sinS;
          const dirZ = fwd.x * sinS + fwd.z * cosS;

          const shootStat = Math.max(0.9, 1 + ((this.stats.shooting - 60) / 100) * 1.15);
          const speed =
            vRes.quality === 'perfect'
              ? (vRes.style === 'header' ? 28.5 : 33.5) * shootStat
              : 25.0 * shootStat;

          // Vertical height follows crosshair pitch cleanly with natural downward header/volley bias
          const dGoal = Math.max(3.5, Math.abs(-52.5 - this.ball.pos.z));
          const tGoal = Math.max(0.12, dGoal / Math.max(10, speed));
          const pitchAdj = Math.max(-0.55, Math.min(0.85, (this.player.pitch + 0.04) * 2.2));
          const baseNetY =
            vRes.quality === 'perfect'
              ? (vRes.style === 'header' ? 0.65 : 1.05)
              : (vRes.style === 'header' ? 1.05 : 1.45);
          const targetNetY = Math.max(0.25, Math.min(2.25, baseNetY + pitchAdj));
          const rawLift = (targetNetY - this.ball.pos.y + 0.5 * BALL.GRAVITY * tGoal * tGoal) / tGoal;
          const lift = Math.max(-4.8, Math.min(3.8, rawLift));

          const curve = vRes.quality === 'perfect' ? -inputState.curveDir * 4.8 : (Math.random() - 0.5) * 1.8;
          this.ball.kick(dirX, dirZ, speed, lift, this.ball.pos, true, elapsed, curve);
          this.player.triggerVolleyAnim(vRes.style, vRes.quality === 'perfect');
          this.match.notifyUserKick(false, false, vRes.style);
          this.audio.playVolleyBoom(vRes.quality === 'perfect');
          this.lastShotSpeedKmh = Math.min(132, Math.round(Math.hypot(speed, lift) * 3.6));
          if (vRes.quality === 'perfect') {
            this.hitstopTimer = 0.068;
            this.match.adjustRating(0.18, vRes.style === 'scissor' ? '시저스킥!' : vRes.style === 'header' ? '파워 헤더!' : '원더 발리!');
          }
        }
      }
    }

    if (inputState.chargeJustReleased && !(this.match.active && (this.match.postGoalStage !== 'none' || this.match.volleyResultTimer > 0.35))) {
      if (canKickBall && this.skills.isActive) this.skills.reset();
      this.handleShotOrPass(inputState.chargeDuration, inputState.right, inputState.curveDir, elapsed);
    }

    this.prevBallPos.copy(this.ball.pos);

    const isReplayActive = this.match.active && this.match.postGoalStage === 'replay';
    const isCelebActive = this.match.active && this.match.postGoalStage === 'celebration';
    this.player.setBootsVisible(!(isReplayActive || isCelebActive));

    if (!isReplayActive && !isCelebActive) {
      const freezeForIntro = this.match.active && this.match.highlightIntroTimer > 0;
      this.player.update(
        dt,
        inputState,
        this.engine.camera,
        this.stats.speed,
        this.ball.inControl,
        !this.skills.isActive && !freezeForIntro,
        this.skills.getCameraOffset()
      );
    }

    if (this.match.active) {
      // Hitstop freeze right on a perfect volley strike + subtle clutch slow-mo!
      let simDt = dt;
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
        simDt = dt * 0.14;
      } else if (this.match.postGoalStage === 'none' && !this.match.halftime && this.match.clutchIntensity > 0.35) {
        simDt = dt * (1.0 - (this.match.clutchIntensity - 0.35) * 0.56);
      }

      if (this.match.clutchIntensity > 0.45 && this.match.postGoalStage === 'none' && !this.match.halftime) {
        this.heartbeatCooldown -= dt;
        if (this.heartbeatCooldown <= 0) {
          this.heartbeatCooldown = this.match.volleyActive ? 0.68 : 0.92;
          this.audio.playHeartbeat(this.match.clutchIntensity);
        }
      } else {
        this.heartbeatCooldown = 0;
      }

      const mOut = this.match.update(
        simDt,
        elapsed,
        this.player,
        this.ball,
        this.stats.dribble,
        skillOverrideBall
      );
      if (mOut.dribbleTouch) this.audio.playDribble(mOut.dribbleTouch);
      if (mOut.bodyBump) this.audio.playBodyBump();
      if (mOut.halftime) {
        this.input.setLookEnabled(false);
        this.bus.emit('whistle', { kind: 'foul' });
        this.emitHud();
        return;
      }
      if (this.match.postGoalStage === 'replay') {
        this.match.applyReplayCamera(this.engine.camera, this.ball);
      } else if (this.match.postGoalStage === 'celebration') {
        this.match.applyCelebrationCamera(this.engine.camera, this.player);
      }
      if (mOut.kickSound) this.audio.playKick(mOut.kickSound.power, mOut.kickSound.isPass);
      if (mOut.whistle) {
        const isHomeGoal = mOut.goal ? mOut.goal.scoredBy === 'home' : true;
        this.bus.emit('whistle', { kind: mOut.whistle, isHomeGoal });
      }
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
        if (mOut.toast.msg.includes('세이브') || mOut.toast.msg.includes('선방')) {
          this.audio.playCrowdReact('save');
        }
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
        if (this.activeIntlFixtureId && this.career.international) {
          const intl = this.career.international;
          const fix = intl.fixtures.find((f) => f.id === this.activeIntlFixtureId);
          const isUserAway = Boolean(fix && fix.awayCode === intl.userNationCode);
          const fixHomeGoals = isUserAway ? this.match.awayScore : this.match.homeScore;
          const fixAwayGoals = isUserAway ? this.match.homeScore : this.match.awayScore;
          const intlRes = recordUserIntlMatchResult(
            intl,
            this.activeIntlFixtureId,
            fixHomeGoals,
            fixAwayGoals,
            this.match.userGoals,
            this.match.userAssists
          );
          const wonTrophy = awardInternationalTrophyIfChampion(this.career);
          const leagueFinished =
            Boolean(this.career.pendingSeasonSummary) ||
            this.career.round > this.career.totalRounds ||
            this.career.seasonMatchesPlayed >= this.career.totalRounds;
          if (intlRes.completed && leagueFinished) {
            generateSeasonBallonDor(this.career, this.profile.name);
            generateSeasonNxgn50(this.career, this.profile.name, this.getOvr());
          }
          saveCareerState(this.career);
          this.activeIntlFixtureId = null;
          const intlXp =
            this.match.homeScore > this.match.awayScore
              ? 90
              : this.match.homeScore === this.match.awayScore
                ? 50
                : 25;
          const rewardSp = wonTrophy ? (intl.competition === 'world_cup' ? 3 : 2) : 0;
          this.lastMatchSummary = {
            homeName: this.match.homeClub.displayName,
            awayName: this.match.awayClub.displayName,
            homeScore: this.match.homeScore,
            awayScore: this.match.awayScore,
            userGoals: this.match.userGoals,
            rating: this.match.matchRating,
            spEarned: rewardSp,
            isLeague: false,
            rank: 0,
            seasonEnded: intlRes.completed,
            wonTitle: wonTrophy,
            leagueName: `${intl.competitionName} · ${intlRes.phaseLabel}${intlRes.penalties ? ' (PK)' : ''}`,
          };
          this.lastGoal = {
            shotSpeedKmh: this.lastShotSpeedKmh,
            shotDistanceM: 0,
            elapsedSec: this.match.durationSec,
            conesPassed: this.match.homeScore,
            totalCones: this.match.awayScore,
            conesKnocked: 0,
            targetHit: null,
            xpEarned: intlXp,
            isCleanRun: this.match.homeScore > this.match.awayScore,
          };
          this.leveledUp = this.grantXp(intlXp, 0, false);
          this.phase = 'complete';
          this.audio.stopCrowdAmbience();
          this.input.setLookEnabled(false);
          this.showToast(
            wonTrophy
              ? `🏆 ${intl.competitionName} 우승! (${intlRes.userResultLabel})`
              : `${intl.competitionName}: ${intlRes.userResultLabel}`,
            wonTrophy ? 'good' : intl.phase === 'eliminated' ? 'warn' : 'info',
            3.6
          );
          if (wonTrophy) {
            this.playIntlTitle3DCutscene(
              intl.competitionName,
              intl.userNationCode,
              intl.season,
              intl.userGoals,
              intl.userAssists
            );
          }
          this.emitHud();
          return;
        }
        if (this.activeUclFixtureId && this.career.ucl) {
          const ucl = this.career.ucl;
          const uclFixId = this.activeUclFixtureId;
          const fix = ucl.fixtures.find((f) => f.id === uclFixId);
          const isUserAway = Boolean(fix && fix.awayId === ucl.userClubId);
          // `this.match` always puts the user club as homeClub/homeScore, so swap when UCL fixture lists user as away!
          const fixHomeGoals = isUserAway ? this.match.awayScore : this.match.homeScore;
          const fixAwayGoals = isUserAway ? this.match.homeScore : this.match.awayScore;
          const userHomeScore = this.match.homeScore;
          const userAwayScore = this.match.awayScore;
          const userClubName = this.match.homeClub.displayName;
          const oppClubName = this.match.awayClub.displayName;
          const userColor = this.match.homeClub.kit.jersey;
          const oppColor = this.match.awayClub.kit.jersey;
          const matchUserGoals = this.match.userGoals;
          const matchUserAssists = this.match.userAssists;
          const matchRating = this.match.matchRating;
          const matchDurationSec = this.match.durationSec;

          const finalizeUclMatch = (pkResult?: {
            winnerId: string;
            homePk: number;
            awayPk: number;
            userPk: number;
            oppPk: number;
            userWon: boolean;
          }) => {
            const uclRes = recordUserUclMatchResult(
              ucl,
              uclFixId,
              fixHomeGoals,
              fixAwayGoals,
              matchUserGoals,
              matchUserAssists,
              pkResult
                ? { winnerId: pkResult.winnerId, homePk: pkResult.homePk, awayPk: pkResult.awayPk }
                : undefined
            );
            const wonTrophy = awardUclTrophyIfChampion(this.career);
            saveCareerState(this.career);
            const phaseLabel = getUclPhaseLabel(ucl.phase, ucl.leagueRound);
            this.activeUclFixtureId = null;
            const userWon = pkResult ? pkResult.userWon : userHomeScore > userAwayScore;
            const uclXp = userWon ? 85 : userHomeScore === userAwayScore ? 48 : 24;
            const pkLabel = pkResult
              ? ` (PK ${pkResult.userPk}:${pkResult.oppPk})`
              : uclRes.penalties
                ? ' (PK)'
                : '';
            this.lastMatchSummary = {
              homeName: userClubName,
              awayName: oppClubName,
              homeScore: userHomeScore,
              awayScore: userAwayScore,
              userGoals: matchUserGoals,
              rating: matchRating,
              spEarned: wonTrophy ? 2 : 0,
              isLeague: false,
              rank: ucl.userRank ?? 0,
              seasonEnded: ucl.completed,
              wonTitle: wonTrophy,
              leagueName: `UEFA 챔스 · ${phaseLabel}${pkLabel}`,
            };
            this.lastGoal = {
              shotSpeedKmh: this.lastShotSpeedKmh,
              shotDistanceM: 0,
              elapsedSec: matchDurationSec,
              conesPassed: userHomeScore,
              totalCones: userAwayScore,
              conesKnocked: 0,
              targetHit: null,
              xpEarned: uclXp,
              isCleanRun: userWon,
            };
            this.leveledUp = this.grantXp(uclXp, 0, false);
            this.phase = 'complete';
            this.audio.stopCrowdAmbience();
            this.input.setLookEnabled(false);
            this.showToast(
              wonTrophy
                ? '🏆 UEFA 챔피언스리그 우승! (+€500K, +2 SP)'
                : ucl.phase === 'eliminated'
                  ? `챔피언스리그 탈락...${pkLabel}`
                  : `챔스 경기 종료 → ${phaseLabel}${pkLabel}`,
              wonTrophy ? 'good' : ucl.phase === 'eliminated' ? 'warn' : 'info',
              3.2
            );
            if (wonTrophy) {
              const club = getClubById(this.career.clubId);
              this.playCutsceneSequence(
                [
                  {
                    kind: 'title',
                    kicker: 'UEFA CHAMPIONS LEAGUE WINNER',
                    title: 'UEFA 챔피언스리그 우승',
                    subtitle: `${club.displayName} · S${ucl.season} 유럽 정상 등극 · 대회 ${ucl.userGoals}골 ${ucl.userAssists}도움`,
                    badge: `S${ucl.season} · UCL CHAMPION`,
                    clubJerseyHex: this.cssHexToNum(club.kit.jersey, 0x0b53c1),
                    clubShortsHex: this.cssHexToNum(club.kit.shorts, 0xf4f7f2),
                    clubSockHex: this.cssHexToNum(club.kit.sock, 0x0b53c1),
                    clubColorCss: club.kit.jersey,
                    accentHex: 0xffd147,
                    accentCss: '#ffd147',
                    league: club.league,
                    userName: this.profile.name,
                    bootHex: this.profile.bootColor,
                    durationSec: 8.0,
                  },
                ],
                'elite'
              );
            }
            this.emitHud();
          };

          const isKnockoutDraw = Boolean(fix && fix.phase !== 'league' && fixHomeGoals === fixAwayGoals);
          if (isKnockoutDraw && this.pkShootoutHandler) {
            const koLabel = getUclPhaseLabel(fix!.phase, fix!.round);
            this.audio.stopCrowdAmbience();
            this.input.setLookEnabled(false);
            this.activeUclFixtureId = null;
            this.pkShootoutHandler({
              title: `UEFA 챔스 ${koLabel} 승부차기`,
              homeName: userClubName,
              awayName: oppClubName,
              homeScore: userHomeScore,
              awayScore: userAwayScore,
              homeColor: userColor,
              awayColor: oppColor,
              onComplete: (userWon, userPk, oppPk) => {
                const winnerId = userWon
                  ? ucl.userClubId
                  : isUserAway
                    ? fix!.homeId
                    : fix!.awayId;
                const homePk = isUserAway ? oppPk : userPk;
                const awayPk = isUserAway ? userPk : oppPk;
                finalizeUclMatch({ winnerId, homePk, awayPk, userPk, oppPk, userWon });
              },
            });
            return;
          }

          finalizeUclMatch();
          return;
        }
        const hadRecoveryBuff = Boolean(this.career.recoveryBuffActive);
        const res = recordCareerMatch(
          this.career,
          this.match.homeClub.id,
          this.match.awayClub.id,
          this.match.homeScore,
          this.match.awayScore,
          this.match.userGoals,
          this.getOvr(),
          this.match.isLeagueMatch,
          false,
          this.match.matchRating,
          this.match.userAssists
        );
        const matchXpBase =
          this.match.homeScore > this.match.awayScore
            ? 75
            : this.match.homeScore === this.match.awayScore
              ? 40
              : 20;
        const matchXp = Math.round(
          matchXpBase * (this.match.isLeagueMatch ? 1.0 : 0.5) * (hadRecoveryBuff ? 1.35 : 1.0)
        );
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
        this.audio.stopCrowdAmbience();
        this.input.setLookEnabled(false);

        if (res.seasonSummary) {
          const awards = this.buildSeasonAwardCutscenes(res.seasonSummary);
          if (awards.length > 0) {
            const tier = getStadiumTierForLeague(this.match.homeClub.league, this.match.homeClub.ovr);
            this.playCutsceneSequence(awards, tier);
          }
        }
        this.emitHud();
        return;
      }

      this.ball.syncVisuals(dt, canKick, activeChargeMode !== null);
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
        this.audio.playCrowdReact('save');
        this.showToast('골키퍼 선방! 코너나 감아차기(Q/E)를 노려보세요', 'warn', 1.7);
      }

      for (const def of this.defenders) {
        const res = def.update(dt, elapsed, this.player, this.ball);
        if (res.tackled) {
          this.dispossessFlash = 0.9;
          this.audio.playDispossess('tackle');
          this.player.triggerDispossessShake(0.85);
          this.showToast('공을 뺏겼습니다! 개인기(1-5/X)나 치달(Z)로 돌파하세요', 'warn', 1.55);
        } else if (res.beatCleanly) {
          this.styleXpBonus += 25;
          this.showToast('수비수 돌파! 이제 슛하세요! (+25 XP)', 'good', 1.45);
        }
      }

      this.ball.syncVisuals(dt, canKick, activeChargeMode !== null);
      this.cones.update(dt, elapsed, this.nextGateIndex);

      this.checkConeProgression();
      this.checkPassTargetHit();
      this.checkGoalScored();

      // Enforce training countdown timer & shot/pass attempt limits!
      if (this.phase === 'playing' && this.drillTimeLimitSec > 0) {
        if (this.elapsedDrillSec >= this.drillTimeLimitSec) {
          this.finishDrillFailed('timeout');
          return;
        }
        if (this.pendingAttemptEndTimer > 0) {
          this.pendingAttemptEndTimer = Math.max(0, this.pendingAttemptEndTimer - dt);
          if (this.pendingAttemptEndTimer === 0 && this.attemptsLeft === 0) {
            this.finishDrillFailed('attempts');
            return;
          }
        }
      }
    }

    // Throttle HUD DOM updates: ~15Hz on mobile / low power, ~30Hz on desktop medium/high
    const hudInterval =
      this.engine.isMobileTouch ||
      this.engine.getQualityTier() === 'ultra_low' ||
      this.engine.getQualityTier() === 'low'
        ? 0.066
        : 0.032;
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= hudInterval) {
      this.hudEmitAccum = 0;
      this.emitHud(activeChargeMode !== null, chargeRatio, inputState.pointerLocked, activeChargeMode);
    }
  }

  private finishDrillFailed(reason: 'timeout' | 'attempts'): void {
    this.drillFailedReason = reason;
    const partialXp = Math.min(18, this.goalsInSet * 5 + this.conesPassed * 2);
    this.leveledUp = partialXp > 0 ? this.grantXp(partialXp, this.conesPassed, false) : false;
    this.lastGoal = {
      shotSpeedKmh: this.lastShotSpeedKmh,
      shotDistanceM: 0,
      elapsedSec: this.elapsedDrillSec,
      conesPassed: this.conesPassed,
      totalCones: this.cones.cones.filter((c) => c.config.isGate).length,
      conesKnocked: this.conesKnocked,
      targetHit: null,
      xpEarned: partialXp,
      isCleanRun: false,
    };
    this.phase = 'complete';
    this.input.setLookEnabled(false);
    this.bus.emit('whistle', { kind: 'foul' });
    this.emitHud();
  }

  private emitHud(
    isCharging = false,
    chargeRatio = 0,
    pointerLocked?: boolean,
    chargeMode: 'ground' | 'loft' | null = null
  ): void {
    const resolvedLocked = pointerLocked ?? this.input.isPointerLocked();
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

    if (this.phase === 'menu') {
      ensureAutoCampaigns(this.career, this.profile.position, this.getOvr());
    }

    const snapshot: HudSnapshot = {
      phase: this.phase,
      drill: this.activeDrill,
      elapsedSec: this.elapsedDrillSec,
      timeLimitSec: this.drillTimeLimitSec,
      attemptsLeft: this.attemptsLeft,
      maxAttempts: this.maxDrillAttempts,
      trainingSessionsLeft: this.career.trainingSessionsLeft ?? 2,
      drillFailedReason: this.drillFailedReason,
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
      chargeMode,
      curveInput: this.currentCurveInput,
      stamina: this.player.stamina,
      isExhausted: this.player.exhausted,
      isSprinting: this.player.isSprinting,
      tackleCooldownRatio: Math.max(0, Math.min(1, this.userTackleCooldown / PLAYER.TACKLE_COOLDOWN_SEC)),
      speedBoostRatio: this.player.getSpeedBoostRatio(),
      lastShotSpeedKmh: this.lastShotSpeedKmh,
      combo: this.combo,
      pointerLocked: resolvedLocked,
      mouseSensitivity: this.input.getMouseSensitivity(),
      skyPreset: this.skyPreset,
      weatherPreset: this.weatherPreset,
      graphicsQuality: this.engine.getQualityTier(),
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
            liveRating: this.match.matchRating,
            ratingEvent: this.match.lastRatingEvent,
            ratingEvents: [...this.match.recentRatingEvents],
            yellowCards: this.match.yellowCards,
            redCard: this.match.redCard,
            foulsCount: this.match.userFouls,
            userAssists: this.match.userAssists,
            userPassesCompleted: this.match.userPassesCompleted,
            userTurnovers: this.match.userTurnovers,
            squadRole: this.match.squadRole,
            entryMinute: this.match.entryMinute,
            postGoalStage: this.match.postGoalStage,
            postGoalTimer: this.match.postGoalTimer,
            lastGoalByHome: this.match.lastGoalByHome,
            lastGoalByUser: this.match.lastGoalByUser,
            lastGoalSpeedKmh: this.match.lastGoalSpeedKmh,
            lastGoalDistM: this.match.lastGoalDistM,
            celebrationMove: this.match.celebrationMove,
            matchHalf: this.match.half,
            halftime: this.match.halftime,
            clockDisplay: this.match.getClockDisplay(),
            addedMinutes: this.match.addedMinutes,
            playStyle: this.match.playStyle,
            highlightIndex: this.match.highlightIndex,
            highlightTotal: this.match.highlightTotal,
            highlightIntro: this.match.getHighlightIntro(),
            clutchIntensity: this.match.clutchIntensity,
            volleyRing:
              this.match.volleyActive || this.match.volleyResultTimer > 0
                ? (() => {
                    this.tmpVec.copy(this.ball.pos);
                    this.tmpVec.project(this.engine.camera);
                    const okProj = this.tmpVec.z < 1 && this.tmpVec.z > -1;
                    const rawX = okProj ? this.tmpVec.x * 0.5 + 0.5 : 0.5;
                    const rawY = okProj ? -this.tmpVec.y * 0.5 + 0.5 : 0.48;
                    const p = Math.max(0, Math.min(1.08, this.match.volleyProgress));
                    // Blend smoothly toward center strike-zone as ball arrives so the ring never whips off-screen!
                    const centerBlend = p > 0.6 ? Math.min(0.85, (p - 0.6) / 0.35) : 0.2;
                    const sx = rawX * (1 - centerBlend) + 0.5 * centerBlend;
                    const sy = rawY * (1 - centerBlend) + 0.48 * centerBlend;
                    return {
                      active: this.match.volleyActive,
                      progress: p,
                      sweetStart: this.match.volleySweetStart,
                      sweetEnd: this.match.volleySweetEnd,
                      screenX: Math.max(0.16, Math.min(0.84, sx)),
                      screenY: Math.max(0.2, Math.min(0.74, sy)),
                      style: this.match.volleyStyle,
                      result: this.match.volleyResult,
                    };
                  })()
                : null,
          }
        : null,
      cutscene: this.cutscene.getHudState(),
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
    window.removeEventListener('keydown', this.handleGlobalKeyDown);
    this.input.dispose();
    this.audio.dispose();
    this.engine.dispose();
    this.bus.clear();
  }
}
