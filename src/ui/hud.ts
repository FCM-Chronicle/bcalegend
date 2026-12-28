import { BALL, GOAL, MATCH_PITCH, PITCH } from '../core/constants';
import {
  getNextUserUclFixture,
  getUclPhaseLabel,
  isEuropeanUclLeague,
  isUclMatchDue,
} from '../core/ucl';
import {
  getIntlPhaseLabel,
  getNationByCode,
  getNextUserIntlFixture,
} from '../core/international';
import {
  advanceInternationalRound,
  generateSeasonBallonDor,
  saveCareerState,
} from '../core/career';
import type { BallonDorCandidate, NxgnEntry } from '../core/ballondor';
import {
  BOOT_COLOR_OPTIONS,
  PLAYSTYLE_OPTIONS,
  POSITION_OPTIONS,
  type PlayerProfile,
  type PlayStyle,
  type PreferredFoot,
  type PreferredPosition,
} from '../core/profile';
import type { DrillConfig, DrillId, HudSnapshot, MatchPlayStyle, SkillMoveId } from '../core/types';
import { DRILLS } from '../data/drills';
import { SKILL_MOVES } from '../systems/skillMoves';
import {
  ALL_LEAGUES,
  getClubById,
  getClubsByLeague,
  getClubStarsLabel,
  getDefaultRivalClub,
  getLeagueDisplayName,
  KLEAGUE_CLUBS,
  resolveTeamKits,
  buildClubFormation,
} from '../data/realTeams';
import {
  calcCounterOfferChance,
  formatMoneyK,
  getAgePhaseInfo,
  getCoachCampCostK,
  getExtraTrainingCostK,
  getIncomingOffers,
  getNextUserFixture,
  getOwnedItemBonuses,
  getPromotionRelegationInfo,
  getRecoveryCareCostK,
  getSkillSessionCostK,
  getSortedAssisters,
  getSortedScorers,
  getSortedStandings,
  getSquadRoleInfo,
  getStatUpgradeCost,
  getTransferWindowStatus,
  getUserRank,
  getUserTeamFixtures,
  MAX_COACH_CAMPS_PER_SEASON,
  MAX_EXTRA_TRAININGS_PER_ROUND,
  MAX_SKILL_SESSIONS_PER_SEASON,
  SHOP_ITEMS,
} from '../core/career';
import { formatSaveTimestamp, type SaveSlotSummary } from '../core/saveManager';
import { icon } from './icons';

interface HudCallbacks {
  onStartDrill: (id: DrillId) => void;
  onStartMatch: () => void;
  onStartLeagueMatch: () => void;
  onStartUcl: () => void;
  onStartUclMatch: () => void;
  onStartIntlMatch: () => void;
  onDevStartIntl: (comp: 'asian_cup' | 'world_cup') => void;
  onPlayBallonDor3D: (winnerName: string, clubId: string, season: number, subtitle: string) => void;
  onPlayNxgn3D: (name: string, clubId: string, season: number, rank: number, age: number, ovr: number) => void;
  onSetMatchPlayStyle: (style: MatchPlayStyle) => void;
  onStartSecondHalf: () => void;
  onQuickSim: () => void;
  onDismissSeasonSummary: () => void;
  onAllocateStat: (stat: 'dribble' | 'shooting' | 'speed' | 'control') => void;
  onBuyCoachCamp: () => void;
  onBuyExtraTraining: () => void;
  onBuyRecoveryCare: () => void;
  onBuySkillSession: () => void;
  onBuyShopItem: (itemId: string) => void;
  onEquipBootItem: (itemId: string) => void;
  onAcceptTransfer: (clubId: string) => void;
  onCounterOffer: (clubId: string) => void;
  onRenewContract: () => void;
  onNextSeason: () => void;
  onResetCareer: () => void;
  onCheatOvr88: () => void;
  onSkipCutscene: () => void;
  onExportSave: () => string;
  onImportSave: (rawText: string) => { ok: boolean; message: string };
  onGetSaveSlots: () => Array<SaveSlotSummary | null>;
  onSaveSlot: (slotIndex: number) => SaveSlotSummary;
  onLoadSlot: (slotIndex: number) => boolean;
  onDeleteSlot: (slotIndex: number) => void;
  onSetMouseSensitivity: (sens: number) => void;
  onSetSkyPreset: (preset: 'day' | 'sunset' | 'night' | 'incursion') => void;
  onSetWeatherPreset: (preset: 'clear' | 'rain' | 'snow' | 'fog') => void;
  onSetGraphicsQuality: (tier: 'ultra_low' | 'low' | 'medium' | 'high') => void;
  onDevPreviewCutscene: (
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
  ) => void;
  onDevSetStadiumTier: (tier: 'low' | 'mid' | 'elite') => void;
  onDevBumpAge: (delta: number) => void;
  onRetire: () => void;
  onCallPass: () => void;
  onTriggerRun: () => void;
  onLoftPass: () => void;
  onTackle: () => void;
  onCelebrate: (move: 'slide' | 'siuuu' | 'fist' | 'ears' | 'arms' | 'heart' | 'pray' | 'plane' | 'camera' | 'olise' | 'mask' | 'mask_slide' | 'ring' | 'calma' | 'shush' | 'louder' | 'roar' | 'jersey' | 'point') => void;
  onSkipPostGoal: () => void;
  onExportReplay?: () => void;
  onSaveProfile: (profile: PlayerProfile) => void;
  onSelectDrill: (id: DrillId) => void;
  onResume: () => void;
  onPause: () => void;
  onRetry: () => void;
  onNextDrill: () => void;
  onMenu: () => void;
  onToggleMute: () => boolean;
  onRecallBall: () => void;
  onSkill: (id: SkillMoveId) => void;
  onVirtualMove: (x: number, y: number) => void;
  onVirtualShoot: (pressed: boolean) => void;
  onVirtualLoft: (pressed: boolean) => void;
  onPromoteShootToLoft: () => void;
  onCancelVirtualShoot: () => void;
  onVirtualCurve: (dir: number) => void;
  onVirtualSprint: (pressed: boolean) => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${d}`;
}

function calcOvr(s: HudSnapshot['stats']): number {
  return Math.round((s.dribble + s.shooting + s.speed + s.control) / 4);
}

/**
 * Athletic broadcast-inspired HUD & overlay controller.
 * Keeps the 3D play viewport clean and unobstructed while exposing clear shot charge,
 * radar, career stats, and mobile touch controls.
 */
export class GameHud {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;

  private menuOverlay!: HTMLElement;
  private playHud!: HTMLElement;
  private pauseOverlay!: HTMLElement;
  private goalOverlay!: HTMLElement;
  private completeOverlay!: HTMLElement;
  private cutsceneOverlay!: HTMLElement;
  private drillListEl!: HTMLElement;
  private menuStatsEl!: HTMLElement;

  // Live in-game HUD elements
  private hudDrillName!: HTMLElement;
  private hudTimer!: HTMLElement;
  private hudCones!: HTMLElement;
  private hudGoals!: HTMLElement;
  private hudOvr!: HTMLElement;
  private hudRating!: HTMLElement;
  private hudRatingNum!: HTMLElement;
  private hudRatingFill!: HTMLElement;
  private hudCards!: HTMLElement;
  private ratingDeltaPop!: HTMLElement;
  private ratingFeedEl!: HTMLElement;
  private lastRatingEventId = -1;
  private lastRenderedRating: number | null = null;
  private ratingBumpTimer: number | null = null;
  private ratingFeedItems: Array<{ id: number; delta: number; label: string; expiresAt: number }> = [];
  private ratingDeltaTimer: number | null = null;
  private hudPoss!: HTMLElement;
  private damageVignette!: HTMLElement;
  private possessionVignette!: HTMLElement;
  private possFocusBadge!: HTMLElement;
  private radarCanvas!: HTMLCanvasElement;
  private radarCtx!: CanvasRenderingContext2D;
  private chargeWrap!: HTMLElement;
  private chargeFill!: HTMLElement;
  private chargeLabel!: HTMLElement;
  private staminaWrap!: HTMLElement;
  private staminaFill!: HTMLElement;
  private ballArrow!: HTMLElement;
  private threatIndicators!: HTMLElement;
  private threatArcEls: HTMLElement[] = [];
  private crosshair!: HTMLElement;
  private toastEl!: HTMLElement;
  private celebHud!: HTMLElement;
  private celebTitle!: HTMLElement;
  private celebMeta!: HTMLElement;
  private replayHud!: HTMLElement;
  private replayGoalTag!: HTMLElement;
  private halftimeHud!: HTMLElement;
  private halftimeScore!: HTMLElement;
  private volleyRingEl!: HTMLElement;
  private volleyOuterEl!: HTMLElement;
  private clutchVignetteEl!: HTMLElement;
  private hlIntroEl!: HTMLElement;
  private hlIntroMinEl!: HTMLElement;
  private hlIntroTitleEl!: HTMLElement;
  private hlIntroSubEl!: HTMLElement;
  private hlIntroCountEl!: HTMLElement;
  private selectedPlayStyle: MatchPlayStyle = 'full';
  private muteBtn!: HTMLButtonElement;
  private touchLayer!: HTMLElement;
  private touchToggleBtn!: HTMLButtonElement;
  private touchShootRing!: SVGCircleElement;
  private touchShootMain!: HTMLElement;
  private touchShootSub!: HTMLElement;
  private isSwipingShoot = false;
  private profileOverlay!: HTMLElement;
  private squadOverlay!: HTMLElement;
  private seasonOverlay!: HTMLElement;
  private saveOverlay!: HTMLElement;
  private devOverlay!: HTMLElement;
  private saveFileInput!: HTMLInputElement;
  private pointerLockPill!: HTMLElement;
  private pauseSensSlider!: HTMLInputElement;
  private pauseSensVal!: HTMLElement;
  private msbHomeLabel!: HTMLElement;
  private selOppLeague!: HTMLSelectElement;
  private selOppClub!: HTMLSelectElement;
  private callPassBtn!: HTMLElement;
  private triggerRunBtn!: HTMLElement;
  private recallBtn!: HTMLElement;
  private touchRecallBtn!: HTMLElement;
  private touchCallPassBtn!: HTMLElement;
  private touchTriggerRunBtn!: HTMLElement;
  private hintStrip!: HTMLElement;
  private tackleBtn!: HTMLButtonElement | null;
  private scoreboardKickers!: NodeListOf<Element>;
  private skyChipBtns!: NodeListOf<HTMLButtonElement>;
  private weatherChipBtns!: NodeListOf<HTMLButtonElement>;
  private gfxChipBtns!: NodeListOf<HTMLButtonElement>;
  private quickSkillChipBtns!: NodeListOf<HTMLButtonElement>;
  private skillChipBtns!: NodeListOf<HTMLButtonElement>;
  private isCoarseTouch = false;
  private lastSkyPreset: string = '';
  private lastWeatherPreset: string = '';
  private lastGraphicsQuality: string = '';
  private lastQuickSkillSync: string = '';
  private lastHintText = '';
  private lastShootMainText = '';
  private lastShootSubText = '';
  private lastKickerMode = '';
  private lastRadarDrawAt = 0;
  private showTouchControls: boolean;
  private saveStatusMessage = '';
  private saveStatusTone: 'good' | 'warn' | 'info' = 'info';

  private selectedDrillId: DrillId = DRILLS[0].id;
  private lastPhase: HudSnapshot['phase'] | null = null;
  private lastMenuStatsHtml = '';
  private lastDrillNameHtml = '';
  private lastPossHtml = '';
  private lastCardsHtml = '';
  private lastRatingFeedHtml = '';
  private lastMsbHomeHtml = '';
  private joystickPointerId: number | null = null;
  private joystickOrigin = { x: 0, y: 0 };
  private joystickAutoSprint = false;
  private sprintHeld = false;
  private sprintPointerId: number | null = null;
  private loftPointerId: number | null = null;

  private escapeHtml(raw: string): string {
    return raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  private shootPointerId: number | null = null;
  private shootOriginX = 0;
  private shootOriginY = 0;
  private shootLoftSwipe = false;
  private shootRunSwipe = false;
  private skillPointerId: number | null = null;
  private skillOriginX = 0;
  private skillOriginY = 0;
  private skillSwipeDir: SkillMoveId | null = null;
  private selectedQuickSkillId: SkillMoveId = (() => {
    try {
      const saved = localStorage.getItem('striker_quick_skill_v1') as SkillMoveId | null;
      if (saved && SKILL_MOVES.some((sk) => sk.id === saved)) return saved;
    } catch {
      // ignore
    }
    return 'roulette';
  })();

  private setQuickSkillId(id: SkillMoveId): void {
    this.selectedQuickSkillId = id;
    try {
      localStorage.setItem('striker_quick_skill_v1', id);
    } catch {
      // ignore
    }
    const meta = SKILL_MOVES.find((sk) => sk.id === id);
    const skillSubEl = this.root.querySelector('#touch-skill-sub');
    if (skillSubEl && meta) {
      skillSubEl.textContent = meta.shortName;
    }
    this.root.querySelectorAll<HTMLButtonElement>('#pause-skill-chips [data-quick-skill], #modal-skill-chips [data-quick-skill]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.quickSkill === id);
    });
  }
  private latestProfile: PlayerProfile | null = null;
  private draftProfile: PlayerProfile | null = null;
  private initialProfileShown = false;
  private selectedOppLeague = 'K League 1';
  private counterOfferLeague = 'Premier League';
  private counterOfferClubId = '';
  private activeHubTab: 'home' | 'grow' | 'table' | 'train' | 'shop' | 'transfer' = 'home';
  private seasonSubTab: 'standings' | 'fixtures' | 'scorers' | 'assists' | 'history' = 'standings';
  private latestSnapshot: HudSnapshot | null = null;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.isCoarseTouch =
      window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.showTouchControls =
      this.isCoarseTouch ||
      (navigator.maxTouchPoints > 0 && window.innerWidth <= 1024);

    document.body.classList.toggle('mobile-touch', this.showTouchControls);
    this.renderShell();
    this.bindEvents();
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <!-- IN-GAME HUD -->
      <div id="play-hud" class="play-hud hidden">
        <div id="possession-vignette" class="possession-vignette"></div>
        <div id="damage-vignette" class="damage-vignette"></div>
        <div class="hud-top-left">
          <div class="scoreboard">
            <div class="sb-cell sb-title">
              <span class="sb-kicker">훈련</span>
              <strong id="hud-drill-name">기초 슬라럼</strong>
            </div>
            <div class="sb-cell">
              <span class="sb-kicker">시간</span>
              <span id="hud-timer" class="sb-num">0:00.0</span>
            </div>
            <div class="sb-cell" id="hud-cones-cell">
              <span class="sb-kicker">콘</span>
              <span id="hud-cones" class="sb-num">0/5</span>
            </div>
            <div class="sb-cell">
              <span class="sb-kicker">득점</span>
              <span id="hud-goals" class="sb-num">0/3</span>
            </div>
          </div>
          <div class="hud-pill-row">
            <div class="mini-stat-pill" id="hud-ovr">LV 1 · OVR 64</div>
            <div class="mini-stat-pill rating-pill hidden" id="hud-rating">
              <span class="rp-label">평점</span>
              <strong id="hud-rating-num" class="rp-num">6.0</strong>
              <span class="rp-track"><span id="hud-rating-fill" class="rp-fill"></span></span>
            </div>
            <div class="mini-stat-pill cards-pill hidden" id="hud-cards"></div>
            <div class="mini-stat-pill poss-pill hidden" id="hud-poss"><span class="status-dot"></span><span>경합</span></div>
          </div>
          <div id="rating-delta-pop" class="rating-delta-pop hidden"></div>
          <div id="rating-feed" class="rating-feed hidden"></div>
        </div>

        <div class="hud-top-right">
          <canvas id="radar-canvas" width="136" height="164" class="radar-canvas"></canvas>
          <div class="hud-icon-row">
            <button id="btn-tackle" class="icon-btn" title="태클 / 볼 탈취 (V)">태클 V</button>
            <button id="btn-call-pass" class="icon-btn hidden" title="패스 요청 (F)">패스 F</button>
            <button id="btn-trigger-run" class="icon-btn hidden" title="동료 침투 요청 (T)">침투 T</button>
            <button id="btn-recall" class="icon-btn" title="공 가져오기">공</button>
            <button id="btn-touch-toggle" class="icon-btn" title="터치 패드 표시/숨김">패드</button>
            <button id="btn-mute" class="icon-btn" title="소리 켜기/끄기">${icon('volumeOn')}<span>소리</span></button>
            <button id="btn-pause" class="icon-btn" title="일시정지 (Esc/P)" aria-label="일시정지">${icon('pause')}</button>
          </div>
        </div>

        <div id="crosshair" class="crosshair"></div>

        <div id="threat-indicators" class="threat-indicators" aria-hidden="true">
          <div class="threat-arc hidden"><svg viewBox="0 0 64 26" class="threat-arc-svg"><path d="M2 23 Q20 11 32 2 Q44 11 62 23 Q32 10 2 23 Z" fill="currentColor" /></svg></div>
        </div>

        <div id="charge-wrap" class="charge-wrap hidden">
          <div class="charge-track">
            <div class="charge-sweetspot"></div>
            <div id="charge-fill" class="charge-fill"></div>
          </div>
          <span id="charge-label" class="charge-label">파워</span>
        </div>

        <div id="ball-arrow" class="ball-arrow hidden">
          <span class="ball-arrow-chevron">${icon('chevronUp')}</span>
          <span class="ball-arrow-text">공</span>
        </div>

        <div id="pointer-lock-pill" class="pointer-lock-pill hidden">
          마우스로 시점 이동 · 화면 클릭 시 FPS 고정 · <strong>P</strong> 일시정지
        </div>

        <div id="toast" class="toast hidden"></div>

        <!-- POST-GOAL CELEBRATION & SLOW-MO REPLAY BROADCAST HUD -->
        <div id="celeb-hud" class="celeb-hud hidden">
          <div class="celeb-kicker" id="celeb-kicker">득점</div>
          <div class="celeb-title" id="celeb-title">GOAL</div>
          <div class="celeb-meta" id="celeb-meta"></div>
          <div class="celeb-actions">
            <button type="button" class="celeb-btn" data-celeb="slide"><kbd>1</kbd> 무릎 슬라이드</button>
            <button type="button" class="celeb-btn" data-celeb="siuuu"><kbd>2</kbd> 점프 세리머니</button>
            <button type="button" class="celeb-btn" data-celeb="fist"><kbd>3</kbd> 주먹 불끈</button>
            <button type="button" class="celeb-btn" data-celeb="ears"><kbd>4</kbd> 귀 막기</button>
            <button type="button" class="celeb-btn" data-celeb="arms"><kbd>5</kbd> 팔짱</button>
            <button type="button" class="celeb-btn" data-celeb="heart"><kbd>6</kbd> 하트</button>
            <button type="button" class="celeb-btn" data-celeb="pray"><kbd>7</kbd> 기도</button>
            <button type="button" class="celeb-btn" data-celeb="plane"><kbd>8</kbd> 비행기</button>
            <button type="button" class="celeb-btn" data-celeb="camera"><kbd>9</kbd> 찰칵</button>
            <button type="button" class="celeb-btn" data-celeb="olise">올리세</button>
            <button type="button" class="celeb-btn" data-celeb="mask">디발라 마스크</button>
            <button type="button" class="celeb-btn" data-celeb="mask_slide">마스크 슬라이딩</button>
            <button type="button" class="celeb-btn" data-celeb="ring">반지 키스</button>
            <button type="button" class="celeb-btn" data-celeb="calma">Calma</button>
            <button type="button" class="celeb-btn" data-celeb="shush">쉿 (조용히)</button>
            <button type="button" class="celeb-btn" data-celeb="louder">안 들려</button>
            <button type="button" class="celeb-btn" data-celeb="roar">상탈 포효</button>
            <button type="button" class="celeb-btn" data-celeb="jersey">유니폼 들기</button>
            <button type="button" class="celeb-btn" data-celeb="point">홀란드 포즈</button>
          </div>
          <button type="button" id="btn-skip-celeb" class="celeb-skip-btn">리플레이 보기 (Space / 클릭)</button>
        </div>

        <div id="replay-hud" class="replay-hud hidden">
          <div class="replay-badge">
            <span class="replay-dot"></span>
            <strong>리플레이</strong>
            <small>0.52x 슬로우</small>
          </div>
          <div class="replay-goal-tag" id="replay-goal-tag"></div>
          <button type="button" id="btn-export-replay" class="celeb-skip-btn" style="background:rgba(16,185,129,0.85);margin-right:8px;">영상 저장 (1·3인칭)</button>
          <button type="button" id="btn-skip-replay" class="celeb-skip-btn">건너뛰기 (Space / 클릭)</button>
        </div>

        <div id="halftime-hud" class="halftime-hud hidden">
          <div class="ht-card">
            <span class="ht-kicker">전반 종료 · HT</span>
            <div class="ht-score" id="halftime-score">0 : 0</div>
            <button type="button" id="btn-start-second-half" class="btn-primary">후반 시작</button>
          </div>
        </div>

        <div id="hl-intro-hud" class="hl-intro-hud hidden">
          <div class="hl-intro-card">
            <span class="hl-intro-min" id="hl-intro-min">14'</span>
            <strong class="hl-intro-title" id="hl-intro-title">측면 돌파 · 컷인</strong>
            <small class="hl-intro-sub" id="hl-intro-sub"></small>
            <div class="hl-intro-count" id="hl-intro-count">3</div>
          </div>
        </div>

        <div id="clutch-vignette" class="clutch-vignette"></div>

        <div id="volley-ring" class="volley-ring hidden">
          <div class="volley-target"></div>
          <div class="volley-sweet"></div>
          <div id="volley-outer" class="volley-outer"></div>
          <span class="volley-key">SPACE</span>
        </div>

        <div id="poss-focus-badge" class="poss-focus-badge hidden">
          <span class="poss-focus-dot"></span>
          <span>볼 소유 중</span>
        </div>

        <div id="stamina-wrap" class="stamina-wrap">
          <div class="stamina-track"><div id="stamina-fill" class="stamina-fill"></div></div>
        </div>

        <div id="skill-bar" class="skill-bar">
          ${SKILL_MOVES.map(
            (sk) =>
              `<button class="skill-chip" data-skill-id="${sk.id}" type="button" title="${sk.name} (${sk.keyLabel})"><kbd>${sk.keyLabel}</kbd><span>${sk.shortName}</span></button>`
          ).join('')}
        </div>

        <div class="hint-strip" id="hint-strip">
          WASD 이동 · Shift 달리기 · 마우스 시점(좌클릭 슛/패스 · 우클릭 홀드 공중패스 · 휠클릭 패스요청) · Q/E 감아차기 · V 태클 · Z 치달 · X 헛다리 · 1-5 개인기 · R 공
        </div>

        <!-- PORTRAIT ORIENTATION TIP (phones in portrait only, non-blocking) -->
        <div id="rotate-tip" class="rotate-tip hidden">
          ${icon('smartphone')}
          <span>가로 화면에서 더 넓게 보입니다</span>
          <button type="button" id="btn-dismiss-rotate" class="rotate-tip-close" aria-label="닫기">${icon('x')}</button>
        </div>

        <!-- TOUCH CONTROLS (EA FC Mobile-style radial arc cluster) -->
        <div id="touch-layer" class="touch-layer ${this.showTouchControls ? '' : 'hidden'}">
          <div id="touch-stick-base" class="touch-stick-base">
            <div class="touch-stick-sprint-ring"></div>
            <span class="stick-dir stick-n" aria-hidden="true"></span>
            <span class="stick-dir stick-e" aria-hidden="true"></span>
            <span class="stick-dir stick-s" aria-hidden="true"></span>
            <span class="stick-dir stick-w" aria-hidden="true"></span>
            <div id="touch-stick-knob" class="touch-stick-knob"></div>
            <span class="touch-stick-hint">이동</span>
          </div>
          <div class="touch-arc-cluster">
            <button id="touch-sprint" class="touch-btn touch-arc-btn touch-arc-sprint" type="button">
              <span class="tbtn-label">질주</span>
            </button>
            <button id="touch-skill" class="touch-btn touch-arc-btn touch-arc-skill" type="button">
              <div id="touch-skill-wheel" class="touch-skill-wheel" aria-hidden="true">
                <span class="sk-node sk-n" data-sk="rainbow">레인보우</span>
                <span class="sk-node sk-ne" data-sk="roulette">룰렛</span>
                <span class="sk-node sk-e" data-sk="elastico">플립플랩</span>
                <span class="sk-node sk-se" data-sk="ronaldo_chop">촙</span>
                <span class="sk-node sk-s" data-sk="knock_on">치달</span>
                <span class="sk-node sk-sw" data-sk="ronaldo_chop">촙</span>
                <span class="sk-node sk-w" data-sk="croqueta">크로케타</span>
                <span class="sk-node sk-nw" data-sk="stepover">헛다리</span>
              </div>
              <span id="touch-skill-main" class="tbtn-label">개인기</span>
              <small id="touch-skill-sub" class="tbtn-sub">${SKILL_MOVES.find((sk) => sk.id === this.selectedQuickSkillId)?.shortName ?? '룰렛'}</small>
            </button>
            <button id="touch-tackle" class="touch-btn touch-arc-btn touch-arc-tackle touch-btn-tackle" type="button">
              <span class="tbtn-label">태클</span>
            </button>
            <button id="touch-loft-pass" class="touch-btn touch-arc-btn touch-arc-loft touch-btn-loft" type="button">
              <span class="tbtn-label">공중</span>
              <small class="tbtn-sub">스루</small>
            </button>
            <button id="touch-recall" class="touch-btn touch-arc-btn touch-arc-aux" type="button">
              <span class="tbtn-label">공</span>
            </button>
            <button id="touch-call-pass" class="touch-btn touch-arc-btn touch-arc-aux touch-btn-pass hidden" type="button">
              <span class="tbtn-label">패스</span>
            </button>
            <button id="touch-trigger-run" class="touch-btn touch-arc-btn touch-arc-run hidden" type="button">
              <span class="tbtn-label">침투</span>
            </button>
            <button id="touch-shoot" class="touch-btn touch-btn-shoot touch-arc-shoot" type="button">
              <svg class="touch-shoot-ring" viewBox="0 0 100 100" aria-hidden="true">
                <circle class="ring-bg" cx="50" cy="50" r="46" />
                <circle id="touch-shoot-ring-fg" class="ring-fg" cx="50" cy="50" r="46" />
              </svg>
              <span id="touch-shoot-main">슛 / 패스</span>
              <small id="touch-shoot-sub">▲ 공중 · ◀ 감차 ▶</small>
            </button>
          </div>
        </div>
      </div>

      <!-- CAREER HUB OVERLAY -->
      <div id="menu-overlay" class="overlay menu-overlay">
        <div class="menu-card hub-card">
          <div class="menu-header">
            <div class="brand-lockup">
              <span class="brand-tag">K리그 1 선수 커리어</span>
              <h1 class="brand-title">STRIKER <span>1ST</span></h1>
            </div>
            <div class="menu-header-right">
              <div id="menu-stats" class="career-badge"></div>
              <div class="menu-header-btns">
                <button id="btn-dev-tools" class="btn-secondary btn-sm" type="button" title="단축키: F10">${icon('wrench')}<span>개발자</span></button>
                <button id="btn-save-manager" class="btn-secondary btn-sm" type="button">저장/불러오기</button>
                <button id="btn-squad-view" class="btn-secondary btn-sm" type="button">라인업</button>
                <button id="btn-edit-profile" class="btn-secondary btn-sm" type="button">선수 설정</button>
              </div>
            </div>
          </div>

          <nav class="hub-tabs" role="tablist">
            <button type="button" class="hub-tab active" data-tab="home">커리어 홈</button>
            <button type="button" class="hub-tab" data-tab="grow">선수 성장 <span id="hub-sp-dot" class="sp-dot hidden"></span></button>
            <button type="button" class="hub-tab" data-tab="table">시즌 · 순위</button>
            <button type="button" class="hub-tab" data-tab="train">훈련장</button>
            <button type="button" class="hub-tab" data-tab="shop">상점 · 자산</button>
            <button type="button" class="hub-tab" data-tab="transfer">이적 시장</button>
          </nav>

          <!-- TAB 1: HOME -->
          <section class="hub-panel" data-panel="home">
            <div id="hub-home-body"></div>
            <div class="match-setup-bar" id="match-setup-bar">
              <span class="msb-tag">친선전</span>
              <div class="msb-home" id="msb-home-label">울산 HD (OVR 70)</div>
              <span class="msb-vs">VS</span>
              <select id="sel-opp-league" class="msb-select" aria-label="상대 리그"></select>
              <select id="sel-opp-club" class="msb-select" aria-label="상대 팀"></select>
              <button id="btn-start-match" class="btn-match btn-sm" type="button">친선 경기</button>
            </div>
          </section>

          <!-- TAB 2: GROW (SP ALLOCATION) -->
          <section class="hub-panel hidden" data-panel="grow">
            <div id="hub-grow-body"></div>
          </section>

          <!-- TAB 3: SEASON / TABLE -->
          <section class="hub-panel hidden" data-panel="table">
            <div id="hub-table-body"></div>
          </section>

          <!-- TAB 4: TRAINING GROUND -->
          <section class="hub-panel hidden" data-panel="train">
            <div class="train-cap-bar">
              <p class="menu-lead">훈련 드릴을 제한 시간과 기회 안에 완료해 XP와 SP를 획득하세요</p>
              <span id="train-sessions-badge" class="sp-badge">잔여 훈련 2/2회</span>
            </div>
            <div id="drill-list" class="drill-list"></div>
            <div class="hub-train-cta">
              <button id="btn-start" class="btn-primary" type="button">선택한 훈련 시작</button>
            </div>
          </section>

          <!-- TAB 5: SHOP & ASSETS -->
          <section class="hub-panel hidden" data-panel="shop">
            <div id="hub-shop-body"></div>
          </section>

          <!-- TAB 6: TRANSFERS -->
          <section class="hub-panel hidden" data-panel="transfer">
            <div id="hub-transfer-body"></div>
          </section>

          <div class="menu-footer compact">
            <div class="controls-legend">
              <span><strong>왼손</strong> <kbd>WASD</kbd> 이동 · <kbd>Shift</kbd> 질주 · <kbd>Q/E</kbd> 감아차기 · <kbd>V</kbd> 태클 · <kbd>F</kbd> 패스요청 · <kbd>Z</kbd> 치달 · <kbd>X</kbd> 헛다리 · <kbd>1-5</kbd> 개인기 · <kbd>R</kbd> 공</span>
              <span><strong>오른손(마우스)</strong> 시점 이동 · <kbd>좌클릭</kbd> 바닥패스/슛 · <kbd>우클릭 홀드</kbd> 공중패스 · <kbd>휠클릭</kbd> 패스요청</span>
            </div>
          </div>
        </div>
      </div>

      <!-- CHARACTER & K-LEAGUE CLUB SETUP MODAL -->
      <div id="profile-overlay" class="overlay modal-overlay hidden">
        <div class="modal-card profile-card" id="profile-body"></div>
      </div>

      <!-- REAL SQUAD PREVIEW MODAL -->
      <div id="squad-overlay" class="overlay modal-overlay hidden">
        <div class="modal-card squad-card" id="squad-body"></div>
      </div>

      <!-- END-OF-SEASON AWARDS CEREMONY MODAL -->
      <div id="season-overlay" class="overlay modal-overlay hidden">
        <div class="modal-card season-card" id="season-body"></div>
      </div>

      <!-- SAVE FILE / SLOTS MANAGER MODAL -->
      <div id="save-overlay" class="overlay modal-overlay hidden">
        <div class="modal-card save-card" id="save-body"></div>
      </div>
      <input id="save-file-input" type="file" accept=".json,application/json" class="hidden" />

      <!-- DEVELOPER OPTIONS PANEL (F10) -->
      <div id="dev-overlay" class="overlay modal-overlay hidden">
        <div class="modal-card dev-card">
          <h2>${icon('wrench')}<span>개발자 옵션</span><small class="modal-title-meta">(F10)</small></h2>
          <p class="modal-sub">하늘, 날씨, 경기장, 3D 시네마틱 컷신과 능력치를 즉시 테스트합니다</p>
          <div class="dev-section">
            <strong>하늘 / 시간대</strong>
            <div class="sky-chips" id="dev-sky-chips">
              <button type="button" class="sky-chip" data-sky="day">${icon('sun')}<span>낮</span></button>
              <button type="button" class="sky-chip" data-sky="sunset">${icon('sunset')}<span>노을</span></button>
              <button type="button" class="sky-chip" data-sky="night">${icon('moon')}<span>밤</span></button>
              <button type="button" class="sky-chip incursion" data-sky="incursion">${icon('alert')}<span>인커전</span></button>
            </div>
          </div>
          <div class="dev-section">
            <strong>날씨</strong>
            <div class="sky-chips" id="dev-weather-chips">
              <button type="button" class="sky-chip" data-weather="clear">${icon('sun')}<span>화창</span></button>
              <button type="button" class="sky-chip" data-weather="rain">${icon('rain')}<span>비</span></button>
              <button type="button" class="sky-chip" data-weather="snow">${icon('snow')}<span>눈</span></button>
              <button type="button" class="sky-chip" data-weather="fog">${icon('fog')}<span>안개</span></button>
            </div>
          </div>
          <div class="dev-section">
            <strong>경기장 등급 미리보기</strong>
            <div class="dev-btn-row">
              <button type="button" class="btn-secondary btn-sm" data-dev-tier="low">지역 경기장</button>
              <button type="button" class="btn-secondary btn-sm" data-dev-tier="mid">프로 스타디움</button>
              <button type="button" class="btn-primary btn-sm" data-dev-tier="elite">메가 아레나</button>
            </div>
          </div>
          <div class="dev-section">
            <strong>3D 시네마틱 컷신</strong>
            <div class="dev-btn-grid">
              <button type="button" class="btn-secondary btn-sm" data-dev-cs="transfer">${icon('plane')}<span>이적 컷신</span></button>
              <button type="button" class="btn-secondary btn-sm" data-dev-cs="title">${icon('trophy')}<span>우승 컷신</span></button>
              <button type="button" class="btn-secondary btn-sm" data-dev-cs="golden_boot">${icon('award')}<span>득점왕 컷신</span></button>
              <button type="button" class="btn-secondary btn-sm" data-dev-cs="assist_king">${icon('target')}<span>도움왕 컷신</span></button>
              <button type="button" class="btn-secondary btn-sm" data-dev-cs="retire">${icon('logOut')}<span>은퇴식 컷신</span></button>
              <button type="button" class="btn-secondary btn-sm" id="btn-dev-ballondor">${icon('trophy')}<span>발롱도르 2D</span></button>
              <button type="button" class="btn-secondary btn-sm" data-dev-cs="ballon_dor">${icon('trophy')}<span>발롱도르 3D</span></button>
              <button type="button" class="btn-secondary btn-sm" data-dev-cs="nxgn">${icon('award')}<span>NXGN 3D</span></button>
              <button type="button" class="btn-secondary btn-sm" data-dev-cs="intl_title">${icon('crown')}<span>국대 우승 3D</span></button>
              <button type="button" class="btn-primary btn-sm" data-dev-cs="treble">${icon('crown')}<span>트레블 연속</span></button>
            </div>
          </div>
          <div class="dev-section">
            <strong>국가대표 대회 테스트</strong>
            <div class="dev-btn-row">
              <button type="button" class="btn-secondary btn-sm" id="btn-dev-asian-cup">2028 아시안컵 시작</button>
              <button type="button" class="btn-primary btn-sm" id="btn-dev-world-cup">2030 월드컵 시작</button>
            </div>
          </div>
          <div class="dev-section">
            <strong>선수 치트</strong>
            <div class="dev-btn-row">
              <button type="button" class="btn-primary btn-sm" id="btn-dev-ovr88">OVR 88 (F9)</button>
              <button type="button" class="btn-secondary btn-sm" id="btn-dev-age-plus">나이 +1세</button>
              <button type="button" class="btn-secondary btn-sm" id="btn-dev-age-vet">나이 +10세</button>
            </div>
          </div>
          <div class="modal-actions row spaced">
            <button id="btn-dev-close" class="btn-ghost" type="button">닫기</button>
          </div>
        </div>
      </div>

      <!-- PAUSE OVERLAY -->
      <div id="pause-overlay" class="overlay modal-overlay hidden">
        <div class="modal-card pause-card">
          <h2>일시정지</h2>
          <p class="modal-sub">왼손은 WASD 주변만, 오른손 마우스로 시점·패스·슈팅을 바로 제어합니다.</p>
          <div class="pause-controls-grid">
            <div class="pcg-box">
              <strong>왼손 (WASD 홈)</strong>
              <div class="pcg-row"><kbd>W A S D</kbd><span>이동</span></div>
              <div class="pcg-row"><kbd>Shift</kbd><span>달리기</span></div>
              <div class="pcg-row"><kbd>Q / E</kbd><span>왼/오른 감아차기</span></div>
              <div class="pcg-row"><kbd>Z</kbd><span>치달 (폭발 가속)</span></div>
              <div class="pcg-row"><kbd>X</kbd><span>헛다리</span></div>
              <div class="pcg-row"><kbd>1 - 5</kbd><span>룰렛·크로케타·플립·촙·레인보우</span></div>
              <div class="pcg-row"><kbd>F</kbd><span>패스 요청</span> · <kbd>C 홀드</kbd><span>공중패스</span> · <kbd>V</kbd><span>태클</span> · <kbd>R</kbd><span>공</span></div>
            </div>
            <div class="pcg-box">
              <strong>오른손 (마우스)</strong>
              <div class="pcg-row"><kbd>포인터 이동</kbd><span>시점 (화면 클릭 시 FPS 고정)</span></div>
              <div class="pcg-row"><kbd>좌클릭 / Space</kbd><span>바닥패스(탭) · 슛(홀드)</span></div>
              <div class="pcg-row"><kbd>우클릭 홀드</kbd><span>공중패스 / 크로스 (게이지)</span></div>
              <div class="pcg-row"><kbd>휠클릭</kbd><span>패스 요청</span> · <kbd>측면버튼</kbd><span>태클</span></div>
              <div class="sens-control">
                <label for="pause-sens-slider">시점 감도 <strong id="pause-sens-val">1.0x</strong></label>
                <input id="pause-sens-slider" type="range" min="0.4" max="2.2" step="0.1" value="1.0" />
              </div>
              <div class="sky-setting-row">
                <span class="sky-label">하늘 / 시간대 (설정)</span>
                <div class="sky-chips" id="pause-sky-chips">
                  <button type="button" class="sky-chip" data-sky="day">낮</button>
                  <button type="button" class="sky-chip" data-sky="sunset">노을</button>
                  <button type="button" class="sky-chip" data-sky="night">밤</button>
                  <button type="button" class="sky-chip incursion" data-sky="incursion">인커전</button>
                </div>
              </div>
              <div class="sky-setting-row">
                <span class="sky-label">날씨</span>
                <div class="sky-chips" id="pause-weather-chips">
                  <button type="button" class="sky-chip" data-weather="clear">화창</button>
                  <button type="button" class="sky-chip" data-weather="rain">비</button>
                  <button type="button" class="sky-chip" data-weather="snow">눈</button>
                  <button type="button" class="sky-chip" data-weather="fog">안개</button>
                </div>
              </div>
              <div class="sky-setting-row">
                <span class="sky-label">그래픽 품질</span>
                <div class="sky-chips" id="pause-graphics-chips">
                  <button type="button" class="sky-chip" data-gfx="ultra_low">초저전력 30</button>
                  <button type="button" class="sky-chip" data-gfx="low">낮음 30</button>
                  <button type="button" class="sky-chip" data-gfx="medium">보통</button>
                  <button type="button" class="sky-chip" data-gfx="high">높음</button>
                </div>
              </div>
              <div class="sky-setting-row">
                <span class="sky-label">모바일 개인기 버튼 (탭 기본 기술)</span>
                <div class="sky-chips" id="pause-skill-chips">
                  ${SKILL_MOVES.map(
                    (sk) =>
                      `<button type="button" class="sky-chip ${sk.id === this.selectedQuickSkillId ? 'active' : ''}" data-quick-skill="${sk.id}">${sk.shortName}</button>`
                  ).join('')}
                </div>
              </div>
            </div>
          </div>
          <div class="modal-actions">
            <button id="btn-resume" class="btn-primary" type="button">계속 플레이</button>
            <div class="pause-save-row">
              <button id="btn-pause-save" class="btn-secondary" type="button">세이브 파일 저장 (.json)</button>
              <button id="btn-pause-save-mgr" class="btn-secondary" type="button">저장 슬롯 / 불러오기</button>
            </div>
            <button id="btn-pause-retry" class="btn-secondary" type="button">다시 시도</button>
            <button id="btn-pause-dev-tools" class="btn-secondary" type="button">${icon('wrench')}<span>개발자 옵션 (F10)</span></button>
            <button id="btn-pause-cheat-ovr88" class="btn-ghost" type="button">치트: OVR 88 + 메가 아레나 (F9)</button>
            <button id="btn-pause-menu" class="btn-ghost" type="button">커리어 허브로</button>
          </div>
        </div>
      </div>

      <!-- GOAL CELEBRATION OVERLAY -->
      <div id="goal-overlay" class="overlay goal-overlay hidden">
        <div class="goal-banner" id="goal-banner-body"></div>
      </div>

      <!-- DRILL COMPLETE OVERLAY -->
      <div id="complete-overlay" class="overlay modal-overlay hidden">
        <div class="modal-card complete-card" id="complete-body"></div>
      </div>

      <!-- 3D CINEMATIC CUTSCENE OVERLAY (Transfer / Title / Golden Boot / Assist King) -->
      <div id="cutscene-overlay" class="cutscene-overlay hidden">
        <div class="cs-bar cs-bar-top">
          <span class="cs-badge" id="cs-badge">S1 · K LEAGUE 1</span>
          <div class="cs-top-right">
            <span class="cs-queue hidden" id="cs-queue">1 / 3</span>
            <button id="btn-cs-skip" class="btn-cs-skip" type="button"><span>다음 / 건너뛰기</span>${icon('chevronRight')}</button>
          </div>
        </div>
        <div class="cs-bar cs-bar-bot">
          <div class="cs-lower-third">
            <span class="cs-accent-bar" id="cs-accent-bar"></span>
            <div class="cs-text">
              <div class="cs-kicker" id="cs-kicker">공식 이적</div>
              <h2 class="cs-title" id="cs-title">입단 발표</h2>
              <p class="cs-sub" id="cs-sub"></p>
            </div>
            <span class="cs-club-dot" id="cs-club-dot"></span>
          </div>
          <div class="cs-progress"><div class="cs-progress-fill" id="cs-progress-fill"></div></div>
        </div>
      </div>
    `;

