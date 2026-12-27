import { createUclState, isEuropeanUclLeague, type UclState } from './ucl';
import {
  createInternationalState,
  getScheduledInternationalCompetition,
  isUserCalledUpToNationalTeam,
  simulateInternationalRound,
  simulateOtherContinentalCups,
  USER_DEFAULT_NATION_CODE,
  type InternationalState,
  type OtherContinentalSimResult,
} from './international';
import {
  computeBallonDorRanking,
  computeNxgn50Ranking,
  createPersistedGlobalSeasonSim,
  type BallonDorCandidate,
  type NxgnEntry,
  type PersistedGlobalSeasonSim,
} from './ballondor';
import {
  ALL_CLUBS,
  applyWorldPlayerAgingForSeason,
  getClubById,
  getClubsByLeague,
  getLeagueDisplayName,
  getLeagueTierMult,
  KLEAGUE_CLUBS,
  type RealClub,
} from '../data/realTeams';

export interface TableRow {
  clubId: string;
  played: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  pts: number;
}

export interface LeagueFixture {
  round: number;
  homeId: string;
  awayId: string;
  played: boolean;
  homeGoals?: number;
  awayGoals?: number;
}

export interface RecentMatchLog {
  roundLabel: string;
  oppName: string;
  homeScore: number;
  awayScore: number;
  userGoals: number;
  rating: number;
  result: 'W' | 'D' | 'L';
}

export interface ScorerEntry {
  id: string;
  name: string;
  clubId: string;
  goals: number;
  isUser?: boolean;
}

export interface SeasonArchiveEntry {
  season: number;
  age?: number;
  league: string;
  clubId: string;
  clubName: string;
  rank: number;
  w: number;
  d: number;
  l: number;
  pts: number;
  userGoals: number;
  avgRating: number;
  topScorerWon: boolean;
  trophies: string[];
  promotedTo?: string;
  relegatedTo?: string;
}

export interface SeasonSummary {
  season: number;
  age?: number;
  leagueName: string;
  clubName: string;
  rank: number;
  w: number;
  d: number;
  l: number;
  pts: number;
  userGoals: number;
  userAssists: number;
  avgRating: number;
  wonTitle: boolean;
  wonGoldenBoot: boolean;
  wonAssistKing: boolean;
  promotedTo?: string;
  relegatedTo?: string;
  promotedClubNames?: string[];
  relegatedClubNames?: string[];
  spBonus: number;
  prizeK: number;
  liveMatches: number;
  grade: 'S' | 'A' | 'B' | 'C';
  awards: string[];
}

export interface CareerState {
  season: number;
  age: number;
  league: string;
  round: number; // 1..totalRounds (upcoming round; totalRounds + 1 = season finished)
  totalRounds: number;
  clubId: string;
  joinedSeason: number;
  sp: number;
  wageK: number; // weekly wage in €K
  cashK: number; // cumulative personal funds in €K
  coachCampsUsed: number; // per-season cap (2)
  trainingSessionsLeft: number; // per-round training cap (2)
  ownedItems: string[]; // permanent gear, agent, and asset IDs
  extraTrainingsBought: number; // per-round cap (3)
  recoveryBuffActive: boolean; // consumed on next match (+35% XP & best form)
  skillSessionsUsed: number; // per-season cap (2)
  matchesPlayed: number;
  seasonMatchesPlayed: number;
  liveSeasonMatches: number; // real played league matches this season
  wins: number;
  draws: number;
  losses: number;
  seasonGoals: number;
  careerGoals: number;
  seasonAssists: number;
  careerAssists: number;
  bestRating: number;
  ratingSum: number;
  ratingCount: number;
  seasonRatingSum: number;
  seasonRatingCount: number;
  lastRating: number;
  form: '최상' | '좋음' | '보통';
  marketValueM: number;
  trophies: string[];
  table: Record<string, TableRow>;
  fixtures: LeagueFixture[];
  scorers: ScorerEntry[];
  assisters: ScorerEntry[];
  recentResults: RecentMatchLog[];
  history: SeasonArchiveEntry[];
  rejectedClubIds: string[];
  lastTransferWindowTag: string;
  pendingSeasonSummary: SeasonSummary | null;
  /** Tracks clubs promoted/relegated across pyramid tiers (clubId -> activeLeagueName) */
  leagueOverrides?: Record<string, string>;
  /** Once-per-season self-pitch (역오퍼) tracking */
  counterOfferUsedSeason?: number;
  /** Once-per-season loyalty contract renewal (재계약) tracking */
  contractRenewedSeason?: number;
  /** Clubs that genuinely sent you an incoming offer for the current transfer window */
  incomingOfferIds?: string[];
  incomingOffersTag?: string;
  /** Independent Mini-Swiss Champions League state (does not overlap domestic league) */
  ucl?: UclState;
  /** Scheduled international tournament state for Korea (Asian Cup / World Cup) */
  international?: InternationalState;
  /** Lightweight R16-to-champion sim results for Euro / Copa America / AFCON */
  otherContinental?: OtherContinentalSimResult;
  /** Season-locked global simulation (other league standings + star player stats) */
  globalSeasonSim?: PersistedGlobalSeasonSim;
  /** Latest season Ballon d'Or TOP 30 ranking */
  ballonDorRanking?: BallonDorCandidate[];
  /** Season number that `ballonDorRanking` belongs to */
  ballonDorSeason?: number;
  /** Latest season for which the Ballon d'Or ceremony overlay was already auto-shown */
  ballonDorCeremonyShownSeason?: number;
  /** Latest season-end NXGN 50 wonderkid ranking (ages 18-20) */
  nxgnRanking?: NxgnEntry[];
  /** Season number that `nxgnRanking` belongs to */
  nxgnSeason?: number;
  nxgnEligible?: boolean;
  /** Latest season for which the NXGN 50 overlay was already auto-shown */
  nxgnCeremonyShownSeason?: number;
}

/** Linked league pyramid pairs supporting automatic end-of-season promotion & relegation */
export const LEAGUE_PYRAMID_LINKS: ReadonlyArray<{
  upper: string;
  lower: string;
  slots: number;
}> = [
  // England (4-tier pyramid)
  { upper: 'Premier League', lower: 'EFL Championship', slots: 3 },
  { upper: 'EFL Championship', lower: 'EFL League One', slots: 3 },
  { upper: 'EFL League One', lower: 'EFL League Two', slots: 3 },
  // Spain (2-tier)
  { upper: 'LALIGA EA SPORTS', lower: 'LALIGA HYPERMOTION', slots: 3 },
  // Germany (3-tier)
  { upper: 'Bundesliga', lower: 'Bundesliga 2', slots: 3 },
  { upper: 'Bundesliga 2', lower: '3. Liga', slots: 3 },
  // Italy (2-tier)
  { upper: 'Serie A Enilive', lower: 'Serie BKT', slots: 3 },
  // France (2-tier)
  { upper: "Ligue 1 McDonald's", lower: 'Ligue 2 BKT', slots: 3 },
];

export function getActiveLeagueForClub(state: CareerState, clubId: string): string {
  return state.leagueOverrides?.[clubId] ?? getClubById(clubId).league;
}

export function getLeagueClubsForState(state: CareerState, league: string): RealClub[] {
  return ALL_CLUBS
    .filter((c) => getActiveLeagueForClub(state, c.id) === league)
    .sort((a, b) => b.ovr - a.ovr || a.displayName.localeCompare(b.displayName, 'ko'));
}

export function getPromotionRelegationInfo(league: string): {
  promoteTo?: { league: string; slots: number };
  relegateTo?: { league: string; slots: number };
} {
  let promoteTo: { league: string; slots: number } | undefined;
  let relegateTo: { league: string; slots: number } | undefined;
  for (const link of LEAGUE_PYRAMID_LINKS) {
    if (link.lower === league) promoteTo = { league: link.upper, slots: link.slots };
    if (link.upper === league) relegateTo = { league: link.lower, slots: link.slots };
  }
  return { promoteTo, relegateTo };
}

export interface TransferRequirement {
  label: string;
  met: boolean;
  current: string;
  target: string;
}

export interface TransferOffer {
  club: RealClub;
  leagueName: string;
  transferFeeM: number;
  wageK: number;
  signingBonusK: number;
  role: '주전 핵심' | '로테이션' | '유망주';
  reason: string;
  requirements: TransferRequirement[];
  allMet: boolean;
  acceptChance: number; // 0..100
  isOfficialOffer: boolean;
  rejected: boolean;
  contractLocked: boolean;
}

export interface TransferWindowStatus {
  open: boolean;
  kind: 'offseason' | 'winter' | 'closed';
  label: string;
  detail: string;
  roundsUntilOpen: number;
  tag: string;
}

export interface TransferAttemptResult {
  ok: boolean;
  club?: RealClub;
  reason: string;
  signingBonusK?: number;
  seasonResetNote?: string;
}

export const TOTAL_SEASON_ROUNDS = 11;
export const MAX_COACH_CAMPS_PER_SEASON = 2;
export const MAX_TRAININGS_PER_ROUND = 2;
export const MAX_EXTRA_TRAININGS_PER_ROUND = 3;
export const MAX_SKILL_SESSIONS_PER_SEASON = 2;
const CAREER_STORAGE_KEY = 'soccer3d_career_state_v4';
const LEGACY_STORAGE_KEY = 'soccer3d_career_state_v3';

export type ShopCategory = 'gear' | 'agent' | 'asset';

export interface ShopItemDef {
  id: string;
  category: ShopCategory;
  name: string;
  costK: number;
  summary: string;
  bootColor?: number;
  bootCss?: string;
  xpBonusPct?: number;
  wageBonusPct?: number;
  marketValueBonusPct?: number;
  transferChanceBonus?: number;
  seasonSpBonus?: number;
}

