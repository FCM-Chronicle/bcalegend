import { ALL_CLUBS, ALL_LEAGUES, getClubById, getClubsByLeague, type RealClub } from '../data/realTeams';
import type { UclState } from './ucl';
import {
  getBallonDorIntlBonus,
  getNxgnIntlBonus,
  resolveNationCode,
  USER_DEFAULT_NATION_CODE,
  type InternationalState,
  type IntlNationResult,
  type OtherContinentalSimResult,
} from './international';

export interface SimLeagueStanding {
  clubId: string;
  rank: number;
  played: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  pts: number;
}

export interface BallonDorCandidate {
  id: string;
  name: string;
  clubId: string;
  clubName: string;
  league: string;
  isUser: boolean;
  goals: number;
  assists: number;
  rating: number;
  leagueRank: number;
  wonLeague: boolean;
  wonUcl: boolean;
  intlFinish?: string;
  intlBonus?: number;
  score: number;
  rank: number;
}

export interface GlobalSeasonSimResult {
  /** leagueName -> sorted standings (rank 1 = champion) */
  standingsByLeague: Record<string, SimLeagueStanding[]>;
  /** clubId -> finished league rank */
  clubRankMap: Record<string, number>;
  /** clubId -> won domestic league title */
  leagueChampions: Set<string>;
}

export interface PersistedGlobalPlayerStat {
  id: string;
  name: string;
  clubId: string;
  clubName: string;
  league: string;
  nationality: string;
  ovr: number;
  goals: number;
  assists: number;
  rating: number;
}

export interface PersistedGlobalSeasonSim {
  season: number;
  standingsByLeague: Record<string, SimLeagueStanding[]>;
  clubRankMap: Record<string, number>;
  leagueChampions: string[];
  playerStats: PersistedGlobalPlayerStat[];
}

/** League strength weights for Ballon d'Or scoring (5대 리그 > 중견 > 기타) */
export function getBallonDorLeagueWeight(league: string): number {
  switch (league) {
    case 'Premier League':
      return 1.0;
    case 'LALIGA EA SPORTS':
      return 0.98;
    case 'Bundesliga':
    case 'Serie A Enilive':
      return 0.92;
    case "Ligue 1 McDonald's":
      return 0.88;
    case 'Eredivisie':
    case 'Liga Portugal':
      return 0.72;
    case 'Trendyol Süper Lig':
    case 'Scottish Premiership':
      return 0.65;
    case 'MLS':
    case 'ROSHN Saudi League':
    case 'EFL Championship':
      return 0.58;
    default:
      return 0.5;
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function simulateSingleLeagueTable(clubs: RealClub[]): SimLeagueStanding[] {
  const n = clubs.length;
  const played = Math.max(10, Math.min(38, (n - 1) * 2));
  const avgOvr = clubs.reduce((acc, c) => acc + c.ovr, 0) / Math.max(1, n);

  const rows: SimLeagueStanding[] = clubs.map((club) => {
    const strength = (club.ovr - avgOvr) / 6;
    const noise = (Math.random() - 0.5) * 0.55;
    const winRate = clamp(0.38 + strength * 0.16 + noise * 0.14, 0.1, 0.86);
    const drawRate = clamp(0.24 - Math.abs(strength) * 0.03, 0.12, 0.34);

    const w = Math.round(played * winRate);
    const d = Math.min(played - w, Math.round(played * drawRate));
    const l = Math.max(0, played - w - d);
    const pts = w * 3 + d;

    const gfPerMatch = clamp(1.3 + strength * 0.35 + (Math.random() - 0.5) * 0.3, 0.6, 2.8);
    const gaPerMatch = clamp(1.3 - strength * 0.3 + (Math.random() - 0.5) * 0.25, 0.5, 2.6);

    return {
      clubId: club.id,
      rank: 0,
      played,
      w,
      d,
      l,
      gf: Math.round(played * gfPerMatch),
      ga: Math.round(played * gaPerMatch),
      pts,
    };
  });

  rows.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    const gdA = a.gf - a.ga;
    const gdB = b.gf - b.ga;
    if (gdB !== gdA) return gdB - gdA;
    if (b.gf !== a.gf) return b.gf - a.gf;
    return getClubById(b.clubId).ovr - getClubById(a.clubId).ovr;
  });

  rows.forEach((r, idx) => {
    r.rank = idx + 1;
  });
  return rows;
}

/**
 * Lightly simulates full league tables for all leagues except `excludeLeague` (the user's active league).
 * Runs in <1ms and keeps standings realistic so Ballon d'Or winners aren't restricted to champions.
 */