    this.menuOverlay = this.root.querySelector('#menu-overlay')!;
    this.playHud = this.root.querySelector('#play-hud')!;
    this.pauseOverlay = this.root.querySelector('#pause-overlay')!;
    this.goalOverlay = this.root.querySelector('#goal-overlay')!;
    this.completeOverlay = this.root.querySelector('#complete-overlay')!;
    this.cutsceneOverlay = this.root.querySelector('#cutscene-overlay')!;
    this.cutsceneOverlay.querySelector('#btn-cs-skip')?.addEventListener('click', () => {
      this.callbacks.onSkipCutscene();
    });
    this.drillListEl = this.root.querySelector('#drill-list')!;
    this.menuStatsEl = this.root.querySelector('#menu-stats')!;

    this.hudDrillName = this.root.querySelector('#hud-drill-name')!;
    this.hudTimer = this.root.querySelector('#hud-timer')!;
    this.hudCones = this.root.querySelector('#hud-cones')!;
    this.hudGoals = this.root.querySelector('#hud-goals')!;
    this.hudOvr = this.root.querySelector('#hud-ovr')!;
    this.hudRating = this.root.querySelector('#hud-rating')!;
    this.hudRatingNum = this.root.querySelector('#hud-rating-num')!;
    this.hudRatingFill = this.root.querySelector('#hud-rating-fill')!;
    this.hudCards = this.root.querySelector('#hud-cards')!;
    this.ratingDeltaPop = this.root.querySelector('#rating-delta-pop')!;
    this.ratingFeedEl = this.root.querySelector('#rating-feed')!;
    this.hudPoss = this.root.querySelector('#hud-poss')!;
    this.damageVignette = this.root.querySelector('#damage-vignette')!;
    this.possessionVignette = this.root.querySelector('#possession-vignette')!;
    this.possFocusBadge = this.root.querySelector('#poss-focus-badge')!;
    this.radarCanvas = this.root.querySelector('#radar-canvas')!;
    this.radarCtx = this.radarCanvas.getContext('2d')!;
    this.chargeWrap = this.root.querySelector('#charge-wrap')!;
    this.chargeFill = this.root.querySelector('#charge-fill')!;
    this.chargeLabel = this.root.querySelector('#charge-label')!;
    this.staminaWrap = this.root.querySelector('#stamina-wrap')!;
    this.staminaFill = this.root.querySelector('#stamina-fill')!;
    this.ballArrow = this.root.querySelector('#ball-arrow')!;
    this.threatIndicators = this.root.querySelector('#threat-indicators')!;
    this.threatArcEls = Array.from(
      this.threatIndicators.querySelectorAll<HTMLElement>('.threat-arc')
    );
    this.crosshair = this.root.querySelector('#crosshair')!;
    this.toastEl = this.root.querySelector('#toast')!;
    this.celebHud = this.root.querySelector('#celeb-hud')!;
    this.celebTitle = this.root.querySelector('#celeb-title')!;
    this.celebMeta = this.root.querySelector('#celeb-meta')!;
    this.replayHud = this.root.querySelector('#replay-hud')!;
    this.replayGoalTag = this.root.querySelector('#replay-goal-tag')!;
    this.halftimeHud = this.root.querySelector('#halftime-hud')!;
    this.halftimeScore = this.root.querySelector('#halftime-score')!;
    this.volleyRingEl = this.root.querySelector('#volley-ring')!;
    this.volleyOuterEl = this.root.querySelector('#volley-outer')!;
    this.clutchVignetteEl = this.root.querySelector('#clutch-vignette')!;
    this.hlIntroEl = this.root.querySelector('#hl-intro-hud')!;
    this.hlIntroMinEl = this.root.querySelector('#hl-intro-min')!;
    this.hlIntroTitleEl = this.root.querySelector('#hl-intro-title')!;
    this.hlIntroSubEl = this.root.querySelector('#hl-intro-sub')!;
    this.hlIntroCountEl = this.root.querySelector('#hl-intro-count')!;
    this.muteBtn = this.root.querySelector('#btn-mute')!;
    this.touchLayer = this.root.querySelector('#touch-layer')!;
    this.touchToggleBtn = this.root.querySelector('#btn-touch-toggle')!;
    this.touchShootRing = this.root.querySelector('#touch-shoot-ring-fg')!;
    this.touchShootMain = this.root.querySelector('#touch-shoot-main')!;
    this.touchShootSub = this.root.querySelector('#touch-shoot-sub')!;
    this.profileOverlay = this.root.querySelector('#profile-overlay')!;
    this.squadOverlay = this.root.querySelector('#squad-overlay')!;
    this.seasonOverlay = this.root.querySelector('#season-overlay')!;
    this.saveOverlay = this.root.querySelector('#save-overlay')!;
    this.devOverlay = this.root.querySelector('#dev-overlay')!;
    this.saveFileInput = this.root.querySelector('#save-file-input')!;
    this.pointerLockPill = this.root.querySelector('#pointer-lock-pill')!;
    this.pauseSensSlider = this.root.querySelector('#pause-sens-slider')!;
    this.pauseSensVal = this.root.querySelector('#pause-sens-val')!;
    this.msbHomeLabel = this.root.querySelector('#msb-home-label')!;
    this.selOppLeague = this.root.querySelector('#sel-opp-league')!;
    this.selOppClub = this.root.querySelector('#sel-opp-club')!;
    this.callPassBtn = this.root.querySelector('#btn-call-pass')!;
    this.triggerRunBtn = this.root.querySelector('#btn-trigger-run')!;
    this.recallBtn = this.root.querySelector('#btn-recall')!;
    this.touchRecallBtn = this.root.querySelector('#touch-recall')!;
    this.touchCallPassBtn = this.root.querySelector('#touch-call-pass')!;
    this.touchTriggerRunBtn = this.root.querySelector('#touch-trigger-run')!;
    this.hintStrip = this.root.querySelector('#hint-strip')!;
    this.tackleBtn = this.root.querySelector('#btn-tackle');
    this.scoreboardKickers = this.root.querySelectorAll('.scoreboard .sb-kicker');
    this.skyChipBtns = this.root.querySelectorAll<HTMLButtonElement>('#pause-sky-chips [data-sky], #dev-sky-chips [data-sky]');
    this.weatherChipBtns = this.root.querySelectorAll<HTMLButtonElement>('#pause-weather-chips [data-weather], #dev-weather-chips [data-weather]');
    this.gfxChipBtns = this.root.querySelectorAll<HTMLButtonElement>('#pause-graphics-chips [data-gfx]');
    this.quickSkillChipBtns = this.root.querySelectorAll<HTMLButtonElement>('#pause-skill-chips [data-quick-skill]');
    this.skillChipBtns = this.root.querySelectorAll<HTMLButtonElement>('.skill-chip');

    this.selOppLeague.innerHTML = ALL_LEAGUES.map(
      (lg) => `<option value="${lg}">${lg === 'K League 1' ? 'K리그 1' : lg}</option>`
    ).join('');
    this.selOppLeague.value = this.selectedOppLeague;

