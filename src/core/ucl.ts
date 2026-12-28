import { getClubById, getClubsByLeague, type RealClub } from '../data/realTeams';

export type UclPhase = 'league' | 'r16' | 'qf' | 'sf' | 'final' | 'eliminated' | 'champion';

export interface UclTableRow {
  clubId: string;
  played: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  pts: number;
}

export interface UclFixture {
  id: string;
  phase: 'league' | 'r16' | 'qf' | 'sf' | 'final';
  round: number; // 1..3 for league, 1 for each KO round
  homeId: string;
  awayId: string;
  played: boolean;
  homeGoals?: number;
  awayGoals?: number;
  winnerId?: string;
  penalties?: boolean;
}

export interface UclState {
  season: number;
  phase: UclPhase;
  leagueRound: number; // 1..3 (4 = league phase finished)
  totalLeagueRounds: number;
  teamIds: string[]; // 36 teams
  table: Record<string, UclTableRow>;
  fixtures: UclFixture[];
  userClubId: string;
  userRank?: number;
  userGoals: number;
  userAssists: number;
  recentLogs: Array<{
    phaseLabel: string;
    oppName: string;
    homeScore: number;
    awayScore: number;
    result: 'W' | 'D' | 'L';
    penalties?: boolean;
  }>;
  championClubId?: string;
  completed: boolean;
}

export const UCL_TOTAL_TEAMS = 36;
export const UCL_LEAGUE_ROUNDS = 3;
export const UCL_ADVANCE_COUNT = 16;

export const UCL_LEAGUE_QUOTAS: ReadonlyArray<{ league: string; slots: number }> = [
  { league: 'Premier League', slots: 5 },
  { league: 'LALIGA EA SPORTS', slots: 5 },
  { league: 'Bundesliga', slots: 5 },
  { league: 'Serie A Enilive', slots: 5 },
  { league: "Ligue 1 McDonald's", slots: 5 },
  { league: 'Eredivisie', slots: 3 },
  { league: 'Liga Portugal', slots: 3 },
  { league: 'Trendyol Süper Lig', slots: 3 },
  { league: 'Scottish Premiership', slots: 2 },
];

export function isEuropeanUclLeague(league: string): boolean {
  return UCL_LEAGUE_QUOTAS.some((q) => q.league === league);
}

/**
 * Returns true when a Champions League match is naturally due to be interleaved
 * at the current domestic league round.
 */
export function isUclMatchDue(
  ucl: UclState | undefined,
  leagueRound: number,
  totalLeagueRounds: number
): boolean {
  if (!ucl || ucl.completed || ucl.phase === 'eliminated' || ucl.phase === 'champion') {
    return false;
  }
  const fix = getNextUserUclFixture(ucl);
  if (!fix) return false;
  const total = Math.max(6, totalLeagueRounds);
  // 3 league phase rounds + 4 knockout rounds (R16, QF, SF, Final)
  const checkpoints = [
    Math.max(2, Math.round(total * 0.18)),
    Math.max(4, Math.round(total * 0.36)),
    Math.max(6, Math.round(total * 0.54)),
    Math.max(7, Math.round(total * 0.68)),
    Math.max(8, Math.round(total * 0.78)),
    Math.max(9, Math.round(total * 0.87)),
    Math.max(10, Math.round(total * 0.94)),
  ];
  const dueCount = checkpoints.filter((cp) => leagueRound >= cp).length;
  return ucl.recentLogs.length < dueCount;
}

/**
 * Selects 36 European clubs for the Mini-Swiss Champions League.
 * Always includes `ensureClubId` (e.g., the user's club) if provided.
 */
export function selectUclTeams(ensureClubId?: string): string[] {
  const picked: string[] = [];
  const seen = new Set<string>();

  for (const { league, slots } of UCL_LEAGUE_QUOTAS) {
    const clubs = [...getClubsByLeague(league)].sort((a, b) => b.ovr - a.ovr);
    for (const c of clubs.slice(0, slots)) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        picked.push(c.id);
      }
    }
  }

  if (ensureClubId && !seen.has(ensureClubId)) {
    const club = getClubById(ensureClubId);
    if (club && isEuropeanUclLeague(club.league) && picked.length > 0) {
      // Replace the lowest-rated team in the same league, or the last slot overall
      let replaceIdx = picked.length - 1;
      for (let i = picked.length - 1; i >= 0; i--) {
        if (getClubById(picked[i]).league === club.league) {
          replaceIdx = i;
          break;
        }
      }
      seen.delete(picked[replaceIdx]);
      picked[replaceIdx] = club.id;
      seen.add(club.id);
    }
  }

  return picked.slice(0, UCL_TOTAL_TEAMS);
}

