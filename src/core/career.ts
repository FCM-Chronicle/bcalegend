import {
  ALL_CLUBS,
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
}

export interface SeasonSummary {
  season: number;
  leagueName: string;
  clubName: string;
  rank: number;
  w: number;
  d: number;
  l: number;
  pts: number;
  userGoals: number;
  avgRating: number;
  wonTitle: boolean;
  wonGoldenBoot: boolean;
  spBonus: number;
  prizeK: number;
  liveMatches: number;
  grade: 'S' | 'A' | 'B' | 'C';
  awards: string[];
}

export interface CareerState {
  season: number;
  league: string;
  round: number; // 1..totalRounds (upcoming round; totalRounds + 1 = season finished)
  totalRounds: number;
  clubId: string;
  joinedSeason: number;
  sp: number;
  wageK: number; // weekly wage in €K
  cashK: number; // cumulative personal funds in €K
  coachCampsUsed: number; // per-season cap (2)
  matchesPlayed: number;
  seasonMatchesPlayed: number;
  liveSeasonMatches: number; // real played league matches this season
  wins: number;
  draws: number;
  losses: number;
  seasonGoals: number;
  careerGoals: number;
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
  recentResults: RecentMatchLog[];
  history: SeasonArchiveEntry[];
  rejectedClubIds: string[];
  lastTransferWindowTag: string;
  pendingSeasonSummary: SeasonSummary | null;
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
const CAREER_STORAGE_KEY = 'soccer3d_career_state_v4';
const LEGACY_STORAGE_KEY = 'soccer3d_career_state_v3';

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

/** Smooth Transfermarkt-style curve with ZERO cliff and ZERO season-reset drop */
export function calcMarketValueM(
  ovr: number,
  careerGoals: number,
  trophies: number,
  avgRating = 6.8,
  league = 'K League 1'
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
  const val = (base + goalBonusM) * leagueMult * ratingMult * trophyMult;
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
  const leagueClubs = getClubsByLeague(club.league);
  const ids = leagueClubs.map((c) => c.id);
  const totalRounds = getRoundsForLeague(leagueClubs.length);

  state.clubId = club.id;
  state.league = club.league;
  state.totalRounds = totalRounds;
  state.round = 1;
  state.seasonMatchesPlayed = 0;
  state.liveSeasonMatches = 0;
  state.seasonGoals = 0;
  state.seasonRatingSum = 0;
  state.seasonRatingCount = 0;
  state.coachCampsUsed = 0;
  state.table = emptyTable(ids);
  state.fixtures = buildRoundRobinFixtures(ids, totalRounds);
  state.scorers = seedLeagueScorers(leagueClubs, club.id, userName);
  state.pendingSeasonSummary = null;
}

export function createInitialCareer(clubId: string, userName = 'STRIKER'): CareerState {
  const fallbackIds = KLEAGUE_CLUBS.map((c) => c.id);
  const safeClubId = fallbackIds.includes(clubId) ? clubId : fallbackIds[0];
  const club = getClubById(safeClubId);
  const startVal = calcMarketValueM(64, 0, 0, 6.8, club.league);
  const startWage = calcWageK(startVal, club.ovr, club.league);

  const state: CareerState = {
    season: 1,
    league: club.league,
    round: 1,
    totalRounds: TOTAL_SEASON_ROUNDS,
    clubId: club.id,
    joinedSeason: 1,
    sp: 2,
    wageK: startWage,
    cashK: 60, // modest signing pocket money
    coachCampsUsed: 0,
    matchesPlayed: 0,
    seasonMatchesPlayed: 0,
    liveSeasonMatches: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    seasonGoals: 0,
    careerGoals: 0,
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
    recentResults: [],
    history: [],
    rejectedClubIds: [],
    lastTransferWindowTag: 'S1-start',
    pendingSeasonSummary: null,
  };
  initLeagueSeason(state, safeClubId, userName);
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
      clubId: club.id,
      league: parsed.league ?? club.league,
      joinedSeason: parsed.joinedSeason ?? parsed.season ?? 1,
      careerGoals: Math.max(parsed.careerGoals ?? 0, parsed.seasonGoals ?? 0),
      liveSeasonMatches: parsed.liveSeasonMatches ?? Math.min(parsed.seasonMatchesPlayed ?? 0, 0),
      cashK: parsed.cashK ?? 60 + (parsed.matchesPlayed ?? 0) * 10,
      coachCampsUsed: parsed.coachCampsUsed ?? 0,
      rejectedClubIds: parsed.rejectedClubIds ?? [],
      lastTransferWindowTag: parsed.lastTransferWindowTag ?? `S${parsed.season ?? 1}-legacy`,
      history: parsed.history ?? [],
      pendingSeasonSummary: parsed.pendingSeasonSummary ?? null,
    };