export const SHOP_ITEMS: ShopItemDef[] = [
  // Gear (3D boot color skins + passive bonuses)
  {
    id: 'boot_carbon_lime',
    category: 'gear',
    name: '카본 스피드 프로',
    costK: 150,
    summary: '네온 라임 축구화 · XP 획득 +6%',
    bootColor: 0xc4ff2c,
    bootCss: '#c4ff2c',
    xpBonusPct: 6,
  },
  {
    id: 'boot_elec_blue',
    category: 'gear',
    name: '일렉 블루 테크',
    costK: 280,
    summary: '일렉 블루 축구화 · XP 획득 +9%',
    bootColor: 0x2d8cff,
    bootCss: '#2d8cff',
    xpBonusPct: 9,
  },
  {
    id: 'boot_golden_striker',
    category: 'gear',
    name: '골든 스트라이커',
    costK: 420,
    summary: '골드 축구화 · XP +12% · 경기 수당 +8%',
    bootColor: 0xffd147,
    bootCss: '#ffd147',
    xpBonusPct: 12,
    wageBonusPct: 8,
  },
  {
    id: 'boot_crystal_white',
    category: 'gear',
    name: '크리스탈 리미티드',
    costK: 650,
    summary: '화이트 축구화 · XP +15% · 수당 +12%',
    bootColor: 0xf4f7f2,
    bootCss: '#f4f7f2',
    xpBonusPct: 15,
    wageBonusPct: 12,
  },
  // Agent & PR
  {
    id: 'agent_pro',
    category: 'agent',
    name: '전문 에이전트 계약',
    costK: 250,
    summary: '이적 협상 성공률 +12% · 주급 수당 +10%',
    transferChanceBonus: 12,
    wageBonusPct: 10,
  },
  {
    id: 'pr_sponsor',
    category: 'agent',
    name: '개인 PR · 스폰서십',
    costK: 500,
    summary: '매 경기 수당 +25% · 시장가치 +8%',
    wageBonusPct: 25,
    marketValueBonusPct: 8,
  },
  // Lifestyle & Long-term Assets
  {
    id: 'asset_penthouse',
    category: 'asset',
    name: '도심 펜트하우스',
    costK: 900,
    summary: 'XP 획득 +10% · 시장가치 +6%',
    xpBonusPct: 10,
    marketValueBonusPct: 6,
  },
  {
    id: 'asset_hypercar',
    category: 'asset',
    name: '하이퍼카 컬렉션',
    costK: 1800,
    summary: '시장가치 +12% · 이적 성공률 +8% · XP +5%',
    xpBonusPct: 5,
    marketValueBonusPct: 12,
    transferChanceBonus: 8,
  },
  {
    id: 'asset_academy',
    category: 'asset',
    name: '전용 트레이닝 아카데미',
    costK: 3500,
    summary: '시즌 시작 +1 SP · XP +20% · 수당 +15%',
    xpBonusPct: 20,
    wageBonusPct: 15,
    seasonSpBonus: 1,
  },
];

export interface OwnedItemBonuses {
  xpMult: number;
  wageMult: number;
  marketValueMult: number;
  transferChanceBonus: number;
  seasonSpBonus: number;
}

export function getOwnedItemBonuses(state: CareerState): OwnedItemBonuses {
  const owned = new Set(state.ownedItems ?? []);
  let xpPct = 0;
  let wagePct = 0;
  let mvPct = 0;
  let transferChanceBonus = 0;
  let seasonSpBonus = 0;

  for (const item of SHOP_ITEMS) {
    if (!owned.has(item.id)) continue;
    xpPct += item.xpBonusPct ?? 0;
    wagePct += item.wageBonusPct ?? 0;
    mvPct += item.marketValueBonusPct ?? 0;
    transferChanceBonus += item.transferChanceBonus ?? 0;
    seasonSpBonus += item.seasonSpBonus ?? 0;
  }

  return {
    xpMult: 1 + xpPct / 100,
    wageMult: 1 + wagePct / 100,
    marketValueMult: 1 + mvPct / 100,
    transferChanceBonus,
    seasonSpBonus,
  };
}

export function getExtraTrainingCostK(boughtThisRound: number): number {
  return 35 + Math.max(0, boughtThisRound) * 20;
}

export function getRecoveryCareCostK(): number {
  return 45;
}

export function getSkillSessionCostK(usedThisSeason: number): number {
  return usedThisSeason === 0 ? 320 : 520;
}

/** Tiered SP cost per +1 stat upgrade — late-game stats truly feel earned! */
export function getStatUpgradeCost(currentVal: number): number {
  if (currentVal < 72) return 1;
  if (currentVal < 80) return 2;
  if (currentVal < 87) return 3;
  return 4;
}

export function getCoachCampCostK(campsUsedThisSeason: number): number {
  return campsUsedThisSeason === 0 ? 120 : 240;
}

export function formatMoneyK(cashK: number): string {
  if (cashK >= 1000) return `€${(cashK / 1000).toFixed(2)}M`;
  return `€${Math.round(cashK)}K`;
}

function getRoundsForLeague(clubCount: number): number {
  if (clubCount <= 12) return Math.max(1, clubCount - 1);
  return Math.min(15, clubCount - 1);
}

function getWinterRound(totalRounds: number): number {
  return Math.floor(totalRounds / 2) + 1;
}

/** Generates a full round-robin schedule capped to totalRounds (1 match per team per round) */
function buildRoundRobinFixtures(clubIds: string[], totalRounds: number): LeagueFixture[] {
  const teams = [...clubIds];
  if (teams.length % 2 === 1) teams.push('BYE');
  const n = teams.length;
  const maxRounds = Math.min(n - 1, totalRounds);
  const half = n / 2;
  const fixtures: LeagueFixture[] = [];

  for (let r = 0; r < maxRounds; r++) {
    for (let i = 0; i < half; i++) {
      const a = teams[i];
      const b = teams[n - 1 - i];
      if (a === 'BYE' || b === 'BYE') continue;
      const swap = (r + i) % 2 === 1;
      fixtures.push({
        round: r + 1,
        homeId: swap ? b : a,
        awayId: swap ? a : b,
        played: false,
      });
    }
    const last = teams.pop()!;
    teams.splice(1, 0, last);
  }
  return fixtures;
}