export function simulateAllOtherLeagues(
  userLeague: string,
  userClubId: string,
  userLeagueRank: number
): GlobalSeasonSimResult {
  const standingsByLeague: Record<string, SimLeagueStanding[]> = {};
  const clubRankMap: Record<string, number> = {};
  const leagueChampions = new Set<string>();

  for (const league of ALL_LEAGUES) {
    if (league === userLeague) {
      clubRankMap[userClubId] = userLeagueRank;
      if (userLeagueRank === 1) leagueChampions.add(userClubId);
      continue;
    }
    const clubs = getClubsByLeague(league);
    if (clubs.length < 2) continue;
    const table = simulateSingleLeagueTable(clubs);
    standingsByLeague[league] = table;
    for (const row of table) {
      clubRankMap[row.clubId] = row.rank;
    }
    if (table[0]) {
      leagueChampions.add(table[0].clubId);
    }
  }

  return { standingsByLeague, clubRankMap, leagueChampions };
}

function calcBallonDorScore(params: {
  goals: number;
  assists: number;
  rating: number;
  league: string;
  leagueRank: number;
  wonLeague: boolean;
  wonUcl: boolean;
  intlBonus?: number;
}): number {
  const lw = getBallonDorLeagueWeight(params.league);
  const statScore = (params.goals * 2.1 + params.assists * 1.45) * lw;
  const ratingScore = Math.max(0, (params.rating - 6.0) * 18) * (0.65 + 0.35 * lw);
  // League rank gives smooth credit even for non-champions (2nd/3rd/4th place)
  const rankBonus =
    params.leagueRank === 1
      ? 22 * lw
      : params.leagueRank <= 3
        ? (16 - params.leagueRank * 2) * lw
        : params.leagueRank <= 6
          ? 6 * lw
          : 0;
  const uclBonus = params.wonUcl ? 42 : 0;
  const intlBonus = params.intlBonus ?? 0;
  return Math.round((statScore + ratingScore + rankBonus + uclBonus + intlBonus) * 10) / 10;
}

export interface ComputeBallonDorInput {
  userName: string;
  userClubId: string;
  userLeague: string;
  userLeagueRank: number;
  userGoals: number;
  userAssists: number;
  userRating: number;
  userNationCode?: string;
  ucl?: UclState;
  international?: InternationalState;
  otherContinental?: OtherContinentalSimResult;
  persistedSim?: PersistedGlobalSeasonSim;
  topN?: number;
}

/**
 * Generates and locks all other leagues' standings + star player season stats once per season.
 * Serializes cleanly to localStorage so Ballon d'Or / NXGN never randomly reroll.
 */
export function createPersistedGlobalSeasonSim(
  season: number,
  userLeague: string,
  userClubId: string,
  userLeagueRank: number
): PersistedGlobalSeasonSim {
  const sim = simulateAllOtherLeagues(userLeague, userClubId, userLeagueRank);
  const pool = [...ALL_CLUBS]
    .filter((c) => c.id !== userClubId && c.ovr >= 72)
    .sort((a, b) => b.ovr - a.ovr)
    .slice(0, 64);

  const playerStats: PersistedGlobalPlayerStat[] = [];
  for (const club of pool) {
    const star =
      club.players.find((p) => ['ST', 'CF', 'LW', 'RW', 'CAM'].includes(p.position)) ??
      club.players[0];
    if (!star) continue;
    const baseG = Math.max(4, (star.ovr - 66) * 1.15);
    const goals = Math.max(2, Math.round(baseG * (0.72 + Math.random() * 0.62)));
    const assists = Math.max(1, Math.round((star.ovr - 68) * 0.55 * (0.6 + Math.random() * 0.8)));
    const rating = clamp(6.6 + (star.ovr - 74) * 0.08 + (Math.random() - 0.4) * 0.55, 6.2, 8.6);
    playerStats.push({
      id: `${club.id}::${star.name}`,
      name: star.name,
      clubId: club.id,
      clubName: club.displayName,
      league: club.league,
      nationality: star.nationality ?? '',
      ovr: star.ovr,
      goals,
      assists,
      rating: Math.round(rating * 100) / 100,
    });
  }

  return {
    season,
    standingsByLeague: sim.standingsByLeague,
    clubRankMap: sim.clubRankMap,
    leagueChampions: Array.from(sim.leagueChampions),
    playerStats,
  };
}

/**
 * Computes the Top N (default 10) Ballon d'Or ranking by lightly simulating all other leagues,
 * weighting by league strength, domestic rank/title, individual stats, and UCL triumph.
 */