function emptyUclTable(teamIds: string[]): Record<string, UclTableRow> {
  const table: Record<string, UclTableRow> = {};
  for (const id of teamIds) {
    table[id] = { clubId: id, played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
  }
  return table;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Builds 3 rounds of Swiss-style pairings (1 match per team per round, 18 matches/round = 54 total). */
function buildMiniSwissFixtures(teamIds: string[], totalRounds = UCL_LEAGUE_ROUNDS): UclFixture[] {
  const fixtures: UclFixture[] = [];
  const usedPairs = new Set<string>();

  for (let r = 1; r <= totalRounds; r++) {
    const pool = shuffle(teamIds);
    const paired = new Set<string>();

    for (let i = 0; i < pool.length; i++) {
      const a = pool[i];
      if (paired.has(a)) continue;

      let chosenIdx = -1;
      for (let j = i + 1; j < pool.length; j++) {
        const b = pool[j];
        if (paired.has(b)) continue;
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (!usedPairs.has(key)) {
          chosenIdx = j;
          break;
        }
      }
      if (chosenIdx === -1) {
        for (let j = i + 1; j < pool.length; j++) {
          if (!paired.has(pool[j])) {
            chosenIdx = j;
            break;
          }
        }
      }
      if (chosenIdx === -1) continue;

      const b = pool[chosenIdx];
      paired.add(a);
      paired.add(b);
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      usedPairs.add(key);

      const swap = (r + i) % 2 === 1;
      fixtures.push({
        id: `ucl-l-${r}-${a}-${b}`,
        phase: 'league',
        round: r,
        homeId: swap ? b : a,
        awayId: swap ? a : b,
        played: false,
      });
    }
  }

  return fixtures;
}

export function createUclState(season: number, userClubId: string): UclState {
  const teamIds = selectUclTeams(userClubId);
  return {
    season,
    phase: 'league',
    leagueRound: 1,
    totalLeagueRounds: UCL_LEAGUE_ROUNDS,
    teamIds,
    table: emptyUclTable(teamIds),
    fixtures: buildMiniSwissFixtures(teamIds, UCL_LEAGUE_ROUNDS),
    userClubId,
    userGoals: 0,
    userAssists: 0,
    recentLogs: [],
    completed: false,
  };
}

export function getUclPhaseLabel(phase: UclPhase, leagueRound = 1): string {
  switch (phase) {
    case 'league':
      return `리그 페이즈 ${leagueRound}/${UCL_LEAGUE_ROUNDS}`;
    case 'r16':
      return '16강';
    case 'qf':
      return '8강';
    case 'sf':
      return '4강';
    case 'final':
      return '결승';
    case 'champion':
      return '우승';
    case 'eliminated':
      return '탈락';
  }
}

export function getSortedUclTable(ucl: UclState): UclTableRow[] {
  return Object.values(ucl.table).sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    const gdA = a.gf - a.ga;
    const gdB = b.gf - b.ga;
    if (gdB !== gdA) return gdB - gdA;
    if (b.gf !== a.gf) return b.gf - a.gf;
    return getClubById(b.clubId).ovr - getClubById(a.clubId).ovr;
  });
}

function applyLeagueResult(table: Record<string, UclTableRow>, homeId: string, awayId: string, hg: number, ag: number): void {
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

function simScore(home: RealClub, away: RealClub): [number, number] {
  const diff = (home.ovr + 1.5 - away.ovr) / 6;
  const hExp = Math.max(0.45, 1.45 + diff * 0.65);
  const aExp = Math.max(0.35, 1.2 - diff * 0.55);
  const poisson = (lam: number) => {
    const L = Math.exp(-lam);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= Math.random();
    } while (p > L && k < 8);
    return k - 1;
  };
  return [poisson(hExp), poisson(aExp)];
}

export function getNextUserUclFixture(ucl: UclState): UclFixture | null {
  if (ucl.completed || ucl.phase === 'eliminated' || ucl.phase === 'champion') return null;
  if (ucl.phase === 'league') {
    return (
      ucl.fixtures.find(
        (f) =>
          f.phase === 'league' &&
          f.round === ucl.leagueRound &&
          !f.played &&
          (f.homeId === ucl.userClubId || f.awayId === ucl.userClubId)
      ) ?? null
    );
  }
  return (
    ucl.fixtures.find(
      (f) =>
        f.phase === ucl.phase &&
        !f.played &&
        (f.homeId === ucl.userClubId || f.awayId === ucl.userClubId)
    ) ?? null
  );
}

function buildKnockoutRound(
  phase: 'r16' | 'qf' | 'sf' | 'final',
  teamIds: string[]
): UclFixture[] {
  const fixtures: UclFixture[] = [];
  for (let i = 0; i + 1 < teamIds.length; i += 2) {
    const homeId = teamIds[i];
    const awayId = teamIds[i + 1];
    fixtures.push({
      id: `ucl-${phase}-${i / 2 + 1}`,
      phase,
      round: 1,
      homeId,
      awayId,
      played: false,
    });
  }
  return fixtures;
}

function nextKoPhase(phase: 'r16' | 'qf' | 'sf' | 'final'): 'qf' | 'sf' | 'final' | null {
  if (phase === 'r16') return 'qf';
  if (phase === 'qf') return 'sf';
  if (phase === 'sf') return 'final';
  return null;
}

/**
 * Records the user's UCL match result, simulates all other fixtures in the current round,
 * and advances the Mini-Swiss phase cleanly without touching the domestic league.
 */