    if (!hasValidLeague) {
      initLeagueSeason(merged, club.id, userName);
    } else {
      merged.totalRounds = Math.max(1, ...merged.fixtures.map((f) => f.round));
      if (!merged.scorers?.length) {
        merged.scorers = seedLeagueScorers(getClubsByLeague(merged.league), merged.clubId, userName);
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

export function syncUserScorerMeta(state: CareerState, userName: string, clubId: string): void {
  const me = state.scorers.find((s) => s.isUser);
  if (me) {
    me.name = userName;
    me.clubId = clubId;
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
  if (!entry) return;
  for (let i = 0; i < goals; i++) {
    if (Math.random() < 0.52) entry.goals += 1;
  }
}

export function startNextSeason(state: CareerState, userName = 'STRIKER'): void {
  state.season += 1;
  state.rejectedClubIds = [];
  initLeagueSeason(state, state.clubId, userName);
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
  isQuickSim = false
): {
  spEarned: number;
  wagePaidK: number;
  rating: number;
  seasonEnded: boolean;
  wonTitle: boolean;
  seasonSummary: SeasonSummary | null;
} {
  state.matchesPlayed += 1;
  state.seasonGoals += userGoals;
  state.careerGoals += userGoals;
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

  let rating = 6.2 + userGoals * 0.9 + (result === 'W' ? 0.7 : result === 'D' ? 0.15 : -0.35);
  rating = Math.max(5.5, Math.min(10.0, Math.round(rating * 10) / 10));
  state.lastRating = rating;
  state.bestRating = Math.max(state.bestRating, rating);
  state.ratingSum += rating;
  state.ratingCount += 1;
  if (isLeagueMatch) {
    state.seasonRatingSum += rating;
    state.seasonRatingCount += 1;
  }
  state.form = rating >= 7.8 ? '최상' : rating >= 6.8 ? '좋음' : '보통';

  // Pay weekly wage (friendly pays 35% appearance fee)
  const wagePaidK = isLeagueMatch ? state.wageK : Math.max(2, Math.round(state.wageK * 0.35));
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
    roundLabel: isLeagueMatch ? `S${state.season} R${state.round}${isQuickSim ? '⚡' : ''}` : '친선전',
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
      const topScorer = getSortedScorers(state)[0];
      const wonGoldenBoot = Boolean(topScorer?.isUser && (topScorer.goals ?? 0) > 0);
      const awards: string[] = [];

      // Honest SP bonus: pure quick-sim gets reduced trophy SP compared to playing live!
      const isLiveSeason = state.liveSeasonMatches >= 5;
      let spBonus = 0;
      let prizeK = Math.round(60 * getLeagueTierMult(state.league));

      if (rank === 1) {
        wonTitle = true;
        awards.push(`S${state.season} ${leagueName} 우승 🏆`);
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
        awards.push(`S${state.season} 득점왕 👟 (${state.seasonGoals}골)`);
        state.trophies.push(`S${state.season} ${leagueName} 득점왕`);
        spBonus += isLiveSeason ? 2 : 1;
        prizeK += Math.round(90 * getLeagueTierMult(state.league));
      }

      state.sp += spBonus;
      state.cashK += prizeK;

      const grade: SeasonSummary['grade'] =
        wonTitle || (rank <= 3 && wonGoldenBoot)
          ? 'S'
          : rank <= 4 || state.seasonGoals >= 8
            ? 'A'
            : rank <= 8
              ? 'B'
              : 'C';

      const clubName = getClubById(state.clubId).displayName;
      seasonSummary = {
        season: state.season,
        leagueName,
        clubName,
        rank,
        w: myRow?.w ?? 0,
        d: myRow?.d ?? 0,
        l: myRow?.l ?? 0,
        pts: myRow?.pts ?? 0,
        userGoals: state.seasonGoals,
        avgRating,
        wonTitle,
        wonGoldenBoot,
        spBonus,
        prizeK,
        liveMatches: state.liveSeasonMatches,
        grade,
        awards,
      };
      state.pendingSeasonSummary = seasonSummary;
      state.history.unshift({
        season: state.season,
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
      });
    }
  }

  const curClub = getClubById(state.clubId);
  state.marketValueM = calcMarketValueM(
    playerOvr,
    state.careerGoals,
    state.trophies.length,
    getAvgRating(state),
    state.league
  );
  state.wageK = Math.max(state.wageK, calcWageK(state.marketValueM, curClub.ovr, state.league));
  saveCareerState(state);
  return { spEarned, wagePaidK, rating, seasonEnded, wonTitle, seasonSummary };
}

/** Simulates the user's current round league fixture (lower XP & reduced season trophy SP than live play!) */
export function quickSimCurrentRound(
  state: CareerState,
  playerOvr: number
): { homeGoals: number; awayGoals: number; userGoals: number; oppName: string; wagePaidK: number; seasonSummary: SeasonSummary | null } | null {
  const next = getNextUserFixture(state);
  if (!next) return null;
  const hc = getClubById(state.clubId);
  const ac = getClubById(next.oppClubId);
  const userBonus = (playerOvr - hc.ovr) * 0.25;
  const [hg, ag] = simulateScore(hc.ovr + userBonus, ac.ovr);
  const userGoals =
    hg > 0 && Math.random() < 0.42 + Math.max(0, (playerOvr - 65) * 0.018)
      ? Math.min(hg, 1 + (Math.random() < 0.22 ? 1 : 0))
      : 0;
  const res = recordCareerMatch(state, state.clubId, next.oppClubId, hg, ag, userGoals, playerOvr, true, true);
  return {
    homeGoals: hg,
    awayGoals: ag,
    userGoals,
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
  syncWindowTag(state);
  const current = state.clubId;
  const avgR = getAvgRating(state);
  const seasonAvgR = getSeasonAvgRating(state);
  const bestR = Math.max(avgR, state.seasonRatingCount >= 3 ? seasonAvgR : 0);
  const contractLocked = state.joinedSeason === state.season && state.round <= state.totalRounds;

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
    const rawChance = Math.round(52 + ovrMargin * 8 + goalMargin + ratingMargin);
    const acceptChance = allMet ? Math.max(48, Math.min(98, rawChance)) : 0;
    const isOfficialOffer = allMet && acceptChance >= 84;
    const wageK = Math.max(
      state.wageK + 4,
      calcWageK(Math.max(state.marketValueM, calcMarketValueM(Math.max(playerOvr, spec.minOvr), state.careerGoals, state.trophies.length, bestR, club.league)), club.ovr, club.league)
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

/** Tough transfer negotiation — checks window, contract lock, requirements, and rejection odds! */
export function attemptTransfer(
  state: CareerState,
  targetClubId: string,
  playerOvr: number,
  userName: string
): TransferAttemptResult {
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

  // Accepted! Move player cleanly into the target club's ACTUAL league.
  const wasOffseasonEnd = state.round > state.totalRounds;
  const wasPreseason = state.round === 1 && state.seasonMatchesPlayed === 0 && state.season > 1;
  if (wasOffseasonEnd) {
    state.season += 1;
  }

  state.wageK = offer.wageK;
  state.cashK += offer.signingBonusK;
  state.joinedSeason = state.season;
  state.rejectedClubIds = [];
  initLeagueSeason(state, offer.club.id, userName);
  state.marketValueM = calcMarketValueM(
    playerOvr,
    state.careerGoals,
    state.trophies.length,
    getAvgRating(state),
    state.league
  );
  syncWindowTag(state);
  saveCareerState(state);

  const note = wasOffseasonEnd || wasPreseason
    ? `시즌 ${state.season} ${offer.leagueName} 개막 준비 완료!`
    : `겨울 이적 완료! ${offer.leagueName} 새 리그 일정(R1~R${state.totalRounds})으로 편입되었습니다.`;

  return {
    ok: true,
    club: offer.club,
    signingBonusK: offer.signingBonusK,
    reason: `${offer.club.displayName} 이적 성공! 계약금 ${formatMoneyK(offer.signingBonusK)} · 주급 €${offer.wageK}K`,
    seasonResetNote: note,
  };
}
