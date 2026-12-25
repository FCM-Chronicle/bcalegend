import { BALL, GOAL, MATCH_PITCH, PITCH } from '../core/constants';
import {
  BOOT_COLOR_OPTIONS,
  PLAYSTYLE_OPTIONS,
  POSITION_OPTIONS,
  type PlayerProfile,
  type PlayStyle,
  type PreferredFoot,
  type PreferredPosition,
} from '../core/profile';
import type { DrillConfig, DrillId, HudSnapshot, SkillMoveId } from '../core/types';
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
  formatMoneyK,
  getCoachCampCostK,
  getNextUserFixture,
  getSortedScorers,
  getSortedStandings,
  getStatUpgradeCost,
  getTransferOffers,
  getTransferWindowStatus,
  getUserRank,
  getUserTeamFixtures,
  MAX_COACH_CAMPS_PER_SEASON,
} from '../core/career';

interface HudCallbacks {
  onStartDrill: (id: DrillId) => void;
  onStartMatch: () => void;
  onStartLeagueMatch: () => void;
  onQuickSim: () => void;
  onDismissSeasonSummary: () => void;
  onAllocateStat: (stat: 'dribble' | 'shooting' | 'speed' | 'control') => void;
  onBuyCoachCamp: () => void;
  onAcceptTransfer: (clubId: string) => void;
  onNextSeason: () => void;
  onResetCareer: () => void;
  onCallPass: () => void;
  onLoftPass: () => void;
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
  private drillListEl!: HTMLElement;
  private menuStatsEl!: HTMLElement;

  // Live in-game HUD elements
  private hudDrillName!: HTMLElement;
  private hudTimer!: HTMLElement;
  private hudCones!: HTMLElement;
  private hudGoals!: HTMLElement;
  private hudOvr!: HTMLElement;
  private hudPoss!: HTMLElement;
  private damageVignette!: HTMLElement;
  private radarCanvas!: HTMLCanvasElement;
  private radarCtx!: CanvasRenderingContext2D;
  private chargeWrap!: HTMLElement;
  private chargeFill!: HTMLElement;
  private chargeLabel!: HTMLElement;
  private staminaWrap!: HTMLElement;
  private staminaFill!: HTMLElement;
  private ballArrow!: HTMLElement;
  private crosshair!: HTMLElement;
  private toastEl!: HTMLElement;
  private muteBtn!: HTMLButtonElement;
  private touchLayer!: HTMLElement;
  private touchToggleBtn!: HTMLButtonElement;
  private profileOverlay!: HTMLElement;
  private squadOverlay!: HTMLElement;
  private seasonOverlay!: HTMLElement;
  private msbHomeLabel!: HTMLElement;
  private selOppLeague!: HTMLSelectElement;
  private selOppClub!: HTMLSelectElement;
  private showTouchControls: boolean;

  private selectedDrillId: DrillId = DRILLS[0].id;
  private lastPhase: HudSnapshot['phase'] | null = null;
  private joystickPointerId: number | null = null;
  private joystickOrigin = { x: 0, y: 0 };
  private shootPointerId: number | null = null;
  private shootOriginX = 0;
  private latestProfile: PlayerProfile | null = null;
  private draftProfile: PlayerProfile | null = null;
  private initialProfileShown = false;
  private selectedOppLeague = 'K League 1';
  private activeHubTab: 'home' | 'grow' | 'table' | 'train' | 'transfer' = 'home';
  private seasonSubTab: 'standings' | 'fixtures' | 'scorers' | 'history' = 'standings';
  private latestSnapshot: HudSnapshot | null = null;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.showTouchControls =
      window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

    this.renderShell();
    this.bindEvents();
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <!-- IN-GAME HUD -->
      <div id="play-hud" class="play-hud hidden">
        <div id="damage-vignette" class="damage-vignette"></div>
        <div class="hud-top-left">
          <div class="scoreboard">
            <div class="sb-cell sb-title">
              <span class="sb-kicker">TRAINING</span>
              <strong id="hud-drill-name">기초 슬라럼</strong>
            </div>
            <div class="sb-cell">
              <span class="sb-kicker">TIME</span>
              <span id="hud-timer" class="sb-num">0:00.0</span>
            </div>
            <div class="sb-cell" id="hud-cones-cell">
              <span class="sb-kicker">CONES</span>
              <span id="hud-cones" class="sb-num">0/5</span>
            </div>
            <div class="sb-cell">
              <span class="sb-kicker">GOALS</span>
              <span id="hud-goals" class="sb-num">0/3</span>
            </div>
          </div>
          <div class="hud-pill-row">
            <div class="mini-stat-pill" id="hud-ovr">LV 1 · OVR 64</div>
            <div class="mini-stat-pill poss-pill hidden" id="hud-poss">● 경합</div>
          </div>
        </div>

        <div class="hud-top-right">
          <canvas id="radar-canvas" width="136" height="164" class="radar-canvas"></canvas>
          <div class="hud-icon-row">
            <button id="btn-call-pass" class="icon-btn hidden" title="패스 요청 (F)">패스 F</button>
            <button id="btn-recall" class="icon-btn" title="공 가져오기 (R)">공</button>
            <button id="btn-touch-toggle" class="icon-btn" title="터치 패드 표시/숨김">패드</button>
            <button id="btn-mute" class="icon-btn" title="소리 켜기/끄기">음소거</button>
            <button id="btn-pause" class="icon-btn" title="일시정지 (Esc/P)">II</button>
          </div>
        </div>