export function recordUserUclMatchResult(
  ucl: UclState,
  fixtureId: string,
  homeGoals: number,
  awayGoals: number,
  userGoals = 0,
  userAssists = 0,
  pkResult?: { winnerId: string; homePk: number; awayPk: number }
): { advancedPhase: UclPhase; penalties?: boolean; won?: boolean; homePk?: number; awayPk?: number } {
  const target = ucl.fixtures.find((f) => f.id === fixtureId);
  if (!target || target.played) {
    return { advancedPhase: ucl.phase };
  }

  target.played = true;
  target.homeGoals = homeGoals;
  target.awayGoals = awayGoals;

  const isUserHome = target.homeId === ucl.userClubId;
  const oppId = isUserHome ? target.awayId : target.homeId;
  const oppName = getClubById(oppId).displayName;

  let penalties = false;
  let winnerId: string | undefined;

  if (target.phase === 'league') {
    applyLeagueResult(ucl.table, target.homeId, target.awayId, homeGoals, awayGoals);
  } else {
    if (homeGoals > awayGoals) winnerId = target.homeId;
    else if (awayGoals > homeGoals) winnerId = target.awayId;
    else {
      penalties = true;
      if (pkResult) {
        winnerId = pkResult.winnerId;
      } else {
        const homeOvr = getClubById(target.homeId).ovr;
        const awayOvr = getClubById(target.awayId).ovr;
        const homeProb = 0.5 + Math.max(-0.08, Math.min(0.08, (homeOvr - awayOvr) * 0.01));
        winnerId = Math.random() < homeProb ? target.homeId : target.awayId;
      }
    }
    target.winnerId = winnerId;
    target.penalties = penalties;
  }

  const userScore = isUserHome ? homeGoals : awayGoals;
  const oppScore = isUserHome ? awayGoals : homeGoals;
  const result: 'W' | 'D' | 'L' =
    winnerId !== undefined
      ? winnerId === ucl.userClubId
        ? 'W'
        : 'L'
      : userScore > oppScore
        ? 'W'
        : userScore < oppScore
          ? 'L'
          : 'D';

  ucl.userGoals += userGoals;
  ucl.userAssists += userAssists;
  ucl.recentLogs.unshift({
    phaseLabel: getUclPhaseLabel(target.phase, target.round),
    oppName,
    homeScore: homeGoals,
    awayScore: awayGoals,
    result,
    penalties,
  });
  if (ucl.recentLogs.length > 8) ucl.recentLogs.pop();

  // Simulate all other fixtures in the same phase/round
  const siblings = ucl.fixtures.filter(
    (f) => f.phase === target.phase && f.round === target.round && !f.played
  );
  for (const s of siblings) {
    const [hg, ag] = simScore(getClubById(s.homeId), getClubById(s.awayId));
    s.played = true;
    s.homeGoals = hg;
    s.awayGoals = ag;
    if (s.phase === 'league') {
      applyLeagueResult(ucl.table, s.homeId, s.awayId, hg, ag);
    } else {
      if (hg > ag) s.winnerId = s.homeId;
      else if (ag > hg) s.winnerId = s.awayId;
      else {
        s.penalties = true;
        s.winnerId = Math.random() < 0.5 ? s.homeId : s.awayId;
      }
    }
  }

  // Advance phase
  if (target.phase === 'league') {
    if (ucl.leagueRound < ucl.totalLeagueRounds) {
      ucl.leagueRound += 1;
    } else {
      const sorted = getSortedUclTable(ucl);
      const userIdx = sorted.findIndex((r) => r.clubId === ucl.userClubId);
      ucl.userRank = userIdx >= 0 ? userIdx + 1 : undefined;

      const top16 = sorted.slice(0, UCL_ADVANCE_COUNT).map((r) => r.clubId);
      if (!top16.includes(ucl.userClubId)) {
        ucl.phase = 'eliminated';
        ucl.completed = true;
      } else {
        // Seed #1 vs #16, #2 vs #15, ...
        const seededPairs: string[] = [];
        for (let i = 0; i < 8; i++) {
          seededPairs.push(top16[i], top16[15 - i]);
        }
        ucl.fixtures.push(...buildKnockoutRound('r16', seededPairs));
        ucl.phase = 'r16';
      }
    }
  } else {
    const roundFixtures = ucl.fixtures.filter((f) => f.phase === target.phase);
    const winners = roundFixtures.map((f) => f.winnerId!).filter(Boolean);
    const userWon = target.winnerId === ucl.userClubId;

    if (target.phase === 'final') {
      ucl.championClubId = target.winnerId;
      ucl.phase = userWon ? 'champion' : 'eliminated';
      ucl.completed = true;
    } else if (!userWon) {
      ucl.phase = 'eliminated';
      ucl.completed = true;
    } else {
      const next = nextKoPhase(target.phase);
      if (next && winners.length >= 2) {
        ucl.fixtures.push(...buildKnockoutRound(next, winners));
        ucl.phase = next;
      }
    }
  }

  return {
    advancedPhase: ucl.phase,
    penalties,
    won: result === 'W',
    homePk: pkResult?.homePk,
    awayPk: pkResult?.awayPk,
  };
}