export function computeBallonDorRanking(input: ComputeBallonDorInput): {
  ranking: BallonDorCandidate[];
  userEntry: BallonDorCandidate | undefined;
  globalSim: GlobalSeasonSimResult;
} {
  const topN = input.topN ?? 30;
  const globalSim: GlobalSeasonSimResult = input.persistedSim
    ? {
        standingsByLeague: input.persistedSim.standingsByLeague,
        clubRankMap: input.persistedSim.clubRankMap,
        leagueChampions: new Set(input.persistedSim.leagueChampions),
      }
    : simulateAllOtherLeagues(input.userLeague, input.userClubId, input.userLeagueRank);
  const uclChampionId = input.ucl?.championClubId;
  const intlMap: Record<string, IntlNationResult> = {
    ...(input.otherContinental?.nationResults ?? {}),
    ...(input.international?.nationResults ?? {}),
  };

  const candidates: BallonDorCandidate[] = [];

  // 1. Add user's player
  const userWonLeague = input.userLeagueRank === 1;
  const userWonUcl = uclChampionId === input.userClubId;
  const userNation = input.userNationCode ?? USER_DEFAULT_NATION_CODE;
  const userIntlResult = intlMap[userNation];
  const userIntlBonus = getBallonDorIntlBonus(
    userIntlResult,
    input.international?.userGoals ?? 0,
    input.international?.userAssists ?? 0
  );
  candidates.push({
    id: '__user__',
    name: input.userName,
    clubId: input.userClubId,
    clubName: getClubById(input.userClubId).displayName,
    league: input.userLeague,
    isUser: true,
    goals: input.userGoals,
    assists: input.userAssists,
    rating: Math.round(input.userRating * 100) / 100,
    leagueRank: input.userLeagueRank,
    wonLeague: userWonLeague,
    wonUcl: userWonUcl,
    intlFinish: userIntlResult?.finish,
    intlBonus: userIntlBonus,
    score: calcBallonDorScore({
      goals: input.userGoals,
      assists: input.userAssists,
      rating: input.userRating,
      league: input.userLeague,
      leagueRank: input.userLeagueRank,
      wonLeague: userWonLeague,
      wonUcl: userWonUcl,
      intlBonus: userIntlBonus,
    }),
    rank: 0,
  });

  // 2. Use persisted star player stats if available so Ballon d'Or never randomly rerolls
  if (input.persistedSim && input.persistedSim.playerStats.length > 0) {
    for (const ps of input.persistedSim.playerStats) {
      if (ps.clubId === input.userClubId) continue;
      const leagueRank = globalSim.clubRankMap[ps.clubId] ?? 10;
      const wonLeague = globalSim.leagueChampions.has(ps.clubId);
      const wonUcl = uclChampionId === ps.clubId;
      const starCode = resolveNationCode(ps.nationality);
      const starIntlResult = starCode ? intlMap[starCode] : undefined;
      const starIntlBonus = getBallonDorIntlBonus(starIntlResult);

      candidates.push({
        id: ps.id,
        name: ps.name,
        clubId: ps.clubId,
        clubName: ps.clubName,
        league: ps.league,
        isUser: false,
        goals: ps.goals,
        assists: ps.assists,
        rating: ps.rating,
        leagueRank,
        wonLeague,
        wonUcl,
        intlFinish: starIntlResult?.finish,
        intlBonus: starIntlBonus,
        score: calcBallonDorScore({
          goals: ps.goals,
          assists: ps.assists,
          rating: ps.rating,
          league: ps.league,
          leagueRank,
          wonLeague,
          wonUcl,
          intlBonus: starIntlBonus,
        }),
        rank: 0,
      });
    }
  } else {
    const pool = [...ALL_CLUBS]
      .filter((c) => c.id !== input.userClubId && c.ovr >= 72)
      .sort((a, b) => b.ovr - a.ovr)
      .slice(0, 64);

    for (const club of pool) {
      const star =
        club.players.find((p) => ['ST', 'CF', 'LW', 'RW', 'CAM'].includes(p.position)) ??
        club.players[0];
      if (!star) continue;

      const leagueRank = globalSim.clubRankMap[club.id] ?? 10;
      const wonLeague = globalSim.leagueChampions.has(club.id);
      const wonUcl = uclChampionId === club.id;

      const baseG = Math.max(4, (star.ovr - 66) * 1.15);
      const goals = Math.max(2, Math.round(baseG * (0.72 + Math.random() * 0.62)));
      const assists = Math.max(1, Math.round((star.ovr - 68) * 0.55 * (0.6 + Math.random() * 0.8)));
      const rating = clamp(6.6 + (star.ovr - 74) * 0.08 + (Math.random() - 0.4) * 0.55, 6.2, 8.6);

      const starCode = resolveNationCode(star.nationality);
      const starIntlResult = starCode ? intlMap[starCode] : undefined;
      const starIntlBonus = getBallonDorIntlBonus(starIntlResult);

      candidates.push({
        id: `${club.id}::${star.name}`,
        name: star.name,
        clubId: club.id,
        clubName: club.displayName,
        league: club.league,
        isUser: false,
        goals,
        assists,
        rating: Math.round(rating * 100) / 100,
        leagueRank,
        wonLeague,
        wonUcl,
        intlFinish: starIntlResult?.finish,
        intlBonus: starIntlBonus,
        score: calcBallonDorScore({
          goals,
          assists,
          rating,
          league: club.league,
          leagueRank,
          wonLeague,
          wonUcl,
          intlBonus: starIntlBonus,
        }),
        rank: 0,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  candidates.forEach((c, idx) => {
    c.rank = idx + 1;
  });

  const ranking = candidates.slice(0, topN);
  const userEntry = candidates.find((c) => c.isUser);
  return { ranking, userEntry, globalSim };
}

export interface NxgnEntry {
  id: string;
  name: string;
  clubId: string;
  clubName: string;
  league: string;
  age: number;
  ovr: number;
  isUser: boolean;
  score: number;
  rank: number;
}

export interface ComputeNxgnInput {
  season?: number;
  userName: string;
  userClubId: string;
  userLeague: string;
  userAge: number;
  userOvr: number;
  userCareerGoals?: number;
  userAvgRating?: number;
  userNationCode?: string;
  international?: InternationalState;
  otherContinental?: OtherContinentalSimResult;
}

/**
 * Generates the season-start NXGN 50 wonderkid ranking (ages 18–20).
 * When the user is 18–20, they compete directly in the list so you can track your rise!
 */
export function computeNxgn50Ranking(input: ComputeNxgnInput): {
  ranking: NxgnEntry[];
  userEntry: NxgnEntry | undefined;
  eligible: boolean;
} {
  const eligible = input.userAge >= 18 && input.userAge <= 20;
  const candidates: NxgnEntry[] = [];

  const calcScore = (ovr: number, league: string, age: number, extra = 0) => {
    const lw = getBallonDorLeagueWeight(league);
    const ageBonus = age === 18 ? 4 : age === 19 ? 2 : 0;
    return Math.round((ovr * 1.15 + lw * 8 + ageBonus + extra) * 10) / 10;
  };

  const intlMap: Record<string, IntlNationResult> = {
    ...(input.otherContinental?.nationResults ?? {}),
    ...(input.international?.nationResults ?? {}),
  };

  if (eligible) {
    const goalBonus = Math.min(8, Math.sqrt(Math.max(0, input.userCareerGoals ?? 0)) * 0.8);
    const ratingBonus = Math.max(0, ((input.userAvgRating ?? 6.8) - 6.5) * 4);
    const userIntlBonus = getNxgnIntlBonus(
      intlMap[input.userNationCode ?? USER_DEFAULT_NATION_CODE]
    );
    candidates.push({
      id: '__user__',
      name: input.userName,
      clubId: input.userClubId,
      clubName: getClubById(input.userClubId).displayName,
      league: input.userLeague,
      age: input.userAge,
      ovr: input.userOvr,
      isUser: true,
      score: calcScore(
        input.userOvr,
        input.userLeague,
        input.userAge,
        goalBonus + ratingBonus + userIntlBonus
      ),
      rank: 0,
    });
  }

  // Pull real 18-20 year old wonderkids across all clubs using birthYear from clubs.json
  const currentYear = 2026 + Math.max(1, input.season ?? 1);
  const seenNames = new Set<string>();
  for (const club of ALL_CLUBS) {
    if (club.id === input.userClubId) continue;
    for (const prospect of club.players) {
      if (!prospect.birthYear) continue;
      const age = currentYear - prospect.birthYear;
      if (age < 18 || age > 20) continue;
      if (seenNames.has(prospect.name)) continue;
      seenNames.add(prospect.name);
      const youngOvr = prospect.ovr;
      const prospectCode = resolveNationCode(prospect.nationality);
      const prospectIntlBonus = prospectCode ? getNxgnIntlBonus(intlMap[prospectCode]) : 0;
      candidates.push({
        id: `nxgn::${club.id}::${prospect.name}`,
        name: prospect.name,
        clubId: club.id,
        clubName: club.displayName,
        league: club.league,
        age,
        ovr: youngOvr,
        isUser: false,
        score: calcScore(youngOvr, club.league, age, Math.random() * 2.5 + prospectIntlBonus),
        rank: 0,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  candidates.forEach((e, idx) => {
    e.rank = idx + 1;
  });

  const ranking = candidates.slice(0, 50);
  const userEntry = candidates.find((e) => e.isUser);
  return { ranking, userEntry, eligible };
}