        <div id="crosshair" class="crosshair"></div>

        <div id="charge-wrap" class="charge-wrap hidden">
          <div class="charge-track">
            <div class="charge-sweetspot"></div>
            <div id="charge-fill" class="charge-fill"></div>
          </div>
          <span id="charge-label" class="charge-label">POWER</span>
        </div>

        <div id="ball-arrow" class="ball-arrow hidden">
          <span class="ball-arrow-chevron">▲</span>
          <span class="ball-arrow-text">공</span>
        </div>

        <div id="toast" class="toast hidden"></div>

        <div id="stamina-wrap" class="stamina-wrap">
          <div class="stamina-track"><div id="stamina-fill" class="stamina-fill"></div></div>
        </div>

        <div id="skill-bar" class="skill-bar">
          ${SKILL_MOVES.map(
            (sk) =>
              `<button class="skill-chip" data-skill-id="${sk.id}" type="button" title="${sk.name} (Shift+${sk.keyLabel} 또는 ${sk.keyLabel})"><kbd>${sk.keyLabel}</kbd><span>${sk.shortName}</span></button>`
          ).join('')}
        </div>

        <div class="hint-strip" id="hint-strip">
          WASD 이동 · 화살표/드래그 시점 · Space 바닥패스/슛 · C/X 공중패스 · Q/E·A/D 감아차기 · F 패스 요청 · , . / ; ' K L 개인기 · R 공
        </div>

        <!-- TOUCH CONTROLS -->
        <div id="touch-layer" class="touch-layer ${this.showTouchControls ? '' : 'hidden'}">
          <div id="touch-stick-base" class="touch-stick-base">
            <div id="touch-stick-knob" class="touch-stick-knob"></div>
          </div>
          <div class="touch-actions">
            <button id="touch-sprint" class="touch-btn touch-btn-sm" type="button">달리기</button>
            <button id="touch-recall" class="touch-btn touch-btn-sm" type="button">공 R</button>
            <button id="touch-call-pass" class="touch-btn touch-btn-sm touch-btn-pass hidden" type="button">패스 F</button>
            <button id="touch-loft-pass" class="touch-btn touch-btn-sm" type="button">공중 C</button>
            <button id="touch-shoot" class="touch-btn touch-btn-shoot" type="button">
              <span id="touch-shoot-main">바닥/슛</span>
              <small id="touch-shoot-sub">◀ Q · E ▶</small>
            </button>
          </div>
        </div>
      </div>

      <!-- CAREER HUB OVERLAY -->
      <div id="menu-overlay" class="overlay menu-overlay">
        <div class="menu-card hub-card">
          <div class="menu-header">
            <div class="brand-lockup">
              <span class="brand-tag">K LEAGUE 1 · PLAYER CAREER MODE</span>
              <h1 class="brand-title">STRIKER <span>1ST</span></h1>
            </div>
            <div class="menu-header-right">
              <div id="menu-stats" class="career-badge"></div>
              <div class="menu-header-btns">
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
            <p class="menu-lead">훈련 드릴을 클리어해 경험치(XP)와 스탯 포인트(SP)를 획득하세요!</p>
            <div id="drill-list" class="drill-list"></div>
            <div class="hub-train-cta">
              <button id="btn-start" class="btn-primary" type="button">선택한 훈련 시작</button>
            </div>
          </section>

          <!-- TAB 5: TRANSFERS -->
          <section class="hub-panel hidden" data-panel="transfer">
            <div id="hub-transfer-body"></div>
          </section>

          <div class="menu-footer compact">
            <div class="controls-legend">
              <span><kbd>WASD</kbd> 이동</span>
              <span><kbd>Space</kbd> 패스/슛</span>
              <span><kbd>Q/E</kbd> 감아차기</span>
              <span><kbd>F</kbd> 패스 요청</span>
              <span><kbd>, . / ; ' K L</kbd> 개인기</span>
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