    this.root.querySelectorAll<HTMLButtonElement>('.celeb-btn').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        const move = btn.dataset.celeb as 'slide' | 'siuuu' | 'fist' | 'ears' | 'arms' | 'heart' | 'pray' | 'plane' | 'camera' | 'olise' | 'mask' | 'ring' | 'calma' | 'shush' | 'louder' | 'roar' | 'jersey' | 'point';
        this.callbacks.onCelebrate(move);
      });
    });
    this.root.querySelector('#btn-skip-celeb')!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onSkipPostGoal();
    });
    this.root.querySelector('#btn-export-replay')!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onExportReplay?.();
    });
    this.root.querySelector('#btn-skip-replay')!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onSkipPostGoal();
    });
    this.root.querySelector('#btn-start-second-half')!.addEventListener('click', () => {
      this.callbacks.onStartSecondHalf();
    });

    this.root.querySelectorAll<HTMLButtonElement>('.skill-chip').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try { navigator.vibrate(10); } catch { /* ignore */ }
        }
        const id = btn.dataset.skillId as SkillMoveId;
        this.callbacks.onSkill(id);
      });
    });

    this.renderDrillCards();
  }

  private renderDrillCards(): void {
    this.drillListEl.innerHTML = DRILLS.map((d: DrillConfig) => {
      const selected = d.id === this.selectedDrillId ? 'selected' : '';
      const goalText = d.targetGoals > 0 ? (d.mode === 'pass' ? `패스 ${d.targetGoals}회` : `목표 ${d.targetGoals}골`) : '무제한 자유';
      const extraTag =
        d.defenders?.length && d.hasKeeper
          ? '수비+GK'
          : d.hasKeeper
            ? 'AI GK'
            : d.cones.filter((c) => c.isGate).length > 0
              ? `콘 ${d.cones.filter((c) => c.isGate).length}개`
              : d.mode === 'pass'
                ? '패스 타깃'
                : '자유 코스';
      return `
        <button class="drill-card ${selected}" data-drill-id="${d.id}" type="button">
          <div class="drill-card-top">
            <span class="drill-diff">${d.difficulty}</span>
            <span class="drill-meta">${extraTag} · ${goalText}</span>
          </div>
          <h3>${d.name}</h3>
          <p>${d.description}</p>
        </button>
      `;
    }).join('');

    this.drillListEl.querySelectorAll<HTMLButtonElement>('.drill-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.drillId as DrillId;
        this.selectedDrillId = id;
        this.callbacks.onSelectDrill(id);
        this.renderDrillCards();
        this.lastHubKey = '';
        if (this.latestSnapshot) this.renderHubPanels(this.latestSnapshot);
      });
    });
  }

  private bindEvents(): void {
    this.root.querySelector('#btn-start')!.addEventListener('click', () => {
      this.callbacks.onStartDrill(this.selectedDrillId);
    });
    this.root.querySelector('#btn-start-match')!.addEventListener('click', () => {
      this.callbacks.onStartMatch();
    });
    this.root.querySelectorAll<HTMLButtonElement>('.hub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab as typeof this.activeHubTab;
        this.setHubTab(tab);
      });
    });
    this.root.querySelector('#btn-tackle')!.addEventListener('click', () => {
      this.callbacks.onTackle();
    });
    this.root.querySelector('#btn-call-pass')!.addEventListener('click', () => {
      this.callbacks.onCallPass();
    });
    this.root.querySelector('#btn-trigger-run')!.addEventListener('click', () => {
      this.callbacks.onTriggerRun();
    });
    this.root.querySelector('#btn-edit-profile')!.addEventListener('click', () => {
      this.openProfileModal();
    });
    this.root.querySelector('#btn-save-manager')!.addEventListener('click', () => {
      this.openSaveModal();
    });
    this.root.querySelector('#btn-squad-view')!.addEventListener('click', () => {
      this.openSquadModal();
    });
    this.saveFileInput.addEventListener('change', () => {
      const file = this.saveFileInput.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const res = this.callbacks.onImportSave(text);
        this.saveStatusMessage = res.message;
        this.saveStatusTone = res.ok ? 'good' : 'warn';
        this.renderSaveModal();
      };
      reader.onerror = () => {
        this.saveStatusMessage = '파일을 읽지 못했습니다.';
        this.saveStatusTone = 'warn';
        this.renderSaveModal();
      };
      reader.readAsText(file, 'utf-8');
      this.saveFileInput.value = '';
    });
    this.pauseSensSlider.addEventListener('input', () => {
      const val = Number(this.pauseSensSlider.value);
      this.pauseSensVal.textContent = `${val.toFixed(1)}x`;
      this.callbacks.onSetMouseSensitivity(val);
    });
    this.root.querySelector('#btn-pause-save')!.addEventListener('click', () => {
      const filename = this.callbacks.onExportSave();
      this.saveStatusMessage = `저장 파일 다운로드됨: ${filename}`;
      this.saveStatusTone = 'good';
    });
    this.root.querySelector('#btn-pause-save-mgr')!.addEventListener('click', () => {
      this.openSaveModal();
    });
    this.root.querySelector('#btn-dev-tools')?.addEventListener('click', () => {
      this.devOverlay.classList.remove('hidden');
    });
    this.root.querySelector('#btn-pause-dev-tools')?.addEventListener('click', () => {
      this.devOverlay.classList.remove('hidden');
    });
    this.root.querySelector('#btn-dev-close')?.addEventListener('click', () => {
      this.devOverlay.classList.add('hidden');
    });
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Escape') {
        if (!this.devOverlay.classList.contains('hidden')) {
          this.devOverlay.classList.add('hidden');
          e.stopPropagation();
        } else if (!this.saveOverlay.classList.contains('hidden')) {
          this.saveOverlay.classList.add('hidden');
          e.stopPropagation();
        } else if (!this.profileOverlay.classList.contains('hidden')) {
          this.profileOverlay.classList.add('hidden');
          e.stopPropagation();
        } else if (!this.squadOverlay.classList.contains('hidden')) {
          this.squadOverlay.classList.add('hidden');
          e.stopPropagation();
        }
        return;
      }
      if (e.code === 'F10') {
        e.preventDefault();
        const willOpen = this.devOverlay.classList.contains('hidden');
        if (willOpen && this.lastPhase === 'playing') {
          this.callbacks.onPause();
        }
        this.devOverlay.classList.toggle('hidden');
      }
    });
    this.root.querySelectorAll<HTMLButtonElement>('#pause-sky-chips [data-sky], #dev-sky-chips [data-sky]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.sky as 'day' | 'sunset' | 'night' | 'incursion';
        this.callbacks.onSetSkyPreset(preset);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('#pause-weather-chips [data-weather], #dev-weather-chips [data-weather]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.weather as 'clear' | 'rain' | 'snow' | 'fog';
        this.callbacks.onSetWeatherPreset(preset);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('#pause-graphics-chips [data-gfx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tier = btn.dataset.gfx as 'ultra_low' | 'low' | 'medium' | 'high';
        this.callbacks.onSetGraphicsQuality(tier);
        this.root.querySelectorAll<HTMLButtonElement>('#pause-graphics-chips [data-gfx]').forEach((b) => {
          b.classList.toggle('active', b.dataset.gfx === tier);
        });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('#pause-skill-chips [data-quick-skill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.quickSkill as SkillMoveId;
        this.setQuickSkillId(id);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-dev-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tier = btn.dataset.devTier as 'low' | 'mid' | 'elite';
        this.devOverlay.classList.add('hidden');
        this.callbacks.onDevSetStadiumTier(tier);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-dev-cs]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.devCs as
          | 'transfer'
          | 'title'
          | 'golden_boot'
          | 'assist_king'
          | 'retire'
          | 'treble'
          | 'ballon_dor'
          | 'nxgn'
          | 'intl_title';
        this.devOverlay.classList.add('hidden');
        this.callbacks.onDevPreviewCutscene(kind);
      });
    });
    this.root.querySelector('#btn-dev-ovr88')?.addEventListener('click', () => {
      this.callbacks.onCheatOvr88();
    });
    this.root.querySelector('#btn-dev-ballondor')?.addEventListener('click', () => {
      const snap = this.latestSnapshot;
      if (!snap?.career) return;
      if (!snap.career.ballonDorRanking?.length) {
        generateSeasonBallonDor(snap.career, this.latestProfile?.name ?? 'STRIKER');
      }
      this.root.querySelector('#dev-overlay')?.classList.add('hidden');
      if (snap.career.ballonDorRanking?.length) {
        this.playBallonDorCeremony(
          snap.career.ballonDorRanking,
          snap.career.ballonDorSeason ?? snap.career.season
        );
      }
    });
    this.root.querySelector('#btn-dev-asian-cup')?.addEventListener('click', () => {
      this.root.querySelector('#dev-overlay')?.classList.add('hidden');
      this.lastHubKey = '';
      this.callbacks.onDevStartIntl('asian_cup');
    });
    this.root.querySelector('#btn-dev-world-cup')?.addEventListener('click', () => {
      this.root.querySelector('#dev-overlay')?.classList.add('hidden');
      this.lastHubKey = '';
      this.callbacks.onDevStartIntl('world_cup');
    });
    this.root.querySelector('#btn-dev-age-plus')?.addEventListener('click', () => {
      this.callbacks.onDevBumpAge(1);
    });
    this.root.querySelector('#btn-dev-age-vet')?.addEventListener('click', () => {
      this.callbacks.onDevBumpAge(10);
    });
    this.selOppLeague.addEventListener('change', () => {
      this.selectedOppLeague = this.selOppLeague.value;
      const list = getClubsByLeague(this.selectedOppLeague).filter(
        (c) => c.id !== this.latestProfile?.clubId
      );
      if (this.latestProfile && list.length > 0) {
        const nextProfile = { ...this.latestProfile, opponentClubId: list[0].id };
        this.latestProfile = nextProfile;
        this.callbacks.onSaveProfile(nextProfile);
        this.syncOpponentDropdowns(nextProfile);
      }
    });
    this.selOppClub.addEventListener('change', () => {
      if (!this.latestProfile) return;
      const nextProfile = { ...this.latestProfile, opponentClubId: this.selOppClub.value };
      this.latestProfile = nextProfile;
      this.callbacks.onSaveProfile(nextProfile);
      this.syncOpponentDropdowns(nextProfile);
    });
    this.root.querySelector('#btn-resume')!.addEventListener('click', () => this.callbacks.onResume());
    this.root.querySelector('#btn-pause-retry')!.addEventListener('click', () => this.callbacks.onRetry());
    this.root.querySelector('#btn-pause-cheat-ovr88')?.addEventListener('click', () => this.callbacks.onCheatOvr88());
    this.root.querySelector('#btn-pause-menu')!.addEventListener('click', () => this.callbacks.onMenu());
    this.root.querySelector('#btn-pause')!.addEventListener('click', () => this.callbacks.onPause());
    this.root.querySelector('#btn-recall')!.addEventListener('click', () => this.callbacks.onRecallBall());

    this.muteBtn.addEventListener('click', () => {
      const muted = this.callbacks.onToggleMute();
      this.muteBtn.innerHTML = muted
        ? `${icon('volumeOff')}<span>음소거</span>`
        : `${icon('volumeOn')}<span>소리</span>`;
      this.muteBtn.classList.toggle('active', muted);
    });

    this.touchToggleBtn.addEventListener('click', () => {
      this.showTouchControls = !this.showTouchControls;
      document.body.classList.toggle('mobile-touch', this.showTouchControls);
      this.touchLayer.classList.toggle('hidden', !this.showTouchControls);
      this.touchToggleBtn.classList.toggle('active', this.showTouchControls);
    });
    this.touchToggleBtn.classList.toggle('active', this.showTouchControls);

    // Subtle haptic feedback helper for supported mobile browsers
    const haptic = (ms = 12) => {
      try {
        navigator.vibrate?.(ms);
      } catch {
        // ignore unsupported
      }
    };

    // Dismissible portrait rotation hint on phones
    const rotateTip = this.root.querySelector('#rotate-tip') as HTMLElement;
    const checkPortrait = () => {
      const isPortraitPhone =
        this.showTouchControls &&
        window.innerHeight > window.innerWidth &&
        window.innerWidth <= 560 &&
        rotateTip.dataset.dismissed !== '1';
      rotateTip.classList.toggle('hidden', !isPortraitPhone);
    };
    this.root.querySelector('#btn-dismiss-rotate')?.addEventListener('click', () => {
      rotateTip.dataset.dismissed = '1';
      rotateTip.classList.add('hidden');
    });
    window.addEventListener('resize', checkPortrait);
    checkPortrait();

    // Virtual joystick with smooth deadzone (explicit sprint button prevents accidental mobile sprinting!)
    const stickBase = this.root.querySelector('#touch-stick-base') as HTMLElement;
    const stickKnob = this.root.querySelector('#touch-stick-knob') as HTMLElement;
    const deadzone = 0.14;
    const getStickMaxRadius = () => Math.max(36, Math.min(56, stickBase.clientWidth * 0.42 || 52));
    const syncSprintState = () => {
      this.callbacks.onVirtualSprint(this.sprintHeld || this.joystickAutoSprint);
      stickBase.classList.toggle('sprinting', this.joystickAutoSprint || this.sprintHeld);
    };

    const resetStick = (e?: PointerEvent) => {
      if (e && this.joystickPointerId !== null && e.pointerId !== this.joystickPointerId) return;
      this.joystickPointerId = null;
      this.joystickAutoSprint = false;
      stickKnob.style.transform = 'translate(0px, 0px)';
      this.callbacks.onVirtualMove(0, 0);
      syncSprintState();
    };

    stickBase.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      try {
        stickBase.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.joystickPointerId = e.pointerId;
      const rect = stickBase.getBoundingClientRect();
      this.joystickOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    });

    stickBase.addEventListener('pointermove', (e) => {
      if (this.joystickPointerId !== e.pointerId) return;
      e.stopPropagation();
      const maxRadius = getStickMaxRadius();
      const dx = e.clientX - this.joystickOrigin.x;
      const dy = e.clientY - this.joystickOrigin.y;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(maxRadius, dist);
      const nx = dist > 0 ? dx / dist : 0;
      const ny = dist > 0 ? dy / dist : 0;
      stickKnob.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
      const mag = clamped / maxRadius;
      if (mag < deadzone) {
        this.joystickAutoSprint = false;
        this.callbacks.onVirtualMove(0, 0);
      } else {
        const rescaled = (mag - deadzone) / (1 - deadzone);
        // Disable aggressive outer-ring auto-sprint so mobile players can dribble accurately!
        // Sprint is cleanly toggled via the dedicated 질주 button.
        this.joystickAutoSprint = false;
        this.callbacks.onVirtualMove(nx * rescaled, -ny * rescaled);
      }
      syncSprintState();
    });

    stickBase.addEventListener('pointerup', resetStick);
    stickBase.addEventListener('pointercancel', resetStick);

    // Swipe-to-Curve / Swipe-UP-to-Loft Shoot/Pass button!
    // Slide UP => 공중 패스, Slide DOWN => 침투 요청, Slide LEFT/RIGHT => 감차
    // In match mode without the ball, tapping calls for a pass (패스 요청).
    const shootBtn = this.root.querySelector('#touch-shoot') as HTMLButtonElement;
    const shootMain = this.root.querySelector('#touch-shoot-main') as HTMLElement;
    const shootSub = this.root.querySelector('#touch-shoot-sub') as HTMLElement;

    const resetShootVisual = () => {
      this.isSwipingShoot = false;
      this.shootLoftSwipe = false;
      this.shootRunSwipe = false;
      shootBtn.classList.remove('pressed', 'curve-left', 'curve-right', 'swipe-loft');
      shootBtn.style.transform = '';
      shootMain.textContent = '슛 / 패스';
      shootSub.textContent = '▲ 공중 · ▼ 침투';
    };

    shootBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      haptic(14);
      try {
        shootBtn.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.shootPointerId = e.pointerId;
      this.shootOriginX = e.clientX;
      this.shootOriginY = e.clientY;
      this.shootLoftSwipe = false;
      this.shootRunSwipe = false;
      this.isSwipingShoot = true;
      shootBtn.classList.add('pressed');
      this.callbacks.onVirtualCurve(0);
      this.callbacks.onVirtualShoot(true);
    });

    shootBtn.addEventListener('pointermove', (e) => {
      if (this.shootPointerId !== e.pointerId) return;
      e.stopPropagation();
      const dx = e.clientX - this.shootOriginX;
      const dy = e.clientY - this.shootOriginY;
      const clampedX = Math.max(-28, Math.min(28, dx * 0.6));
      const clampedY = Math.max(-26, Math.min(26, dy * 0.55));
      shootBtn.style.transform = `translate(${clampedX}px, ${clampedY}px) scale(0.95)`;

      if (!this.shootLoftSwipe && !this.shootRunSwipe && dy < -20 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        this.shootLoftSwipe = true;
        this.callbacks.onPromoteShootToLoft();
        shootBtn.classList.add('swipe-loft');
      } else if (!this.shootLoftSwipe && !this.shootRunSwipe && dy > 36 && Math.abs(dy) > Math.abs(dx) * 1.4) {
        this.shootRunSwipe = true;
        this.callbacks.onCancelVirtualShoot();
        shootBtn.classList.remove('curve-left', 'curve-right');
      }

      if (this.shootRunSwipe) {
        shootMain.textContent = '▼ 침투 요청';
        shootSub.textContent = '팀원 침투';
        return;
      }

      const curveDir = dx < -12 ? -1 : dx > 12 ? 1 : 0;
      this.callbacks.onVirtualCurve(curveDir);
      shootBtn.classList.toggle('curve-left', curveDir < 0);
      shootBtn.classList.toggle('curve-right', curveDir > 0);

      if (this.shootLoftSwipe) {
        if (curveDir < 0) {
          shootMain.textContent = '◀ 공중 감차';
          shootSub.textContent = '▲ 공중';
        } else if (curveDir > 0) {
          shootMain.textContent = '공중 감차 ▶';
          shootSub.textContent = '▲ 공중';
        } else {
          shootMain.textContent = '▲ 공중 패스';
          shootSub.textContent = '로빙 / 크로스';
        }
      } else if (curveDir < 0) {
        shootMain.textContent = '◀ 왼감차';
        shootSub.textContent = '패스 / 슛';
      } else if (curveDir > 0) {
        shootMain.textContent = '오른감차 ▶';
        shootSub.textContent = '패스 / 슛';
      } else {
        shootMain.textContent = '슛 / 패스';
        shootSub.textContent = '▲ 공중 · ▼ 침투';
      }
    });

    const endShoot = (e: PointerEvent) => {
      if (this.shootPointerId !== e.pointerId && this.shootPointerId !== null) return;
      e.stopPropagation();
      haptic(10);
      const wasLoft = this.shootLoftSwipe;
      const wasRun = this.shootRunSwipe;
      const isDefendingNow = this.touchLayer.classList.contains('mode-defense');
      const noBallInMatch =
        this.touchLayer.classList.contains('mode-match') &&
        !this.touchLayer.classList.contains('mode-attack');
      this.shootPointerId = null;
      resetShootVisual();
      if (wasRun) {
        this.callbacks.onTriggerRun();
      } else if (wasLoft) {
        this.callbacks.onVirtualLoft(false);
      } else if (isDefendingNow) {
        this.callbacks.onVirtualShoot(false);
        this.callbacks.onTackle();
      } else {
        this.callbacks.onVirtualShoot(false);
        if (noBallInMatch) {
          this.callbacks.onCallPass();
        }
      }
    };
    shootBtn.addEventListener('pointerup', endShoot);
    shootBtn.addEventListener('pointercancel', (e) => {
      if (this.shootPointerId !== e.pointerId) return;
      e.stopPropagation();
      // Never accidentally fire a pass/shot on a stray browser pointercancel!
      this.shootPointerId = null;
      resetShootVisual();
      this.callbacks.onCancelVirtualShoot();
    });

    // Hold-to-sprint button (press and hold to sprint, release to stop)
    const sprintBtn = this.root.querySelector('#touch-sprint') as HTMLButtonElement;
    sprintBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      haptic(8);
      try {
        sprintBtn.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.sprintPointerId = e.pointerId;
      this.sprintHeld = true;
      sprintBtn.classList.add('pressed', 'toggled');
      syncSprintState();
    });
    const endSprint = (e: PointerEvent) => {
      if (this.sprintPointerId !== null && e.pointerId !== this.sprintPointerId) return;
      e.stopPropagation();
      this.sprintPointerId = null;
      this.sprintHeld = false;
      sprintBtn.classList.remove('pressed', 'toggled');
      syncSprintState();
    };
    sprintBtn.addEventListener('pointerup', endSprint);
    sprintBtn.addEventListener('pointercancel', endSprint);

    this.root.querySelector('#touch-recall')!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      haptic(8);
      this.callbacks.onRecallBall();
    });
    this.root.querySelector('#touch-tackle')!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      haptic(18);
      this.callbacks.onTackle();
    });

    // Dedicated mobile Skill Move button (8-direction radial swipe wheel):
    // Tap = selected skill (default: 룰렛)
    // ▲ UP = 레인보우, ↗ UP-RIGHT = 룰렛, ▶ RIGHT = 플립플랩, ↘/↙ DOWN-SIDE = 호날두 촙,
    // ▼ DOWN = 치달, ◀ LEFT = 크로케타, ↖ UP-LEFT = 헛다리
    const skillBtn = this.root.querySelector('#touch-skill') as HTMLButtonElement;
    const skillMain = this.root.querySelector('#touch-skill-main') as HTMLElement;
    const skillSub = this.root.querySelector('#touch-skill-sub') as HTMLElement;
    const skillWheel = this.root.querySelector('#touch-skill-wheel') as HTMLElement | null;
    const skillNodes = skillWheel
      ? Array.from(skillWheel.querySelectorAll<HTMLElement>('.sk-node'))
      : [];
    const getQuickSkillShort = (id: SkillMoveId) =>
      SKILL_MOVES.find((sk) => sk.id === id)?.shortName ?? '룰렛';
    const highlightSkillNode = (cls: string | null) => {
      skillNodes.forEach((n) => n.classList.toggle('active', cls !== null && n.classList.contains(cls)));
    };
    const resetSkillBtn = () => {
      this.skillSwipeDir = null;
      skillBtn.classList.remove('pressed', 'swiping');
      skillWheel?.classList.remove('open');
      highlightSkillNode(null);
      skillBtn.style.transform = '';
      skillMain.textContent = '개인기';
      skillSub.textContent = getQuickSkillShort(this.selectedQuickSkillId);
    };

    const SKILL_SECTORS: Array<{
      cls: string;
      id: SkillMoveId;
      main: string;
      sub: string;
    }> = [
      { cls: 'sk-e', id: 'elastico', main: '플립플랩 ▶', sub: '탈압박' },
      { cls: 'sk-se', id: 'ronaldo_chop', main: '↘ 호날두 촙', sub: '컷인' },
      { cls: 'sk-s', id: 'knock_on', main: '▼ 치달', sub: '부스트' },
      { cls: 'sk-sw', id: 'ronaldo_chop', main: '↙ 호날두 촙', sub: '컷인' },
      { cls: 'sk-w', id: 'croqueta', main: '◀ 크로케타', sub: '돌파' },
      { cls: 'sk-nw', id: 'stepover', main: '↖ 헛다리', sub: '페인트' },
      { cls: 'sk-n', id: 'rainbow', main: '▲ 레인보우', sub: '플릭' },
      { cls: 'sk-ne', id: 'roulette', main: '↗ 룰렛', sub: '턴' },
    ];

    skillBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      haptic(12);
      try {
        skillBtn.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.skillPointerId = e.pointerId;
      this.skillOriginX = e.clientX;
      this.skillOriginY = e.clientY;
      this.skillSwipeDir = this.selectedQuickSkillId;
      skillBtn.classList.add('pressed');
      skillWheel?.classList.add('open');
      highlightSkillNode(null);
    });

    skillBtn.addEventListener('pointermove', (e) => {
      if (this.skillPointerId !== e.pointerId) return;
      e.stopPropagation();
      const dx = e.clientX - this.skillOriginX;
      const dy = e.clientY - this.skillOriginY;
      const dist = Math.hypot(dx, dy);
      const clampedX = Math.max(-22, Math.min(22, dx * 0.5));
      const clampedY = Math.max(-22, Math.min(22, dy * 0.5));
      skillBtn.style.transform = `translate(${clampedX}px, ${clampedY}px) scale(0.95)`;

      const threshold = 16;
      if (dist < threshold) {
        this.skillSwipeDir = this.selectedQuickSkillId;
        skillBtn.classList.remove('swiping');
        highlightSkillNode(null);
        skillMain.textContent = '개인기';
        skillSub.textContent = getQuickSkillShort(this.selectedQuickSkillId);
      } else {
        // Map angle (0 = right, +90 = down, 180 = left, -90 = up) into 8 sectors of 45°
        let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (deg < 0) deg += 360;
        const idx = Math.round(deg / 45) % 8;
        const sector = SKILL_SECTORS[idx];
        this.skillSwipeDir = sector.id;
        skillBtn.classList.add('swiping');
        highlightSkillNode(sector.cls);
        skillMain.textContent = sector.main;
        skillSub.textContent = sector.sub;
      }
    });

    const endSkill = (e: PointerEvent) => {
      if (this.skillPointerId !== null && e.pointerId !== this.skillPointerId) return;
      e.stopPropagation();
      const chosen = this.skillSwipeDir ?? this.selectedQuickSkillId;
      this.skillPointerId = null;
      resetSkillBtn();
      haptic(16);
      this.callbacks.onSkill(chosen);
    };
    skillBtn.addEventListener('pointerup', endSkill);
    skillBtn.addEventListener('pointercancel', () => {
      this.skillPointerId = null;
      resetSkillBtn();
    });
    this.root.querySelector('#touch-call-pass')!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      haptic(10);
      this.callbacks.onCallPass();
    });
    this.root.querySelector('#touch-trigger-run')!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      haptic(12);
      this.callbacks.onTriggerRun();
    });
    const touchLoftBtn = this.root.querySelector('#touch-loft-pass') as HTMLButtonElement;
    touchLoftBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      haptic(12);
      this.loftPointerId = e.pointerId;
      try {
        touchLoftBtn.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      touchLoftBtn.classList.add('pressed');
      this.callbacks.onVirtualLoft(true);
    });
    const endLoft = (e: PointerEvent) => {
      if (this.loftPointerId !== null && e.pointerId !== this.loftPointerId) return;
      e.stopPropagation();
      this.loftPointerId = null;
      touchLoftBtn.classList.remove('pressed');
      this.callbacks.onVirtualLoft(false);
    };
    touchLoftBtn.addEventListener('pointerup', endLoft);
    touchLoftBtn.addEventListener('pointercancel', endLoft);

    // Quick keyboard Enter/Space to advance goal banner
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (this.lastPhase === 'goal' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        this.callbacks.onRetry();
      }
    });
  }

  private syncOpponentDropdowns(profile: PlayerProfile): void {
    const home = getClubById(profile.clubId);
    const opp = getClubById(profile.opponentClubId);
    const msbHtml = `<span class="kit-dot" style="background:${home.kit.jersey}"></span><strong>${this.escapeHtml(home.displayName)}</strong> <small>OVR ${home.ovr}</small>`;
    if (msbHtml !== this.lastMsbHomeHtml) {
      this.lastMsbHomeHtml = msbHtml;
      this.msbHomeLabel.innerHTML = msbHtml;
    }

    this.selectedOppLeague = opp.league;
    if (this.selOppLeague.value !== opp.league) {
      this.selOppLeague.value = opp.league;
    }

    const clubs = getClubsByLeague(opp.league).filter((c) => c.id !== home.id);
    const nextHtml = clubs
      .map((c) => `<option value="${c.id}">${c.displayName} (${c.ovr})</option>`)
      .join('');
    if (this.selOppClub.innerHTML !== nextHtml) {
      this.selOppClub.innerHTML = nextHtml;
    }
    this.selOppClub.value = clubs.some((c) => c.id === opp.id) ? opp.id : (clubs[0]?.id ?? opp.id);
  }

  private openSaveModal(): void {
    this.saveStatusMessage = '';
    this.renderSaveModal();
    this.saveOverlay.classList.remove('hidden');
  }

  private renderSaveModal(): void {
    const slots = this.callbacks.onGetSaveSlots();
    const el = this.saveOverlay.querySelector('#save-body')!;
    const statusHtml = this.saveStatusMessage
      ? `<div class="save-status ${this.saveStatusTone}">${this.escapeHtml(this.saveStatusMessage)}</div>`
      : '';

    const cur = this.latestSnapshot;
    const curSummary = cur
      ? `${this.escapeHtml(getClubById(cur.career.clubId).displayName)} · ${this.escapeHtml(cur.profile.name)} (#${cur.profile.number}) · S${cur.career.season} ${Math.min(cur.career.round, cur.career.totalRounds)}/${cur.career.totalRounds}R · OVR ${calcOvr(cur.stats)}`
      : '';

    el.innerHTML = `
      <div class="goal-kicker">저장 및 백업</div>
      <h2>세이브 파일 관리</h2>
      <p class="modal-sub">현재 커리어: <strong>${curSummary || '자동 저장 중'}</strong></p>
      ${statusHtml}
      <div class="save-file-actions">
        <button id="btn-save-export" class="btn-primary" type="button">${icon('download')}<span>파일 저장 (.json)</span></button>
        <button id="btn-save-import" class="btn-secondary" type="button">${icon('upload')}<span>파일 불러오기</span></button>
      </div>
      <div class="sky-setting-box">
        <strong>하늘 / 시간대 설정</strong>
        <div class="sky-chips" id="modal-sky-chips">
          <button type="button" class="sky-chip ${cur?.skyPreset === 'day' || !cur ? 'active' : ''}" data-sky="day">${icon('sun')}<span>낮</span></button>
          <button type="button" class="sky-chip ${cur?.skyPreset === 'sunset' ? 'active' : ''}" data-sky="sunset">${icon('sunset')}<span>노을</span></button>
          <button type="button" class="sky-chip ${cur?.skyPreset === 'night' ? 'active' : ''}" data-sky="night">${icon('moon')}<span>밤</span></button>
          <button type="button" class="sky-chip incursion ${cur?.skyPreset === 'incursion' ? 'active' : ''}" data-sky="incursion">${icon('alert')}<span>인커전</span></button>
        </div>
        <strong class="spaced">날씨 설정</strong>
        <div class="sky-chips" id="modal-weather-chips">
          <button type="button" class="sky-chip ${cur?.weatherPreset === 'clear' || !cur ? 'active' : ''}" data-weather="clear">${icon('sun')}<span>화창</span></button>
          <button type="button" class="sky-chip ${cur?.weatherPreset === 'rain' ? 'active' : ''}" data-weather="rain">${icon('rain')}<span>비</span></button>
          <button type="button" class="sky-chip ${cur?.weatherPreset === 'snow' ? 'active' : ''}" data-weather="snow">${icon('snow')}<span>눈</span></button>
          <button type="button" class="sky-chip ${cur?.weatherPreset === 'fog' ? 'active' : ''}" data-weather="fog">${icon('fog')}<span>안개</span></button>
        </div>
        <strong class="spaced">모바일 개인기 버튼 (탭 기본 기술)</strong>
        <div class="sky-chips" id="modal-skill-chips">
          ${SKILL_MOVES.map(
            (sk) =>
              `<button type="button" class="sky-chip ${sk.id === this.selectedQuickSkillId ? 'active' : ''}" data-quick-skill="${sk.id}">${sk.shortName}</button>`
          ).join('')}
        </div>
      </div>
      <div class="save-slots-list">
        ${slots
          .map((slot, idx) => {
            if (!slot) {
              return `
              <div class="save-slot-row empty">
                <div class="save-slot-info">
                  <strong>슬롯 ${idx + 1} · 비어 있음</strong>
                  <small>브라우저 빠른 저장 슬롯</small>
                </div>
                <div class="save-slot-btns">
                  <button type="button" class="btn-secondary btn-sm" data-slot-save="${idx}">현재 저장</button>
                </div>
              </div>`;
            }
            const roundLabel =
              slot.round > slot.totalRounds ? '시즌 종료' : `${slot.round}/${slot.totalRounds}R`;
            return `
            <div class="save-slot-row filled">
              <div class="save-slot-info">
                <strong>슬롯 ${idx + 1} · ${this.escapeHtml(slot.clubName)} (${this.escapeHtml(slot.playerName)})</strong>
                <small>S${slot.season} ${roundLabel} · LV ${slot.level} · OVR ${slot.ovr} · 통산 ${slot.careerGoals}골 · ${formatSaveTimestamp(slot.savedAt)}</small>
              </div>
              <div class="save-slot-btns">
                <button type="button" class="btn-primary btn-sm" data-slot-load="${idx}">불러오기</button>
                <button type="button" class="btn-secondary btn-sm" data-slot-save="${idx}">덮어쓰기</button>
                <button type="button" class="btn-ghost btn-sm" data-slot-del="${idx}">삭제</button>
              </div>
            </div>`;
          })
          .join('')}
      </div>
      <div class="modal-actions row spaced">
        <button id="btn-save-close" class="btn-ghost" type="button">닫기</button>
      </div>
    `;

    el.querySelector('#btn-save-export')!.addEventListener('click', () => {
      const filename = this.callbacks.onExportSave();
      this.saveStatusMessage = `다운로드 완료: ${filename}`;
      this.saveStatusTone = 'good';
      this.renderSaveModal();
    });
    el.querySelector('#btn-save-import')!.addEventListener('click', () => {
      this.saveFileInput.click();
    });
    el.querySelectorAll<HTMLButtonElement>('#modal-sky-chips [data-sky]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.sky as 'day' | 'sunset' | 'night' | 'incursion';
        this.callbacks.onSetSkyPreset(preset);
        this.renderSaveModal();
      });
    });
    el.querySelectorAll<HTMLButtonElement>('#modal-weather-chips [data-weather]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.weather as 'clear' | 'rain' | 'snow' | 'fog';
        this.callbacks.onSetWeatherPreset(preset);
        this.renderSaveModal();
      });
    });
    el.querySelectorAll<HTMLButtonElement>('#modal-skill-chips [data-quick-skill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.quickSkill as SkillMoveId;
        this.setQuickSkillId(id);
        this.renderSaveModal();
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-slot-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.slotSave);
        this.callbacks.onSaveSlot(idx);
        this.saveStatusMessage = `슬롯 ${idx + 1}에 저장했습니다.`;
        this.saveStatusTone = 'good';
        this.renderSaveModal();
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-slot-load]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.slotLoad);
        const ok = this.callbacks.onLoadSlot(idx);
        if (ok) {
          this.saveOverlay.classList.add('hidden');
        }
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-slot-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.slotDel);
        this.callbacks.onDeleteSlot(idx);
        this.saveStatusMessage = `슬롯 ${idx + 1}을 삭제했습니다.`;
        this.saveStatusTone = 'info';
        this.renderSaveModal();
      });
    });
    el.querySelector('#btn-save-close')!.addEventListener('click', () => {
      this.saveOverlay.classList.add('hidden');
    });
  }

  private openSquadModal(): void {
    if (!this.latestProfile) return;
    const p = this.latestProfile;
    const home = getClubById(p.clubId);
    const opp =
      p.opponentClubId && p.opponentClubId !== home.id
        ? getClubById(p.opponentClubId)
        : getDefaultRivalClub(home.id);
    const kits = resolveTeamKits(home, opp);
    const homeXI = buildClubFormation(home, 'home', kits.home);
    const awayXI = buildClubFormation(opp, 'away', kits.away);

    const renderXI = (slots: typeof homeXI, isHome: boolean) =>
      slots
        .map((sl) => {
          const isMe = isHome && sl.label === p.position;
          return `<div class="sq-row ${isMe ? 'me' : ''}">
            <span class="sq-pos">${sl.label}</span>
            <span class="sq-name">${isMe ? `${this.escapeHtml(p.name)} (나 · #${p.number})` : this.escapeHtml(sl.playerName ?? '-')}</span>
            <strong class="sq-ovr">${isMe ? 'MY' : (sl.ovr ?? '')}</strong>
          </div>`;
        })
        .join('');

    const el = this.squadOverlay.querySelector('#squad-body')!;
    el.innerHTML = `
      <div class="goal-kicker">실제 구단 로스터 · FC27 데이터</div>
      <h2>선발 라인업 (4-3-3)</h2>
      <div class="squad-grid">
        <div class="squad-col">
          <div class="squad-head">
            <span class="kit-dot" style="background:${home.kit.jersey}"></span>
            <strong>${home.displayName}</strong>
            <small>OVR ${home.ovr}</small>
          </div>
          ${renderXI(homeXI, true)}
        </div>
        <div class="squad-col">
          <div class="squad-head">
            <span class="kit-dot" style="background:${opp.kit.jersey}"></span>
            <strong>${opp.displayName}</strong>
            <small>OVR ${opp.ovr}</small>
          </div>
          ${renderXI(awayXI, false)}
        </div>
      </div>
      <div class="modal-actions row spaced">
        <button id="btn-sq-close" class="btn-primary" type="button">닫기</button>
      </div>
    `;
    el.querySelector('#btn-sq-close')!.addEventListener('click', () => {
      this.squadOverlay.classList.add('hidden');
    });
    this.squadOverlay.classList.remove('hidden');
  }

  private openProfileModal(): void {
    if (!this.latestProfile) return;
    this.draftProfile = { ...this.latestProfile };
    this.renderProfileModal();
    this.profileOverlay.classList.remove('hidden');
  }

  private renderProfileModal(): void {
    if (!this.draftProfile) return;
    const p = this.draftProfile;
    const selectedClub = getClubById(p.clubId);
    const el = this.profileOverlay.querySelector('#profile-body')!;

    el.innerHTML = `
      <div class="goal-kicker">K리그 1 커리어</div>
      <h2>내 선수 만들기</h2>
      <p class="modal-sub">입단할 K리그 1 구단을 고르고 선수 프로필을 설정하세요</p>
      <div class="profile-form">
        <div class="pf-field">
          <label>입단 팀 선택 (K리그 1 · 12개 구단)</label>
          <div class="club-grid">
            ${KLEAGUE_CLUBS.map(
              (c) => `
              <button type="button" class="club-chip ${p.clubId === c.id ? 'selected' : ''}" data-club="${c.id}">
                <span class="kit-dot" style="background:${c.kit.jersey}"></span>
                <span class="club-chip-name">${c.displayName}</span>
                <small>${c.ovr}</small>
              </button>`
            ).join('')}
          </div>
          <div class="club-stars-preview">주요 선수: <strong>${getClubStarsLabel(selectedClub)}</strong></div>
        </div>

        <div class="pf-row">
          <div class="pf-field grow">
            <label for="pf-name">선수 이름</label>
            <input id="pf-name" type="text" maxlength="12" value="${this.escapeHtml(p.name)}" placeholder="STRIKER" />
          </div>
          <div class="pf-field num">
            <label for="pf-num">등번호</label>
            <input id="pf-num" type="number" min="1" max="99" value="${p.number}" />
          </div>
        </div>

        <div class="pf-field">
          <label>포지션 (11:11 출전 자리)</label>
          <div class="pf-chips">
            ${POSITION_OPTIONS.map(
              (opt) =>
                `<button type="button" class="pf-chip ${p.position === opt.id ? 'selected' : ''}" data-pos="${opt.id}"><strong>${opt.shortLabel}</strong><span>${opt.label}</span></button>`
            ).join('')}
          </div>
        </div>

        <div class="pf-field">
          <label>플레이 스타일 (초기 보너스)</label>
          <div class="pf-chips style">
            ${PLAYSTYLE_OPTIONS.map(
              (opt) =>
                `<button type="button" class="pf-chip ${p.playStyle === opt.id ? 'selected' : ''}" data-style="${opt.id}"><strong>${opt.label}</strong><span>${opt.bonusText}</span></button>`
            ).join('')}
          </div>
        </div>

        <div class="pf-row">
          <div class="pf-field grow">
            <label>주발 (킥 모션 반영)</label>
            <div class="pf-chips">
              <button type="button" class="pf-chip ${p.foot === 'right' ? 'selected' : ''}" data-foot="right">오른발</button>
              <button type="button" class="pf-chip ${p.foot === 'left' ? 'selected' : ''}" data-foot="left">왼발</button>
            </div>
          </div>
          <div class="pf-field grow">
            <label>축구화 컬러</label>
            <div class="pf-swatches">
              ${BOOT_COLOR_OPTIONS.map(
                (c) =>
                  `<button type="button" class="pf-swatch ${p.bootColor === c.hex ? 'selected' : ''}" data-boot="${c.hex}" title="${c.label}" style="background:${c.css}"></button>`
              ).join('')}
            </div>
          </div>
        </div>
      </div>

      <div class="modal-actions row">
        <button id="btn-pf-save" class="btn-primary" type="button">${selectedClub.displayName} 입단하기</button>
        <button id="btn-pf-cancel" class="btn-ghost" type="button">닫기</button>
      </div>
    `;

    el.querySelectorAll<HTMLButtonElement>('[data-club]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.draftProfile) return;
        const nextClubId = btn.dataset.club!;
        this.draftProfile.clubId = nextClubId;
        if (this.draftProfile.opponentClubId === nextClubId) {
          this.draftProfile.opponentClubId = getDefaultRivalClub(nextClubId).id;
        }
        this.renderProfileModal();
      });
    });

    const nameInput = el.querySelector('#pf-name') as HTMLInputElement;
    const numInput = el.querySelector('#pf-num') as HTMLInputElement;
    nameInput.addEventListener('input', () => {
      if (this.draftProfile) this.draftProfile.name = nameInput.value;
    });
    numInput.addEventListener('input', () => {
      if (this.draftProfile) {
        const v = Math.max(1, Math.min(99, parseInt(numInput.value || '9', 10)));
        this.draftProfile.number = Number.isFinite(v) ? v : 9;
      }
    });

    el.querySelectorAll<HTMLButtonElement>('[data-pos]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.draftProfile) return;
        this.draftProfile.position = btn.dataset.pos as PreferredPosition;
        this.renderProfileModal();
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.draftProfile) return;
        this.draftProfile.playStyle = btn.dataset.style as PlayStyle;
        this.renderProfileModal();
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-foot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.draftProfile) return;
        this.draftProfile.foot = btn.dataset.foot as PreferredFoot;
        this.renderProfileModal();
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-boot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.draftProfile) return;
        this.draftProfile.bootColor = Number(btn.dataset.boot);
        this.renderProfileModal();
      });
    });

    el.querySelector('#btn-pf-save')!.addEventListener('click', () => {
      if (!this.draftProfile) return;
      const cleanName = (this.draftProfile.name || 'STRIKER').trim() || 'STRIKER';
      this.draftProfile.name = cleanName;
      if (this.draftProfile.opponentClubId === this.draftProfile.clubId) {
        this.draftProfile.opponentClubId = getDefaultRivalClub(this.draftProfile.clubId).id;
      }
      this.callbacks.onSaveProfile({ ...this.draftProfile });
      this.profileOverlay.classList.add('hidden');
    });
    el.querySelector('#btn-pf-cancel')!.addEventListener('click', () => {
      this.profileOverlay.classList.add('hidden');
    });
  }

  private lastHubKey = '';
  private bdorCeremonyTimer: number | null = null;

  /** Plays the Champions League intro video fullscreen before the user's first UCL match. */
  playUclIntroVideo(onDone: () => void): void {
    const existing = document.getElementById('ucl-intro-overlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'ucl-intro-overlay';
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:9999;background:#000;display:flex;align-items:center;justify-content:center;';

    const video = document.createElement('video');
    video.src = '/assets/ucl-intro.mp4';
    video.playsInline = true;
    video.autoplay = true;
    video.style.cssText = 'width:100%;height:100%;object-fit:contain;background:#000;';

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.textContent = '건너뛰기';
    skipBtn.style.cssText =
      'position:fixed;right:20px;bottom:20px;z-index:10000;padding:10px 18px;border:1px solid rgba(255,255,255,0.4);border-radius:999px;background:rgba(0,0,0,0.65);color:#fff;font-size:14px;font-weight:700;cursor:pointer;';

    let finished = false;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        finish();
      }
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      window.removeEventListener('keydown', onKeyDown);
      try {
        video.pause();
      } catch {
        /* ignore */
      }
      overlay.remove();
      onDone();
    };

    window.addEventListener('keydown', onKeyDown);
    skipBtn.addEventListener('click', finish);
    video.addEventListener('ended', finish);
    video.addEventListener('error', finish);

    overlay.appendChild(video);
    overlay.appendChild(skipBtn);
    document.body.appendChild(overlay);

    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Fallback if autoplay with sound is blocked: try muted
        video.muted = true;
        video.play().catch(finish);
      });
    }
  }

  /** Interactive kick-by-kick penalty shootout (best-of-5 + sudden death) for knockout draws. */
  playPkShootout(req: {
    title: string;
    homeName: string;
    awayName: string;
    homeScore: number;
    awayScore: number;
    homeColor: string;
    awayColor: string;
    onComplete: (userWon: boolean, userPk: number, oppPk: number) => void;
  }): void {
    document.getElementById('pk-overlay')?.remove();
    const overlay = document.createElement('div');
    overlay.id = 'pk-overlay';
    overlay.className = 'pk-overlay';

    const userHistory: boolean[] = [];
    const oppHistory: boolean[] = [];
    let userPk = 0;
    let oppPk = 0;
    let turn: 'user' | 'opp' = 'user';
    let round = 1;
    let locked = false;
    let decided = false;
    let userWon = false;
    let statusMsg = '1번 키커 · 찰 방향을 선택하세요!';
    let lastOutcome = '';
    let lastKind: 'goal' | 'miss' | '' = '';

    const checkDecided = (): boolean => {
      const userTaken = userHistory.length;
      const oppTaken = oppHistory.length;
      if (userTaken <= 5 && oppTaken <= 5) {
        const userLeft = 5 - userTaken;
        const oppLeft = 5 - oppTaken;
        if (userPk > oppPk + oppLeft) {
          userWon = true;
          return true;
        }
        if (oppPk > userPk + userLeft) {
          userWon = false;
          return true;
        }
        return false;
      }
      if (userTaken === oppTaken && userPk !== oppPk) {
        userWon = userPk > oppPk;
        return true;
      }
      return false;
    };

    const renderDots = (history: boolean[], totalSlots: number) => {
      const cells: string[] = [];
      for (let i = 0; i < totalSlots; i++) {
        if (i < history.length) {
          cells.push(
            `<span class="pk-dot ${history[i] ? 'goal' : 'miss'}">${history[i] ? '●' : '✕'}</span>`
          );
        } else {
          cells.push('<span class="pk-dot">○</span>');
        }
      }
      return cells.join('');
    };

    const dirLabel = (d: 0 | 1 | 2) => (d === 0 ? '왼쪽' : d === 1 ? '가운데' : '오른쪽');

    const render = () => {
      const totalSlots = Math.max(5, userHistory.length, oppHistory.length);
      const phaseTag = round > 5 ? `서든데스 ${round}R` : `${round}라운드`;
      overlay.innerHTML = `
        <div class="pk-card">
          <div class="pk-kicker">${this.escapeHtml(req.title)} · ${phaseTag}</div>
          <div class="pk-scoreboard">
            <div class="pk-team">
              <span class="kit-dot lg" style="background:${req.homeColor}"></span>
              <strong>${this.escapeHtml(req.homeName)}</strong>
            </div>
            <div class="pk-score-col">
              <div class="pk-main-score">${req.homeScore} : ${req.awayScore}</div>
              <div class="pk-sub-score">PK ${userPk} : ${oppPk}</div>
            </div>
            <div class="pk-team right">
              <strong>${this.escapeHtml(req.awayName)}</strong>
              <span class="kit-dot lg" style="background:${req.awayColor}"></span>
            </div>
          </div>
          <div class="pk-dots-grid">
            <div class="pk-dots-row"><span class="pk-dots-name">${this.escapeHtml(req.homeName)}</span><div class="pk-dots">${renderDots(userHistory, totalSlots)}</div></div>
            <div class="pk-dots-row"><span class="pk-dots-name">${this.escapeHtml(req.awayName)}</span><div class="pk-dots">${renderDots(oppHistory, totalSlots)}</div></div>
          </div>
          <div class="pk-status ${lastKind}">${statusMsg}${lastOutcome ? `<div class="pk-outcome">${lastOutcome}</div>` : ''}</div>
          ${
            decided
              ? `<div class="pk-done-wrap">
                  <div class="pk-final-title ${userWon ? 'win' : 'lose'}">${userWon ? '승부차기 승리!' : '승부차기 패배'}</div>
                  <button type="button" class="btn-primary pk-finish-btn">결과 확인</button>
                </div>`
              : `<div class="pk-goal-frame ${turn === 'user' ? 'attack' : 'defend'}">
                  <div class="pk-goal-label">${turn === 'user' ? '내 팀 슈팅 · 방향 선택' : '상대 슈팅 · GK 다이빙 방향'}</div>
                  <div class="pk-dir-row">
                    <button type="button" class="pk-dir-btn" data-dir="0" ${locked ? 'disabled' : ''}>${turn === 'user' ? '⬅ 왼쪽 슛' : '⬅ 왼쪽 다이빙'}</button>
                    <button type="button" class="pk-dir-btn" data-dir="1" ${locked ? 'disabled' : ''}>${turn === 'user' ? '⬆ 가운데 슛' : '⬆ 정면 대기'}</button>
                    <button type="button" class="pk-dir-btn" data-dir="2" ${locked ? 'disabled' : ''}>${turn === 'user' ? '오른쪽 슛 ➡' : '오른쪽 다이빙 ➡'}</button>
                  </div>
                </div>`
          }
        </div>
      `;

      if (decided) {
        overlay.querySelector('.pk-finish-btn')?.addEventListener('click', () => {
          overlay.remove();
          req.onComplete(userWon, userPk, oppPk);
        });
      } else {
        overlay.querySelectorAll<HTMLButtonElement>('.pk-dir-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (locked || decided) return;
            const choice = Number(btn.dataset.dir) as 0 | 1 | 2;
            handleKick(choice);
          });
        });
      }
    };

    const handleKick = (choice: 0 | 1 | 2) => {
      locked = true;
      const aiChoice = Math.floor(Math.random() * 3) as 0 | 1 | 2;

      if (turn === 'user') {
        const missedWide = Math.random() < 0.08;
        const saved = !missedWide && choice === aiChoice && Math.random() < 0.72;
        const scored = !missedWide && !saved;
        userHistory.push(scored);
        if (scored) userPk += 1;
        lastKind = scored ? 'goal' : 'miss';
        lastOutcome = scored
          ? `GOAL! (${dirLabel(choice)} 구석 성공)`
          : saved
            ? `선방! (GK가 ${dirLabel(aiChoice)} 예측)`
            : '실축! (골대 빗나감)';
        statusMsg = `${req.homeName} ${round}번 키커 결과`;
      } else {
        const missedWide = Math.random() < 0.1;
        const saved = !missedWide && choice === aiChoice && Math.random() < 0.76;
        const scored = !missedWide && !saved;
        oppHistory.push(scored);
        if (scored) oppPk += 1;
        lastKind = scored ? 'miss' : 'goal';
        lastOutcome = scored
          ? `상대 골 (${dirLabel(aiChoice)} 킥 성공)`
          : saved
            ? `슈퍼 세이브! (${dirLabel(choice)} 완벽 예측)`
            : '상대 실축!';
        statusMsg = `${req.awayName} ${round}번 키커 결과`;
      }

      render();

      window.setTimeout(() => {
        if (checkDecided()) {
          decided = true;
          locked = false;
          statusMsg = `최종 PK 스코어 ${userPk} : ${oppPk}`;
          render();
          return;
        }
        if (turn === 'user') {
          turn = 'opp';
          statusMsg = `${req.awayName} ${round}번 키커 · 막을 방향을 선택하세요!`;
        } else {
          turn = 'user';
          round += 1;
          statusMsg = `${req.homeName} ${round}번 키커 · 찰 방향을 선택하세요!`;
        }
        lastOutcome = '';
        lastKind = '';
        locked = false;
        render();
      }, 920);
    };

    document.body.appendChild(overlay);
    render();
  }

  private setHubTab(tab: typeof this.activeHubTab): void {
    this.activeHubTab = tab;
    this.root.querySelectorAll<HTMLButtonElement>('.hub-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    this.root.querySelectorAll<HTMLElement>('.hub-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.dataset.panel !== tab);
    });
    this.lastHubKey = '';
    if (this.latestSnapshot) this.renderHubPanels(this.latestSnapshot);
  }

  private renderSeasonOverlay(s: HudSnapshot): void {
    const sum = s.career.pendingSeasonSummary;
    if (!sum) {
      this.seasonOverlay.classList.add('hidden');
      return;
    }
    const el = this.seasonOverlay.querySelector('#season-body')!;
    el.innerHTML = `
      <div class="goal-kicker">시즌 ${sum.season} 종료 · ${sum.leagueName}</div>
      <div class="season-grade-ring grade-${sum.grade}">${sum.grade}</div>
      <h2>${sum.wonTitle ? `${icon('trophy')}<span>${sum.leagueName} 우승</span>` : `시즌 ${sum.season} 결산`}</h2>
      <p class="modal-sub">${sum.clubName}${sum.age ? ` · ${sum.age}세` : ''} · 최종 ${sum.rank}위 (${sum.w}승 ${sum.d}무 ${sum.l}패 · 승점 ${sum.pts}) · 직접 출전 ${sum.liveMatches}경기</p>
      <div class="goal-stats">
        <div><span>시즌 득점</span><strong>${sum.userGoals}<small>골</small></strong></div>
        <div><span>시즌 도움</span><strong>${sum.userAssists ?? 0}<small>도움</small></strong></div>
        <div><span>평균 평점</span><strong>${sum.avgRating.toFixed(1)}</strong></div>
        <div><span>상금 / 보상</span><strong>+${formatMoneyK(sum.prizeK)}</strong></div>
      </div>
      ${
        sum.promotedTo
          ? `<div class="pr-banner promo"><strong>${sum.promotedTo} 승격 확정</strong><span>다음 시즌부터 상위 리그에서 경쟁합니다 (+${sum.liveMatches >= 5 ? 2 : 1} SP 보너스)</span></div>`
          : sum.relegatedTo
            ? `<div class="pr-banner releg"><strong>${sum.relegatedTo} 강등</strong><span>다음 시즌 승격을 노려 다시 도전하세요</span></div>`
            : ''
      }
      ${
        sum.promotedClubNames?.length || sum.relegatedClubNames?.length
          ? `<div class="pr-movement-meta">${
              sum.promotedClubNames?.length ? `<span>승격: ${sum.promotedClubNames.join(', ')}</span>` : ''
            }${
              sum.relegatedClubNames?.length ? `<span>강등: ${sum.relegatedClubNames.join(', ')}</span>` : ''
            }</div>`
          : ''
      }
      ${
        sum.awards.length
          ? `<div class="goal-tags">${sum.awards.map((a) => `<span class="goal-chip chip-gold">${a}</span>`).join('')}</div>`
          : ''
      }
      <div class="modal-actions row">
        ${
          s.career.ballonDorSeason === sum.season && s.career.ballonDorRanking?.length
            ? `<button id="btn-season-bdor" class="btn-secondary" type="button">${icon('trophy')}<span>발롱도르 시상식</span></button>`
            : ''
        }
        ${
          s.career.nxgnSeason === sum.season && s.career.nxgnRanking?.length
            ? `<button id="btn-season-nxgn" class="btn-secondary" type="button">${icon('award')}<span>NXGN 50</span></button>`
            : ''
        }
        <button id="btn-season-next" class="btn-primary" type="button">시즌 ${sum.season + 1} 개막</button>
        <button id="btn-season-transfer" class="btn-secondary" type="button">오프시즌 이적시장</button>
      </div>
    `;
    el.querySelector('#btn-season-bdor')?.addEventListener('click', () => {
      if (s.career.ballonDorRanking?.length) {
        this.playBallonDorCeremony(s.career.ballonDorRanking, s.career.ballonDorSeason ?? sum.season);
      }
    });
    el.querySelector('#btn-season-nxgn')?.addEventListener('click', () => {
      if (s.career.nxgnRanking?.length) {
        this.playNxgnCeremony(
          s.career.nxgnRanking,
          s.career.nxgnSeason ?? sum.season,
          s.career.nxgnEligible
        );
      }
    });
    el.querySelector('#btn-season-next')!.addEventListener('click', () => {
      this.seasonOverlay.classList.add('hidden');
      this.callbacks.onNextSeason();
    });
    el.querySelector('#btn-season-transfer')!.addEventListener('click', () => {
      this.seasonOverlay.classList.add('hidden');
      this.callbacks.onDismissSeasonSummary();
      this.setHubTab('transfer');
    });
    this.seasonOverlay.classList.remove('hidden');
  }

  private renderHubPanels(s: HudSnapshot): void {
    const c = s.career;
    const ovr = calcOvr(s.stats);
    const leagueName = getLeagueDisplayName(c.league);
    const intlKey = c.international
      ? `${c.international.season}|${c.international.phase}|${c.international.groupRound}|${c.international.completed ? 1 : 0}|${c.international.userFinish ?? ''}`
      : 'nointl';
    const key = `${this.activeHubTab}|${this.seasonSubTab}|${this.selectedDrillId}|${this.selectedPlayStyle}|${c.trainingSessionsLeft ?? 2}|${s.profile.name}|${s.profile.number}|${s.profile.position}|${s.profile.clubId}|${s.profile.opponentClubId}|${s.profile.bootColor}|${c.league}|${c.season}|${c.age}|${c.round}|${c.sp}|${c.cashK}|${c.wageK}|${c.form}|${c.wins}|${c.draws}|${c.losses}|${c.marketValueM}|${c.trophies.length}|${c.recentResults.length}|${c.history.length}|${c.coachCampsUsed}|${c.extraTrainingsBought ?? 0}|${c.recoveryBuffActive ? 1 : 0}|${c.skillSessionsUsed ?? 0}|${(c.ownedItems ?? []).join(',')}|${c.rejectedClubIds.join(',')}|${c.counterOfferUsedSeason ?? 0}|${c.contractRenewedSeason ?? 0}|${(c.incomingOfferIds ?? []).join(',')}|${this.counterOfferLeague}|${this.counterOfferClubId}|${c.matchesPlayed}|${c.seasonGoals}|${c.careerGoals}|${ovr}|${s.stats.level}|${s.stats.dribble}|${s.stats.shooting}|${s.stats.speed}|${s.stats.control}|${s.stats.xp}|${s.stats.xpToNext}|${c.ucl ? `${c.ucl.phase}|${c.ucl.leagueRound}|${c.ucl.recentLogs.length}|${c.ucl.completed ? 1 : 0}` : 'noucl'}|${intlKey}|${c.ballonDorSeason ?? 0}|${c.ballonDorRanking?.length ?? 0}|${c.nxgnSeason ?? 0}|${c.nxgnRanking?.length ?? 0}|${c.pendingSeasonSummary ? 1 : 0}`;
    if (key === this.lastHubKey) return;
    this.lastHubKey = key;

    if (c.pendingSeasonSummary) {
      this.renderSeasonOverlay(s);
    } else {
      this.seasonOverlay.classList.add('hidden');
    }

    const spDot = this.root.querySelector('#hub-sp-dot') as HTMLElement | null;
    if (spDot) {
      spDot.textContent = `+${c.sp}`;
      spDot.classList.toggle('hidden', c.sp <= 0);
    }

    const homeClub = getClubById(s.profile.clubId);
    const rank = getUserRank(c);
    const nextFix = getNextUserFixture(c);
    const avgRating = c.ratingCount > 0 ? (c.ratingSum / c.ratingCount).toFixed(1) : '-';
    const completedRounds = Math.min(c.totalRounds, Math.max(0, c.round - 1));
    const progressPct = Math.round((completedRounds / c.totalRounds) * 100);

    // 1. HOME PANEL
    if (this.activeHubTab === 'home') {
      const homeBody = this.root.querySelector('#hub-home-body')!;
      let heroHtml = '';
      const roleInfo = getSquadRoleInfo(c, ovr);
      const intlActive = c.international && c.international.season === c.season ? c.international : null;
      const intlNextFix =
        intlActive && !intlActive.completed && intlActive.userCalledUp !== false
          ? getNextUserIntlFixture(intlActive)
          : null;
      const inEuropeanLeague = isEuropeanUclLeague(getClubById(c.clubId).league);
      const uclDue =
        !intlNextFix &&
        inEuropeanLeague &&
        isUclMatchDue(c.ucl, c.round, c.totalRounds);
      const uclNextFix = uclDue && c.ucl ? getNextUserUclFixture(c.ucl) : null;

      if (intlActive && intlNextFix) {
        const oppCode =
          intlNextFix.homeCode === intlActive.userNationCode
            ? intlNextFix.awayCode
            : intlNextFix.homeCode;
        const userNation = getNationByCode(intlActive.userNationCode);
        const oppNation = getNationByCode(oppCode);
        const shortComp = intlActive.competition === 'world_cup' ? '월드컵' : '아시안컵';
        const pLabel = getIntlPhaseLabel(intlActive.phase, intlActive.groupRound);
        heroHtml = `
          <div class="hub-hero-match">
            <div class="hub-hero-top">
              <div class="hub-hero-meta">
                <span class="hub-badge-gold">${shortComp} ${pLabel}</span>
                <span class="hub-badge-form">컨디션 ${c.form}</span>
              </div>
              <span class="drill-meta">${intlActive.userGoals}골 ${intlActive.userAssists}도움</span>
            </div>
            <div class="hub-hero-main">
              <div class="hub-hero-teams">
                <div class="ht-team">
                  <span class="kit-dot lg" style="background:#d61f38"></span>
                  <div><strong>${userNation.name}</strong><small>OVR ${userNation.ovr}</small></div>
                </div>
                <span class="ht-vs">VS</span>
                <div class="ht-team right">
                  <div><strong>${oppNation.name}</strong><small>OVR ${oppNation.ovr}</small></div>
                  <span class="kit-dot lg" style="background:#1e6de6"></span>
                </div>
              </div>
              <div class="hub-hero-actions">
                <div class="play-style-toggle" role="group" aria-label="경기 진행 방식">
                  <button type="button" class="pst-btn${this.selectedPlayStyle === 'full' ? ' active' : ''}" data-play-style="full">90분</button>
                  <button type="button" class="pst-btn${this.selectedPlayStyle === 'highlights' ? ' active' : ''}" data-play-style="highlights">하이라이트</button>
                </div>
                <button id="btn-home-intl-play" class="btn-primary hub-hero-cta" type="button">경기 출전</button>
                <button id="btn-home-intl-next" class="btn-secondary btn-sm" type="button">${icon('bolt')}<span>시뮬</span></button>
              </div>
            </div>
          </div>
        `;
      } else if (c.ucl && uclNextFix) {
        const opp = getClubById(
          uclNextFix.homeId === c.ucl.userClubId ? uclNextFix.awayId : uclNextFix.homeId
        );
        const phaseLabel = getUclPhaseLabel(c.ucl.phase, c.ucl.leagueRound);
        heroHtml = `
          <div class="hub-hero-match">
            <div class="hub-hero-top">
              <div class="hub-hero-meta">
                <span class="hub-badge-gold">챔피언스리그 ${phaseLabel}</span>
                <span class="squad-role-badge role-${roleInfo.role}">${roleInfo.label}${roleInfo.entryMinute > 0 ? ` · ${roleInfo.entryMinute}' 교체` : ''}</span>
                <span class="hub-badge-form">컨디션 ${c.form}</span>
              </div>
            </div>
            <div class="hub-hero-main">
              <div class="hub-hero-teams">
                <div class="ht-team">
                  <span class="kit-dot lg" style="background:${homeClub.kit.jersey}"></span>
                  <div><strong>${homeClub.displayName}</strong><small>OVR ${homeClub.ovr}</small></div>
                </div>
                <span class="ht-vs">VS</span>
                <div class="ht-team right">
                  <div><strong>${opp.displayName}</strong><small>OVR ${opp.ovr}</small></div>
                  <span class="kit-dot lg" style="background:${opp.kit.jersey}"></span>
                </div>
              </div>
              <div class="hub-hero-actions">
                <div class="play-style-toggle" role="group" aria-label="경기 진행 방식">
                  <button type="button" class="pst-btn${this.selectedPlayStyle === 'full' ? ' active' : ''}" data-play-style="full">90분</button>
                  <button type="button" class="pst-btn${this.selectedPlayStyle === 'highlights' ? ' active' : ''}" data-play-style="highlights">하이라이트</button>
                </div>
                <button id="btn-home-ucl-play" class="btn-primary hub-hero-cta" type="button">경기 출전</button>
              </div>
            </div>
          </div>
        `;
      } else if (nextFix) {
        const opp = getClubById(nextFix.oppClubId);
        heroHtml = `
          <div class="hub-hero-match">
            <div class="hub-hero-top">
              <div class="hub-hero-meta">
                <span class="hub-badge-gold">${leagueName} ${nextFix.round}R (${nextFix.isHome ? '홈' : '원정'})</span>
                <span class="squad-role-badge role-${roleInfo.role}">${roleInfo.label}${roleInfo.entryMinute > 0 ? ` · ${roleInfo.entryMinute}' 교체` : ''}</span>
                <span class="hub-badge-form">컨디션 ${c.form}</span>
              </div>
              <span class="drill-meta">${completedRounds}/${c.totalRounds}R</span>
            </div>
            <div class="hub-hero-main">
              <div class="hub-hero-teams">
                <div class="ht-team">
                  <span class="kit-dot lg" style="background:${homeClub.kit.jersey}"></span>
                  <div><strong>${homeClub.displayName}</strong><small>OVR ${homeClub.ovr}</small></div>
                </div>
                <span class="ht-vs">VS</span>
                <div class="ht-team right">
                  <div><strong>${opp.displayName}</strong><small>OVR ${opp.ovr}</small></div>
                  <span class="kit-dot lg" style="background:${opp.kit.jersey}"></span>
                </div>
              </div>
              <div class="hub-hero-actions">
                <div class="play-style-toggle" role="group" aria-label="경기 진행 방식">
                  <button type="button" class="pst-btn${this.selectedPlayStyle === 'full' ? ' active' : ''}" data-play-style="full">90분</button>
                  <button type="button" class="pst-btn${this.selectedPlayStyle === 'highlights' ? ' active' : ''}" data-play-style="highlights">하이라이트</button>
                </div>
                <button id="btn-hub-league-go" class="btn-primary hub-hero-cta" type="button">경기 출전</button>
                <button id="btn-hub-quick-sim" class="btn-secondary btn-sm" type="button" title="빠른 시뮬은 XP와 시즌 우승 SP 보상이 적습니다">${icon('bolt')}<span>빠른 시뮬</span></button>
              </div>
            </div>
            <div class="season-progress">
              <div class="season-progress-bar"><div class="season-progress-fill" style="width:${progressPct}%"></div></div>
              <span>${roleInfo.nextGoalText}</span>
            </div>
          </div>
        `;
      } else {
        heroHtml = `
          <div class="hub-hero-match season-done">
            <div class="hub-hero-meta">
              <span class="hub-badge-gold">${leagueName} 시즌 ${c.season} 종료</span>
              <span class="hub-badge-form">최종 ${rank}위</span>
            </div>
            <div class="season-progress">
              <div class="season-progress-bar"><div class="season-progress-fill" style="width:100%"></div></div>
              <span>${c.totalRounds}/${c.totalRounds}R 완주 · 보유 ${formatMoneyK(c.cashK)}</span>
            </div>
            <h3 class="season-done-title">${rank === 1 ? `${leagueName} 우승` : `시즌 ${c.season} 최종 ${rank}위`}</h3>
            <p class="modal-sub tight">득점 ${c.seasonGoals}골 · 평균 평점 ${avgRating} · 시장가치 €${c.marketValueM}M</p>
            <button id="btn-hub-next-season" class="btn-primary hub-hero-cta" type="button">시즌 ${c.season + 1} 개막</button>
          </div>
        `;
      }

      const recentHtml = c.recentResults.length
        ? c.recentResults
            .slice(0, 4)
            .map(
              (r) => `
              <div class="recent-row">
                <span class="res-badge ${r.result}">${r.result === 'W' ? '승' : r.result === 'D' ? '무' : '패'}</span>
                <span class="rec-round">${r.roundLabel}</span>
                <span class="rec-opp">${r.oppName}</span>
                <strong class="rec-score">${r.homeScore} : ${r.awayScore}</strong>
                <span class="rec-meta">${r.userGoals}골 · 평점 ${r.rating.toFixed(1)}</span>
              </div>`
            )
            .join('')
        : `<div class="empty-note">아직 경기 기록이 없습니다. 첫 리그 경기에 출전해 보세요.</div>`;

      const uclCardHtml = '';
      const intlCardHtml = '';

      homeBody.innerHTML = `
        ${heroHtml}
        ${uclCardHtml}
        ${intlCardHtml}
        <div class="kpi-strip">
          <div class="kpi-card"><span>리그 순위</span><strong>${rank > 0 ? `${rank}위` : '-'}</strong></div>
          <div class="kpi-card"><span>시즌 / 통산</span><strong>${c.seasonGoals} / ${c.careerGoals}골</strong></div>
          <div class="kpi-card"><span>평균 평점</span><strong>${avgRating}</strong></div>
          <div class="kpi-card"><span>시장 가치</span><strong>€${c.marketValueM}M</strong></div>
          <div class="kpi-card highlight"><span>스탯 포인트</span><strong>${c.sp} SP</strong></div>
        </div>
        <div class="hub-sub-card">
          <div class="hub-sub-head"><strong>최근 경기 기록</strong><small>${c.wins}승 ${c.draws}무 ${c.losses}패 · 보유 자금 ${formatMoneyK(c.cashK)}</small></div>
          <div class="recent-list">${recentHtml}</div>
        </div>
      `;

      homeBody.querySelectorAll<HTMLButtonElement>('.pst-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const style = (btn.dataset.playStyle as MatchPlayStyle) || 'full';
          this.selectedPlayStyle = style;
          this.callbacks.onSetMatchPlayStyle(style);
        });
      });
      homeBody.querySelector('#btn-hub-league-go')?.addEventListener('click', () => {
        this.callbacks.onStartLeagueMatch();
      });
      homeBody.querySelector('#btn-hub-quick-sim')?.addEventListener('click', () => {
        this.callbacks.onQuickSim();
      });
      homeBody.querySelector('#btn-hub-next-season')?.addEventListener('click', () => {
        this.callbacks.onNextSeason();
      });
      homeBody.querySelector('#btn-home-ucl-play')?.addEventListener('click', () => {
        this.callbacks.onStartUclMatch();
      });
      homeBody.querySelector('#btn-home-intl-play')?.addEventListener('click', () => {
        this.callbacks.onStartIntlMatch();
      });
      homeBody.querySelector('#btn-home-intl-next')?.addEventListener('click', () => {
        const res = advanceInternationalRound(
          c,
          this.latestProfile?.name ?? 'STRIKER',
          calcOvr(s.stats)
        );
        this.lastHubKey = '';
        if (res?.ballonDorGenerated && c.ballonDorRanking?.length) {
          const showNxgnAfter = () => {
            if (
              res.nxgnGenerated &&
              c.nxgnRanking?.length &&
              c.nxgnCeremonyShownSeason !== c.season
            ) {
              c.nxgnCeremonyShownSeason = c.season;
              saveCareerState(c);
              this.playNxgnCeremony(c.nxgnRanking, c.nxgnSeason ?? c.season, c.nxgnEligible);
            }
          };
          c.ballonDorCeremonyShownSeason = c.season;
          saveCareerState(c);
          this.update(s);
          this.playBallonDorCeremony(
            c.ballonDorRanking,
            c.ballonDorSeason ?? c.season,
            showNxgnAfter
          );
        } else if (res?.nxgnGenerated && c.nxgnRanking?.length) {
          c.nxgnCeremonyShownSeason = c.season;
          saveCareerState(c);
          this.update(s);
          this.playNxgnCeremony(c.nxgnRanking, c.nxgnSeason ?? c.season, c.nxgnEligible);
        } else {
          this.update(s);
        }
      });
    }

    // 2. GROW (SP ALLOCATION) PANEL
    if (this.activeHubTab === 'grow') {
      const growBody = this.root.querySelector('#hub-grow-body')!;
      const shootPct = Math.round(((s.stats.shooting - 60) / 100) * 115);
      const speedPct = Math.round((s.stats.speed - 60) * 1.0);
      const passPct = Math.round(((s.stats.control - 60) / 100) * 105);
      const shieldCm = Math.round(Math.max(0, (s.stats.dribble - 60) * 0.9));

      const statDefs: Array<{
        key: 'dribble' | 'shooting' | 'speed' | 'control';
        label: string;
        val: number;
        effect: string;
        color: string;
      }> = [
        {
          key: 'dribble',
          label: '드리블 (DRI)',
          val: s.stats.dribble,
          effect: `볼 밀착력 강화 · 상대 태클 거리 -${shieldCm}cm`,
          color: '#2ed573',
        },
        {
          key: 'shooting',
          label: '슈팅 (SHO)',
          val: s.stats.shooting,
          effect: `슛 파워 ${shootPct >= 0 ? '+' : ''}${shootPct}% · 감아차기 스핀 증가`,
          color: '#ff5a1f',
        },
        {
          key: 'speed',
          label: '스피드 (SPD)',
          val: s.stats.speed,
          effect: `최고 속도 ${speedPct >= 0 ? '+' : ''}${speedPct}% · 스태미나 효율 상승`,
          color: '#ffd147',
        },
        {
          key: 'control',
          label: '패스 / 컨트롤 (PAS)',
          val: s.stats.control,
          effect: `패스 속도 ${passPct >= 0 ? '+' : ''}${passPct}% · 정확도 강화`,
          color: '#3d9dff',
        },
      ];

      const campCostK = getCoachCampCostK(c.coachCampsUsed);
      const campLeft = Math.max(0, MAX_COACH_CAMPS_PER_SEASON - c.coachCampsUsed);

      const agePhase = getAgePhaseInfo(c.age ?? 18);
      growBody.innerHTML = `
        <div class="sp-banner">
          <div>
            <strong>사용 가능 스탯 포인트 (만 ${c.age ?? 18}세 · ${agePhase.label} · LV ${s.stats.level} · ${s.stats.xp}/${s.stats.xpToNext} XP)</strong>
            <small>성장 보정 ${Math.round((agePhase.xpMult - 1) * 100) >= 0 ? `+${Math.round((agePhase.xpMult - 1) * 100)}%` : `${Math.round((agePhase.xpMult - 1) * 100)}%`} · 레벨업 +2 SP · 실전 리그 승 +1 SP · 시즌 우승 +3 SP</small>
          </div>
          <span class="sp-badge">${c.sp} SP</span>
        </div>
        <div class="sp-cost-legend">
          <span class="sp-cost-chip">~71: 1 SP</span>
          <span class="sp-cost-chip">72~79: 2 SP</span>
          <span class="sp-cost-chip">80~86: 3 SP</span>
          <span class="sp-cost-chip">87~99: 4 SP</span>
        </div>
        <div class="grow-grid">
          ${statDefs
            .map((st) => {
              const cost = getStatUpgradeCost(st.val);
              const disabled = c.sp < cost || st.val >= 99;
              return `
              <div class="grow-card">
                <div class="grow-top">
                  <span class="grow-label">${st.label}</span>
                  <strong class="grow-val">${st.val}</strong>
                </div>
                <div class="stat-track lg"><div class="stat-fill accent" style="width:${st.val}%"></div></div>
                <div class="grow-effect">${st.effect}</div>
                <button type="button" class="btn-grow" data-stat="${st.key}" ${disabled ? 'disabled' : ''}>
                  ${st.val >= 99 ? '최대 도달' : `+1 강화 (${cost} SP)`}
                </button>
              </div>`;
            })
            .join('')}
        </div>
        <div class="coach-camp-bar">
          <div>
            <strong>${icon('activity')}<span>개인 전담 코치 캠프 (+90 XP · 시즌 잔여 ${campLeft}/${MAX_COACH_CAMPS_PER_SEASON}회)</span></strong>
            <small>보유 자금 ${formatMoneyK(c.cashK)} (주급 €${c.wageK}K · 이적 계약금 / 시즌 상금으로 획득)</small>
          </div>
          <button type="button" id="btn-coach-camp" class="btn-secondary btn-sm" ${campLeft <= 0 || c.cashK < campCostK ? 'disabled' : ''}>
            ${campLeft <= 0 ? '시즌 마감' : `캠프 진행 (€${campCostK}K)`}
          </button>
        </div>
        <div class="grow-footer">
          <span>통산 트로피: ${c.trophies.length > 0 ? c.trophies.join(' · ') : '아직 없음'}</span>
          <div class="grow-footer-actions">
            <button type="button" id="btn-cheat-ovr88" class="btn-ghost btn-sm" title="단축키: F9">${icon('bolt')}<span>OVR 88 치트 (F9)</span></button>
            <button type="button" id="btn-retire-career" class="btn-ghost btn-sm btn-accent-text">${icon('logOut')}<span>은퇴하기</span></button>
            <button type="button" id="btn-reset-career" class="btn-ghost btn-sm">새 커리어 시작</button>
          </div>
        </div>
      `;

      growBody.querySelectorAll<HTMLButtonElement>('[data-stat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const stat = btn.dataset.stat as 'dribble' | 'shooting' | 'speed' | 'control';
          this.callbacks.onAllocateStat(stat);
        });
      });
      growBody.querySelector('#btn-coach-camp')?.addEventListener('click', () => {
        this.callbacks.onBuyCoachCamp();
      });
      growBody.querySelector('#btn-cheat-ovr88')?.addEventListener('click', () => {
        this.callbacks.onCheatOvr88();
      });
      growBody.querySelector('#btn-retire-career')?.addEventListener('click', () => {
        if (confirm('은퇴식을 진행하고 현재 커리어를 명예의 전당으로 마무리할까요?')) {
          this.callbacks.onRetire();
        }
      });
      growBody.querySelector('#btn-reset-career')?.addEventListener('click', () => {
        if (confirm('현재 시즌 기록과 스탯을 초기화하고 새 커리어를 시작할까요?')) {
          this.callbacks.onResetCareer();
        }
      });
    }

    // 3. SEASON & K LEAGUE TABLE PANEL (4 sub-tabs!)
    if (this.activeHubTab === 'table') {
      const tableBody = this.root.querySelector('#hub-table-body')!;
      const subTabsHtml = `
        <div class="sub-tabs">
          <button type="button" class="sub-tab ${this.seasonSubTab === 'standings' ? 'active' : ''}" data-sub="standings">순위표</button>
          <button type="button" class="sub-tab ${this.seasonSubTab === 'fixtures' ? 'active' : ''}" data-sub="fixtures">일정 (R1~R${c.totalRounds})</button>
          <button type="button" class="sub-tab ${this.seasonSubTab === 'scorers' ? 'active' : ''}" data-sub="scorers">득점왕 랭킹</button>
          <button type="button" class="sub-tab ${this.seasonSubTab === 'assists' ? 'active' : ''}" data-sub="assists">도움왕 랭킹</button>
          <button type="button" class="sub-tab ${this.seasonSubTab === 'history' ? 'active' : ''}" data-sub="history">역대 시즌 (${c.history.length})</button>
        </div>
      `;

      let bodyHtml = '';
      if (this.seasonSubTab === 'standings') {
        const rows = getSortedStandings(c);
        const prInfo = getPromotionRelegationInfo(c.league);
        const legendParts: string[] = [];
        if (prInfo.promoteTo) {
          legendParts.push(
            `<span><span class="zone-dot promo"></span>승격권: 상위 ${prInfo.promoteTo.slots}팀 → ${getLeagueDisplayName(prInfo.promoteTo.league)}</span>`
          );
        }
        if (prInfo.relegateTo) {
          legendParts.push(
            `<span><span class="zone-dot releg"></span>강등권: 하위 ${prInfo.relegateTo.slots}팀 → ${getLeagueDisplayName(prInfo.relegateTo.league)}</span>`
          );
        }
        const zoneLegend = legendParts.length
          ? `<div class="zone-legend" style="gap:14px;flex-wrap:wrap">${legendParts.join('')}</div>`
          : '';
        bodyHtml = `
          ${zoneLegend}
          <div class="table-wrap">
            <table class="league-table">
              <thead>
                <tr>
                  <th>순위</th>
                  <th class="left">구단</th>
                  <th>경기</th>
                  <th>승</th>
                  <th>무</th>
                  <th>패</th>
                  <th>득실</th>
                  <th>승점</th>
                </tr>
              </thead>
              <tbody>
                ${rows
                  .map((r, idx) => {
                    const club = getClubById(r.clubId);
                    const isMe = r.clubId === s.profile.clubId;
                    const gd = r.gf - r.ga;
                    const isPromo = Boolean(prInfo.promoteTo && idx < prInfo.promoteTo.slots);
                    const isReleg = Boolean(prInfo.relegateTo && idx >= rows.length - prInfo.relegateTo.slots);
                    const zoneCls = isPromo ? 'promo-zone' : isReleg ? 'releg-zone' : '';
                    const zoneTag = isPromo
                      ? '<span class="table-zone-tag promo">승격</span>'
                      : isReleg
                        ? '<span class="table-zone-tag releg">강등</span>'
                        : '';
                    return `<tr class="${isMe ? 'me' : ''} ${zoneCls}">
                      <td><strong>${idx + 1}</strong></td>
                      <td class="left"><span class="kit-dot sm" style="background:${club.kit.jersey}"></span> ${club.displayName} ${zoneTag}</td>
                      <td>${r.played}</td>
                      <td>${r.w}</td>
                      <td>${r.d}</td>
                      <td>${r.l}</td>
                      <td>${gd > 0 ? '+' : ''}${gd}</td>
                      <td><strong>${r.pts}</strong></td>
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        `;
      } else if (this.seasonSubTab === 'fixtures') {
        const fixtures = getUserTeamFixtures(c);
        bodyHtml = `
          <div class="fixture-list">
            ${fixtures
              .map((f) => {
                const isHome = f.homeId === s.profile.clubId;
                const opp = getClubById(isHome ? f.awayId : f.homeId);
                const myG = isHome ? f.homeGoals : f.awayGoals;
                const opG = isHome ? f.awayGoals : f.homeGoals;
                const isCurrent = !f.played && f.round === c.round;
                const status = f.played
                  ? `${myG} : ${opG} ${myG! > opG! ? '승' : myG === opG ? '무' : '패'}`
                  : isCurrent
                    ? '다음 경기'
                    : '예정';
                const resCls = f.played ? (myG! > opG! ? 'W' : myG === opG ? 'D' : 'L') : isCurrent ? 'next' : '';
                return `<div class="fixture-row ${isCurrent ? 'current' : ''}">
                  <span class="fx-round">R${f.round}</span>
                  <span class="fx-ha ${isHome ? 'home' : 'away'}">${isHome ? '홈' : '원정'}</span>
                  <span class="fx-opp"><span class="kit-dot sm" style="background:${opp.kit.jersey}"></span> ${opp.displayName} <small>OVR ${opp.ovr}</small></span>
                  <span class="fx-status ${resCls}">${status}</span>
                </div>`;
              })
              .join('')}
          </div>
        `;
      } else if (this.seasonSubTab === 'scorers' || this.seasonSubTab === 'assists') {
        const isAst = this.seasonSubTab === 'assists';
        const rows = (isAst ? getSortedAssisters(c) : getSortedScorers(c)).slice(0, 10);
        bodyHtml = `
          <div class="table-wrap">
            <table class="league-table">
              <thead>
                <tr>
                  <th>순위</th>
                  <th class="left">선수</th>
                  <th class="left">소속 구단</th>
                  <th>${isAst ? '도움' : '득점'}</th>
                </tr>
              </thead>
              <tbody>
                ${rows
                  .map((sc, idx) => {
                    const club = getClubById(sc.clubId);
                    return `<tr class="${sc.isUser ? 'me' : ''}">
                      <td><strong>${idx + 1}</strong></td>
                      <td class="left"><strong>${sc.name}</strong>${sc.isUser ? ' <small class="gold-tag">나</small>' : ''}</td>
                      <td class="left"><span class="kit-dot sm" style="background:${club.kit.jersey}"></span> ${club.displayName}</td>
                      <td><strong>${sc.goals}${isAst ? '도움' : '골'}</strong></td>
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        `;
      } else {
        bodyHtml = c.history.length
          ? `<div class="fixture-list">
              ${c.history
                .map(
                  (h) => `<div class="fixture-row">
                    <span class="fx-round">S${h.season}</span>
                    <span class="fx-ha ${h.rank === 1 ? 'home' : 'away'}">${h.rank}위</span>
                    <span class="fx-opp">${h.clubName} <small>${h.age ? `${h.age}세 · ` : ''}${h.w}승 ${h.d}무 ${h.l}패 · ${h.userGoals}골 · 평점 ${h.avgRating.toFixed(1)}</small></span>
                    <span class="fx-status ${h.rank === 1 ? 'W' : ''}">${h.topScorerWon ? `${icon('award')}<span>득점왕</span>` : h.rank === 1 ? `${icon('trophy')}<span>우승</span>` : `${h.pts}점`}</span>
                  </div>`
                )
                .join('')}
            </div>`
          : `<div class="empty-note">시즌 1(${c.totalRounds}라운드)을 완주하면 역대 시즌 기록이 이곳에 아카이브됩니다.</div>`;
      }

      tableBody.innerHTML = `${subTabsHtml}${bodyHtml}`;
      tableBody.querySelectorAll<HTMLButtonElement>('[data-sub]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.seasonSubTab = btn.dataset.sub as typeof this.seasonSubTab;
          this.lastHubKey = '';
          this.renderHubPanels(s);
        });
      });
    }

    // 4. TRAINING TAB SESSION CAP
    if (this.activeHubTab === 'train') {
      const left = c.trainingSessionsLeft ?? 2;
      const badge = this.root.querySelector('#train-sessions-badge');
      if (badge) {
        badge.textContent = left > 0 ? (left > 2 ? `잔여 훈련 ${left}회 (대관 포함)` : `잔여 훈련 ${left}/2회`) : '훈련 횟수 소진 (경기 후 충전 · 상점 대관 가능)';
        badge.classList.toggle('empty', left <= 0);
      }
      const startBtn = this.root.querySelector('#btn-start') as HTMLButtonElement | null;
      if (startBtn) {
        const isFree = this.selectedDrillId === 'free_shoot';
        startBtn.disabled = !isFree && left <= 0;
        startBtn.textContent = isFree
          ? '자유 훈련 시작 (상시 가능 · XP 없음)'
          : left > 0
            ? left > 2
              ? `선택한 훈련 시작 (남은 ${left}회)`
              : `선택한 훈련 시작 (남은 ${left}/2회)`
            : '이번 라운드 훈련 소진';
      }
    }

    // 5. SHOP & ASSETS PANEL (wage spending hub)
    if (this.activeHubTab === 'shop') {
      const shopBody = this.root.querySelector('#hub-shop-body')!;
      const bonuses = getOwnedItemBonuses(c);
      const owned = new Set(c.ownedItems ?? []);

      const campCostK = getCoachCampCostK(c.coachCampsUsed);
      const campLeft = Math.max(0, MAX_COACH_CAMPS_PER_SEASON - c.coachCampsUsed);
      const extraBought = c.extraTrainingsBought ?? 0;
      const extraLeft = Math.max(0, MAX_EXTRA_TRAININGS_PER_ROUND - extraBought);
      const extraCostK = getExtraTrainingCostK(extraBought);
      const recoveryCostK = getRecoveryCareCostK();
      const recoveryOn = Boolean(c.recoveryBuffActive);
      const skillUsed = c.skillSessionsUsed ?? 0;
      const skillLeft = Math.max(0, MAX_SKILL_SESSIONS_PER_SEASON - skillUsed);
      const skillCostK = getSkillSessionCostK(skillUsed);

      const gearItems = SHOP_ITEMS.filter((it) => it.category === 'gear');
      const agentItems = SHOP_ITEMS.filter((it) => it.category === 'agent');
      const assetItems = SHOP_ITEMS.filter((it) => it.category === 'asset');

      const xpPctTotal = Math.round((bonuses.xpMult - 1) * 100);
      const wagePctTotal = Math.round((bonuses.wageMult - 1) * 100);
      const mvPctTotal = Math.round((bonuses.marketValueMult - 1) * 100);

      const bonusPills: string[] = [];
      if (xpPctTotal > 0) bonusPills.push(`XP +${xpPctTotal}%`);
      if (wagePctTotal > 0) bonusPills.push(`수당 +${wagePctTotal}%`);
      if (mvPctTotal > 0) bonusPills.push(`시장가치 +${mvPctTotal}%`);
      if (bonuses.transferChanceBonus > 0) bonusPills.push(`이적률 +${bonuses.transferChanceBonus}%`);
      if (bonuses.seasonSpBonus > 0) bonusPills.push(`시즌 +${bonuses.seasonSpBonus} SP`);
      if (recoveryOn) bonusPills.push(`회복 케어 ON (다음 경기 XP +35%)`);

      shopBody.innerHTML = `
        <div class="sp-banner shop-banner">
          <div>
            <strong>보유 자금 ${formatMoneyK(c.cashK)} · 주급 €${c.wageK}K</strong>
            <small>${bonusPills.length > 0 ? `적용 보너스: ${bonusPills.join(' · ')}` : '주급 · 계약금 · 상금으로 훈련, 축구화, 에이전트, 자산을 구매하세요'}</small>
          </div>
          <span class="sp-badge">${owned.size}/${SHOP_ITEMS.length} 보유</span>
        </div>

        <div class="shop-section-title">훈련 · 컨디션 (반복 구매)</div>
        <div class="shop-grid">
          <div class="shop-card">
            <div class="shop-card-top">
              <strong>개인 전담 코치 캠프</strong>
              <span class="shop-tag">시즌 ${campLeft}/${MAX_COACH_CAMPS_PER_SEASON}</span>
            </div>
            <p>즉시 +90 XP 획득 · 레벨업 가속</p>
            <button type="button" id="btn-shop-camp" class="btn-secondary btn-sm" ${campLeft <= 0 || c.cashK < campCostK ? 'disabled' : ''}>
              ${campLeft <= 0 ? '시즌 마감' : `구매 (${formatMoneyK(campCostK)})`}
            </button>
          </div>
          <div class="shop-card">
            <div class="shop-card-top">
              <strong>추가 훈련 시설 대관</strong>
              <span class="shop-tag">라운드 ${extraLeft}/${MAX_EXTRA_TRAININGS_PER_ROUND}</span>
            </div>
            <p>훈련 가능 횟수 +1회 즉시 충전 (현재 ${c.trainingSessionsLeft ?? 2}회)</p>
            <button type="button" id="btn-shop-extra-train" class="btn-secondary btn-sm" ${extraLeft <= 0 || c.cashK < extraCostK ? 'disabled' : ''}>
              ${extraLeft <= 0 ? '라운드 마감' : `대관 (${formatMoneyK(extraCostK)})`}
            </button>
          </div>
          <div class="shop-card ${recoveryOn ? 'owned' : ''}">
            <div class="shop-card-top">
              <strong>회복 케어 · 스포츠 마사지</strong>
              <span class="shop-tag">${recoveryOn ? '적용 중' : '1경기 버프'}</span>
            </div>
            <p>다음 경기 XP +35% · 최상 컨디션 고정</p>
            <button type="button" id="btn-shop-recovery" class="btn-secondary btn-sm" ${recoveryOn || c.cashK < recoveryCostK ? 'disabled' : ''}>
              ${recoveryOn ? '적용 완료' : `케어 (${formatMoneyK(recoveryCostK)})`}
            </button>
          </div>
          <div class="shop-card">
            <div class="shop-card-top">
              <strong>스킬 트레이너 집중 세션</strong>
              <span class="shop-tag">시즌 ${skillLeft}/${MAX_SKILL_SESSIONS_PER_SEASON}</span>
            </div>
            <p>즉시 스탯 포인트 +1 SP 획득</p>
            <button type="button" id="btn-shop-skill" class="btn-secondary btn-sm" ${skillLeft <= 0 || c.cashK < skillCostK ? 'disabled' : ''}>
              ${skillLeft <= 0 ? '시즌 마감' : `진행 (${formatMoneyK(skillCostK)})`}
            </button>
          </div>
        </div>

        <div class="shop-section-title">커스텀 축구화 (영구 · 3D 장착)</div>
        <div class="shop-grid">
          ${gearItems
            .map((it) => {
              const isOwned = owned.has(it.id);
              const isEquipped = isOwned && s.profile.bootColor === it.bootColor;
              return `
              <div class="shop-card ${isOwned ? 'owned' : ''}">
                <div class="shop-card-top">
                  <strong class="shop-boot-name"><span class="boot-swatch" style="background:${it.bootCss ?? '#ff5a1f'}"></span>${it.name}</strong>
                  <span class="shop-tag">${isEquipped ? '장착 중' : isOwned ? '보유' : '장비'}</span>
                </div>
                <p>${it.summary}</p>
                <button type="button" class="btn-secondary btn-sm" data-shop-item="${it.id}" ${isEquipped || (!isOwned && c.cashK < it.costK) ? 'disabled' : ''}>
                  ${isEquipped ? '장착 중' : isOwned ? '장착하기' : `구매 (${formatMoneyK(it.costK)})`}
                </button>
              </div>`;
            })
            .join('')}
        </div>

        <div class="shop-section-title">에이전트 · 장기 자산 (영구 패시브)</div>
        <div class="shop-grid">
          ${[...agentItems, ...assetItems]
            .map((it) => {
              const isOwned = owned.has(it.id);
              return `
              <div class="shop-card ${isOwned ? 'owned' : ''}">
                <div class="shop-card-top">
                  <strong>${it.name}</strong>
                  <span class="shop-tag">${isOwned ? '보유' : it.category === 'agent' ? '계약' : '자산'}</span>
                </div>
                <p>${it.summary}</p>
                <button type="button" class="btn-secondary btn-sm" data-shop-item="${it.id}" ${isOwned || c.cashK < it.costK ? 'disabled' : ''}>
                  ${isOwned ? '보유 완료' : `계약 · 구매 (${formatMoneyK(it.costK)})`}
                </button>
              </div>`;
            })
            .join('')}
        </div>
      `;

      shopBody.querySelector('#btn-shop-camp')?.addEventListener('click', () => {
        this.callbacks.onBuyCoachCamp();
      });
      shopBody.querySelector('#btn-shop-extra-train')?.addEventListener('click', () => {
        this.callbacks.onBuyExtraTraining();
      });
      shopBody.querySelector('#btn-shop-recovery')?.addEventListener('click', () => {
        this.callbacks.onBuyRecoveryCare();
      });
      shopBody.querySelector('#btn-shop-skill')?.addEventListener('click', () => {
        this.callbacks.onBuySkillSession();
      });
      shopBody.querySelectorAll<HTMLButtonElement>('[data-shop-item]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const itemId = btn.dataset.shopItem;
          if (!itemId) return;
          if (owned.has(itemId)) {
            this.callbacks.onEquipBootItem(itemId);
          } else {
            this.callbacks.onBuyShopItem(itemId);
          }
        });
      });
    }

    // 6. TRANSFERS PANEL (3-way choice: Renew/Stay · Incoming Offers · Once-per-season Counter-Offer!)
    if (this.activeHubTab === 'transfer') {
      const transferBody = this.root.querySelector('#hub-transfer-body')!;
      const win = getTransferWindowStatus(c);
      const incoming = getIncomingOffers(c, ovr);
      const renewedThisSeason = c.contractRenewedSeason === c.season;
      const counterUsedThisSeason = c.counterOfferUsedSeason === c.season;
      const avgR = c.ratingCount > 0 ? c.ratingSum / c.ratingCount : 6.7;
      const estRaisePct = avgR >= 7.5 || c.seasonGoals >= 8 ? 0.22 : avgR >= 7.0 ? 0.14 : 0.08;
      const estNewWage = Math.max(c.wageK + 2, Math.round(c.wageK * (1 + estRaisePct)));
      const estBonus = Math.round(estNewWage * (3.5 + (ovr >= homeClub.ovr ? 1.5 : 0)));

      const coLeagueClubs = getClubsByLeague(this.counterOfferLeague).filter((cl) => cl.id !== c.clubId);
      if (!coLeagueClubs.some((cl) => cl.id === this.counterOfferClubId)) {
        this.counterOfferClubId = coLeagueClubs[0]?.id ?? '';
      }
      const selectedCoClub = coLeagueClubs.find((cl) => cl.id === this.counterOfferClubId) ?? coLeagueClubs[0];
      const coChance = selectedCoClub ? calcCounterOfferChance(c, selectedCoClub.id, ovr) : 0;

      const transferDisabled = renewedThisSeason;
      const counterDisabled = counterUsedThisSeason || renewedThisSeason;

      transferBody.innerHTML = `
        <div class="window-status ${win.open && !renewedThisSeason ? 'open' : 'closed'}">
          <div>
            <strong>${win.open && !renewedThisSeason ? icon('unlock') : icon('lock')}<span>${renewedThisSeason ? `S${c.season} 재계약 완료 — 이적시장 비활성화` : win.label}</span></strong>
            <small>${renewedThisSeason ? '이번 시즌 현 소속팀에 잔류하기로 확정되어 모든 이적/역오퍼가 잠겼습니다.' : win.detail}</small>
          </div>
          <span class="sp-badge">${homeClub.displayName} · €${c.marketValueM}M</span>
        </div>

        <div class="transfer-actions-top">
          <div class="transfer-box renew-box">
            <div class="tb-head">
              <strong>현 소속팀 잔류 · 재계약</strong>
              <span class="odds-badge ${renewedThisSeason ? 'fail' : 'official'}">${renewedThisSeason ? '이번 시즌 완료' : '가능'}</span>
            </div>
            <p class="tb-sub">
              ${homeClub.displayName}에 남아 주급 인상 및 잔류 보너스를 받습니다.
              <small>예상 주급 €${estNewWage}K (+${Math.round(estRaisePct * 100)}%) · 보너스 ${formatMoneyK(estBonus)}</small>
            </p>
            <button type="button" id="btn-renew-contract" class="btn-secondary btn-sm" ${renewedThisSeason ? 'disabled' : ''}>
              ${renewedThisSeason ? `S${c.season} 재계약 완료` : '잔류 · 재계약하기'}
            </button>
          </div>

          <div class="transfer-box counter-box">
            <div class="tb-head">
              <strong>역오퍼 (원하는 구단에 직접 제안)</strong>
              <span class="odds-badge ${counterDisabled ? 'fail' : ''}">${renewedThisSeason ? '재계약 마감' : counterUsedThisSeason ? 'S' + c.season + ' 사용 완료' : '시즌당 1회'}</span>
            </div>
            <div class="counter-pick-row">
              <select id="sel-co-league" class="msb-select" aria-label="역오퍼 리그" ${counterDisabled ? 'disabled' : ''}>
                ${ALL_LEAGUES.map(
                  (lg) => `<option value="${lg}" ${lg === this.counterOfferLeague ? 'selected' : ''}>${getLeagueDisplayName(lg)}</option>`
                ).join('')}
              </select>
              <select id="sel-co-club" class="msb-select" aria-label="역오퍼 구단" ${counterDisabled ? 'disabled' : ''}>
                ${coLeagueClubs
                  .map(
                    (cl) => `<option value="${cl.id}" ${cl.id === this.counterOfferClubId ? 'selected' : ''}>${cl.displayName} (OVR ${cl.ovr})</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="counter-foot">
              <small>${renewedThisSeason ? '이번 시즌 잔류 확정으로 역오퍼를 보낼 수 없습니다' : `예상 수락 확률: <strong>${coChance}%</strong> (거절 시 이번 시즌 기회 소진)`}</small>
              <button type="button" id="btn-send-counter" class="btn-primary btn-sm" ${counterDisabled || !selectedCoClub ? 'disabled' : ''}>
                ${renewedThisSeason ? '이적 마감' : counterUsedThisSeason ? '기회 소진' : '역오퍼 보내기'}
              </button>
            </div>
          </div>
        </div>

        <div class="incoming-section">
          <div class="incoming-head">
            <strong>도착한 공식 오퍼 (${win.open && !transferDisabled ? incoming.length : 0}건)</strong>
            <small>${transferDisabled ? '잔류 · 재계약 완료로 다음 시즌까지 이적이 비활성화됩니다' : win.open ? '수락 시 즉시 해당 구단으로 이적합니다 (100% 성사)' : `다음 이적시장(${win.roundsUntilOpen}R 후)에 새 오퍼가 도착합니다`}</small>
          </div>
          ${
            transferDisabled
              ? `<div class="empty-offer-note">시즌 ${c.season} 현 소속팀과 재계약을 완료하여 이적시장이 비활성화되었습니다. 다음 시즌에 다시 열립니다.</div>`
              : !win.open
                ? `<div class="empty-offer-note">이적시장이 닫혀 있어 도착한 오퍼가 없습니다. 시즌당 1회 역오퍼나 현 구단 재계약은 지금도 가능합니다.</div>`
                : incoming.length === 0
                  ? `<div class="empty-offer-note">이번 이적시장에 도착한 오퍼가 없습니다.</div>`
                  : `<div class="offer-grid">
                    ${incoming
                      .map(
                        (o) => `
                        <div class="offer-card official">
                          <div class="offer-top">
                            <span class="kit-dot" style="background:${o.club.kit.jersey}"></span>
                            <div>
                              <strong>${o.club.displayName}</strong>
                              <small>${o.leagueName} · 구단 OVR ${o.club.ovr}</small>
                            </div>
                            <div class="offer-badges">
                              <span class="offer-role">${o.role}</span>
                              <span class="odds-badge official">공식 오퍼</span>
                            </div>
                          </div>
                          <p class="offer-reason">${o.reason}</p>
                          <div class="offer-foot">
                            <div class="offer-money">
                              <span>주급 €${o.wageK}K · 계약금 ${formatMoneyK(o.signingBonusK)}</span>
                              <small>예상 이적료 €${o.transferFeeM}M</small>
                            </div>
                            <button type="button" class="btn-primary btn-sm" data-transfer="${o.club.id}">오퍼 수락</button>
                          </div>
                        </div>`
                      )
                      .join('')}
                  </div>`
          }
        </div>
      `;

      transferBody.querySelector('#btn-renew-contract')?.addEventListener('click', () => {
        this.callbacks.onRenewContract();
      });
      transferBody.querySelector('#sel-co-league')?.addEventListener('change', (e) => {
        this.counterOfferLeague = (e.target as HTMLSelectElement).value;
        this.counterOfferClubId = '';
        this.lastHubKey = '';
        if (this.latestSnapshot) this.renderHubPanels(this.latestSnapshot);
      });
      transferBody.querySelector('#sel-co-club')?.addEventListener('change', (e) => {
        this.counterOfferClubId = (e.target as HTMLSelectElement).value;
        this.lastHubKey = '';
        if (this.latestSnapshot) this.renderHubPanels(this.latestSnapshot);
      });
      transferBody.querySelector('#btn-send-counter')?.addEventListener('click', () => {
        if (selectedCoClub) {
          this.callbacks.onCounterOffer(selectedCoClub.id);
        }
      });
      transferBody.querySelectorAll<HTMLButtonElement>('[data-transfer]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onAcceptTransfer(btn.dataset.transfer!);
        });
      });
    }
  }

  update(s: HudSnapshot): void {
    this.latestSnapshot = s;

    // 3D Cinematic Cutscene Overlay (hides normal HUD/menu completely so full 3D stadium shines!)
    const cs = s.cutscene;
    if (cs && cs.active) {
      this.cutsceneOverlay.classList.remove('hidden');
      this.menuOverlay.classList.add('hidden');
      this.playHud.classList.add('hidden');
      this.pauseOverlay.classList.add('hidden');
      this.goalOverlay.classList.add('hidden');
      this.completeOverlay.classList.add('hidden');
      this.seasonOverlay.classList.add('hidden');

      (this.cutsceneOverlay.querySelector('#cs-badge') as HTMLElement).textContent = cs.badge;
      const kicker = this.cutsceneOverlay.querySelector('#cs-kicker') as HTMLElement;
      kicker.textContent = cs.kicker;
      kicker.style.color = cs.accentCss;
      (this.cutsceneOverlay.querySelector('#cs-title') as HTMLElement).textContent = cs.title;
      (this.cutsceneOverlay.querySelector('#cs-sub') as HTMLElement).textContent = cs.subtitle;
      (this.cutsceneOverlay.querySelector('#cs-accent-bar') as HTMLElement).style.background = cs.accentCss;
      (this.cutsceneOverlay.querySelector('#cs-club-dot') as HTMLElement).style.background = cs.clubColorCss;
      const fill = this.cutsceneOverlay.querySelector('#cs-progress-fill') as HTMLElement;
      fill.style.width = `${Math.round(cs.progress * 100)}%`;
      fill.style.background = cs.accentCss;
      const qEl = this.cutsceneOverlay.querySelector('#cs-queue') as HTMLElement;
      qEl.classList.toggle('hidden', cs.queueTotal <= 1);
      qEl.textContent = `${cs.queueIndex} / ${cs.queueTotal}`;
      return;
    } else if (!this.cutsceneOverlay.classList.contains('hidden')) {
      this.cutsceneOverlay.classList.add('hidden');
      this.lastPhase = null;
      this.lastHubKey = '';
    }

    // Auto-launch Ballon d'Or & NXGN ceremonies once per season after any 3D award cutscenes finish
    const pendingSum = s.career.pendingSeasonSummary;
    const anyAwardOverlayOpen =
      Boolean(this.root.querySelector('#bdor-ceremony-overlay')) ||
      Boolean(this.root.querySelector('#nxgn-ceremony-overlay'));
    if (pendingSum && !anyAwardOverlayOpen) {
      if (
        s.career.ballonDorSeason === pendingSum.season &&
        s.career.ballonDorRanking?.length &&
        s.career.ballonDorCeremonyShownSeason !== pendingSum.season
      ) {
        s.career.ballonDorCeremonyShownSeason = pendingSum.season;
        saveCareerState(s.career);
        this.playBallonDorCeremony(s.career.ballonDorRanking, pendingSum.season, () => {
          if (
            s.career.nxgnSeason === pendingSum.season &&
            s.career.nxgnRanking?.length &&
            s.career.nxgnCeremonyShownSeason !== pendingSum.season
          ) {
            s.career.nxgnCeremonyShownSeason = pendingSum.season;
            saveCareerState(s.career);
            this.playNxgnCeremony(
              s.career.nxgnRanking,
              pendingSum.season,
              s.career.nxgnEligible
            );
          }
        });
      } else if (
        s.career.nxgnSeason === pendingSum.season &&
        s.career.nxgnRanking?.length &&
        s.career.nxgnCeremonyShownSeason !== pendingSum.season
      ) {
        s.career.nxgnCeremonyShownSeason = pendingSum.season;
        saveCareerState(s.career);
        this.playNxgnCeremony(s.career.nxgnRanking, pendingSum.season, s.career.nxgnEligible);
      }
    }

    // Phase visibility transitions
    if (s.phase !== this.lastPhase) {
      this.lastPhase = s.phase;
      this.menuOverlay.classList.toggle('hidden', s.phase !== 'menu');
      this.playHud.classList.toggle('hidden', s.phase === 'menu');
      this.pauseOverlay.classList.toggle('hidden', s.phase !== 'paused');
      this.goalOverlay.classList.toggle('hidden', s.phase !== 'goal');
      this.completeOverlay.classList.toggle('hidden', s.phase !== 'complete');

      // Clear active touch pointers & close stray modals when entering gameplay
      if (s.phase === 'playing') {
        this.joystickPointerId = null;
        this.shootPointerId = null;
        this.shootLoftSwipe = false;
        this.skillPointerId = null;
        this.skillSwipeDir = null;
        this.loftPointerId = null;
        this.sprintPointerId = null;
        this.sprintHeld = false;
        this.joystickAutoSprint = false;
        this.callbacks.onVirtualSprint(false);
        const sprintEl = this.root.querySelector('#touch-sprint');
        if (sprintEl) sprintEl.classList.remove('pressed', 'toggled');
        this.saveOverlay.classList.add('hidden');
        this.profileOverlay.classList.add('hidden');
        this.squadOverlay.classList.add('hidden');
        this.devOverlay.classList.add('hidden');
      }

      if (s.phase === 'goal' && s.lastGoal) {
        this.renderGoalBanner(s);
      }
      if (s.phase === 'complete' && s.lastGoal) {
        this.renderCompleteModal(s);
      }
      if (s.phase === 'menu') {
        this.selectedDrillId = s.drill.id;
        this.lastHubKey = '';
        this.renderDrillCards();
      }
    }

    this.latestProfile = s.profile;
    // Open character customization modal automatically on very first visit!
    if (s.phase === 'menu' && !s.profile.configured && !this.initialProfileShown) {
      this.initialProfileShown = true;
      this.openProfileModal();
    }

    // Menu career stats + club + profile summary (only rewrite DOM when changed!)
    const homeClub = getClubById(s.profile.clubId);
    const ovr = calcOvr(s.stats);
    const xpPct = Math.round((s.stats.xp / Math.max(1, s.stats.xpToNext)) * 100);
    if (s.phase === 'menu') {
      const menuHtml = `
      <div class="badge-top"><strong><span class="kit-dot sm" style="background:${homeClub.kit.jersey}"></span> ${this.escapeHtml(homeClub.displayName)} · ${this.escapeHtml(s.profile.name)} #${s.profile.number}</strong><span>OVR ${ovr}</span></div>
      <div class="xp-bar"><div class="xp-fill" style="width:${xpPct}%"></div></div>
      <div class="badge-sub">${s.profile.position} · ${s.career.age ?? 18}세 · LV ${s.stats.level} · SP ${s.career.sp} · €${s.career.marketValueM}M · 통산 ${s.stats.totalGoals}골</div>
    `;
      if (menuHtml !== this.lastMenuStatsHtml) {
        this.lastMenuStatsHtml = menuHtml;
        this.menuStatsEl.innerHTML = menuHtml;
      }
      this.syncOpponentDropdowns(s.profile);
      this.renderHubPanels(s);
      return;
    }

    // Keep pause sensitivity slider & sky preset chips in sync
    const sensText = `${s.mouseSensitivity.toFixed(1)}x`;
    if (this.pauseSensVal.textContent !== sensText) {
      this.pauseSensVal.textContent = sensText;
      this.pauseSensSlider.value = String(s.mouseSensitivity);
    }
    if (this.lastSkyPreset !== s.skyPreset) {
      this.lastSkyPreset = s.skyPreset;
      this.skyChipBtns.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.sky === s.skyPreset);
      });
    }
    if (this.lastWeatherPreset !== s.weatherPreset) {
      this.lastWeatherPreset = s.weatherPreset;
      this.weatherChipBtns.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.weather === s.weatherPreset);
      });
    }
    if (this.lastGraphicsQuality !== s.graphicsQuality) {
      this.lastGraphicsQuality = s.graphicsQuality;
      this.gfxChipBtns.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.gfx === s.graphicsQuality);
      });
    }
    if (this.lastQuickSkillSync !== this.selectedQuickSkillId) {
      this.lastQuickSkillSync = this.selectedQuickSkillId;
      this.quickSkillChipBtns.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.quickSkill === this.selectedQuickSkillId);
      });
    }

    // Show non-blocking pointer-lock guide only on desktop gameplay when not locked
    this.pointerLockPill.classList.toggle(
      'hidden',
      !(s.phase === 'playing' && !s.pointerLocked && !this.isCoarseTouch && !this.showTouchControls)
    );

    // Scoreboard & match/training-specific button visibility (NO ball recall in 11:11 Match!)
    const ms = s.matchState;
    this.playHud.classList.toggle('is-match', Boolean(ms));

    this.callPassBtn.classList.toggle('hidden', !ms);
    this.triggerRunBtn.classList.toggle('hidden', !ms);
    this.touchCallPassBtn.classList.toggle('hidden', !ms);
    this.touchTriggerRunBtn.classList.toggle('hidden', !ms);
    this.recallBtn.classList.toggle('hidden', Boolean(ms));
    this.touchRecallBtn.classList.toggle('hidden', Boolean(ms));

    const kickers = this.scoreboardKickers;
    if (ms) {
      const kickerMode = `m:${ms.squadRole}`;
      if (this.lastKickerMode !== kickerMode) {
        this.lastKickerMode = kickerMode;
        const roleTag = ms.squadRole === 'bench' ? '후보' : ms.squadRole === 'rotation' ? '로테' : '선발';
        if (kickers[0]) kickers[0].textContent = `경기 · ${roleTag}`;
        if (kickers[1]) kickers[1].textContent = '시간';
        if (kickers[2]) kickers[2].textContent = '구단';
        if (kickers[3]) kickers[3].textContent = '포지션';
      }
      const drillHtml = `<span class="kit-dot sm" style="background:${ms.homeColor}"></span> ${this.escapeHtml(ms.homeShort)} ${ms.homeScore} : ${ms.awayScore} ${this.escapeHtml(ms.awayShort)} <span class="kit-dot sm" style="background:${ms.awayColor}"></span>`;
      if (drillHtml !== this.lastDrillNameHtml) {
        this.lastDrillNameHtml = drillHtml;
        this.hudDrillName.innerHTML = drillHtml;
      }
      this.hudTimer.textContent = ms.clockDisplay;
      this.hudCones.textContent = ms.playStyle === 'highlights' ? `${ms.highlightIndex + 1}/${ms.highlightTotal}` : ms.homeShort;
      this.hudGoals.textContent = `#${s.profile.number} ${s.profile.position}`;
      const nextHint = "WASD 이동 · Shift 질주 · G/B 등지기 · 마우스(좌클릭 패스/슛 · 우클릭 공중패스) · Q/E 감아차기 · V 태클 · F 패스요청 · Z 치달 · X 헛다리 · 1-5 개인기";
      if (this.lastHintText !== nextHint) {
        this.lastHintText = nextHint;
        this.hintStrip.textContent = nextHint;
      }
    } else {
      const kickerMode = `t:${s.timeLimitSec > 0 ? 1 : 0}:${s.drill.mode}:${s.attemptsLeft >= 0 ? 1 : 0}`;
      if (this.lastKickerMode !== kickerMode) {
        this.lastKickerMode = kickerMode;
        if (kickers[0]) kickers[0].textContent = '훈련';
        if (kickers[1]) kickers[1].textContent = s.timeLimitSec > 0 ? '남은 시간' : '시간';
        if (kickers[2]) kickers[2].textContent = s.drill.mode === 'pass' ? '패스' : s.attemptsLeft >= 0 ? '기회' : '콘';
        if (kickers[3]) kickers[3].textContent = '득점';
      }
      this.hudDrillName.textContent = s.drill.shortName;
      if (s.timeLimitSec > 0) {
        const rem = Math.max(0, s.timeLimitSec - s.elapsedSec);
        this.hudTimer.textContent = formatTime(rem);
        this.hudTimer.classList.toggle('danger', rem <= 10);
      } else {
        this.hudTimer.textContent = formatTime(s.elapsedSec);
        this.hudTimer.classList.remove('danger');
      }
      const isPassMode = s.drill.mode === 'pass';
      this.hudCones.textContent = isPassMode
        ? `${s.goalsInSet}/${s.targetGoals}`
        : s.attemptsLeft >= 0
          ? `${s.attemptsLeft}/${s.maxAttempts}`
          : `${s.conesKnocked} 충돌`;
      this.hudGoals.textContent = s.targetGoals > 0 ? `${s.goalsInSet}/${s.targetGoals}` : `${s.goalsInSet}`;
      const nextHint = "WASD 이동 · Shift 질주 · 마우스 시점(좌클릭 패스/슛 · 우클릭 홀드 공중패스) · Q/E 감아차기 · V 태클 · Z 치달 · X 헛다리 · 1-5 개인기 · R 공";
      if (this.lastHintText !== nextHint) {
        this.lastHintText = nextHint;
        this.hintStrip.textContent = nextHint;
      }
    }
    this.hudOvr.textContent = `${homeClub.displayName} · ${s.profile.name} · OVR ${ovr}`;

    // Live match rating gauge, instant flash bump, & stacked event feed!
    if (ms) {
      const r = ms.liveRating;
      const tier = r >= 7.5 ? 'great' : r >= 6.5 ? 'good' : r >= 5.5 ? 'mid' : 'bad';
      const pct = Math.max(4, Math.min(100, ((r - 3.0) / 7.0) * 100));
      this.hudRatingNum.textContent = r.toFixed(1);
      this.hudRatingFill.style.width = `${pct}%`;

      // Flash/bounce badge immediately whenever the score number changes!
      let bumpCls = '';
      if (this.lastRenderedRating !== null && Math.abs(r - this.lastRenderedRating) > 0.001) {
        bumpCls = r > this.lastRenderedRating ? 'bump-pos' : 'bump-neg';
        if (this.ratingBumpTimer !== null) window.clearTimeout(this.ratingBumpTimer);
        this.ratingBumpTimer = window.setTimeout(() => {
          this.hudRating.classList.remove('bump-pos', 'bump-neg');
        }, 520);
      }
      this.lastRenderedRating = r;
      const keepBump =
        bumpCls ||
        (this.hudRating.classList.contains('bump-pos')
          ? 'bump-pos'
          : this.hudRating.classList.contains('bump-neg')
            ? 'bump-neg'
            : '');
      this.hudRating.className = `mini-stat-pill rating-pill ${tier}${keepBump ? ` ${keepBump}` : ''}`;

      if (ms.redCard) {
        const cardsHtml = '<span class="booking-card red"></span><span>퇴장</span>';
        if (cardsHtml !== this.lastCardsHtml) {
          this.lastCardsHtml = cardsHtml;
          this.hudCards.innerHTML = cardsHtml;
        }
        this.hudCards.className = 'mini-stat-pill cards-pill red';
      } else if (ms.yellowCards > 0) {
        const cardsHtml = `<span class="booking-card yellow"></span><span>${ms.yellowCards}</span>`;
        if (cardsHtml !== this.lastCardsHtml) {
          this.lastCardsHtml = cardsHtml;
          this.hudCards.innerHTML = cardsHtml;
        }
        this.hudCards.className = 'mini-stat-pill cards-pill yellow';
      } else {
        this.hudCards.className = 'mini-stat-pill cards-pill hidden';
      }

      // Format rating deltas cleanly without float modulo glitches (-0.30 -> -0.3)
      const fmtDelta = (d: number) => {
        const sign = d >= 0 ? '+' : '';
        const isTenth = Math.abs(Math.round(d * 100) % 10) === 0;
        return `${sign}${d.toFixed(isTenth ? 1 : 2)}`;
      };

      const now = performance.now();
      const events = ms.ratingEvents?.length ? ms.ratingEvents : ms.ratingEvent ? [ms.ratingEvent] : [];
      for (const ev of events) {
        if (ev.id > this.lastRatingEventId) {
          this.lastRatingEventId = ev.id;
          this.ratingFeedItems.unshift({
            id: ev.id,
            delta: ev.delta,
            label: ev.label,
            expiresAt: now + 3800,
          });
          if (this.ratingFeedItems.length > 4) this.ratingFeedItems.length = 4;

          // Center-upper peripheral flash badge so you notice it while dribbling!
          this.ratingDeltaPop.textContent = `${fmtDelta(ev.delta)} ${ev.label} → ${r.toFixed(1)}`;
          this.ratingDeltaPop.className = `rating-delta-pop ${ev.delta >= 0 ? 'pos' : 'neg'}`;
          // Restart pop animation cleanly
          void this.ratingDeltaPop.offsetWidth;
          this.ratingDeltaPop.classList.add('animate');
          if (this.ratingDeltaTimer !== null) window.clearTimeout(this.ratingDeltaTimer);
          this.ratingDeltaTimer = window.setTimeout(() => {
            this.ratingDeltaPop.classList.add('hidden');
          }, 1900);
        }
      }

      // Render active stacked live feed below scoreboard
      this.ratingFeedItems = this.ratingFeedItems.filter((it) => it.expiresAt > now);
      if (this.ratingFeedItems.length > 0) {
        this.ratingFeedEl.classList.remove('hidden');
        const feedHtml = this.ratingFeedItems
          .map(
            (it) =>
              `<div class="rf-item ${it.delta >= 0 ? 'pos' : 'neg'}"><strong>${fmtDelta(it.delta)}</strong><span>${this.escapeHtml(it.label)}</span></div>`
          )
          .join('');
        if (feedHtml !== this.lastRatingFeedHtml) {
          this.lastRatingFeedHtml = feedHtml;
          this.ratingFeedEl.innerHTML = feedHtml;
        }
      } else {
        this.ratingFeedEl.classList.add('hidden');
      }
    } else {
      this.lastRenderedRating = null;
      this.ratingFeedItems = [];
      this.hudRating.className = 'mini-stat-pill rating-pill hidden';
      this.hudCards.className = 'mini-stat-pill cards-pill hidden';
      this.ratingDeltaPop.classList.add('hidden');
      this.ratingFeedEl.classList.add('hidden');
    }

    // Live possession pill during 11:11 Match (shows REAL ball-carrier name & OVR!)
    if (ms) {
      const carrierTag = ms.carrierName
        ? ` · ${ms.carrierName}${ms.carrierOvr ? ` ${ms.carrierOvr}` : ''}`
        : '';
      const dotClass =
        ms.possession === 'user'
          ? 'open'
          : ms.possession === 'away'
            ? 'bad'
            : ms.possession === 'home'
              ? 'warn'
              : '';
      const labelMap = {
        user: `내 볼 (${s.profile.name})`,
        home: `${ms.homeShort}${carrierTag}`,
        away: `${ms.awayShort}${carrierTag}`,
        loose: '경합',
      } as const;
      const possHtml = `<span class="status-dot ${dotClass}"></span><span>${this.escapeHtml(labelMap[ms.possession])}</span>`;
      if (possHtml !== this.lastPossHtml) {
        this.lastPossHtml = possHtml;
        this.hudPoss.innerHTML = possHtml;
      }
      this.hudPoss.className = `mini-stat-pill poss-pill ${ms.possession}`;
    } else {
      this.hudPoss.className = 'mini-stat-pill poss-pill hidden';
    }

    // Highlight Mode 3-2-1 situational briefing overlay
    const hl = ms && !ms.halftime && ms.postGoalStage === 'none' ? ms.highlightIntro : null;
    if (hl) {
      this.hlIntroEl.classList.remove('hidden');
      this.hlIntroMinEl.textContent = `${hl.minute}' · CHANCE ${(ms?.highlightIndex ?? 0) + 1}/${ms?.highlightTotal ?? 5}`;
      this.hlIntroTitleEl.textContent = hl.title;
      this.hlIntroSubEl.textContent = hl.sub;
      const cStr = String(hl.countdown);
      if (this.hlIntroCountEl.textContent !== cStr) {
        this.hlIntroCountEl.textContent = cStr;
        this.hlIntroCountEl.classList.remove('pulse');
        void this.hlIntroCountEl.offsetWidth;
        this.hlIntroCountEl.classList.add('pulse');
      }
    } else {
      this.hlIntroEl.classList.add('hidden');
    }

    // Halftime overlay
    if (ms && ms.halftime) {
      this.halftimeHud.classList.remove('hidden');
      this.halftimeScore.textContent = `${ms.homeShort} ${ms.homeScore} : ${ms.awayScore} ${ms.awayShort}`;
    } else {
      this.halftimeHud.classList.add('hidden');
    }

    // Subtle textless clutch focus vignette
    const clutchAmt = ms && !ms.halftime && ms.postGoalStage === 'none' ? ms.clutchIntensity : 0;
    this.clutchVignetteEl.style.opacity = clutchAmt > 0.05 ? String(Math.min(0.85, clutchAmt * 0.78)) : '0';

    // Diegetic shrinking volley timing ring (pure visual circle, zero sentences!)
    const vr = ms && !ms.halftime && ms.postGoalStage === 'none' ? ms.volleyRing : null;
    if (vr && (vr.active || vr.result !== 'none')) {
      this.volleyRingEl.classList.remove('hidden');
      this.volleyRingEl.style.left = `${(vr.screenX * 100).toFixed(1)}%`;
      this.volleyRingEl.style.top = `${(vr.screenY * 100).toFixed(1)}%`;
      const inSweet = vr.progress >= vr.sweetStart && vr.progress <= vr.sweetEnd;
      this.volleyRingEl.classList.toggle('in-sweet', vr.active && inSweet);
      this.volleyRingEl.classList.toggle('res-perfect', vr.result === 'perfect');
      this.volleyRingEl.classList.toggle('res-good', vr.result === 'good');
      this.volleyRingEl.classList.toggle('res-miss', vr.result === 'miss');
      const sweetMid = (vr.sweetStart + vr.sweetEnd) * 0.5;
      const scale = Math.max(0.68, Math.min(2.25, 1.0 + (sweetMid - vr.progress) * 1.45));
      this.volleyOuterEl.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
    } else {
      this.volleyRingEl.classList.add('hidden');
    }

    // Post-goal Celebration & Slow-Mo TV Replay overlays
    if (ms && ms.postGoalStage === 'celebration') {
      this.celebHud.classList.remove('hidden');
      this.replayHud.classList.add('hidden');
      this.celebTitle.textContent = ms.lastGoalByUser ? `${s.profile.name} 득점` : `${ms.homeShort} 득점`;
      this.celebMeta.textContent = `${ms.homeScore} : ${ms.awayScore} · ${ms.lastGoalSpeedKmh} km/h · ${ms.lastGoalDistM.toFixed(1)}m · ${ms.postGoalTimer.toFixed(1)}s`;
      this.celebHud.querySelectorAll<HTMLButtonElement>('.celeb-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.celeb === ms.celebrationMove);
      });
    } else if (ms && ms.postGoalStage === 'replay') {
      this.celebHud.classList.add('hidden');
      this.replayHud.classList.remove('hidden');
      this.replayGoalTag.textContent = ms.lastGoalByHome
        ? `${ms.lastGoalByUser ? s.profile.name : ms.homeName} 득점 · ${ms.lastGoalSpeedKmh} km/h`
        : `${ms.awayName} 득점 · ${ms.lastGoalSpeedKmh} km/h`;
    } else {
      this.celebHud.classList.add('hidden');
      this.replayHud.classList.add('hidden');
    }

    // Ball possession tunnel-vision vignette (realistic narrowed vision while holding the ball!)
    const inActivePlay = s.phase === 'playing' && (!ms || ms.postGoalStage === 'none');
    const userHasBallNow = inActivePlay && (ms ? ms.possession === 'user' : s.hasBall);
    const underPressureNow = userHasBallNow && Boolean(ms && ms.threatDist < 3.5);
    this.possessionVignette.classList.toggle('active', userHasBallNow);
    this.possessionVignette.classList.toggle('pressure', underPressureNow);
    this.possessionVignette.classList.toggle('charging', userHasBallNow && s.isCharging);
    this.possFocusBadge.classList.toggle('hidden', !userHasBallNow);
    this.possFocusBadge.classList.toggle('pressure', underPressureNow);

    // Sync FC Mobile attack / defense / charge context states on touch layer
    const isDefending = Boolean(ms && ms.possession === 'away');
    const isTeammatePoss = Boolean(ms && ms.possession === 'home');
    this.touchLayer.classList.toggle('mode-match', Boolean(ms));
    this.touchLayer.classList.toggle('mode-attack', userHasBallNow);
    this.touchLayer.classList.toggle('mode-defense', isDefending);
    this.touchLayer.classList.toggle('mode-teammate', isTeammatePoss);
    this.touchLayer.classList.toggle('is-charging', s.isCharging);
    this.touchLayer.classList.toggle('charge-loft', s.isCharging && s.chargeMode === 'loft');
    this.touchLayer.classList.toggle('tackle-cooling', s.tackleCooldownRatio > 0.05);
    if (this.touchShootRing) {
      const circ = 289.03; // 2 * Math.PI * 46
      const ratio = s.isCharging && s.chargeMode !== 'loft' ? Math.max(0, Math.min(1, s.chargeRatio)) : 0;
      this.touchShootRing.style.strokeDashoffset = String(circ * (1 - ratio));
      this.touchShootRing.classList.toggle('sweet', ratio >= 0.6 && ratio <= 0.9);
      this.touchShootRing.classList.toggle('max', ratio > 0.9);
    }
    if (!this.isSwipingShoot && this.touchShootMain && this.touchShootSub) {
      let nextMain = '슛 / 패스';
      let nextSub = '▲ 공중 · ◀ 감차 ▶';
      if (isDefending) {
        nextMain = '태클';
        nextSub = '수비';
      } else if (isTeammatePoss) {
        nextMain = '패스 요청';
        nextSub = '▼ 침투';
      }
      if (this.lastShootMainText !== nextMain) {
        this.lastShootMainText = nextMain;
        this.touchShootMain.textContent = nextMain;
      }
      if (this.lastShootSubText !== nextSub) {
        this.lastShootSubText = nextSub;
        this.touchShootSub.textContent = nextSub;
      }
    }

    // Brief crimson edge flash when losing the ball / getting tackled
    this.damageVignette.style.opacity = s.dispossessFlash > 0.01 ? String(Math.min(1, s.dispossessFlash * 0.95)) : '0';

    // Crosshair feedback when ball is kickable (pulses orange-red if defender closes dangerously near!)
    const dangerClose = Boolean(ms && ms.possession === 'user' && ms.threatDist < 2.25);
    this.crosshair.classList.toggle('ready', s.ballDistanceM <= BALL.KICK_RADIUS && !dangerClose);
    this.crosshair.classList.toggle('threat', dangerClose && !s.isCharging);
    this.crosshair.classList.toggle('charging', s.isCharging);

    // Tackle button cooldown state
    if (this.tackleBtn) {
      const cooling = s.tackleCooldownRatio > 0.05;
      this.tackleBtn.classList.toggle('cooling', cooling);
      const nextTackleText = cooling ? '태클..' : '태클 V';
      if (this.tackleBtn.textContent !== nextTackleText) {
        this.tackleBtn.textContent = nextTackleText;
      }
    }

    // Shot / Loft Pass charge meter (shows Q/E curve cue + distinct cyan LOFT mode!)
    this.chargeWrap.classList.toggle('hidden', !s.isCharging);
    if (s.isCharging) {
      const pct = Math.round(s.chargeRatio * 100);
      const isLoft = s.chargeMode === 'loft';
      this.chargeFill.style.width = `${pct}%`;
      this.chargeFill.classList.toggle('loft', isLoft);
      this.chargeFill.classList.toggle('sweet', !isLoft && pct >= 60 && pct <= 90);
      this.chargeFill.classList.toggle('max', pct > 90);
      const curveTag =
        s.curveInput < 0 ? ' · ◀ 감차' : s.curveInput > 0 ? ' · 감차 ▶' : '';
      this.chargeLabel.textContent = isLoft
        ? (pct > 65 ? `CROSS ${pct}%` : `LOFT PASS ${pct}%`) + curveTag
        : (pct < 15 ? 'PASS' : pct > 90 ? 'FULL POWER' : `SHOT ${pct}%`) + curveTag;
    }

    // Stamina sliver (glows amber on 치달 boost, flashes red when EXHAUSTED!)
    this.staminaWrap.classList.toggle(
      'visible',
      Boolean(ms) || s.stamina < 0.99 || s.isSprinting || s.isExhausted || s.speedBoostRatio > 0
    );
    this.staminaFill.classList.toggle('boost', s.speedBoostRatio > 0 && !s.isExhausted);
    this.staminaFill.classList.toggle('exhausted', s.isExhausted);
    this.staminaFill.classList.toggle('low', !s.isExhausted && s.stamina < 0.3);
    this.staminaFill.style.width =
      s.speedBoostRatio > 0 && !s.isExhausted
        ? `${Math.round(s.speedBoostRatio * 100)}%`
        : `${Math.round(s.stamina * 100)}%`;

    // Skill bar active & cooldown state (cached node list, listeners bound once in renderShell!)
    this.skillChipBtns.forEach((btn) => {
      const id = btn.dataset.skillId;
      btn.classList.toggle('active', s.activeSkillId === id || (id === 'knock_on' && s.speedBoostRatio > 0));
      btn.classList.toggle('quick-selected', id === this.selectedQuickSkillId && s.activeSkillId !== id);
      btn.classList.toggle('cooling', s.activeSkillId === null && s.skillCooldownRatio > 0.05 && !(id === 'knock_on' && s.speedBoostRatio > 0));
    });

    // Off-screen ball locator
    this.ballArrow.classList.toggle('hidden', !s.ballIndicatorVisible);
    if (s.ballIndicatorVisible) {
      let sx = s.ballScreenX;
      let sy = s.ballScreenY;
      if (!s.ballInFront) {
        sx = -sx;
        sy = -Math.max(0.2, Math.abs(sy));
      }
      const angle = Math.atan2(sx, sy);
      const radiusX = Math.min(window.innerWidth * 0.38, 280);
      const radiusY = Math.min(window.innerHeight * 0.34, 210);
      const px = Math.sin(angle) * radiusX;
      const py = -Math.cos(angle) * radiusY;
      this.ballArrow.style.transform = `translate(${px}px, ${py}px)`;
      const chevron = this.ballArrow.querySelector('.ball-arrow-chevron') as HTMLElement;
      chevron.style.transform = `rotate(${angle}rad)`;
    }

    // Radial proximity / threat direction indicators (FPS damage-indicator style)
    this.updateThreatIndicators(s);

    // Toast notification
    if (s.toastMessage) {
      this.toastEl.textContent = s.toastMessage;
      this.toastEl.className = `toast ${s.toastTone}`;
    } else {
      this.toastEl.className = 'toast hidden';
    }

    // Mini 2D radar (throttled to ~10-12Hz on mobile to cut 2D canvas redraw heat)
    const radarNow = performance.now();
    const minRadarInterval = this.isCoarseTouch || s.graphicsQuality === 'ultra_low' || s.graphicsQuality === 'low' ? 85 : 45;
    if (radarNow - this.lastRadarDrawAt >= minRadarInterval) {
      this.lastRadarDrawAt = radarNow;
      this.drawRadar(s);
    }
  }

  private updateThreatIndicators(s: HudSnapshot): void {
    const ms = s.matchState;
    const el = this.threatArcEls[0];
    if (!el) return;
    const active =
      s.phase === 'playing' &&
      Boolean(ms) &&
      ms!.postGoalStage !== 'celebration' &&
      ms!.postGoalStage !== 'replay' &&
      !ms!.halftime &&
      !ms!.finished;

    if (!active || !ms) {
      el.classList.add('hidden');
      return;
    }

    const MAX_DIST = 12.0;
    const DANGER_DIST = 3.0;
    const fwdX = -Math.sin(s.playerYaw);
    const fwdZ = -Math.cos(s.playerYaw);
    const rightX = Math.cos(s.playerYaw);
    const rightZ = -Math.sin(s.playerYaw);

    let closestDist = MAX_DIST + 1;
    let closestAngle = 0;
    for (const p of ms.players) {
      if (p.team !== 'away') continue;
      const dx = p.x - s.playerX;
      const dz = p.z - s.playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.05 || dist > MAX_DIST || dist >= closestDist) continue;
      closestDist = dist;
      const localForward = dx * fwdX + dz * fwdZ;
      const localRight = dx * rightX + dz * rightZ;
      closestAngle = Math.atan2(localRight, localForward);
    }

    if (closestDist > MAX_DIST) {
      el.classList.add('hidden');
      return;
    }

    const radius = Math.max(58, Math.min(92, Math.min(window.innerWidth, window.innerHeight) * 0.14));
    const t = Math.max(0, Math.min(1, (MAX_DIST - closestDist) / (MAX_DIST - 2.2)));
    const opacity = (0.28 + t * 0.72).toFixed(2);
    const scale = (0.85 + t * 0.35).toFixed(2);
    el.classList.remove('hidden');
    el.classList.toggle('danger', closestDist <= DANGER_DIST);
    el.style.opacity = opacity;
    el.style.transform = `translate(-50%, -50%) rotate(${closestAngle}rad) translateY(-${radius}px) scale(${scale})`;
  }

  private drawRadar(s: HudSnapshot): void {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Pitch card background (more translucent frosted pitch on mobile FC Mobile layout)
    ctx.fillStyle = this.showTouchControls ? 'rgba(10, 34, 22, 0.56)' : 'rgba(18, 46, 26, 0.86)';
    ctx.fillRect(0, 0, w, h);

    const pad = 10;
    const pw = w - pad * 2;
    const ph = h - pad * 2;

    if (s.matchState) {
      // === FULL-SIZE 105m x 68m 11v11 MATCH RADAR ===
      const toX = (wx: number) => pad + ((wx + MATCH_PITCH.HALF_WIDTH) / MATCH_PITCH.WIDTH) * pw;
      const toY = (wz: number) => pad + ((wz + MATCH_PITCH.HALF_LENGTH) / MATCH_PITCH.LENGTH) * ph;

      ctx.strokeStyle = 'rgba(244, 247, 242, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(pad, pad, pw, ph);
      // Halfway line & center circle
      ctx.beginPath();
      ctx.moveTo(pad, toY(0));
      ctx.lineTo(pad + pw, toY(0));
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(toX(0), toY(0), 11, 0, Math.PI * 2);
      ctx.stroke();
      // Both penalty boxes & goals
      const pbX = toX(-MATCH_PITCH.PENALTY_BOX_WIDTH / 2);
      const pbW = toX(MATCH_PITCH.PENALTY_BOX_WIDTH / 2) - pbX;
      ctx.strokeRect(pbX, toY(MATCH_PITCH.MIN_Z), pbW, toY(MATCH_PITCH.MIN_Z + MATCH_PITCH.PENALTY_BOX_DEPTH) - toY(MATCH_PITCH.MIN_Z));
      ctx.strokeRect(pbX, toY(MATCH_PITCH.MAX_Z - MATCH_PITCH.PENALTY_BOX_DEPTH), pbW, toY(MATCH_PITCH.MAX_Z) - toY(MATCH_PITCH.MAX_Z - MATCH_PITCH.PENALTY_BOX_DEPTH));
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(toX(-GOAL.HALF_WIDTH), toY(MATCH_PITCH.MIN_Z) - 3, toX(GOAL.HALF_WIDTH) - toX(-GOAL.HALF_WIDTH), 3);
      ctx.fillRect(toX(-GOAL.HALF_WIDTH), toY(MATCH_PITCH.MAX_Z), toX(GOAL.HALF_WIDTH) - toX(-GOAL.HALF_WIDTH), 3);

      // All 21 AI players
      for (const p of s.matchState.players) {
        ctx.beginPath();
        ctx.arc(toX(p.x), toY(p.z), p.isGk ? 3.8 : 2.9, 0, Math.PI * 2);
        ctx.fillStyle = p.isGk
          ? p.team === 'home'
            ? '#c4ff2c'
            : '#ff9f1a'
          : p.team === 'home'
            ? s.matchState.homeColor
            : s.matchState.awayColor;
        ctx.fill();
      }

      // Human user (#9 ST) highlighted white + gold ring
      const ux = toX(s.playerX);
      const uy = toY(s.playerZ);
      ctx.beginPath();
      ctx.arc(ux, uy, 4.6, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#ffd147';
      ctx.lineWidth = 1.6;
      ctx.fill();
      ctx.stroke();

      // Yellow match ball
      ctx.beginPath();
      ctx.arc(toX(s.ballX), toY(s.ballZ), 2.8, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd147';
      ctx.fill();
      return;
    }

    const minX = -PITCH.WIDTH / 2;
    const maxX = PITCH.WIDTH / 2;
    const minZ = PITCH.MIN_Z - 2;
    const maxZ = PITCH.MAX_Z - 4;

    const toX = (wx: number) => pad + ((wx - minX) / (maxX - minX)) * pw;
    const toY = (wz: number) => pad + ((wz - minZ) / (maxZ - minZ)) * ph;

    // Chalk outline & penalty box
    ctx.strokeStyle = 'rgba(244, 247, 242, 0.52)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(toX(-PITCH.WIDTH / 2), toY(PITCH.MIN_Z), pw, toY(maxZ) - toY(PITCH.MIN_Z));

    const pbX = toX(-PITCH.PENALTY_BOX_WIDTH / 2);
    const pbW = toX(PITCH.PENALTY_BOX_WIDTH / 2) - pbX;
    const pbH = toY(PITCH.MIN_Z + PITCH.PENALTY_BOX_DEPTH) - toY(PITCH.MIN_Z);
    ctx.strokeRect(pbX, toY(PITCH.MIN_Z), pbW, pbH);

    // Goal opening
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(
      toX(-GOAL.HALF_WIDTH),
      toY(GOAL.LINE_Z) - 4,
      toX(GOAL.HALF_WIDTH) - toX(-GOAL.HALF_WIDTH),
      4
    );

    // Pass target zone ring in pass training mode
    if (s.passTargetState) {
      const tx = toX(s.passTargetState.x);
      const ty = toY(s.passTargetState.z);
      ctx.beginPath();
      ctx.arc(tx, ty, 8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(62, 240, 255, 0.28)';
      ctx.fill();
      ctx.strokeStyle = '#3ef0ff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Cones
    for (const c of s.coneStates) {
      ctx.beginPath();
      ctx.arc(toX(c.x), toY(c.z), c.isNext ? 4.2 : 2.9, 0, Math.PI * 2);
      ctx.fillStyle = c.knocked
        ? '#ff4757'
        : c.passed
          ? '#2ed573'
          : c.isNext
            ? '#ffe042'
            : '#ff6b2c';
      ctx.fill();
    }

    // AI Goalkeeper dot (neon lime)
    if (s.keeperState) {
      ctx.beginPath();
      ctx.arc(toX(s.keeperState.x), toY(s.keeperState.z), 4.6, 0, Math.PI * 2);
      ctx.fillStyle = '#c4ff2c';
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.2;
      ctx.fill();
      ctx.stroke();
    }

    // AI Defender dot(s) (crimson, gold when stunned!)
    for (const d of s.defenderStates) {
      ctx.beginPath();
      ctx.arc(toX(d.x), toY(d.z), 4.5, 0, Math.PI * 2);
      ctx.fillStyle = d.stunned ? '#ffe042' : '#ff3f34';
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.1;
      ctx.fill();
      ctx.stroke();
    }

    // Player vision cone
    const px = toX(s.playerX);
    const py = toY(s.playerZ);
    const fwdX = -Math.sin(s.playerYaw);
    const fwdZ = -Math.cos(s.playerYaw);
    const baseAngle = Math.atan2(fwdZ, fwdX);

    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, 20, baseAngle - 0.55, baseAngle + 0.55);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fill();

    // Player dot
    ctx.beginPath();
    ctx.arc(px, py, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Ball dot
    ctx.beginPath();
    ctx.arc(toX(s.ballX), toY(s.ballZ), 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd147';
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();
  }

  private renderGoalBanner(s: HudSnapshot): void {
    const g = s.lastGoal!;
    const el = this.goalOverlay.querySelector('#goal-banner-body')!;
    const targetTag = g.targetHit
      ? `<span class="goal-chip chip-gold">타깃 명중 ${g.targetHit.label} (+${g.targetHit.bonusXp} XP)</span>`
      : '';
    const curveTag = g.isCurved
      ? `<span class="goal-chip chip-gold">감아차기 (+20 XP)</span>`
      : '';
    const cleanTag = g.isCleanRun && g.totalCones > 0
      ? `<span class="goal-chip chip-green">클린 슬라럼 보너스</span>`
      : '';
    const lvlTag = s.leveledUp
      ? `<span class="goal-chip chip-level">레벨 상승 LV ${s.stats.level}</span>`
      : '';

    el.innerHTML = `
      <div class="goal-kicker">${s.drill.name} · ${s.goalsInSet}${s.targetGoals > 0 ? '/' + s.targetGoals : ''}골</div>
      <div class="goal-title">GOAL</div>
      <div class="goal-tags">${curveTag}${targetTag}${cleanTag}${lvlTag}</div>
      <div class="goal-stats">
        <div><span>슈팅 속도</span><strong>${g.shotSpeedKmh} <small>km/h</small></strong></div>
        <div><span>슈팅 거리</span><strong>${g.shotDistanceM.toFixed(1)} <small>m</small></strong></div>
        <div><span>기록</span><strong>${formatTime(g.elapsedSec)}</strong></div>
        <div><span>획득 XP</span><strong>+${g.xpEarned}</strong></div>
      </div>
      <div class="modal-actions row">
        <button id="btn-goal-next" class="btn-primary" type="button">다음 시도 (Enter)</button>
        <button id="btn-goal-menu" class="btn-ghost" type="button">드릴 변경</button>
      </div>
    `;
    el.querySelector('#btn-goal-next')!.addEventListener('click', () => this.callbacks.onRetry());
    el.querySelector('#btn-goal-menu')!.addEventListener('click', () => this.callbacks.onMenu());
  }

  private renderCompleteModal(s: HudSnapshot): void {
    const g = s.lastGoal!;
    const el = this.completeOverlay.querySelector('#complete-body')!;
    const best = s.stats.bestTimes[s.drill.id];
    const statRow = (label: string, val: number) => `
      <div class="stat-bar-row">
        <span>${label}</span>
        <div class="stat-track"><div class="stat-fill" style="width:${val}%"></div></div>
        <strong>${val}</strong>
      </div>
    `;

    const ms = s.lastMatchSummary;
    const isUclMatch = Boolean(ms && !ms.isLeague && ms.leagueName?.startsWith('UEFA 챔스'));
    const isIntlMatch = Boolean(
      ms &&
        !ms.isLeague &&
        (ms.leagueName?.startsWith('AFC 아시안컵') || ms.leagueName?.startsWith('FIFA 월드컵'))
    );
    const failedReason = s.drillFailedReason;
    const kicker = ms
      ? ms.isLeague || isUclMatch || isIntlMatch
        ? `경기 종료 · ${ms.leagueName ?? getLeagueDisplayName(s.career.league)}`
        : '경기 종료 · 친선전'
      : failedReason
        ? '훈련 실패'
        : '훈련 완료';
    const title = ms
      ? `${ms.homeName} ${ms.homeScore} : ${ms.awayScore} ${ms.awayName}`
      : failedReason === 'timeout'
        ? `${s.drill.name} — 시간 초과`
        : failedReason === 'attempts'
          ? `${s.drill.name} — 기회 소진`
          : `${s.drill.name} 완료`;
    const wageText = ms?.wagePaidK ? ` · 급여 +€${ms.wagePaidK}K` : '';
    const matchPerf = s.matchState
      ? ` · 어시 ${s.matchState.userAssists} · 패스 ${s.matchState.userPassesCompleted} · 턴오버 ${s.matchState.userTurnovers}${s.matchState.yellowCards > 0 ? ` · 경고 ${s.matchState.yellowCards}` : ''}${s.matchState.redCard ? ' · 퇴장' : ''}`
      : '';
    const subText = ms
      ? ms.wonTitle
        ? `${ms.leagueName ?? getLeagueDisplayName(s.career.league)} 우승 · 내 득점 ${ms.userGoals}골 · 평점 ${ms.rating.toFixed(1)} · +${ms.spEarned} SP${wageText}${matchPerf}`
        : `내 득점 ${ms.userGoals}골 · 평점 ${ms.rating.toFixed(1)} · +${ms.spEarned} SP${wageText} · ${ms.isLeague ? `현재 ${ms.rank}위` : isUclMatch ? (ms.rank > 0 ? `챔스 ${ms.rank}위/36` : ms.leagueName ?? 'UEFA 챔스') : isIntlMatch ? (ms.leagueName ?? '국가대표 대회') : '친선전 완료'}${matchPerf}`
      : failedReason
        ? `목표 달성 실패 (${s.goalsInSet}/${s.targetGoals}) · 부분 보상 +${g.xpEarned} XP`
        : s.drill.mode === 'pass'
          ? `정확 패스 ${s.goalsInSet}/${s.targetGoals} 완료 · 기록 ${formatTime(g.elapsedSec)}`
          : `마지막 골 ${g.shotSpeedKmh} km/h · 최고 기록 ${best ? formatTime(best) : '-'}`;

    el.innerHTML = `
      <div class="goal-kicker">${kicker}</div>
      <h2>${title}</h2>
      <p class="modal-sub">${subText}</p>
      <div class="career-panel">
        <div class="career-panel-head">
          <strong>선수 레벨 LV ${s.stats.level} (SP ${s.career.sp})</strong>
          <span>OVR ${calcOvr(s.stats)}</span>
        </div>
        ${statRow('드리블', s.stats.dribble)}
        ${statRow('슈팅', s.stats.shooting)}
        ${statRow('스피드', s.stats.speed)}
        ${statRow('패스/컨트롤', s.stats.control)}
      </div>
      <div class="modal-actions row">
        ${
          ms
            ? ms.isLeague && !ms.seasonEnded
              ? `<button id="btn-complete-next-league" class="btn-primary" type="button">다음 리그 경기</button>`
              : `<button id="btn-complete-grow" class="btn-primary" type="button">스탯 투자하기</button>`
            : `<button id="btn-complete-next" class="btn-primary" type="button">다음 드릴</button>
               <button id="btn-complete-retry" class="btn-secondary" type="button">다시 훈련</button>`
        }
        <button id="btn-complete-menu" class="btn-ghost" type="button">커리어 허브</button>
      </div>
    `;
    el.querySelector('#btn-complete-next')?.addEventListener('click', () => this.callbacks.onNextDrill());
    el.querySelector('#btn-complete-next-league')?.addEventListener('click', () => this.callbacks.onStartLeagueMatch());
    el.querySelector('#btn-complete-grow')?.addEventListener('click', () => {
      this.callbacks.onMenu();
      this.setHubTab('grow');
    });
    el.querySelector('#btn-complete-retry')?.addEventListener('click', () =>
      ms ? this.callbacks.onStartMatch() : this.callbacks.onStartDrill(s.drill.id)
    );
    el.querySelector('#btn-complete-menu')!.addEventListener('click', () => this.callbacks.onMenu());
  }

  private playBallonDorCeremony(
    ranking: BallonDorCandidate[],
    season: number,
    onClose?: () => void
  ): void {
    if (!ranking.length) return;
    if (this.bdorCeremonyTimer !== null) {
      window.clearTimeout(this.bdorCeremonyTimer);
      this.bdorCeremonyTimer = null;
    }
    this.root.querySelector('#bdor-ceremony-overlay')?.remove();

    const ordered = [...ranking].sort((a, b) => b.rank - a.rank); // 30 -> 1
    let idx = 0;
    let revealed = false;
    let showingFullList = false;

    const overlay = document.createElement('div');
    overlay.id = 'bdor-ceremony-overlay';
    overlay.style.cssText =
      'position:fixed; inset:0; z-index:10000; pointer-events:auto; display:flex; align-items:center; justify-content:center; padding:20px; background:radial-gradient(circle at 50% 35%, rgba(255,204,70,0.22), rgba(8,8,12,0.97) 68%); color:#f7f2e3; font-family:inherit;';
    this.root.appendChild(overlay);

    let closed = false;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      } else if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (showingFullList) {
          close();
          return;
        }
        if (this.bdorCeremonyTimer !== null) {
          window.clearTimeout(this.bdorCeremonyTimer);
          this.bdorCeremonyTimer = null;
        }
        const c = ordered[idx];
        if (!c) {
          close();
          return;
        }
        if (c.rank === 1 && !revealed) {
          revealed = true;
          renderStep();
        } else if (c.rank === 1 && revealed) {
          renderFullList();
        } else {
          idx += 1;
          renderStep();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const close = (triggerCallback = true) => {
      if (closed) return;
      closed = true;
      window.removeEventListener('keydown', onKeyDown);
      if (this.bdorCeremonyTimer !== null) {
        window.clearTimeout(this.bdorCeremonyTimer);
        this.bdorCeremonyTimer = null;
      }
      overlay.remove();
      if (triggerCallback && onClose) onClose();
    };

    const renderFigureSvg = (holdingTrophy: boolean, accent: string, mystery = false) => `
      <svg width="140" height="170" viewBox="0 0 140 170" style="filter:drop-shadow(0 0 18px ${accent});">
        <!-- Spotlight halo -->
        <ellipse cx="70" cy="156" rx="46" ry="8" fill="${accent}" opacity="0.35"/>
        <!-- Body silhouette -->
        <circle cx="70" cy="38" r="16" fill="${mystery ? '#1b1b22' : '#141418'}" stroke="${accent}" stroke-width="2.5"/>
        <path d="M46 62 Q70 52 94 62 L102 108 L86 112 L82 152 L72 152 L70 116 L68 152 L58 152 L54 112 L38 108 Z"
              fill="${mystery ? '#1b1b22' : '#141418'}" stroke="${accent}" stroke-width="2.2"/>
        ${
          holdingTrophy
            ? `
              <!-- Raised arm holding Golden Ballon d'Or -->
              <path d="M90 68 L112 42" stroke="${accent}" stroke-width="6" stroke-linecap="round"/>
              <path d="M104 44 L120 44 L117 58 L107 58 Z" fill="#6b4e16" stroke="#ffd166" stroke-width="1.5"/>
              <circle cx="112" cy="32" r="13" fill="#ffd166" stroke="#fff3c4" stroke-width="2"/>
              <circle cx="108" cy="28" r="4" fill="#fff8dc" opacity="0.8"/>
            `
            : mystery
              ? `<text x="70" y="96" text-anchor="middle" fill="${accent}" font-size="34" font-weight="900">?</text>`
              : ''
        }
      </svg>
    `;

    const renderFullList = () => {
      showingFullList = true;
      if (this.bdorCeremonyTimer !== null) {
        window.clearTimeout(this.bdorCeremonyTimer);
        this.bdorCeremonyTimer = null;
      }
      const rows = ranking
        .map(
          (r) => `
          <div style="display:flex; justify-content:space-between; gap:12px; padding:5px 8px; border-bottom:1px solid rgba(255,255,255,0.08); font-size:13px;${r.rank === 1 ? ' background:rgba(255,209,102,0.16); color:#ffd166; font-weight:800;' : r.isUser ? ' color:#ffd166; font-weight:700;' : ''}">
            <span><strong>${r.rank}.</strong> ${this.escapeHtml(r.name)} <small style="opacity:.7;">(${this.escapeHtml(r.clubName)})</small></span>
            <span>${r.score.toFixed(1)}점 · ${r.goals}G ${r.assists}A</span>
          </div>`
        )
        .join('');
      overlay.innerHTML = `
        <div style="width:min(540px,100%); background:#101016; border:1px solid rgba(255,209,102,0.45); border-radius:16px; padding:20px; box-shadow:0 20px 60px rgba(0,0,0,0.65);">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <strong style="font-size:18px; color:#ffd166;">S${season} 발롱도르 최종 순위 (1–${ranking.length}위)</strong>
            <button type="button" id="bdor-close" class="btn-ghost btn-sm">닫기</button>
          </div>
          <div style="max-height:60vh; overflow-y:auto;">${rows}</div>
        </div>
      `;
      overlay.querySelector('#bdor-close')?.addEventListener('click', () => close());
    };

    const renderStep = () => {
      if (closed) return;
      const c = ordered[idx];
      if (!c) {
        renderFullList();
        return;
      }
      const isWinner = c.rank === 1;
      const accent = isWinner ? '#ffd166' : c.rank <= 3 ? '#f3c669' : c.rank <= 10 ? '#d8dee9' : '#9aa4b2';

      if (isWinner && !revealed) {
        overlay.innerHTML = `
          <div style="text-align:center; max-width:460px; width:100%; background:#0e0e14; border:1px solid rgba(255,209,102,0.55); border-radius:20px; padding:28px 22px; box-shadow:0 0 50px rgba(255,209,102,0.22);">
            <div style="letter-spacing:0.22em; font-size:12px; color:#ffd166; font-weight:800; margin-bottom:8px;">BALLON D'OR · S${season}</div>
            <div style="font-size:15px; opacity:.85; margin-bottom:10px;">올해의 발롱도르 수상자는…</div>
            <div style="margin:6px auto 12px;">${renderFigureSvg(false, '#ffd166', true)}</div>
            <div style="font-size:44px; font-weight:900; color:#ffd166; letter-spacing:0.12em;">???</div>
            <div style="margin-top:20px; display:flex; justify-content:center; gap:8px; flex-wrap:wrap;">
              <button type="button" id="bdor-reveal-now" class="btn-match btn-sm">수상자 공개</button>
              <button type="button" id="bdor-skip" class="btn-ghost btn-sm">전체 순위</button>
              <button type="button" id="bdor-close" class="btn-ghost btn-sm">닫기</button>
            </div>
          </div>
        `;
        overlay.querySelector('#bdor-reveal-now')?.addEventListener('click', () => {
          if (this.bdorCeremonyTimer !== null) {
            window.clearTimeout(this.bdorCeremonyTimer);
            this.bdorCeremonyTimer = null;
          }
          revealed = true;
          renderStep();
        });
        overlay.querySelector('#bdor-skip')?.addEventListener('click', renderFullList);
        overlay.querySelector('#bdor-close')?.addEventListener('click', () => close());
        this.bdorCeremonyTimer = window.setTimeout(() => {
          revealed = true;
          renderStep();
        }, 1600);
        return;
      }

      if (isWinner && revealed) {
        overlay.innerHTML = `
          <div style="text-align:center; max-width:480px; width:100%; background:radial-gradient(circle at 50% 20%, rgba(255,209,102,0.2), #0e0e14 65%); border:2px solid #ffd166; border-radius:20px; padding:28px 22px; box-shadow:0 0 70px rgba(255,209,102,0.35);">
            <div style="letter-spacing:0.22em; font-size:12px; color:#ffd166; font-weight:800; margin-bottom:4px;">🏆 BALLON D'OR WINNER · S${season}</div>
            <div style="margin:8px auto 8px;">${renderFigureSvg(true, '#ffd166', false)}</div>
            <div style="font-size:32px; font-weight:900; color:#ffd166; line-height:1.15;">${this.escapeHtml(c.name)}</div>
            <div style="font-size:14px; opacity:.9; margin-top:6px;">${this.escapeHtml(c.clubName)} · ${this.escapeHtml(c.league)}</div>
            <div style="font-size:13px; color:#ffe7a3; margin-top:8px; font-weight:700;">총점 ${c.score.toFixed(1)}점 · ${c.goals}골 ${c.assists}도움${c.wonUcl ? ' · 챔스 우승' : ''}${c.wonLeague ? ' · 리그 우승' : ''}</div>
            <div style="margin-top:20px; display:flex; justify-content:center; gap:8px; flex-wrap:wrap;">
              <button type="button" id="bdor-3d" class="btn-match btn-sm">3D 시상식</button>
              <button type="button" id="bdor-skip" class="btn-secondary btn-sm">30위 전체 보기</button>
              <button type="button" id="bdor-close" class="btn-ghost btn-sm">닫기</button>
            </div>
          </div>
        `;
        overlay.querySelector('#bdor-3d')?.addEventListener('click', () => {
          const subtitle = `${c.clubName} · 총점 ${c.score.toFixed(1)}점 · ${c.goals}골 ${c.assists}도움${c.wonUcl ? ' · 챔스 우승' : ''}${c.wonLeague ? ' · 리그 우승' : ''}`;
          close(false);
          this.callbacks.onPlayBallonDor3D(c.name, c.clubId, season, subtitle);
        });
        overlay.querySelector('#bdor-skip')?.addEventListener('click', renderFullList);
        overlay.querySelector('#bdor-close')?.addEventListener('click', () => close());
        return;
      }

      overlay.innerHTML = `
        <div style="text-align:center; max-width:440px; width:100%; background:#101016; border:1px solid rgba(255,255,255,0.18); border-radius:20px; padding:24px 20px;">
          <div style="letter-spacing:0.2em; font-size:11px; color:${accent}; font-weight:800; margin-bottom:6px;">BALLON D'OR · S${season}</div>
          <div style="font-size:38px; font-weight:900; color:${accent}; line-height:1;">#${c.rank}</div>
          <div style="margin:6px auto;">${renderFigureSvg(false, accent, false)}</div>
          <div style="font-size:24px; font-weight:800;${c.isUser ? ' color:#ffd166;' : ''}">${this.escapeHtml(c.name)}</div>
          <div style="font-size:13px; opacity:.78; margin-top:4px;">${this.escapeHtml(c.clubName)}</div>
          <div style="font-size:12px; opacity:.88; margin-top:6px;">${c.score.toFixed(1)}점 · ${c.goals}골 ${c.assists}도움</div>
          <div style="margin-top:18px; display:flex; justify-content:center; gap:8px;">
            <button type="button" id="bdor-next" class="btn-match btn-sm">다음</button>
            <button type="button" id="bdor-skip" class="btn-ghost btn-sm">전체 순위</button>
            <button type="button" id="bdor-close" class="btn-ghost btn-sm">닫기</button>
          </div>
        </div>
      `;
      overlay.querySelector('#bdor-next')?.addEventListener('click', () => {
        if (this.bdorCeremonyTimer !== null) window.clearTimeout(this.bdorCeremonyTimer);
        idx += 1;
        renderStep();
      });
      overlay.querySelector('#bdor-skip')?.addEventListener('click', renderFullList);
      overlay.querySelector('#bdor-close')?.addEventListener('click', () => close());

      const delay = c.rank <= 5 ? 1100 : c.rank <= 10 ? 750 : 420;
      this.bdorCeremonyTimer = window.setTimeout(() => {
        idx += 1;
        renderStep();
      }, delay);
    };

    renderStep();
  }

  private playNxgnCeremony(ranking: NxgnEntry[], season: number, eligible?: boolean): void {
    if (!ranking.length) return;
    this.root.querySelector('#nxgn-ceremony-overlay')?.remove();

    const userEntry = ranking.find((r) => r.isUser);
    const target = userEntry ?? ranking[0];
    const overlay = document.createElement('div');
    overlay.id = 'nxgn-ceremony-overlay';
    overlay.style.cssText =
      'position:fixed; inset:0; z-index:10000; pointer-events:auto; display:flex; align-items:center; justify-content:center; padding:20px; background:radial-gradient(circle at 50% 30%, rgba(52,211,153,0.22), rgba(8,10,14,0.97) 68%); color:#e9fbf4; font-family:inherit;';
    this.root.appendChild(overlay);

    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      window.removeEventListener('keydown', onKeyDown);
      overlay.remove();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const rows = ranking
      .map(
        (r) => `
          <div style="display:flex; justify-content:space-between; gap:12px; padding:5px 8px; border-bottom:1px solid rgba(255,255,255,0.08); font-size:13px;${r.rank === 1 ? ' background:rgba(52,211,153,0.16); color:#7ef9c9; font-weight:800;' : r.isUser ? ' background:rgba(255,209,102,0.12); color:#ffd166; font-weight:700;' : ''}">
            <span><strong>${r.rank}.</strong> ${this.escapeHtml(r.name)} <small style="opacity:.7;">(${this.escapeHtml(r.clubName)}, ${r.age}세)</small></span>
            <span>OVR ${r.ovr}</span>
          </div>`
      )
      .join('');

    const statusLine =
      eligible === false
        ? `<div style="font-size:12px; opacity:.75; margin-bottom:10px;">만 21세 이상 — NXGN 졸업</div>`
        : userEntry
          ? `<div style="font-size:13px; color:#ffd166; font-weight:700; margin-bottom:10px;">내 시즌 최종 순위: #${userEntry.rank} (OVR ${userEntry.ovr})</div>`
          : '';

    overlay.innerHTML = `
      <div style="width:min(540px,100%); background:#0e1214; border:1px solid rgba(52,211,153,0.45); border-radius:16px; padding:20px; box-shadow:0 20px 60px rgba(0,0,0,0.65);">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px; flex-wrap:wrap;">
          <div>
            <div style="letter-spacing:0.18em; font-size:11px; color:#34d399; font-weight:800;">NXGN 50 · S${season}</div>
            <strong style="font-size:18px; color:#7ef9c9;">시즌 종료 유망주 최종 순위 (1–${ranking.length}위)</strong>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <button type="button" id="nxgn-3d" class="btn-match btn-sm">3D 컷신</button>
            <button type="button" id="nxgn-close" class="btn-ghost btn-sm">닫기</button>
          </div>
        </div>
        ${statusLine}
        <div style="max-height:58vh; overflow-y:auto;">${rows}</div>
      </div>
    `;
    overlay.querySelector('#nxgn-3d')?.addEventListener('click', () => {
      close();
      this.callbacks.onPlayNxgn3D(
        target.name,
        target.clubId,
        season,
        target.rank,
        target.age,
        target.ovr
      );
    });
    overlay.querySelector('#nxgn-close')?.addEventListener('click', close);
  }
}