function emptyTable(clubIds: string[]): Record<string, TableRow> {
  const table: Record<string, TableRow> = {};
  for (const id of clubIds) {
    table[id] = { clubId: id, played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
  }
  return table;
}

/** Seeds realistic rival Golden Boot contenders using each real club's top attacker */
function seedLeagueScorers(leagueClubs: RealClub[], userClubId: string, userName = 'STRIKER'): ScorerEntry[] {
  const list: ScorerEntry[] = [
    { id: '__user__', name: userName, clubId: userClubId, goals: 0, isUser: true },
  ];
  for (const club of leagueClubs) {
    const attacker =
      club.players.find((p) => ['ST', 'CF', 'LW', 'RW', 'CAM'].includes(p.position)) ??
      club.players.find((p) => p.position !== 'GK') ??
      club.players[0];
    if (attacker) {
      list.push({
        id: `${club.id}::${attacker.name}`,
        name: attacker.name,
        clubId: club.id,
        goals: 0,
      });
    }
  }
  return list;
}

export const STARTING_PLAYER_AGE = 18;

export function getAgePhaseInfo(age: number): { label: string; xpMult: number; isDeclining: boolean } {
  if (age <= 21) return { label: '유망주', xpMult: 1.2, isDeclining: false };
  if (age <= 25) return { label: '성장기', xpMult: 1.1, isDeclining: false };
  if (age <= 29) return { label: '전성기', xpMult: 1.0, isDeclining: false };
  if (age <= 32) return { label: '베테랑', xpMult: 0.9, isDeclining: age >= 32 };
  return { label: '노장', xpMult: 0.8, isDeclining: true };
}

/** Per-season random retirement probability (0..1) once the player gets old */
export function getRetirementChance(age: number): number {
  if (age < 35) return 0;
  if (age === 35) return 0.15;
  if (age === 36) return 0.25;
  if (age === 37) return 0.4;
  if (age === 38) return 0.55;
  if (age === 39) return 0.7;
  if (age >= 42) return 1.0;
  return 0.85;
}

/** Seeds realistic rival Playmaker/Assist contenders using each real club's top midfielder/winger */
function seedLeagueAssisters(leagueClubs: RealClub[], userClubId: string, userName = 'STRIKER'): ScorerEntry[] {
  const list: ScorerEntry[] = [
    { id: '__user__', name: userName, clubId: userClubId, goals: 0, isUser: true },
  ];
  for (const club of leagueClubs) {
    const maker =
      club.players.find((p) => ['CAM', 'CM', 'LM', 'RM'].includes(p.position)) ??
      club.players.find((p) => ['LW', 'RW', 'ST'].includes(p.position)) ??
      club.players.find((p) => p.position !== 'GK') ??
      club.players[0];
    if (maker) {
      list.push({
        id: `${club.id}::ast::${maker.name}`,
        name: maker.name,
        clubId: club.id,
        goals: 0,
      });
    }
  }
  return list;
}
export function calcMarketValueM(
  ovr: number,
  careerGoals: number,
  trophies: number,
  avgRating = 6.8,
  league = 'K League 1',
  age = STARTING_PLAYER_AGE
): number {
  const anchors: Array<[number, number]> = [
    [55, 0.25],
    [60, 0.45],
    [64, 0.72],
    [68, 1.45],
    [72, 3.2],
    [76, 7.6],
    [80, 16.5],
    [84, 34.0],
    [88, 62.0],
    [92, 98.0],
    [96, 138.0],
    [99, 165.0],
  ];
  let base = anchors[0][1];
  if (ovr >= anchors[anchors.length - 1][0]) {
    base = anchors[anchors.length - 1][1];
  } else {
    for (let i = 0; i < anchors.length - 1; i++) {
      const [x0, y0] = anchors[i];
      const [x1, y1] = anchors[i + 1];
      if (ovr >= x0 && ovr <= x1) {
        const t = (ovr - x0) / (x1 - x0);
        base = y0 + (y1 - y0) * t;
        break;
      }
    }
  }

  const leagueMult = getLeagueTierMult(league);
  const goalBonusM = Math.sqrt(Math.max(0, careerGoals)) * 0.16 * (ovr / 65);
  const ratingMult =
    avgRating >= 7.0
      ? 1 + Math.min(0.28, (avgRating - 7.0) * 0.14)
      : Math.max(0.88, 1 - (7.0 - avgRating) * 0.08);
  const trophyMult = 1 + Math.min(0.32, trophies * 0.055);
  const ageMult =
    age <= 21 ? 1.18 : age <= 24 ? 1.12 : age <= 27 ? 1.04 : age <= 29 ? 0.96 : age <= 31 ? 0.82 : Math.max(0.45, 0.7 - (age - 32) * 0.08);
  const val = (base + goalBonusM) * leagueMult * ratingMult * trophyMult * ageMult;
  return Math.max(0.3, Math.round(val * 10) / 10);
}

export function calcWageK(marketValueM: number, clubOvr: number, league: string): number {
  const leagueMult = getLeagueTierMult(league);
  const fromVal = marketValueM * 4.2 * leagueMult;
  const fromClub = Math.max(4, (clubOvr - 58) * 1.15 * leagueMult);
  return Math.max(5, Math.min(280, Math.round((fromVal * 0.68 + fromClub * 0.32))));
}

function getAvgRating(state: CareerState): number {
  return state.ratingCount > 0 ? state.ratingSum / state.ratingCount : 6.7;
}

function getSeasonAvgRating(state: CareerState): number {
  return state.seasonRatingCount > 0 ? state.seasonRatingSum / state.seasonRatingCount : getAvgRating(state);
}

function initLeagueSeason(state: CareerState, clubId: string, userName: string): void {
  const club = getClubById(clubId);
  const activeLeague = getActiveLeagueForClub(state, club.id);
  const leagueClubs = getLeagueClubsForState(state, activeLeague);
  const safeClubs = leagueClubs.length >= 2 ? leagueClubs : getClubsByLeague(club.league);
  const ids = safeClubs.map((c) => c.id);
  const totalRounds = getRoundsForLeague(safeClubs.length);

  state.clubId = club.id;
  state.league = activeLeague;
  state.totalRounds = totalRounds;
  state.round = 1;
  state.seasonMatchesPlayed = 0;
  state.liveSeasonMatches = 0;
  state.seasonGoals = 0;
  state.seasonAssists = 0;
  state.seasonRatingSum = 0;
  state.seasonRatingCount = 0;
  state.coachCampsUsed = 0;
  state.skillSessionsUsed = 0;
  state.extraTrainingsBought = 0;
  state.trainingSessionsLeft = MAX_TRAININGS_PER_ROUND;
  state.table = emptyTable(ids);
  state.fixtures = buildRoundRobinFixtures(ids, totalRounds);
  state.scorers = seedLeagueScorers(safeClubs, club.id, userName);
  state.assisters = seedLeagueAssisters(safeClubs, club.id, userName);
  state.pendingSeasonSummary = null;
  if (isEuropeanUclLeague(activeLeague)) {
    state.ucl = createUclState(state.season, club.id);
  } else {
    state.ucl = undefined;
  }
  if (state.international && state.international.season !== state.season) {
    state.international = undefined;
  }
}

export function createInitialCareer(clubId: string, userName = 'STRIKER'): CareerState {
  const fallbackIds = KLEAGUE_CLUBS.map((c) => c.id);
  const safeClubId = fallbackIds.includes(clubId) ? clubId : fallbackIds[0];
  const club = getClubById(safeClubId);
  const startVal = calcMarketValueM(64, 0, 0, 6.8, club.league);
  const startWage = calcWageK(startVal, club.ovr, club.league);

  const state: CareerState = {
    season: 1,
    age: STARTING_PLAYER_AGE,
    league: club.league,
    round: 1,
    totalRounds: TOTAL_SEASON_ROUNDS,
    clubId: club.id,
    joinedSeason: 1,
    sp: 2,
    wageK: startWage,
    cashK: 60, // modest signing pocket money
    coachCampsUsed: 0,
    trainingSessionsLeft: MAX_TRAININGS_PER_ROUND,
    ownedItems: [],
    extraTrainingsBought: 0,
    recoveryBuffActive: false,
    skillSessionsUsed: 0,
    matchesPlayed: 0,
    seasonMatchesPlayed: 0,
    liveSeasonMatches: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    seasonGoals: 0,
    careerGoals: 0,
    seasonAssists: 0,
    careerAssists: 0,
    bestRating: 6.5,
    ratingSum: 0,
    ratingCount: 0,
    seasonRatingSum: 0,
    seasonRatingCount: 0,
    lastRating: 6.5,
    form: '좋음',
    marketValueM: startVal,
    trophies: [],
    table: {},
    fixtures: [],
    scorers: [],
    assisters: [],
    recentResults: [],
    history: [],
    rejectedClubIds: [],
    lastTransferWindowTag: 'S1-start',
    pendingSeasonSummary: null,
  };
  initLeagueSeason(state, safeClubId, userName);
  applyWorldPlayerAgingForSeason(1);
  return state;
}

export function loadCareerState(fallbackClubId: string, userName = 'STRIKER'): CareerState {
  try {
    const raw =
      localStorage.getItem(CAREER_STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return createInitialCareer(fallbackClubId, userName);
    const parsed = JSON.parse(raw) as Partial<CareerState>;
    const club = getClubById(parsed.clubId ?? fallbackClubId);
    const base = createInitialCareer(fallbackClubId, userName);

    const hasValidLeague =
      parsed.table &&
      parsed.fixtures &&
      parsed.fixtures.length > 0 &&
      Object.keys(parsed.table).includes(club.id);

    const merged: CareerState = {
      ...base,
      ...parsed,
      age:
        typeof parsed.age === 'number' && Number.isFinite(parsed.age)
          ? Math.max(16, Math.round(parsed.age))
          : STARTING_PLAYER_AGE + Math.max(0, (parsed.season ?? 1) - 1),
      clubId: club.id,
      league: parsed.league ?? club.league,
      joinedSeason: parsed.joinedSeason ?? parsed.season ?? 1,
      careerGoals: Math.max(parsed.careerGoals ?? 0, parsed.seasonGoals ?? 0),
      seasonAssists: parsed.seasonAssists ?? 0,
      careerAssists: Math.max(parsed.careerAssists ?? 0, parsed.seasonAssists ?? 0),
      liveSeasonMatches: parsed.liveSeasonMatches ?? Math.max(0, parsed.seasonMatchesPlayed ?? 0),
      cashK: parsed.cashK ?? 60 + (parsed.matchesPlayed ?? 0) * 10,
      coachCampsUsed: parsed.coachCampsUsed ?? 0,
      trainingSessionsLeft: parsed.trainingSessionsLeft ?? MAX_TRAININGS_PER_ROUND,
      ownedItems: Array.isArray(parsed.ownedItems) ? parsed.ownedItems : [],
      extraTrainingsBought: parsed.extraTrainingsBought ?? 0,
      recoveryBuffActive: Boolean(parsed.recoveryBuffActive),
      skillSessionsUsed: parsed.skillSessionsUsed ?? 0,
      rejectedClubIds: parsed.rejectedClubIds ?? [],
      lastTransferWindowTag: parsed.lastTransferWindowTag ?? `S${parsed.season ?? 1}-legacy`,
      history: parsed.history ?? [],
      pendingSeasonSummary: parsed.pendingSeasonSummary ?? null,
    };

    if (!hasValidLeague) {
      initLeagueSeason(merged, club.id, userName);
    }
    applyWorldPlayerAgingForSeason(merged.season);
    if (hasValidLeague) {
      merged.totalRounds = Math.max(1, ...merged.fixtures.map((f) => f.round));
      if (!merged.scorers?.length) {
        merged.scorers = seedLeagueScorers(getClubsByLeague(merged.league), merged.clubId, userName);
      }
      if (!merged.assisters?.length) {
        merged.assisters = seedLeagueAssisters(getClubsByLeague(merged.league), merged.clubId, userName);
      }
    }
    merged.wageK = parsed.wageK ?? calcWageK(merged.marketValueM, club.ovr, merged.league);
    return merged;
  } catch {
    return createInitialCareer(fallbackClubId, userName);
  }
}

export function saveCareerState(state: CareerState): void {
  try {
    localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export type SquadRole = 'bench' | 'rotation' | 'starter';

export interface SquadRoleInfo {
  role: SquadRole;
  label: string;
  entryMinute: number; // simulated match minute you come on (0 = starter, 35 = rotation, 58 = bench)
  playDurationSec: number; // real playable seconds in match (out of 180s)
  nextGoalText: string;
}

export function getSquadRoleInfo(state: CareerState, playerOvr: number): SquadRoleInfo {
  const club = getClubById(state.clubId);
  const avgR = state.ratingCount > 0 ? state.ratingSum / state.ratingCount : 0;

  if (playerOvr >= club.ovr - 1 || (state.matchesPlayed >= 5 && avgR >= 7.3)) {
    return {
      role: 'starter',
      label: '주전 선발',
      entryMinute: 0,
      playDurationSec: 180,
      nextGoalText: '팀의 확고한 주전입니다!',
    };
  }
  if (playerOvr >= club.ovr - 4 || (state.matchesPlayed >= 3 && avgR >= 6.8)) {
    return {
      role: 'rotation',
      label: '로테이션',
      entryMinute: 35,
      playDurationSec: 110,
      nextGoalText: `선발 승격: OVR ${club.ovr - 1}+ 또는 5경기·평점 7.3+`,
    };
  }
  return {
    role: 'bench',
    label: '후보 (벤치)',
    entryMinute: 58,
    playDurationSec: 70,
    nextGoalText: `로테이션 승격: OVR ${club.ovr - 4}+ 또는 3경기·평점 6.8+`,
  };
}

export function syncUserScorerMeta(state: CareerState, userName: string, clubId: string): void {
  const me = state.scorers.find((s) => s.isUser);
  if (me) {
    me.name = userName;
    me.clubId = clubId;
  }
  const meAst = state.assisters?.find((s) => s.isUser);
  if (meAst) {
    meAst.name = userName;
    meAst.clubId = clubId;
  }
}

export function getSortedStandings(state: CareerState): TableRow[] {
  return Object.values(state.table).sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    const gdA = a.gf - a.ga;
    const gdB = b.gf - b.ga;
    if (gdB !== gdA) return gdB - gdA;
    if (b.gf !== a.gf) return b.gf - a.gf;
    return a.clubId.localeCompare(b.clubId);
  });
}

export function getSortedScorers(state: CareerState): ScorerEntry[] {
  return [...state.scorers].sort((a, b) => {
    if (b.goals !== a.goals) return b.goals - a.goals;
    if (a.isUser && !b.isUser) return -1;
    if (b.isUser && !a.isUser) return 1;
    return a.name.localeCompare(b.name);
  });
}

export function getSortedAssisters(state: CareerState): ScorerEntry[] {
  return [...(state.assisters ?? [])].sort((a, b) => {
    if (b.goals !== a.goals) return b.goals - a.goals;
    if (a.isUser && !b.isUser) return -1;
    if (b.isUser && !a.isUser) return 1;
    return a.name.localeCompare(b.name);
  });
}

export function getUserRank(state: CareerState): number {
  const list = getSortedStandings(state);
  const idx = list.findIndex((r) => r.clubId === state.clubId);
  return idx >= 0 ? idx + 1 : 0;
}

export function getUserTeamFixtures(state: CareerState): LeagueFixture[] {
  return state.fixtures
    .filter((f) => f.homeId === state.clubId || f.awayId === state.clubId)
    .sort((a, b) => a.round - b.round);
}

export function getNextUserFixture(
  state: CareerState
): { round: number; oppClubId: string; isHome: boolean } | null {
  if (state.round > state.totalRounds) return null;
  const fix = state.fixtures.find(
    (f) => !f.played && f.round === state.round && (f.homeId === state.clubId || f.awayId === state.clubId)
  );
  if (!fix) return null;
  const isHome = fix.homeId === state.clubId;
  return {
    round: fix.round,
    oppClubId: isHome ? fix.awayId : fix.homeId,
    isHome,
  };
}

export function getTransferWindowStatus(state: CareerState): TransferWindowStatus {
  const winterRound = getWinterRound(state.totalRounds);

  if (state.round > state.totalRounds) {
    return {
      open: true,
      kind: 'offseason',
      label: '오프시즌 이적시장 오픈',
      detail: '시즌이 종료되어 모든 협상이 열렸습니다. 새 시즌 개막 전 이적을 결정하세요!',
      roundsUntilOpen: 0,
      tag: `S${state.season}-offseason`,
    };
  }
  if (state.season > 1 && state.round === 1 && state.seasonMatchesPlayed === 0) {
    return {
      open: true,
      kind: 'offseason',
      label: '프리시즌 이적시장 오픈',
      detail: '새 시즌 1라운드 개막 전까지 이적 협상을 진행할 수 있습니다.',
      roundsUntilOpen: 0,
      tag: `S${state.season}-preseason`,
    };
  }
  if (state.round === winterRound) {
    return {
      open: true,
      kind: 'winter',
      label: '겨울 이적시장 오픈 (단 1R)',
      detail: `이번 ${winterRound}라운드 동안만 협상할 수 있습니다. 조건 미달 시 오프시즌까지 대기해야 합니다.`,
      roundsUntilOpen: 0,
      tag: `S${state.season}-winter`,
    };
  }

  const nextTarget = state.round < winterRound ? winterRound : state.totalRounds + 1;
  const roundsLeft = Math.max(1, nextTarget - state.round);
  const nextLabel = state.round < winterRound ? `겨울 이적시장(R${winterRound})` : '오프시즌 이적시장';
  return {
    open: false,
    kind: 'closed',
    label: '이적시장 마감',
    detail: `다음 오픈(${nextLabel})까지 ${roundsLeft}라운드 남았습니다. 실적을 쌓아 조건을 채우세요!`,
    roundsUntilOpen: roundsLeft,
    tag: `S${state.season}-closed-${state.round < winterRound ? 'preW' : 'postW'}`,
  };
}

function syncWindowTag(state: CareerState): TransferWindowStatus {
  const win = getTransferWindowStatus(state);
  if (win.open && win.tag !== state.lastTransferWindowTag) {
    state.rejectedClubIds = [];
    state.lastTransferWindowTag = win.tag;
  }
  return win;
}

function applyMatchToTable(table: Record<string, TableRow>, homeId: string, awayId: string, hg: number, ag: number): void {
  const h = table[homeId];
  const a = table[awayId];
  if (!h || !a) return;
  h.played += 1;
  a.played += 1;
  h.gf += hg;
  h.ga += ag;
  a.gf += ag;
  a.ga += hg;
  if (hg > ag) {
    h.w += 1;
    a.l += 1;
    h.pts += 3;
  } else if (hg < ag) {
    a.w += 1;
    h.l += 1;
    a.pts += 3;
  } else {
    h.d += 1;
    a.d += 1;
    h.pts += 1;
    a.pts += 1;
  }
}

export function simulateScore(homeOvr: number, awayOvr: number): [number, number] {
  const diff = (homeOvr + 1.2 - awayOvr) / 9;
  const hLambda = Math.max(0.45, Math.min(3.2, 1.28 + diff * 0.8));
  const aLambda = Math.max(0.35, Math.min(2.8, 1.05 - diff * 0.6));
  const sample = (lam: number) => {
    let g = 0;
    for (let i = 0; i < 4; i++) {
      if (Math.random() < lam / 4) g += 1;
    }
    return g;
  };
  return [sample(hLambda), sample(aLambda)];
}

function creditClubScorer(state: CareerState, clubId: string, goals: number, skipUserClub = false): void {
  if (goals <= 0) return;
  if (skipUserClub && clubId === state.clubId) return;
  const entry = state.scorers.find((s) => !s.isUser && s.clubId === clubId);
  if (entry) {
    for (let i = 0; i < goals; i++) {
      if (Math.random() < 0.68) entry.goals += 1;
    }
  }
  const astEntry = state.assisters?.find((s) => !s.isUser && s.clubId === clubId);
  if (astEntry) {
    for (let i = 0; i < goals; i++) {
      if (Math.random() < 0.78) astEntry.goals += 1;
    }
  }
}

export function startNextSeason(state: CareerState, userName = 'STRIKER', userOvr?: number): void {
  // If closing an international year where Ballon d'Or was deferred and never computed, compute it now before advancing.
  if (state.ballonDorSeason !== state.season && state.round > state.totalRounds) {
    generateSeasonBallonDor(state, userName);
    if (typeof userOvr === 'number' && state.nxgnSeason !== state.season) {
      generateSeasonNxgn50(state, userName, userOvr);
    }
  }
  state.season += 1;
  state.age = (typeof state.age === 'number' ? state.age : STARTING_PLAYER_AGE) + 1;
  applyWorldPlayerAgingForSeason(state.season);
  state.rejectedClubIds = [];
  // Clear NXGN so the new season immediately regenerates it for the updated age/OVR/club
  state.nxgnRanking = undefined;
  state.nxgnSeason = undefined;
  state.nxgnEligible = undefined;
  initLeagueSeason(state, state.clubId, userName);
  const bonuses = getOwnedItemBonuses(state);
  if (bonuses.seasonSpBonus > 0) {
    state.sp += bonuses.seasonSpBonus;
  }
  syncWindowTag(state);
  saveCareerState(state);
}

export function recordCareerMatch(
  state: CareerState,
  userClubId: string,
  oppClubId: string,
  homeGoals: number,
  awayGoals: number,
  userGoals: number,
  playerOvr: number,
  isLeagueMatch: boolean,
  isQuickSim = false,
  liveRating?: number,
  userAssists = 0
): {
  spEarned: number;
  wagePaidK: number;
  rating: number;
  seasonEnded: boolean;
  wonTitle: boolean;
  wonGoldenBoot: boolean;
  wonAssistKing: boolean;
  seasonSummary: SeasonSummary | null;
} {
  state.matchesPlayed += 1;
  state.seasonGoals += userGoals;
  state.careerGoals += userGoals;
  state.seasonAssists = (state.seasonAssists ?? 0) + userAssists;
  state.careerAssists = (state.careerAssists ?? 0) + userAssists;
  if (isLeagueMatch) {
    state.seasonMatchesPlayed += 1;
    if (!isQuickSim) state.liveSeasonMatches += 1;
  }

  const result: 'W' | 'D' | 'L' =
    homeGoals > awayGoals ? 'W' : homeGoals === awayGoals ? 'D' : 'L';
  if (result === 'W') state.wins += 1;
  else if (result === 'D') state.draws += 1;
  else state.losses += 1;

  const me = state.scorers.find((s) => s.isUser);
  if (me && isLeagueMatch) {
    me.goals += userGoals;
  }
  const meAst = state.assisters?.find((s) => s.isUser);
  if (meAst && isLeagueMatch) {
    meAst.goals += userAssists;
  }

  let rating =
    liveRating !== undefined
      ? Math.max(3.0, Math.min(10.0, Math.round(liveRating * 10) / 10))
      : 6.2 + userGoals * 0.9 + (result === 'W' ? 0.7 : result === 'D' ? 0.15 : -0.35);
  rating = Math.max(3.0, Math.min(10.0, Math.round(rating * 10) / 10));
  if (isLeagueMatch) {
    state.trainingSessionsLeft = MAX_TRAININGS_PER_ROUND;
    state.extraTrainingsBought = 0;
  }
  state.lastRating = rating;
  state.bestRating = Math.max(state.bestRating, rating);
  state.ratingSum += rating;
  state.ratingCount += 1;
  if (isLeagueMatch) {
    state.seasonRatingSum += rating;
    state.seasonRatingCount += 1;
  }
  state.form = state.recoveryBuffActive ? '최상' : rating >= 7.8 ? '최상' : rating >= 6.8 ? '좋음' : '보통';
  if (state.recoveryBuffActive && isLeagueMatch) {
    state.recoveryBuffActive = false;
  }

  // Pay weekly wage (friendly pays 35% appearance fee) + owned item/sponsor bonuses
  const itemBonuses = getOwnedItemBonuses(state);
  const baseWagePaidK = isLeagueMatch ? state.wageK : Math.max(2, Math.round(state.wageK * 0.35));
  const wagePaidK = Math.round(baseWagePaidK * itemBonuses.wageMult);
  state.cashK += wagePaidK;

  // Tight, earned SP rewards (playing live matches pays more than quick sim!)
  let spEarned = 0;
  if (isLeagueMatch && !isQuickSim) {
    if (result === 'W') spEarned += 1;
    if (userGoals >= 3) spEarned += 1;
  }
  state.sp += spEarned;

  const oppName = getClubById(oppClubId).displayName;
  state.recentResults.unshift({
    roundLabel: isLeagueMatch ? `S${state.season} R${state.round}${isQuickSim ? ' · 시뮬' : ''}` : '친선전',
    oppName,
    homeScore: homeGoals,
    awayScore: awayGoals,
    userGoals,
    rating,
    result,
  });
  if (state.recentResults.length > 8) state.recentResults.length = 8;

  let seasonEnded = false;
  let wonTitle = false;
  let wonGoldenBoot = false;
  let wonAssistKing = false;
  let seasonSummary: SeasonSummary | null = null;
  const leagueName = getLeagueDisplayName(state.league);

  if (isLeagueMatch && state.round <= state.totalRounds) {
    const roundFixtures = state.fixtures.filter((f) => f.round === state.round && !f.played);
    for (const f of roundFixtures) {
      if (f.homeId === userClubId || f.awayId === userClubId) {
        const isHome = f.homeId === userClubId;
        f.homeGoals = isHome ? homeGoals : awayGoals;
        f.awayGoals = isHome ? awayGoals : homeGoals;
        creditClubScorer(state, oppClubId, awayGoals, true);
        // Credit teammate scorers/assisters for non-user team goals too!
        const extraTeamGoals = Math.max(0, homeGoals - userGoals);
        if (extraTeamGoals > 0) {
          creditClubScorer(state, userClubId, extraTeamGoals, false);
        }
      } else {
        const hc = getClubById(f.homeId);
        const ac = getClubById(f.awayId);
        const [hg, ag] = simulateScore(hc.ovr, ac.ovr);
        f.homeGoals = hg;
        f.awayGoals = ag;
        creditClubScorer(state, f.homeId, hg);
        creditClubScorer(state, f.awayId, ag);
      }
      f.played = true;
      applyMatchToTable(state.table, f.homeId, f.awayId, f.homeGoals!, f.awayGoals!);
    }

    state.round += 1;
    syncWindowTag(state);

    if (state.round > state.totalRounds) {
      seasonEnded = true;
      const rank = getUserRank(state);
      const myRow = state.table[state.clubId];
      const avgRating =
        state.seasonRatingCount > 0
          ? Math.round((state.seasonRatingSum / state.seasonRatingCount) * 10) / 10
          : rating;
      const sortedScorers = getSortedScorers(state);
      const topScorer = sortedScorers[0];
      wonGoldenBoot = Boolean(topScorer?.isUser && (topScorer.goals ?? 0) > 0);
      const sortedAssisters = getSortedAssisters(state);
      const topAssister = sortedAssisters[0];
      const secondAssister = sortedAssisters[1];
      wonAssistKing = Boolean(
        topAssister?.isUser &&
        (topAssister.goals ?? 0) >= 2 &&
        (topAssister.goals > (secondAssister?.goals ?? 0) || (topAssister.goals ?? 0) >= 3)
      );
      const awards: string[] = [];

      // Honest SP bonus: pure quick-sim gets reduced trophy SP compared to playing live!
      const isLiveSeason = state.liveSeasonMatches >= 5;
      let spBonus = 0;
      let prizeK = Math.round(60 * getLeagueTierMult(state.league));

      if (rank === 1) {
        wonTitle = true;
        awards.push(`S${state.season} ${leagueName} 우승`);
        state.trophies.push(`S${state.season} ${leagueName} 우승`);
        spBonus += isLiveSeason ? 3 : 1;
        prizeK += Math.round(220 * getLeagueTierMult(state.league));
      } else if (rank <= 3) {
        awards.push(`S${state.season} ${leagueName} ${rank}위`);
        state.trophies.push(`S${state.season} ${leagueName} ${rank}위`);
        spBonus += isLiveSeason ? 1 : 0;
        prizeK += Math.round(120 * getLeagueTierMult(state.league));
      }
      if (wonGoldenBoot) {
        awards.push(`S${state.season} 득점왕 (${state.seasonGoals}골)`);
        state.trophies.push(`S${state.season} ${leagueName} 득점왕`);
        spBonus += isLiveSeason ? 2 : 1;
        prizeK += Math.round(90 * getLeagueTierMult(state.league));
      }
      if (wonAssistKing) {
        awards.push(`S${state.season} 도움왕 (${state.seasonAssists ?? 0}도움)`);
        state.trophies.push(`S${state.season} ${leagueName} 도움왕`);
        spBonus += isLiveSeason ? 2 : 1;
        prizeK += Math.round(80 * getLeagueTierMult(state.league));
      }

      // Automatic multi-tier promotion & relegation (England 1~4부, Spain 1~2부, Germany 1~3부, Italy 1~2부, France 1~2부!)
      let promotedTo: string | undefined;
      let relegatedTo: string | undefined;
      const promotedClubNames: string[] = [];
      const relegatedClubNames: string[] = [];
      const prInfo = getPromotionRelegationInfo(state.league);
      if (prInfo.promoteTo || prInfo.relegateTo) {
        const sortedIds = getSortedStandings(state).map((r) => r.clubId);
        const overrides: Record<string, string> = { ...(state.leagueOverrides ?? {}) };

        if (prInfo.promoteTo) {
          const slots = Math.min(prInfo.promoteTo.slots, Math.floor(sortedIds.length / 3));
          const upperClubs = getLeagueClubsForState(state, prInfo.promoteTo.league);
          const goingUp = sortedIds.slice(0, slots);
          const goingDown = [...upperClubs]
            .sort((a, b) => (a.ovr + Math.random() * 7) - (b.ovr + Math.random() * 7))
            .slice(0, slots)
            .map((c) => c.id);
          for (const cid of goingUp) {
            overrides[cid] = prInfo.promoteTo.league;
            promotedClubNames.push(getClubById(cid).displayName);
          }
          for (const cid of goingDown) {
            overrides[cid] = state.league;
            relegatedClubNames.push(getClubById(cid).displayName);
          }
          if (goingUp.includes(state.clubId)) {
            promotedTo = getLeagueDisplayName(prInfo.promoteTo.league);
            awards.push(`S${state.season} ${promotedTo} 승격!`);
            state.trophies.push(`S${state.season} ${promotedTo} 승격`);
            spBonus += isLiveSeason ? 2 : 1;
            prizeK += Math.round(150 * getLeagueTierMult(prInfo.promoteTo.league));
          }
        }

        if (prInfo.relegateTo) {
          const slots = Math.min(prInfo.relegateTo.slots, Math.floor(sortedIds.length / 3));
          const lowerClubs = getLeagueClubsForState(state, prInfo.relegateTo.league);
          const goingDown = sortedIds.slice(-slots);
          const goingUp = [...lowerClubs]
            .sort((a, b) => (b.ovr + Math.random() * 7) - (a.ovr + Math.random() * 7))
            .slice(0, slots)
            .map((c) => c.id);
          for (const cid of goingDown) {
            overrides[cid] = prInfo.relegateTo.league;
            relegatedClubNames.push(getClubById(cid).displayName);
          }
          for (const cid of goingUp) {
            overrides[cid] = state.league;
            promotedClubNames.push(getClubById(cid).displayName);
          }
          if (goingDown.includes(state.clubId)) {
            relegatedTo = getLeagueDisplayName(prInfo.relegateTo.league);
            awards.push(`${relegatedTo} 강등`);
          }
        }

        state.leagueOverrides = overrides;
      }

      state.sp += spBonus;
      state.cashK += prizeK;

      const grade: SeasonSummary['grade'] =
        wonTitle || promotedTo || (rank <= 3 && (wonGoldenBoot || wonAssistKing))
          ? 'S'
          : relegatedTo
            ? 'C'
            : rank <= 4 || state.seasonGoals >= 8 || (state.seasonAssists ?? 0) >= 6
              ? 'A'
              : rank <= 8
                ? 'B'
                : 'C';

      const clubName = getClubById(state.clubId).displayName;
      seasonSummary = {
        season: state.season,
        age: state.age,
        leagueName,
        clubName,
        rank,
        w: myRow?.w ?? 0,
        d: myRow?.d ?? 0,
        l: myRow?.l ?? 0,
        pts: myRow?.pts ?? 0,
        userGoals: state.seasonGoals,
        userAssists: state.seasonAssists ?? 0,
        avgRating,
        wonTitle,
        wonGoldenBoot,
        wonAssistKing,
        promotedTo,
        relegatedTo,
        promotedClubNames: promotedClubNames.length ? promotedClubNames : undefined,
        relegatedClubNames: relegatedClubNames.length ? relegatedClubNames : undefined,
        spBonus,
        prizeK,
        liveMatches: state.liveSeasonMatches,
        grade,
        awards,
      };
      state.pendingSeasonSummary = seasonSummary;
      const schedIntl = getScheduledInternationalCompetition(state.season);
      if (!schedIntl || (state.international?.season === state.season && state.international.completed)) {
        const uName = state.scorers.find((s) => s.isUser)?.name ?? 'STRIKER';
        generateSeasonBallonDor(state, uName);
        generateSeasonNxgn50(state, uName, playerOvr);
      }
      state.history.unshift({
        season: state.season,
        age: state.age,
        league: state.league,
        clubId: state.clubId,
        clubName,
        rank,
        w: myRow?.w ?? 0,
        d: myRow?.d ?? 0,
        l: myRow?.l ?? 0,
        pts: myRow?.pts ?? 0,
        userGoals: state.seasonGoals,
        avgRating,
        topScorerWon: wonGoldenBoot,
        trophies: awards,
        promotedTo,
        relegatedTo,
      });
    }
  }

  const curClub = getClubById(state.clubId);
  state.marketValueM = Math.round(
    calcMarketValueM(
      playerOvr,
      state.careerGoals,
      state.trophies.length,
      getAvgRating(state),
      state.league,
      state.age
    ) * itemBonuses.marketValueMult * 10
  ) / 10;
  state.wageK = Math.max(state.wageK, calcWageK(state.marketValueM, curClub.ovr, state.league));
  saveCareerState(state);
  return { spEarned, wagePaidK, rating, seasonEnded, wonTitle, wonGoldenBoot, wonAssistKing, seasonSummary };
}

/** Simulates the user's current round league fixture (lower XP & reduced season trophy SP than live play!) */
export function quickSimCurrentRound(
  state: CareerState,
  playerOvr: number
): { homeGoals: number; awayGoals: number; userGoals: number; userAssists: number; oppName: string; wagePaidK: number; seasonSummary: SeasonSummary | null } | null {
  const next = getNextUserFixture(state);
  if (!next) return null;
  const hc = getClubById(state.clubId);
  const ac = getClubById(next.oppClubId);
  const userBonus = (playerOvr - hc.ovr) * 0.25;
  // Pass the TRUE home team first so simulateScore gives home advantage to the actual host!
  const [rawH, rawA] = next.isHome
    ? simulateScore(hc.ovr + userBonus, ac.ovr)
    : simulateScore(ac.ovr, hc.ovr + userBonus);
  const hg = next.isHome ? rawH : rawA;
  const ag = next.isHome ? rawA : rawH;
  const userGoals =
    hg > 0 && Math.random() < 0.42 + Math.max(0, (playerOvr - 65) * 0.018)
      ? Math.min(hg, 1 + (Math.random() < 0.22 ? 1 : 0))
      : 0;
  const remainingTeamGoals = Math.max(0, hg - userGoals);
  const userAssists = remainingTeamGoals > 0 && Math.random() < 0.45 ? 1 : 0;
  const res = recordCareerMatch(state, state.clubId, next.oppClubId, hg, ag, userGoals, playerOvr, true, true, undefined, userAssists);
  return {
    homeGoals: hg,
    awayGoals: ag,
    userGoals,
    userAssists,
    oppName: ac.displayName,
    wagePaidK: res.wagePaidK,
    seasonSummary: res.seasonSummary,
  };
}

interface OfferSpec {
  id: string;
  minOvr: number;
  minCareerGoals: number;
  minAvgRating: number;
  minTrophies?: number;
  minMatches?: number;
  role: TransferOffer['role'];
  reason: string;
}

const OFFER_LADDER: OfferSpec[] = [
  // Tier 1: K League 1 top rivals (tougher step-up!)
  { id: 'K League 1::FC Seoul', minOvr: 67, minCareerGoals: 4, minAvgRating: 7.0, minMatches: 5, role: '로테이션', reason: '수도권 빅클럽 즉시전력 영입 검토' },
  { id: 'K League 1::Ulsan HD FC', minOvr: 68, minCareerGoals: 5, minAvgRating: 7.1, minMatches: 6, role: '로테이션', reason: 'K리그 강호 우승 도전 공격진 보강' },
  { id: 'K League 1::Jeonbuk Hyundai', minOvr: 68, minCareerGoals: 5, minAvgRating: 7.1, minMatches: 6, role: '로테이션', reason: '전통 명가 주전 경쟁 영입 오퍼' },
  // Tier 2: Stepping-stone European leagues
  { id: 'Scottish Premiership::Celtic', minOvr: 71, minCareerGoals: 8, minAvgRating: 7.3, minMatches: 10, role: '유망주', reason: '유럽 진출 교두보 · 스코틀랜드 명문' },
  { id: 'Eredivisie::Feyenoord', minOvr: 73, minCareerGoals: 11, minAvgRating: 7.4, minTrophies: 1, minMatches: 11, role: '로테이션', reason: '네덜란드 상위권 유럽 대항전 도전' },
  { id: 'EFL Championship::Wolves', minOvr: 74, minCareerGoals: 12, minAvgRating: 7.4, minMatches: 12, role: '로테이션', reason: '잉글랜드 피지컬 무대 승격 도전' },
  { id: 'Bundesliga::1. FSV Mainz 05', minOvr: 76, minCareerGoals: 15, minAvgRating: 7.5, minTrophies: 1, minMatches: 15, role: '로테이션', reason: '분데스리가 5대리그 정착 기회' },
  // Tier 3: Top European challengers / stars
  { id: 'Liga Portugal::FC Porto', minOvr: 78, minCareerGoals: 20, minAvgRating: 7.6, minTrophies: 1, minMatches: 18, role: '주전 핵심', reason: '챔스 단골 포르투갈 전통 강호' },
  { id: 'Trendyol Süper Lig::Beşiktaş', minOvr: 77, minCareerGoals: 18, minAvgRating: 7.5, minMatches: 16, role: '주전 핵심', reason: '튀르키예 명문 공격 에이스 제안' },
  { id: 'MLS::LAFC', minOvr: 78, minCareerGoals: 20, minAvgRating: 7.5, minMatches: 16, role: '주전 핵심', reason: 'MLS 슈퍼스타 파트너 영입 제안' },
  { id: 'LALIGA EA SPORTS::Atlético de Madrid', minOvr: 81, minCareerGoals: 26, minAvgRating: 7.7, minTrophies: 2, minMatches: 22, role: '로테이션', reason: '라리가 톱티어 빅클럽 검증 오퍼' },
  // Tier 4: World-class elite clubs
  { id: 'Bundesliga::FC Bayern München', minOvr: 84, minCareerGoals: 34, minAvgRating: 7.9, minTrophies: 3, minMatches: 28, role: '주전 핵심', reason: '유럽 최정상 분데스리가 절대 강자' },
  { id: 'Premier League::Arsenal', minOvr: 85, minCareerGoals: 36, minAvgRating: 7.9, minTrophies: 3, minMatches: 28, role: '주전 핵심', reason: 'EPL 우승 경쟁 월드클래스 오퍼' },
  { id: 'LALIGA EA SPORTS::FC Barcelona', minOvr: 86, minCareerGoals: 40, minAvgRating: 8.0, minTrophies: 4, minMatches: 30, role: '주전 핵심', reason: '전 세계 최고 무대 캄 노우 입성' },
];

/** Generates earned, requirement-gated club offers with real negotiation odds */
export function getTransferOffers(state: CareerState, playerOvr: number): TransferOffer[] {
  const win = syncWindowTag(state);
  const current = state.clubId;
  const avgR = getAvgRating(state);
  const seasonAvgR = getSeasonAvgRating(state);
  const bestR = Math.max(avgR, state.seasonRatingCount >= 3 ? seasonAvgR : 0);
  const isOpenWindow = win.open;
  // Block transfers during the same season you signed OR after renewing your contract this season!
  const contractLocked =
    state.contractRenewedSeason === state.season ||
    (state.joinedSeason === state.season &&
      state.round <= state.totalRounds &&
      !(isOpenWindow && state.round === 1 && state.seasonMatchesPlayed === 0) &&
      !(isOpenWindow && state.matchesPlayed >= 4));

  // Show a smart 6-club slice centered around the player's current progression tier
  const candidates = OFFER_LADDER.filter((spec) => spec.id !== current && ALL_CLUBS.some((c) => c.id === spec.id));
  const sorted = [...candidates].sort((a, b) => {
    const da = Math.abs(a.minOvr - (playerOvr + 2));
    const db = Math.abs(b.minOvr - (playerOvr + 2));
    return da - db;
  });
  // Keep reachable + aspirational clubs (sort finally by minOvr ascending)
  const picked = sorted.slice(0, 6).sort((a, b) => a.minOvr - b.minOvr);

  return picked.map((spec) => {
    const club = getClubById(spec.id);
    const reqs: TransferRequirement[] = [
      { label: 'OVR', met: playerOvr >= spec.minOvr, current: `${playerOvr}`, target: `${spec.minOvr}+` },
      { label: '통산 골', met: state.careerGoals >= spec.minCareerGoals, current: `${state.careerGoals}`, target: `${spec.minCareerGoals}+` },
      { label: '평점', met: bestR >= spec.minAvgRating, current: state.ratingCount > 0 ? bestR.toFixed(1) : '-', target: `${spec.minAvgRating.toFixed(1)}+` },
    ];
    if (spec.minMatches) {
      reqs.push({
        label: '출전',
        met: state.matchesPlayed >= spec.minMatches,
        current: `${state.matchesPlayed}경기`,
        target: `${spec.minMatches}경기+`,
      });
    }
    if (spec.minTrophies) {
      reqs.push({
        label: '트로피',
        met: state.trophies.length >= spec.minTrophies,
        current: `${state.trophies.length}개`,
        target: `${spec.minTrophies}개+`,
      });
    }

    const allMet = reqs.every((r) => r.met);
    const ovrMargin = playerOvr - spec.minOvr;
    const goalMargin = (state.careerGoals - spec.minCareerGoals) * 1.4;
    const ratingMargin = (bestR - spec.minAvgRating) * 28;
    const agentBonus = getOwnedItemBonuses(state).transferChanceBonus;
    const rawChance = Math.round(52 + ovrMargin * 8 + goalMargin + ratingMargin + agentBonus);
    const acceptChance = allMet ? Math.max(48, Math.min(98, rawChance)) : 0;
    const isOfficialOffer = allMet && acceptChance >= 84;
    const wageK = Math.max(
      state.wageK + 4,
      calcWageK(
        Math.max(
          state.marketValueM,
          calcMarketValueM(Math.max(playerOvr, spec.minOvr), state.careerGoals, state.trophies.length, bestR, club.league, state.age)
        ),
        club.ovr,
        club.league
      )
    );
    const transferFeeM = Math.round(state.marketValueM * (1.05 + (isOfficialOffer ? 0.12 : 0)) * 10) / 10;
    const signingBonusK = Math.round(wageK * (isOfficialOffer ? 5.5 : 3.5));

    return {
      club,
      leagueName: getLeagueDisplayName(club.league),
      transferFeeM,
      wageK,
      signingBonusK,
      role: playerOvr >= club.ovr + 2 ? '주전 핵심' : spec.role,
      reason: spec.reason,
      requirements: reqs,
      allMet,
      acceptChance,
      isOfficialOffer,
      rejected: state.rejectedClubIds.includes(club.id),
      contractLocked,
    };
  });
}

function completeTransferMove(
  state: CareerState,
  targetClub: RealClub,
  wageK: number,
  signingBonusK: number,
  playerOvr: number,
  userName: string,
  headline: string
): TransferAttemptResult {
  const wasOffseasonEnd = state.round > state.totalRounds;
  const wasPreseason = state.round === 1 && state.seasonMatchesPlayed === 0 && state.season > 1;
  if (wasOffseasonEnd) {
    state.season += 1;
    state.age = (typeof state.age === 'number' ? state.age : STARTING_PLAYER_AGE) + 1;
    state.sp += getOwnedItemBonuses(state).seasonSpBonus;
  }

  state.wageK = wageK;
  state.cashK += signingBonusK;
  state.joinedSeason = state.season;
  // Once you complete a transfer this season, lock the transfer market so it never immediately refreshes with new offers!
  state.contractRenewedSeason = state.season;
  state.rejectedClubIds = [];
  state.incomingOfferIds = [];
  state.incomingOffersTag = '';
  initLeagueSeason(state, targetClub.id, userName);
  const leagueName = getLeagueDisplayName(state.league);
  state.marketValueM = Math.round(
    calcMarketValueM(
      playerOvr,
      state.careerGoals,
      state.trophies.length,
      getAvgRating(state),
      state.league,
      state.age
    ) *
      getOwnedItemBonuses(state).marketValueMult *
      10
  ) / 10;
  syncWindowTag(state);
  saveCareerState(state);

  const note = wasOffseasonEnd || wasPreseason
    ? `시즌 ${state.season} ${leagueName} 개막 준비 완료!`
    : `겨울 이적 완료! ${leagueName} 새 리그 일정(R1~R${state.totalRounds})으로 편입되었습니다.`;

  return {
    ok: true,
    club: targetClub,
    signingBonusK,
    reason: `${targetClub.displayName} ${headline}! 계약금 ${formatMoneyK(signingBonusK)} · 주급 €${wageK}K`,
    seasonResetNote: note,
  };
}

/** Generates 2–4 real incoming offers from clubs genuinely interested in signing you this window */
export function getIncomingOffers(state: CareerState, playerOvr: number): TransferOffer[] {
  if (state.contractRenewedSeason === state.season) {
    return [];
  }
  const win = syncWindowTag(state);
  const avgR = getAvgRating(state);
  const seasonAvgR = getSeasonAvgRating(state);
  const bestR = Math.max(avgR, state.seasonRatingCount >= 2 ? seasonAvgR : 0);

  // Pick & cache incoming clubs per transfer window so the list stays stable across tab refreshes!
  if (win.open && (state.incomingOffersTag !== win.tag || !state.incomingOfferIds || state.incomingOfferIds.length === 0)) {
    const targetOvrCenter = playerOvr + (bestR >= 7.4 ? 3 : bestR >= 7.0 ? 1 : -1) + (state.seasonGoals >= 6 ? 2 : 0);
    const pool = ALL_CLUBS.filter((c) => {
      if (c.id === state.clubId) return false;
      return Math.abs(c.ovr - targetOvrCenter) <= 6;
    });
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    const count = bestR >= 7.4 || state.seasonGoals >= 8 ? 4 : bestR >= 6.8 ? 3 : 2;
    state.incomingOfferIds = shuffled.slice(0, Math.min(count, shuffled.length)).map((c) => c.id);
    state.incomingOffersTag = win.tag;
    saveCareerState(state);
  }

  const ids = win.open ? (state.incomingOfferIds ?? []) : [];
  return ids
    .filter((id) => id !== state.clubId && ALL_CLUBS.some((c) => c.id === id))
    .map((id) => {
      const club = getClubById(id);
      const activeLg = getActiveLeagueForClub(state, club.id);
      const wageK = Math.max(
        state.wageK + 2,
        calcWageK(
          Math.max(
            state.marketValueM,
            calcMarketValueM(playerOvr, state.careerGoals, state.trophies.length, bestR, activeLg, state.age)
          ),
          club.ovr,
          activeLg
        )
      );
      const role: TransferOffer['role'] =
        playerOvr >= club.ovr + 2 ? '주전 핵심' : playerOvr >= club.ovr - 2 ? '로테이션' : '유망주';
      const signingBonusK = Math.round(wageK * 4.5);
      const transferFeeM = Math.round(state.marketValueM * 1.08 * 10) / 10;
      return {
        club,
        leagueName: getLeagueDisplayName(activeLg),
        transferFeeM,
        wageK,
        signingBonusK,
        role,
        reason:
          club.ovr > getClubById(state.clubId).ovr
            ? '상위 구단에서 직접 영입 오퍼를 보내왔습니다!'
            : '꾸준한 출전을 보장하며 공식 영입 제안을 보냈습니다.',
        requirements: [],
        allMet: true,
        acceptChance: 100,
        isOfficialOffer: true,
        rejected: false,
        contractLocked: false,
      };
    });
}

/** Accepts an incoming offer — 100% guaranteed since that club approached YOU! */
export function acceptIncomingOffer(
  state: CareerState,
  targetClubId: string,
  playerOvr: number,
  userName: string
): TransferAttemptResult {
  if (state.contractRenewedSeason === state.season) {
    return { ok: false, reason: `시즌 ${state.season} 잔류 · 재계약을 완료해 이번 시즌 이적시장이 마감되었습니다.` };
  }
  const win = syncWindowTag(state);
  if (!win.open) {
    return { ok: false, reason: `이적시장 마감 중입니다. (${win.detail})` };
  }
  const offer = getIncomingOffers(state, playerOvr).find((o) => o.club.id === targetClubId);
  if (!offer) {
    return { ok: false, reason: '도착한 오퍼 목록에 없는 구단입니다.' };
  }
  return completeTransferMove(state, offer.club, offer.wageK, offer.signingBonusK, playerOvr, userName, '이적 완료');
}

/** Computes honest LOW success odds for a once-per-season self-pitch (역오퍼) to ANY club! */
export function calcCounterOfferChance(state: CareerState, targetClubId: string, playerOvr: number): number {
  const club = getClubById(targetClubId);
  const gap = club.ovr - playerOvr;
  const avgR = getAvgRating(state);
  const formBonus = avgR >= 7.6 ? 6 : avgR >= 7.2 ? 3 : avgR < 6.5 ? -3 : 0;
  const goalBonus = Math.min(5, Math.floor(state.careerGoals / 10));
  const agentBonus = Math.round(getOwnedItemBonuses(state).transferChanceBonus * 0.5);

  let base: number;
  if (gap >= 12) base = 4;
  else if (gap >= 8) base = 9;
  else if (gap >= 4) base = 16;
  else if (gap >= 0) base = 24;
  else if (gap >= -4) base = 38;
  else base = 52;

  return Math.max(2, Math.min(65, base + formBonus + goalBonus + agentBonus));
}

/** Sends a once-per-season self-pitch (역오퍼) to ANY chosen club with low realistic acceptance odds! */
export function attemptCounterOffer(
  state: CareerState,
  targetClubId: string,
  playerOvr: number,
  userName: string
): TransferAttemptResult {
  if (state.contractRenewedSeason === state.season) {
    return { ok: false, reason: `시즌 ${state.season} 잔류 · 재계약을 완료해 이번 시즌 이적시장이 마감되었습니다.` };
  }
  if (targetClubId === state.clubId) {
    return { ok: false, reason: '현재 소속 구단에는 역오퍼를 보낼 수 없습니다.' };
  }
  if (state.counterOfferUsedSeason === state.season) {
    return { ok: false, reason: `시즌 ${state.season} 역오퍼 기회(1회)를 이미 사용했습니다.` };
  }

  const club = getClubById(targetClubId);
  const chance = calcCounterOfferChance(state, targetClubId, playerOvr);
  // Consume the once-per-season counter-offer attempt regardless of outcome!
  state.counterOfferUsedSeason = state.season;

  const roll = Math.random() * 100;
  if (roll >= chance) {
    saveCareerState(state);
    return {
      ok: false,
      club,
      reason: `${club.displayName} 역오퍼 거절! (성공률 ${chance}%) 구단에서 영입을 거부했습니다. 이번 시즌 역오퍼 기회 소진.`,
    };
  }

  const activeLg = getActiveLeagueForClub(state, club.id);
  const wageK = Math.max(
    state.wageK + 2,
    calcWageK(
      Math.max(
        state.marketValueM,
        calcMarketValueM(playerOvr, state.careerGoals, state.trophies.length, getAvgRating(state), activeLg, state.age)
      ),
      club.ovr,
      activeLg
    )
  );
  const signingBonusK = Math.round(wageK * 4.0);
  return completeTransferMove(state, club, wageK, signingBonusK, playerOvr, userName, `역오퍼 극적 성사 (${chance}%)`);
}

/** Renews contract with current club once per season (loyalty bonus + wage bump!) */
export function renewCurrentContract(
  state: CareerState,
  playerOvr: number
): { ok: boolean; reason: string; bonusK?: number; newWageK?: number } {
  if (state.contractRenewedSeason === state.season) {
    return { ok: false, reason: `시즌 ${state.season} 재계약은 이미 완료했습니다.` };
  }
  const club = getClubById(state.clubId);
  const avgR = getAvgRating(state);
  const raisePct = avgR >= 7.5 || state.seasonGoals >= 8 ? 0.22 : avgR >= 7.0 ? 0.14 : 0.08;
  const newWageK = Math.max(state.wageK + 2, Math.round(state.wageK * (1 + raisePct)));
  const bonusK = Math.round(newWageK * (3.5 + (playerOvr >= club.ovr ? 1.5 : 0)));

  state.wageK = newWageK;
  state.cashK += bonusK;
  state.contractRenewedSeason = state.season;
  state.joinedSeason = state.season;
  saveCareerState(state);

  return {
    ok: true,
    bonusK,
    newWageK,
    reason: `${club.displayName} 재계약 완료! 주급 €${newWageK}K · 잔류 보너스 ${formatMoneyK(bonusK)}`,
  };
}

/** Tough transfer negotiation — checks window, contract lock, requirements, and rejection odds! */
export function attemptTransfer(
  state: CareerState,
  targetClubId: string,
  playerOvr: number,
  userName: string
): TransferAttemptResult {
  if (state.contractRenewedSeason === state.season) {
    return { ok: false, reason: `시즌 ${state.season} 잔류 · 재계약을 완료해 이번 시즌 이적시장이 마감되었습니다.` };
  }
  const win = syncWindowTag(state);
  if (!win.open) {
    return { ok: false, reason: `이적시장 마감 중입니다. (${win.detail})` };
  }
  const offer = getTransferOffers(state, playerOvr).find((o) => o.club.id === targetClubId);
  if (!offer) {
    return { ok: false, reason: '유효하지 않은 이적 제안입니다.' };
  }
  if (offer.contractLocked) {
    return { ok: false, reason: '이적 첫 시즌 계약이 묶여 있어 이번 시즌 종료 후 이적할 수 있습니다.' };
  }
  if (offer.rejected) {
    return { ok: false, reason: `${offer.club.displayName} 측에서 이미 거절했습니다. 다음 이적시장에 재도전하세요.` };
  }
  if (!offer.allMet) {
    return { ok: false, reason: `${offer.club.displayName}의 영입 조건을 아직 충족하지 못했습니다.` };
  }

  // Real negotiation roll! Barely meeting requirements can end in rejection.
  const roll = Math.random() * 100;
  if (roll >= offer.acceptChance) {
    state.rejectedClubIds.push(targetClubId);
    saveCareerState(state);
    return {
      ok: false,
      club: offer.club,
      reason: `${offer.club.displayName} 협상 결렬! (성공률 ${offer.acceptChance}%) 이적료·경쟁력 검토 끝에 영입이 보류되었습니다.`,
    };
  }

  return completeTransferMove(state, offer.club, offer.wageK, offer.signingBonusK, playerOvr, userName, '이적 성공');
}

/**
 * Starts or restarts an independent Mini-Swiss Champions League (36 teams, 3 league rounds + Top 16 KO).
 * Does not touch domestic league fixtures, table, round, or scorers.
 */
export function startUclCampaign(state: CareerState): UclState | null {
  if (!isEuropeanUclLeague(state.league)) {
    state.ucl = undefined;
    saveCareerState(state);
    return null;
  }
  const ucl = createUclState(state.season, state.clubId);
  state.ucl = ucl;
  saveCareerState(state);
  return ucl;
}

/**
 * Silently ensures European clubs have an active Champions League campaign
 * (cleaning up non-European clubs like FC Seoul), and automatically starts
 * Asian Cup / World Cup when the user qualifies for national team call-up.
 */
export function ensureAutoCampaigns(
  state: CareerState,
  userPosition: 'ST' | 'LW' | 'RW' | 'CAM' | 'CM',
  userOvr: number
): void {
  let changed = false;
  if (isEuropeanUclLeague(state.league)) {
    if (!state.ucl || state.ucl.season !== state.season || state.ucl.userClubId !== state.clubId) {
      state.ucl = createUclState(state.season, state.clubId);
      changed = true;
    }
  } else if (state.ucl) {
    state.ucl = undefined;
    changed = true;
  }

  const scheduledIntl = getScheduledInternationalCompetition(state.season);
  if (scheduledIntl && (!state.international || state.international.season !== state.season)) {
    const callUp = isUserCalledUpToNationalTeam(userPosition, userOvr, USER_DEFAULT_NATION_CODE);
    if (callUp.calledUp) {
      const intl = createInternationalState(state.season, scheduledIntl, USER_DEFAULT_NATION_CODE);
      intl.userCalledUp = callUp.calledUp;
      intl.callUpRank = callUp.rank;
      intl.callUpCutoff = callUp.cutoff;
      intl.callUpPoolLabel = callUp.poolLabel;
      state.international = intl;
      if (scheduledIntl === 'asian_cup') {
        state.otherContinental = simulateOtherContinentalCups(state.season);
      }
      changed = true;
    }
  }

  if (changed) {
    saveCareerState(state);
  }
}

export function awardUclTrophyIfChampion(state: CareerState): boolean {
  if (!state.ucl || state.ucl.phase !== 'champion') return false;
  const label = `S${state.ucl.season} UEFA 챔스 우승`;
  if (!state.trophies.includes(label)) {
    state.trophies.push(label);
    state.cashK += 500;
    state.sp += 2;
    saveCareerState(state);
    return true;
  }
  return false;
}

export function startInternationalCampaign(
  state: CareerState,
  callUp?: { calledUp: boolean; rank: number; cutoff: number; poolLabel: string }
): InternationalState | null {
  const scheduled = getScheduledInternationalCompetition(state.season);
  if (!scheduled) return null;
  const intl = createInternationalState(state.season, scheduled, USER_DEFAULT_NATION_CODE);
  if (callUp) {
    intl.userCalledUp = callUp.calledUp;
    intl.callUpRank = callUp.rank;
    intl.callUpCutoff = callUp.cutoff;
    intl.callUpPoolLabel = callUp.poolLabel;
  }
  state.international = intl;
  if (scheduled === 'asian_cup') {
    state.otherContinental = simulateOtherContinentalCups(state.season);
  }
  saveCareerState(state);
  return intl;
}

export function awardInternationalTrophyIfChampion(state: CareerState): boolean {
  const intl = state.international;
  if (!intl || intl.phase !== 'champion') return false;
  const label =
    intl.competition === 'world_cup'
      ? `S${intl.season} FIFA 월드컵 우승`
      : `S${intl.season} AFC 아시안컵 우승`;
  if (!state.trophies.includes(label)) {
    state.trophies.push(label);
    state.cashK += intl.competition === 'world_cup' ? 800 : 350;
    state.sp += intl.competition === 'world_cup' ? 3 : 2;
    saveCareerState(state);
    return true;
  }
  return false;
}

/**
 * Advances the active off-season international tournament by one round.
 * Automatically awards trophies and saves state.
 */
export function advanceInternationalRound(
  state: CareerState,
  userName?: string,
  userOvr?: number
): {
  userResultLabel: string;
  completed: boolean;
  ballonDorGenerated: boolean;
  nxgnGenerated: boolean;
} | null {
  if (!state.international || state.international.completed) return null;
  const res = simulateInternationalRound(state.international);
  let ballonDorGenerated = false;
  let nxgnGenerated = false;
  if (res.completed) {
    awardInternationalTrophyIfChampion(state);
    // Only finalize Ballon d'Or / NXGN when the league season has finished so mid-season tournaments
    // don't lock in partial goals/assists or mid-season league standings.
    const leagueFinished =
      Boolean(state.pendingSeasonSummary) ||
      state.round > state.totalRounds ||
      state.seasonMatchesPlayed >= state.totalRounds;
    if (userName && leagueFinished) {
      generateSeasonBallonDor(state, userName);
      ballonDorGenerated = true;
      if (typeof userOvr === 'number') {
        generateSeasonNxgn50(state, userName, userOvr);
        nxgnGenerated = true;
      }
    }
  }
  saveCareerState(state);
  return { ...res, ballonDorGenerated, nxgnGenerated };
}

export function generateSeasonBallonDor(state: CareerState, userName: string): BallonDorCandidate[] {
  const scheduled = getScheduledInternationalCompetition(state.season);
  if (
    scheduled === 'asian_cup' &&
    (!state.otherContinental || state.otherContinental.season !== state.season)
  ) {
    state.otherContinental = simulateOtherContinentalCups(state.season);
  }
  const userRank = getUserRank(state);
  const safeRank = userRank > 0 ? userRank : 10;
  if (!state.globalSeasonSim || state.globalSeasonSim.season !== state.season) {
    state.globalSeasonSim = createPersistedGlobalSeasonSim(
      state.season,
      state.league,
      state.clubId,
      safeRank
    );
  }
  const avgRating =
    state.seasonRatingCount > 0
      ? state.seasonRatingSum / state.seasonRatingCount
      : state.ratingCount > 0
        ? state.ratingSum / state.ratingCount
        : 6.7;
  const { ranking, userEntry } = computeBallonDorRanking({
    userName,
    userClubId: state.clubId,
    userLeague: state.league,
    userLeagueRank: safeRank,
    userGoals: state.seasonGoals,
    userAssists: state.seasonAssists,
    userRating: avgRating,
    userNationCode: USER_DEFAULT_NATION_CODE,
    ucl: state.ucl?.season === state.season ? state.ucl : undefined,
    international: state.international?.season === state.season ? state.international : undefined,
    otherContinental:
      state.otherContinental?.season === state.season ? state.otherContinental : undefined,
    persistedSim: state.globalSeasonSim,
    topN: 30,
  });
  state.ballonDorRanking = ranking;
  state.ballonDorSeason = state.season;
  if (userEntry && userEntry.rank === 1) {
    const label = `S${state.season} 발롱도르 수상`;
    if (!state.trophies.includes(label)) {
      state.trophies.push(label);
    }
  }
  saveCareerState(state);
  return ranking;
}

export function generateSeasonNxgn50(
  state: CareerState,
  userName: string,
  userOvr: number
): NxgnEntry[] {
  const scheduled = getScheduledInternationalCompetition(state.season);
  if (
    scheduled === 'asian_cup' &&
    (!state.otherContinental || state.otherContinental.season !== state.season)
  ) {
    state.otherContinental = simulateOtherContinentalCups(state.season);
  }
  const avgRating = state.ratingCount > 0 ? state.ratingSum / state.ratingCount : 6.7;
  const { ranking, eligible } = computeNxgn50Ranking({
    season: state.season,
    userName,
    userClubId: state.clubId,
    userLeague: state.league,
    userAge: state.age,
    userOvr,
    userCareerGoals: state.careerGoals,
    userAvgRating: avgRating,
    userNationCode: USER_DEFAULT_NATION_CODE,
    international: state.international?.season === state.season ? state.international : undefined,
    otherContinental:
      state.otherContinental?.season === state.season ? state.otherContinental : undefined,
  });
  state.nxgnRanking = ranking;
  state.nxgnSeason = state.season;
  state.nxgnEligible = eligible;
  saveCareerState(state);
  return ranking;
}