      <!-- PAUSE OVERLAY -->
      <div id="pause-overlay" class="overlay modal-overlay hidden">
        <div class="modal-card">
          <h2>일시정지</h2>
          <p class="modal-sub">화면 더블클릭으로 마우스 고정(FPS 시점) 전환 가능</p>
          <div class="modal-actions">
            <button id="btn-resume" class="btn-primary" type="button">계속 훈련하기</button>
            <button id="btn-pause-retry" class="btn-secondary" type="button">다시 시도</button>
            <button id="btn-pause-menu" class="btn-ghost" type="button">드릴 선택으로</button>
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
    `;

    this.menuOverlay = this.root.querySelector('#menu-overlay')!;
    this.playHud = this.root.querySelector('#play-hud')!;
    this.pauseOverlay = this.root.querySelector('#pause-overlay')!;
    this.goalOverlay = this.root.querySelector('#goal-overlay')!;
    this.completeOverlay = this.root.querySelector('#complete-overlay')!;
    this.drillListEl = this.root.querySelector('#drill-list')!;
    this.menuStatsEl = this.root.querySelector('#menu-stats')!;

    this.hudDrillName = this.root.querySelector('#hud-drill-name')!;
    this.hudTimer = this.root.querySelector('#hud-timer')!;
    this.hudCones = this.root.querySelector('#hud-cones')!;
    this.hudGoals = this.root.querySelector('#hud-goals')!;
    this.hudOvr = this.root.querySelector('#hud-ovr')!;
    this.hudPoss = this.root.querySelector('#hud-poss')!;
    this.damageVignette = this.root.querySelector('#damage-vignette')!;
    this.radarCanvas = this.root.querySelector('#radar-canvas')!;
    this.radarCtx = this.radarCanvas.getContext('2d')!;
    this.chargeWrap = this.root.querySelector('#charge-wrap')!;
    this.chargeFill = this.root.querySelector('#charge-fill')!;
    this.chargeLabel = this.root.querySelector('#charge-label')!;
    this.staminaWrap = this.root.querySelector('#stamina-wrap')!;
    this.staminaFill = this.root.querySelector('#stamina-fill')!;
    this.ballArrow = this.root.querySelector('#ball-arrow')!;
    this.crosshair = this.root.querySelector('#crosshair')!;
    this.toastEl = this.root.querySelector('#toast')!;
    this.muteBtn = this.root.querySelector('#btn-mute')!;
    this.touchLayer = this.root.querySelector('#touch-layer')!;
    this.touchToggleBtn = this.root.querySelector('#btn-touch-toggle')!;
    this.profileOverlay = this.root.querySelector('#profile-overlay')!;
    this.squadOverlay = this.root.querySelector('#squad-overlay')!;
    this.seasonOverlay = this.root.querySelector('#season-overlay')!;
    this.msbHomeLabel = this.root.querySelector('#msb-home-label')!;
    this.selOppLeague = this.root.querySelector('#sel-opp-league')!;
    this.selOppClub = this.root.querySelector('#sel-opp-club')!;

    this.selOppLeague.innerHTML = ALL_LEAGUES.map(
      (lg) => `<option value="${lg}">${lg === 'K League 1' ? 'K리그 1' : lg}</option>`
    ).join('');
    this.selOppLeague.value = this.selectedOppLeague;

    this.root.querySelectorAll<HTMLButtonElement>('.skill-chip').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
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
    this.root.querySelector('#btn-call-pass')!.addEventListener('click', () => {
      this.callbacks.onCallPass();
    });
    this.root.querySelector('#btn-edit-profile')!.addEventListener('click', () => {
      this.openProfileModal();
    });
    this.root.querySelector('#btn-squad-view')!.addEventListener('click', () => {
      this.openSquadModal();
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
    this.root.querySelector('#btn-pause-menu')!.addEventListener('click', () => this.callbacks.onMenu());
    this.root.querySelector('#btn-pause')!.addEventListener('click', () => this.callbacks.onPause());
    this.root.querySelector('#btn-recall')!.addEventListener('click', () => this.callbacks.onRecallBall());

    this.muteBtn.addEventListener('click', () => {
      const muted = this.callbacks.onToggleMute();
      this.muteBtn.textContent = muted ? '음소거됨' : '음소거';
      this.muteBtn.classList.toggle('active', muted);
    });

    this.touchToggleBtn.addEventListener('click', () => {
      this.showTouchControls = !this.showTouchControls;
      this.touchLayer.classList.toggle('hidden', !this.showTouchControls);
      this.touchToggleBtn.classList.toggle('active', this.showTouchControls);
    });
    this.touchToggleBtn.classList.toggle('active', this.showTouchControls);

    // Virtual joystick touch/pointer handling
    const stickBase = this.root.querySelector('#touch-stick-base') as HTMLElement;
    const stickKnob = this.root.querySelector('#touch-stick-knob') as HTMLElement;
    const maxRadius = 54;

    const resetStick = () => {
      this.joystickPointerId = null;
      stickKnob.style.transform = 'translate(0px, 0px)';
      this.callbacks.onVirtualMove(0, 0);
    };

    stickBase.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      stickBase.setPointerCapture(e.pointerId);
      this.joystickPointerId = e.pointerId;
      const rect = stickBase.getBoundingClientRect();
      this.joystickOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    });

    stickBase.addEventListener('pointermove', (e) => {
      if (this.joystickPointerId !== e.pointerId) return;
      e.stopPropagation();
      const dx = e.clientX - this.joystickOrigin.x;
      const dy = e.clientY - this.joystickOrigin.y;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(maxRadius, dist);
      const nx = dist > 0 ? dx / dist : 0;
      const ny = dist > 0 ? dy / dist : 0;
      stickKnob.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
      this.callbacks.onVirtualMove((nx * clamped) / maxRadius, -(ny * clamped) / maxRadius);
    });

    stickBase.addEventListener('pointerup', resetStick);
    stickBase.addEventListener('pointercancel', resetStick);

    // Swipe-to-Curve Shoot button! Slide LEFT => Q (왼감차), Slide RIGHT => E (오른감차)
    const shootBtn = this.root.querySelector('#touch-shoot') as HTMLButtonElement;
    const shootMain = this.root.querySelector('#touch-shoot-main') as HTMLElement;
    const shootSub = this.root.querySelector('#touch-shoot-sub') as HTMLElement;

    const resetShootVisual = () => {
      shootBtn.classList.remove('pressed', 'curve-left', 'curve-right');
      shootBtn.style.transform = '';
      shootMain.textContent = '바닥/슛';
      shootSub.textContent = '◀ Q · E ▶';
    };

    shootBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      try {
        shootBtn.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.shootPointerId = e.pointerId;
      this.shootOriginX = e.clientX;
      shootBtn.classList.add('pressed');
      this.callbacks.onVirtualCurve(0);
      this.callbacks.onVirtualShoot(true);
    });

    shootBtn.addEventListener('pointermove', (e) => {
      if (this.shootPointerId !== e.pointerId) return;
      e.stopPropagation();
      const dx = e.clientX - this.shootOriginX;
      const clampedX = Math.max(-28, Math.min(28, dx * 0.6));
      shootBtn.style.transform = `translateX(${clampedX}px) scale(0.95)`;

      if (dx < -10) {
        this.callbacks.onVirtualCurve(-1);
        shootBtn.classList.add('curve-left');
        shootBtn.classList.remove('curve-right');
        shootMain.textContent = '◀ 왼감차';
        shootSub.textContent = 'Q 슈팅';
      } else if (dx > 10) {
        this.callbacks.onVirtualCurve(1);
        shootBtn.classList.add('curve-right');
        shootBtn.classList.remove('curve-left');
        shootMain.textContent = '오른감차 ▶';
        shootSub.textContent = 'E 슈팅';
      } else {
        this.callbacks.onVirtualCurve(0);
        shootBtn.classList.remove('curve-left', 'curve-right');
        shootMain.textContent = '바닥/슛';
        shootSub.textContent = '◀ Q · E ▶';
      }
    });

    const endShoot = (e: PointerEvent) => {
      if (this.shootPointerId !== e.pointerId && this.shootPointerId !== null) return;
      e.stopPropagation();
      this.shootPointerId = null;
      resetShootVisual();
      this.callbacks.onVirtualShoot(false);
    };
    shootBtn.addEventListener('pointerup', endShoot);
    shootBtn.addEventListener('pointercancel', endShoot);

    const sprintBtn = this.root.querySelector('#touch-sprint') as HTMLButtonElement;
    sprintBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      sprintBtn.classList.add('pressed');
      this.callbacks.onVirtualSprint(true);
    });
    const endSprint = () => {
      sprintBtn.classList.remove('pressed');
      this.callbacks.onVirtualSprint(false);
    };
    sprintBtn.addEventListener('pointerup', endSprint);
    sprintBtn.addEventListener('pointercancel', endSprint);

    this.root.querySelector('#touch-recall')!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onRecallBall();
    });
    this.root.querySelector('#touch-call-pass')!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onCallPass();
    });
    this.root.querySelector('#touch-loft-pass')!.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onLoftPass();
    });

    // Quick keyboard Enter/Space to advance goal banner
    window.addEventListener('keydown', (e) => {
      if (this.lastPhase === 'goal' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        this.callbacks.onRetry();
      }
    });
  }

  private syncOpponentDropdowns(profile: PlayerProfile): void {
    const home = getClubById(profile.clubId);
    const opp = getClubById(profile.opponentClubId);
    this.msbHomeLabel.innerHTML = `<span class="kit-dot" style="background:${home.kit.jersey}"></span><strong>${home.displayName}</strong> <small>OVR ${home.ovr}</small>`;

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
            <span class="sq-name">${isMe ? `${p.name} (나 · #${p.number})` : (sl.playerName ?? '-')}</span>
            <strong class="sq-ovr">${isMe ? 'MY' : (sl.ovr ?? '')}</strong>
          </div>`;
        })
        .join('');

    const el = this.squadOverlay.querySelector('#squad-body')!;
    el.innerHTML = `
      <div class="goal-kicker">REAL SQUAD · FC27 DATA</div>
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
      <div class="modal-actions row" style="margin-top:16px;">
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
      <div class="goal-kicker">K LEAGUE 1 CAREER</div>
      <h2>내 선수 만들기</h2>
      <p class="modal-sub">K리그 1 구단 중 입단할 팀을 고르고 나만의 선수로 커리어를 시작하세요!</p>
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
            <input id="pf-name" type="text" maxlength="12" value="${p.name}" placeholder="STRIKER" />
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
      <div class="goal-kicker">SEASON ${sum.season} COMPLETE · ${sum.leagueName}</div>
      <div class="season-grade-ring grade-${sum.grade}">${sum.grade}</div>
      <h2>${sum.wonTitle ? `🏆 ${sum.leagueName} 우승!` : `시즌 ${sum.season} 결산`}</h2>
      <p class="modal-sub">${sum.clubName} · 최종 ${sum.rank}위 (${sum.w}승 ${sum.d}무 ${sum.l}패 · 승점 ${sum.pts}) · 직접 출전 ${sum.liveMatches}경기</p>
      <div class="goal-stats">
        <div><span>시즌 득점</span><strong>${sum.userGoals}<small>골</small></strong></div>
        <div><span>평균 평점</span><strong>${sum.avgRating.toFixed(1)}</strong></div>
        <div><span>시즌 보상</span><strong>+${sum.spBonus}<small> SP</small></strong></div>
        <div><span>상금 / 가치</span><strong>+${formatMoneyK(sum.prizeK)}</strong></div>
      </div>
      ${
        sum.awards.length
          ? `<div class="goal-tags">${sum.awards.map((a) => `<span class="goal-chip chip-gold">${a}</span>`).join('')}</div>`
          : ''
      }
      <div class="modal-actions row">
        <button id="btn-season-next" class="btn-primary" type="button">시즌 ${sum.season + 1} 개막</button>
        <button id="btn-season-transfer" class="btn-secondary" type="button">오프시즌 이적시장</button>
      </div>
    `;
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
    const key = `${this.activeHubTab}|${this.seasonSubTab}|${s.profile.clubId}|${s.profile.opponentClubId}|${c.league}|${c.season}|${c.round}|${c.sp}|${c.cashK}|${c.wageK}|${c.coachCampsUsed}|${c.rejectedClubIds.join(',')}|${c.matchesPlayed}|${c.seasonGoals}|${c.careerGoals}|${ovr}|${s.stats.dribble}|${s.stats.shooting}|${s.stats.speed}|${s.stats.control}|${s.stats.xp}|${c.pendingSeasonSummary ? 1 : 0}`;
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
      if (nextFix) {
        const opp = getClubById(nextFix.oppClubId);
        heroHtml = `
          <div class="hub-hero-match">
            <div class="hub-hero-meta">
              <span class="hub-badge-gold">${leagueName} · S${c.season} ${nextFix.round}/${c.totalRounds}R (${nextFix.isHome ? '홈' : '원정'})</span>
              <span class="hub-badge-form">컨디션: ${c.form}</span>
            </div>
            <div class="season-progress">
              <div class="season-progress-bar"><div class="season-progress-fill" style="width:${progressPct}%"></div></div>
              <span>${completedRounds}/${c.totalRounds}R 완료 (${progressPct}%) · 주급 €${c.wageK}K · 보유 ${formatMoneyK(c.cashK)}</span>
            </div>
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
              <button id="btn-hub-league-go" class="btn-primary hub-hero-cta" type="button">${leagueName} 경기 출전</button>
              <button id="btn-hub-quick-sim" class="btn-secondary btn-sm" type="button" title="빠른 시뮬은 XP/시즌 우승 SP 보상이 적습니다">⚡ 빠른 시뮬</button>
            </div>
          </div>
        `;
      } else {
        heroHtml = `
          <div class="hub-hero-match season-done">
            <div class="hub-hero-meta">
              <span class="hub-badge-gold">${leagueName} 시즌 ${c.season} 종료!</span>
              <span class="hub-badge-form">최종 순위 ${rank}위</span>
            </div>
            <div class="season-progress">
              <div class="season-progress-bar"><div class="season-progress-fill" style="width:100%"></div></div>
              <span>${c.totalRounds}/${c.totalRounds}R 완주! · 보유 ${formatMoneyK(c.cashK)}</span>
            </div>
            <h3 class="season-done-title">${rank === 1 ? `🏆 ${leagueName} 우승 달성!` : `시즌 ${c.season} 최종 ${rank}위 마감!`}</h3>
            <p class="modal-sub" style="margin-bottom:14px;">득점 ${c.seasonGoals}골 · 평균 평점 ${avgRating} · 시장가치 €${c.marketValueM}M</p>
            <button id="btn-hub-next-season" class="btn-primary hub-hero-cta" type="button">시즌 ${c.season + 1} 개막하기</button>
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
        : `<div class="empty-note">아직 경기 기록이 없습니다. 첫 리그 경기에 출전해 보세요!</div>`;

      homeBody.innerHTML = `
        ${heroHtml}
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

      homeBody.querySelector('#btn-hub-league-go')?.addEventListener('click', () => {
        this.callbacks.onStartLeagueMatch();
      });
      homeBody.querySelector('#btn-hub-quick-sim')?.addEventListener('click', () => {
        this.callbacks.onQuickSim();
      });
      homeBody.querySelector('#btn-hub-next-season')?.addEventListener('click', () => {
        this.callbacks.onNextSeason();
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

      growBody.innerHTML = `
        <div class="sp-banner">
          <div>
            <strong>사용 가능 스탯 포인트 (LV ${s.stats.level} · ${s.stats.xp}/${s.stats.xpToNext} XP)</strong>
            <small>레벨업 +2 SP · 실전 리그 승 +1 SP · 해트트릭 +1 SP · 시즌 우승(실전5경기+) +3 SP (시뮬 +1 SP)</small>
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
                  <strong class="grow-val" style="color:${st.color}">${st.val}</strong>
                </div>
                <div class="stat-track lg"><div class="stat-fill" style="width:${st.val}%;background:${st.color}"></div></div>
                <div class="grow-effect">${st.effect}</div>
                <button type="button" class="btn-grow" data-stat="${st.key}" ${disabled ? 'disabled' : ''}>
                  ${st.val >= 99 ? 'MAX 도달' : `+1 강화 (${cost} SP)`}
                </button>
              </div>`;
            })
            .join('')}
        </div>
        <div class="coach-camp-bar">
          <div>
            <strong>🏋️ 개인 전담 코치 캠프 (+90 XP · 시즌 잔여 ${campLeft}/${MAX_COACH_CAMPS_PER_SEASON}회)</strong>
            <small>보유 자금 ${formatMoneyK(c.cashK)} (주급 €${c.wageK}K · 이적 계약금 / 시즌 상금으로 획득)</small>
          </div>
          <button type="button" id="btn-coach-camp" class="btn-secondary btn-sm" ${campLeft <= 0 || c.cashK < campCostK ? 'disabled' : ''}>
            ${campLeft <= 0 ? '시즌 마감' : `캠프 진행 (€${campCostK}K)`}
          </button>
        </div>
        <div class="grow-footer">
          <span>통산 트로피: ${c.trophies.length > 0 ? c.trophies.join(' · ') : '아직 없음'}</span>
          <button type="button" id="btn-reset-career" class="btn-ghost btn-sm">새 커리어 시작</button>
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
          <button type="button" class="sub-tab ${this.seasonSubTab === 'history' ? 'active' : ''}" data-sub="history">역대 시즌 (${c.history.length})</button>
        </div>
      `;

      let bodyHtml = '';
      if (this.seasonSubTab === 'standings') {
        const rows = getSortedStandings(c);
        bodyHtml = `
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
                    return `<tr class="${isMe ? 'me' : ''}">
                      <td><strong>${idx + 1}</strong></td>
                      <td class="left"><span class="kit-dot sm" style="background:${club.kit.jersey}"></span> ${club.displayName}</td>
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
      } else if (this.seasonSubTab === 'scorers') {
        const scorers = getSortedScorers(c).slice(0, 10);
        bodyHtml = `
          <div class="table-wrap">
            <table class="league-table">
              <thead>
                <tr>
                  <th>순위</th>
                  <th class="left">선수</th>
                  <th class="left">소속 구단</th>
                  <th>득점</th>
                </tr>
              </thead>
              <tbody>
                ${scorers
                  .map((sc, idx) => {
                    const club = getClubById(sc.clubId);
                    return `<tr class="${sc.isUser ? 'me' : ''}">
                      <td><strong>${idx + 1}</strong></td>
                      <td class="left"><strong>${sc.name}</strong>${sc.isUser ? ' <small class="gold-tag">나</small>' : ''}</td>
                      <td class="left"><span class="kit-dot sm" style="background:${club.kit.jersey}"></span> ${club.displayName}</td>
                      <td><strong>${sc.goals}골</strong></td>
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
                    <span class="fx-opp">${h.clubName} <small>${h.w}승 ${h.d}무 ${h.l}패 · ${h.userGoals}골 · 평점 ${h.avgRating.toFixed(1)}</small></span>
                    <span class="fx-status ${h.rank === 1 ? 'W' : ''}">${h.topScorerWon ? '득점왕 👟' : h.rank === 1 ? '우승 🏆' : `${h.pts}점`}</span>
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

    // 4. TRANSFERS PANEL (window-gated, requirement-checked, negotiation odds!)
    if (this.activeHubTab === 'transfer') {
      const transferBody = this.root.querySelector('#hub-transfer-body')!;
      const win = getTransferWindowStatus(c);
      const offers = getTransferOffers(c, ovr);
      const contractLocked = c.joinedSeason === c.season && c.round <= c.totalRounds;

      transferBody.innerHTML = `
        <div class="window-status ${win.open ? 'open' : 'closed'}">
          <div>
            <strong>${win.open ? '🟢' : '🔒'} ${win.label}${contractLocked && win.open ? ' · 계약 보호 중' : ''}</strong>
            <small>${contractLocked && win.open ? '현 구단 입단 첫 시즌 계약으로 시즌 종료 후 이적 가능합니다.' : win.detail}</small>
          </div>
          <span class="sp-badge">${homeClub.displayName} · €${c.marketValueM}M</span>
        </div>
        <div class="offer-grid">
          ${offers
            .map((o) => {
              const canApply = win.open && !o.contractLocked && !o.rejected && o.allMet;
              const cardCls = o.rejected
                ? 'offer-card rejected'
                : o.isOfficialOffer && canApply
                  ? 'offer-card official'
                  : canApply
                    ? 'offer-card'
                    : 'offer-card locked';
              const badgeHtml = o.rejected
                ? `<span class="odds-badge fail">협상 결렬</span>`
                : o.allMet
                  ? o.isOfficialOffer
                    ? `<span class="odds-badge official">공식 오퍼 ${o.acceptChance}%</span>`
                    : `<span class="odds-badge">성공률 ${o.acceptChance}%</span>`
                  : `<span class="odds-badge fail">조건 미달</span>`;
              const btnHtml = !win.open
                ? `<button type="button" class="btn-transfer-locked" disabled>시장 마감 (${win.roundsUntilOpen}R)</button>`
                : o.contractLocked
                  ? `<button type="button" class="btn-transfer-locked" disabled>계약 잠금</button>`
                  : o.rejected
                    ? `<button type="button" class="btn-transfer-locked" disabled>거절됨</button>`
                    : !o.allMet
                      ? `<button type="button" class="btn-transfer-locked" disabled>조건 미달</button>`
                      : `<button type="button" class="btn-primary btn-sm" data-transfer="${o.club.id}">${o.isOfficialOffer ? '오퍼 수락' : '협상 신청'}</button>`;
              return `
              <div class="${cardCls}">
                <div class="offer-top">
                  <span class="kit-dot" style="background:${o.club.kit.jersey}"></span>
                  <div>
                    <strong>${o.club.displayName}</strong>
                    <small>${o.leagueName} · 구단 OVR ${o.club.ovr}</small>
                  </div>
                  <div class="offer-badges">
                    <span class="offer-role">${o.role}</span>
                    ${badgeHtml}
                  </div>
                </div>
                <p class="offer-reason">${o.reason}</p>
                <div class="req-list">
                  ${o.requirements
                    .map(
                      (r) =>
                        `<span class="req-pill ${r.met ? 'met' : 'miss'}">${r.met ? '✓' : '✕'} ${r.label} ${r.current}/${r.target}</span>`
                    )
                    .join('')}
                </div>
                <div class="offer-foot">
                  <div class="offer-money">
                    <span>주급 €${o.wageK}K · 계약금 ${formatMoneyK(o.signingBonusK)}</span>
                    <small>예상 이적료 €${o.transferFeeM}M</small>
                  </div>
                  ${btnHtml}
                </div>
              </div>`;
            })
            .join('')}
        </div>
      `;

      transferBody.querySelectorAll<HTMLButtonElement>('[data-transfer]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onAcceptTransfer(btn.dataset.transfer!);
        });
      });
    }
  }

  update(s: HudSnapshot): void {
    this.latestSnapshot = s;
    // Phase visibility transitions
    if (s.phase !== this.lastPhase) {
      this.lastPhase = s.phase;
      this.menuOverlay.classList.toggle('hidden', s.phase !== 'menu');
      this.playHud.classList.toggle('hidden', s.phase === 'menu');
      this.pauseOverlay.classList.toggle('hidden', s.phase !== 'paused');
      this.goalOverlay.classList.toggle('hidden', s.phase !== 'goal');
      this.completeOverlay.classList.toggle('hidden', s.phase !== 'complete');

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

    // Menu career stats + club + profile summary
    const homeClub = getClubById(s.profile.clubId);
    const ovr = calcOvr(s.stats);
    const xpPct = Math.round((s.stats.xp / Math.max(1, s.stats.xpToNext)) * 100);
    this.menuStatsEl.innerHTML = `
      <div class="badge-top"><strong><span class="kit-dot sm" style="background:${homeClub.kit.jersey}"></span> ${homeClub.displayName} · ${s.profile.name} #${s.profile.number}</strong><span>OVR ${ovr}</span></div>
      <div class="xp-bar"><div class="xp-fill" style="width:${xpPct}%"></div></div>
      <div class="badge-sub">${s.profile.position} · LV ${s.stats.level} · SP ${s.career.sp} · €${s.career.marketValueM}M · 통산 ${s.stats.totalGoals}골</div>
    `;
    this.syncOpponentDropdowns(s.profile);

    if (s.phase === 'menu') {
      this.renderHubPanels(s);
      return;
    }

    // Scoreboard & match/training-specific button visibility (NO ball recall in 11:11 Match!)
    const callPassBtn = this.root.querySelector('#btn-call-pass') as HTMLElement;
    const recallBtn = this.root.querySelector('#btn-recall') as HTMLElement;
    const touchRecallBtn = this.root.querySelector('#touch-recall') as HTMLElement;
    const touchCallPassBtn = this.root.querySelector('#touch-call-pass') as HTMLElement;
    const hintStrip = this.root.querySelector('#hint-strip') as HTMLElement;
    const ms = s.matchState;

    callPassBtn.classList.toggle('hidden', !ms);
    touchCallPassBtn.classList.toggle('hidden', !ms);
    recallBtn.classList.toggle('hidden', Boolean(ms));
    touchRecallBtn.classList.toggle('hidden', Boolean(ms));

    const kickers = this.root.querySelectorAll('.scoreboard .sb-kicker');
    if (ms) {
      if (kickers[0]) kickers[0].textContent = 'K LEAGUE / MATCH';
      if (kickers[1]) kickers[1].textContent = 'CLOCK';
      if (kickers[2]) kickers[2].textContent = 'CLUB';
      if (kickers[3]) kickers[3].textContent = 'POS';
      this.hudDrillName.innerHTML = `<span class="kit-dot sm" style="background:${ms.homeColor}"></span> ${ms.homeShort} ${ms.homeScore} : ${ms.awayScore} ${ms.awayShort} <span class="kit-dot sm" style="background:${ms.awayColor}"></span>`;
      this.hudTimer.textContent = formatTime(ms.timeRemainingSec);
      this.hudCones.textContent = ms.homeShort;
      this.hudGoals.textContent = `#${s.profile.number} ${s.profile.position}`;
      hintStrip.textContent = "WASD 이동 · 화살표/드래그 시점 · Space 바닥패스/슛 · C/X 공중패스 · Q/E·A/D 감아차기 · F 패스 요청 · , . / ; ' K L 개인기";
    } else {
      if (kickers[0]) kickers[0].textContent = 'TRAINING';
      if (kickers[1]) kickers[1].textContent = 'TIME';
      if (kickers[2]) kickers[2].textContent = s.drill.mode === 'pass' ? 'PASS' : 'CONES';
      if (kickers[3]) kickers[3].textContent = 'GOALS';
      this.hudDrillName.textContent = s.drill.shortName;
      this.hudTimer.textContent = formatTime(s.elapsedSec);
      const isPassMode = s.drill.mode === 'pass';
      this.hudCones.textContent = isPassMode
        ? `${s.goalsInSet}/${s.targetGoals}`
        : s.totalCones > 0
          ? `${s.conesPassed}/${s.totalCones}`
          : `${s.conesKnocked} 충돌`;
      this.hudGoals.textContent = s.targetGoals > 0 ? `${s.goalsInSet}/${s.targetGoals}` : `${s.goalsInSet}`;
      hintStrip.textContent = "WASD 이동 · 화살표/드래그 시점 · Space 바닥패스/슛 · C/X 공중패스 · Q/E·A/D 감아차기 · , . / ; ' K L 개인기 · R 공 가져오기";
    }
    this.hudOvr.textContent = `${homeClub.displayName} · ${s.profile.name} · OVR ${ovr}`;

    // Live possession pill during 11:11 Match (shows REAL ball-carrier name & OVR!)
    if (ms) {
      const carrierTag = ms.carrierName
        ? ` · ${ms.carrierName}${ms.carrierOvr ? ` ${ms.carrierOvr}` : ''}`
        : '';
      const labelMap = {
        user: `● 내 볼 (${s.profile.name})`,
        home: `● ${ms.homeShort}${carrierTag}`,
        away: `● ${ms.awayShort}${carrierTag}`,
        loose: '● 경합',
      } as const;
      this.hudPoss.textContent = labelMap[ms.possession];
      this.hudPoss.className = `mini-stat-pill poss-pill ${ms.possession}`;
    } else {
      this.hudPoss.className = 'mini-stat-pill poss-pill hidden';
    }

    // Brief crimson edge flash when losing the ball / getting tackled
    this.damageVignette.style.opacity = s.dispossessFlash > 0.01 ? String(Math.min(1, s.dispossessFlash * 0.95)) : '0';

    // Crosshair feedback when ball is kickable (pulses orange-red if defender closes dangerously near!)
    const dangerClose = Boolean(ms && ms.possession === 'user' && ms.threatDist < 2.25);
    this.crosshair.classList.toggle('ready', s.ballDistanceM <= BALL.KICK_RADIUS && !dangerClose);
    this.crosshair.classList.toggle('threat', dangerClose && !s.isCharging);
    this.crosshair.classList.toggle('charging', s.isCharging);

    // Shot charge meter (shows Q/E curve cue!)
    this.chargeWrap.classList.toggle('hidden', !s.isCharging);
    if (s.isCharging) {
      const pct = Math.round(s.chargeRatio * 100);
      this.chargeFill.style.width = `${pct}%`;
      this.chargeFill.classList.toggle('sweet', pct >= 60 && pct <= 90);
      this.chargeFill.classList.toggle('max', pct > 90);
      const curveTag =
        s.curveInput < 0 ? ' · ◀ 감차' : s.curveInput > 0 ? ' · 감차 ▶' : '';
      this.chargeLabel.textContent =
        (pct < 15 ? 'PASS' : pct > 90 ? 'FULL POWER' : `SHOT ${pct}%`) + curveTag;
    }

    // Stamina sliver (glows amber during active 치달 speed boost!)
    this.staminaWrap.classList.toggle('visible', s.stamina < 0.99 || s.isSprinting || s.speedBoostRatio > 0);
    this.staminaFill.classList.toggle('boost', s.speedBoostRatio > 0);
    this.staminaFill.style.width =
      s.speedBoostRatio > 0
        ? `${Math.round(s.speedBoostRatio * 100)}%`
        : `${Math.round(s.stamina * 100)}%`;

    // Skill bar active & cooldown state
    this.root.querySelectorAll<HTMLButtonElement>('.skill-chip').forEach((btn) => {
      const id = btn.dataset.skillId;
      btn.classList.toggle('active', s.activeSkillId === id || (id === 'knock_on' && s.speedBoostRatio > 0));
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

    // Toast notification
    if (s.toastMessage) {
      this.toastEl.textContent = s.toastMessage;
      this.toastEl.className = `toast ${s.toastTone}`;
    } else {
      this.toastEl.className = 'toast hidden';
    }

    // Mini 2D radar
    this.drawRadar(s);
  }

  private drawRadar(s: HudSnapshot): void {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Pitch card background
    ctx.fillStyle = 'rgba(18, 46, 26, 0.86)';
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
      ? `<span class="goal-chip chip-gold">타깃 명중! ${g.targetHit.label} (+${g.targetHit.bonusXp} XP)</span>`
      : '';
    const curveTag = g.isCurved
      ? `<span class="goal-chip chip-gold">감아차기 원더골! (+20 XP)</span>`
      : '';
    const cleanTag = g.isCleanRun && g.totalCones > 0
      ? `<span class="goal-chip chip-green">클린 슬라럼 보너스!</span>`
      : '';
    const lvlTag = s.leveledUp
      ? `<span class="goal-chip chip-level">LEVEL UP! LV ${s.stats.level}</span>`
      : '';

    el.innerHTML = `
      <div class="goal-kicker">${s.drill.name} · ${s.goalsInSet}${s.targetGoals > 0 ? '/' + s.targetGoals : ''}골</div>
      <div class="goal-title">GOAL!</div>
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
    const kicker = ms
      ? ms.isLeague
        ? `FULL TIME · ${ms.leagueName ?? getLeagueDisplayName(s.career.league)}`
        : 'FULL TIME · FRIENDLY MATCH'
      : 'TRAINING COMPLETE';
    const title = ms
      ? `${ms.homeName} ${ms.homeScore} : ${ms.awayScore} ${ms.awayName}`
      : `${s.drill.name} 완료!`;
    const wageText = ms?.wagePaidK ? ` · 급여 +€${ms.wagePaidK}K` : '';
    const subText = ms
      ? ms.wonTitle
        ? `🏆 ${ms.leagueName ?? getLeagueDisplayName(s.career.league)} 우승!! 내 득점 ${ms.userGoals}골 · 평점 ${ms.rating.toFixed(1)} · +${ms.spEarned} SP${wageText}`
        : `내 득점 ${ms.userGoals}골 · 평점 ${ms.rating.toFixed(1)} · +${ms.spEarned} SP${wageText} · ${ms.isLeague ? `현재 ${ms.rank}위` : '친선전 완료'}`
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
}
