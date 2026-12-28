import {
  ALL_CLUBS,
  getAppliedAgingSeason,
  registerExtraClub,
  type RealClub,
  type RealPlayer,
} from '../data/realTeams';

export type IntlCompetitionId = 'asian_cup' | 'world_cup' | 'euro' | 'copa_america' | 'afcon';
export type IntlConfederation = 'AFC' | 'UEFA' | 'CONMEBOL' | 'CAF' | 'CONCACAF' | 'OFC';
export type IntlFinish = 'champion' | 'runner_up' | 'sf' | 'qf' | 'r16' | 'group';

export type IntlPhase = 'group' | 'r16' | 'qf' | 'sf' | 'final' | 'eliminated' | 'champion';

export interface NationTeam {
  code: string;
  name: string;
  confederation: IntlConfederation;
  ovr: number;
}

export interface IntlFixture {
  id: string;
  phase: 'group' | 'r16' | 'qf' | 'sf' | 'final';
  round: number;
  homeCode: string;
  awayCode: string;
  played: boolean;
  homeGoals?: number;
  awayGoals?: number;
  winnerCode?: string;
  penalties?: boolean;
}

export interface IntlTableRow {
  code: string;
  played: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  pts: number;
}

export interface IntlNationResult {
  code: string;
  name: string;
  competition: IntlCompetitionId;
  finish: IntlFinish;
}

export interface InternationalState {
  season: number;
  competition: 'asian_cup' | 'world_cup';
  competitionName: string;
  userNationCode: string;
  phase: IntlPhase;
  groupRound: number; // 1..3 (4 = group finished)
  teamCodes: string[];
  table: Record<string, IntlTableRow>;
  fixtures: IntlFixture[];
  userGoals: number;
  userAssists: number;
  userFinish?: IntlFinish;
  championCode?: string;
  /** Lightweight results map for all nations (used by Ballon d'Or / NXGN) */
  nationResults: Record<string, IntlNationResult>;
  /** National team call-up status for the user */
  userCalledUp?: boolean;
  callUpRank?: number;
  callUpCutoff?: number;
  callUpPoolLabel?: string;
  completed: boolean;
}

export interface OtherContinentalSimResult {
  season: number;
  competitions: Array<{
    id: 'euro' | 'copa_america' | 'afcon';
    name: string;
    championCode: string;
    runnerUpCode: string;
    r16Codes: string[];
  }>;
  /** nationCode or lowercased nation name -> result */
  nationResults: Record<string, IntlNationResult>;
}

export const USER_DEFAULT_NATION_CODE = 'KOR';

/** Core national team pool with realistic relative strength ratings. */
export const NATION_TEAMS: NationTeam[] = [
  // AFC (Asian Cup)
  { code: 'KOR', name: '대한민국', confederation: 'AFC', ovr: 80 },
  { code: 'JPN', name: '일본', confederation: 'AFC', ovr: 82 },
  { code: 'IRN', name: '이란', confederation: 'AFC', ovr: 79 },
  { code: 'AUS', name: '호주', confederation: 'AFC', ovr: 77 },
  { code: 'SAU', name: '사우디아라비아', confederation: 'AFC', ovr: 74 },
  { code: 'QAT', name: '카타르', confederation: 'AFC', ovr: 73 },
  { code: 'UZB', name: '우즈베키스탄', confederation: 'AFC', ovr: 73 },
  { code: 'IRQ', name: '이라크', confederation: 'AFC', ovr: 72 },
  { code: 'UAE', name: 'UAE', confederation: 'AFC', ovr: 71 },
  { code: 'JOR', name: '요르단', confederation: 'AFC', ovr: 70 },
  { code: 'CHN', name: '중국', confederation: 'AFC', ovr: 68 },
  { code: 'VIE', name: '베트남', confederation: 'AFC', ovr: 66 },
  { code: 'THA', name: '태국', confederation: 'AFC', ovr: 66 },
  { code: 'BHR', name: '바레인', confederation: 'AFC', ovr: 68 },
  { code: 'SYR', name: '시리아', confederation: 'AFC', ovr: 67 },
  { code: 'OMA', name: '오만', confederation: 'AFC', ovr: 68 },

  // UEFA (Euro)
  { code: 'FRA', name: '프랑스', confederation: 'UEFA', ovr: 87 },
  { code: 'ESP', name: '스페인', confederation: 'UEFA', ovr: 86 },
  { code: 'ENG', name: '잉글랜드', confederation: 'UEFA', ovr: 85 },
  { code: 'GER', name: '독일', confederation: 'UEFA', ovr: 84 },
  { code: 'POR', name: '포르투갈', confederation: 'UEFA', ovr: 84 },
  { code: 'NED', name: '네덜란드', confederation: 'UEFA', ovr: 83 },
  { code: 'ITA', name: '이탈리아', confederation: 'UEFA', ovr: 82 },
  { code: 'BEL', name: '벨기에', confederation: 'UEFA', ovr: 81 },
  { code: 'CRO', name: '크로아티아', confederation: 'UEFA', ovr: 80 },
  { code: 'DEN', name: '덴마크', confederation: 'UEFA', ovr: 79 },
  { code: 'SUI', name: '스위스', confederation: 'UEFA', ovr: 79 },
  { code: 'AUT', name: '오스트리아', confederation: 'UEFA', ovr: 78 },
  { code: 'TUR', name: '튀르키예', confederation: 'UEFA', ovr: 78 },
  { code: 'SRB', name: '세르비아', confederation: 'UEFA', ovr: 77 },
  { code: 'UKR', name: '우크라이나', confederation: 'UEFA', ovr: 77 },
  { code: 'NOR', name: '노르웨이', confederation: 'UEFA', ovr: 79 },

  // CONMEBOL (Copa America)
  { code: 'ARG', name: '아르헨티나', confederation: 'CONMEBOL', ovr: 87 },
  { code: 'BRA', name: '브라질', confederation: 'CONMEBOL', ovr: 86 },
  { code: 'URU', name: '우루과이', confederation: 'CONMEBOL', ovr: 82 },
  { code: 'COL', name: '콜롬비아', confederation: 'CONMEBOL', ovr: 81 },
  { code: 'ECU', name: '에콰도르', confederation: 'CONMEBOL', ovr: 77 },
  { code: 'CHI', name: '칠레', confederation: 'CONMEBOL', ovr: 75 },
  { code: 'PAR', name: '파라과이', confederation: 'CONMEBOL', ovr: 74 },
  { code: 'PER', name: '페루', confederation: 'CONMEBOL', ovr: 73 },

  // CAF (AFCON)
  { code: 'MAR', name: '모로코', confederation: 'CAF', ovr: 82 },
  { code: 'SEN', name: '세네갈', confederation: 'CAF', ovr: 80 },
  { code: 'NGA', name: '나이지리아', confederation: 'CAF', ovr: 79 },
  { code: 'EGY', name: '이집트', confederation: 'CAF', ovr: 78 },
  { code: 'CIV', name: '코트디부아르', confederation: 'CAF', ovr: 78 },
  { code: 'ALG', name: '알제리', confederation: 'CAF', ovr: 76 },
  { code: 'CMR', name: '카메룬', confederation: 'CAF', ovr: 76 },
  { code: 'GHA', name: '가나', confederation: 'CAF', ovr: 75 },

  // CONCACAF
  { code: 'USA', name: '미국', confederation: 'CONCACAF', ovr: 79 },
  { code: 'MEX', name: '멕시코', confederation: 'CONCACAF', ovr: 78 },
  { code: 'CAN', name: '캐나다', confederation: 'CONCACAF', ovr: 77 },
];

const NATION_BY_CODE = new Map<string, NationTeam>(NATION_TEAMS.map((t) => [t.code, t]));

/** Maps common English/Korean nationality strings from clubs.json to 3-letter nation codes. */
const NATIONALITY_ALIAS_MAP: Record<string, string> = {
  'south korea': 'KOR',
  'korea republic': 'KOR',
  kor: 'KOR',
  대한민국: 'KOR',
  japan: 'JPN',
  jpn: 'JPN',
  일본: 'JPN',
  iran: 'IRN',
  irn: 'IRN',
  australia: 'AUS',
  aus: 'AUS',
  'saudi arabia': 'SAU',
  sau: 'SAU',
  france: 'FRA',
  fra: 'FRA',
  spain: 'ESP',
  esp: 'ESP',
  england: 'ENG',
  eng: 'ENG',
  germany: 'GER',
  ger: 'GER',
  portugal: 'POR',
  por: 'POR',
  netherlands: 'NED',
  holland: 'NED',
  ned: 'NED',
  italy: 'ITA',
  ita: 'ITA',
  belgium: 'BEL',
  bel: 'BEL',
  croatia: 'CRO',
  cro: 'CRO',
  denmark: 'DEN',
  den: 'DEN',
  switzerland: 'SUI',
  sui: 'SUI',
  austria: 'AUT',
  aut: 'AUT',
  turkey: 'TUR',
  türkiye: 'TUR',
  tur: 'TUR',
  serbia: 'SRB',
  srb: 'SRB',
  ukraine: 'UKR',
  ukr: 'UKR',
  norway: 'NOR',
  nor: 'NOR',
  argentina: 'ARG',
  arg: 'ARG',
  brazil: 'BRA',
  bra: 'BRA',
  uruguay: 'URU',
  uru: 'URU',
  colombia: 'COL',
  col: 'COL',
  ecuador: 'ECU',
  ecu: 'ECU',
  chile: 'CHI',
  chi: 'CHI',
  paraguay: 'PAR',
  par: 'PAR',
  peru: 'PER',
  per: 'PER',
  morocco: 'MAR',
  mar: 'MAR',
  senegal: 'SEN',
  sen: 'SEN',
  nigeria: 'NGA',
  nga: 'NGA',
  egypt: 'EGY',
  egy: 'EGY',
  'ivory coast': 'CIV',
  "côte d'ivoire": 'CIV',
  civ: 'CIV',
  algeria: 'ALG',
  alg: 'ALG',
  cameroon: 'CMR',
  cmr: 'CMR',
  ghana: 'GHA',
  gha: 'GHA',
  'united states': 'USA',
  usa: 'USA',
  mexico: 'MEX',
  mex: 'MEX',
  canada: 'CAN',
  can: 'CAN',
  china: 'CHN',
  'china pr': 'CHN',
  chn: 'CHN',
};

export function resolveNationCode(nationality?: string): string | undefined {
  if (!nationality) return undefined;
  const trimmed = nationality.trim();
  if (!trimmed) return undefined;
  const upper = trimmed.toUpperCase();
  if (NATION_BY_CODE.has(upper)) return upper;
  return NATIONALITY_ALIAS_MAP[trimmed.toLowerCase()];
}

export function getNationByCode(code: string): NationTeam {
  return (
    NATION_BY_CODE.get(code) ?? {
      code,
      name: code,
      confederation: 'AFC',
      ovr: 70,
    }
  );
}

/** Career calendar starts in January 2027 (Season 1 = 2027, Season 2 = 2028 Asian Cup, Season 4 = 2030 World Cup). */
export const CAREER_START_YEAR = 2027;

export function getSeasonCalendarYear(season: number): number {
  return CAREER_START_YEAR + Math.max(0, season - 1);
}

/** 4-year alternating cycle starting 2027: 2028/2032 = Asian Cup (+ other continental cups), 2030/2034 = World Cup */
export function getScheduledInternationalCompetition(
  season: number
): 'asian_cup' | 'world_cup' | null {
  if (season <= 0) return null;
  if (season % 4 === 0) return 'world_cup';
  if (season % 4 === 2) return 'asian_cup';
  return null;
}

export function getIntlPhaseLabel(phase: IntlPhase, groupRound: number): string {
  switch (phase) {
    case 'group':
      return `조별리그 ${Math.min(3, groupRound)}R`;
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

export function getCompetitionDisplayName(id: IntlCompetitionId): string {
  switch (id) {
    case 'asian_cup':
      return 'AFC 아시안컵';
    case 'world_cup':
      return 'FIFA 월드컵';
    case 'euro':
      return 'UEFA 유로';
    case 'copa_america':
      return '코파 아메리카';
    case 'afcon':
      return '아프리카 네이션스컵';
  }
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function simSingleMatch(
  homeCode: string,
  awayCode: string,
  knockout: boolean
): { homeGoals: number; awayGoals: number; winnerCode?: string; penalties?: boolean } {
  const h = getNationByCode(homeCode).ovr;
  const a = getNationByCode(awayCode).ovr;
  const diff = (h - a) / 10;

  const hExp = Math.max(0.35, 1.35 + diff * 0.65);
  const aExp = Math.max(0.35, 1.2 - diff * 0.55);

  const sampleGoals = (lambda: number) => {
    const r = Math.random();
    if (r < 0.28) return Math.max(0, Math.round(lambda - 1));
    if (r < 0.72) return Math.round(lambda);
    if (r < 0.92) return Math.round(lambda + 1);
    return Math.round(lambda + 2);
  };

  const homeGoals = sampleGoals(hExp);
  const awayGoals = sampleGoals(aExp);

  if (!knockout) {
    const winnerCode = homeGoals > awayGoals ? homeCode : awayGoals > homeGoals ? awayCode : undefined;
    return { homeGoals, awayGoals, winnerCode };
  }

  if (homeGoals !== awayGoals) {
    return {
      homeGoals,
      awayGoals,
      winnerCode: homeGoals > awayGoals ? homeCode : awayCode,
    };
  }

  // Penalty shootout weighted slightly by team OVR
  const homeWinProb = Math.min(0.68, Math.max(0.32, 0.5 + (h - a) * 0.015));
  const winnerCode = Math.random() < homeWinProb ? homeCode : awayCode;
  return { homeGoals, awayGoals, winnerCode, penalties: true };
}

/**
 * Lightly simulates a bracket/field of teams to produce R16/QF/SF/Final/Champion finishes.
 * Used for non-user continental cups (Euro, Copa America, AFCON) so Ballon d'Or & NXGN stay grounded.
 */
function simulateLightweightBracket(
  competition: IntlCompetitionId,
  pool: NationTeam[]
): {
  championCode: string;
  runnerUpCode: string;
  r16Codes: string[];
  results: Record<string, IntlNationResult>;
} {
  const results: Record<string, IntlNationResult> = {};
  const sorted = [...pool].sort((a, b) => b.ovr + (Math.random() - 0.5) * 6 - (a.ovr + (Math.random() - 0.5) * 6));
  const r16Teams = sorted.slice(0, Math.min(16, sorted.length));
  const r16Codes = r16Teams.map((t) => t.code);

  // Mark everyone in pool as at least group stage
  for (const team of pool) {
    results[team.code] = {
      code: team.code,
      name: team.name,
      competition,
      finish: 'group',
    };
  }

  let current = shuffle(r16Codes);
  const eliminate = (code: string, finish: IntlFinish) => {
    const team = getNationByCode(code);
    results[code] = { code, name: team.name, competition, finish };
  };

  while (current.length > 1) {
    const finishForLoser: IntlFinish =
      current.length === 2
        ? 'runner_up'
        : current.length <= 4
          ? 'sf'
          : current.length <= 8
            ? 'qf'
            : 'r16';

    const next: string[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const home = current[i];
      const away = current[i + 1];
      if (!away) {
        next.push(home);
        continue;
      }
      const res = simSingleMatch(home, away, true);
      const winner = res.winnerCode ?? home;
      const loser = winner === home ? away : home;
      eliminate(loser, finishForLoser);
      next.push(winner);
    }
    current = next;
  }

  const championCode = current[0];
  const champTeam = getNationByCode(championCode);
  results[championCode] = {
    code: championCode,
    name: champTeam.name,
    competition,
    finish: 'champion',
  };

  const runnerUpEntry = Object.values(results).find((r) => r.finish === 'runner_up');
  return {
    championCode,
    runnerUpCode: runnerUpEntry?.code ?? championCode,
    r16Codes,
    results,
  };
}

/**
 * Lightly simulates Euro, Copa America, and AFCON for Ballon d'Or / NXGN scoring.
 * Runs in <0.5ms and only tracks R16 -> champion results.
 */
export function simulateOtherContinentalCups(season: number): OtherContinentalSimResult {
  const euro = simulateLightweightBracket(
    'euro',
    NATION_TEAMS.filter((t) => t.confederation === 'UEFA')
  );
  const copa = simulateLightweightBracket(
    'copa_america',
    NATION_TEAMS.filter((t) => t.confederation === 'CONMEBOL')
  );
  const afcon = simulateLightweightBracket(
    'afcon',
    NATION_TEAMS.filter((t) => t.confederation === 'CAF')
  );

  return {
    season,
    competitions: [
      {
        id: 'euro',
        name: getCompetitionDisplayName('euro'),
        championCode: euro.championCode,
        runnerUpCode: euro.runnerUpCode,
        r16Codes: euro.r16Codes,
      },
      {
        id: 'copa_america',
        name: getCompetitionDisplayName('copa_america'),
        championCode: copa.championCode,
        runnerUpCode: copa.runnerUpCode,
        r16Codes: copa.r16Codes,
      },
      {
        id: 'afcon',
        name: getCompetitionDisplayName('afcon'),
        championCode: afcon.championCode,
        runnerUpCode: afcon.runnerUpCode,
        r16Codes: afcon.r16Codes,
      },
    ],
    nationResults: {
      ...euro.results,
      ...copa.results,
      ...afcon.results,
    },
  };
}

function emptyIntlTable(teamCodes: string[]): Record<string, IntlTableRow> {
  const table: Record<string, IntlTableRow> = {};
  for (const code of teamCodes) {
    table[code] = { code, played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
  }
  return table;
}

/**
 * Creates a playable/simmable international tournament state for the user (Korea):
 * - Asian Cup (16 AFC nations)
 * - World Cup (16 top nations across confederations)
 */
export function createInternationalState(
  season: number,
  competition: 'asian_cup' | 'world_cup',
  userNationCode: string = USER_DEFAULT_NATION_CODE
): InternationalState {
  const pool =
    competition === 'asian_cup'
      ? NATION_TEAMS.filter((t) => t.confederation === 'AFC')
      : [
          ...NATION_TEAMS.filter((t) => t.confederation === 'UEFA').slice(0, 6),
          ...NATION_TEAMS.filter((t) => t.confederation === 'CONMEBOL').slice(0, 4),
          ...NATION_TEAMS.filter((t) => t.confederation === 'AFC').slice(0, 2),
          ...NATION_TEAMS.filter((t) => t.confederation === 'CAF').slice(0, 2),
          ...NATION_TEAMS.filter((t) => t.confederation === 'CONCACAF').slice(0, 2),
        ];

  const picked = pool.slice(0, 16).map((t) => t.code);
  if (!picked.includes(userNationCode)) {
    picked[picked.length - 1] = userNationCode;
  }

  const groupOrder = shuffle(picked);
  const fixtures: IntlFixture[] = [];
  // 4 groups of 4 teams, 3 rounds each (round-robin inside each group)
  for (let g = 0; g < 4; g++) {
    const [a, b, c, d] = groupOrder.slice(g * 4, g * 4 + 4);
    fixtures.push(
      { id: `${competition}_g${g}_r1_1`, phase: 'group', round: 1, homeCode: a, awayCode: b, played: false },
      { id: `${competition}_g${g}_r1_2`, phase: 'group', round: 1, homeCode: c, awayCode: d, played: false },
      { id: `${competition}_g${g}_r2_1`, phase: 'group', round: 2, homeCode: a, awayCode: c, played: false },
      { id: `${competition}_g${g}_r2_2`, phase: 'group', round: 2, homeCode: b, awayCode: d, played: false },
      { id: `${competition}_g${g}_r3_1`, phase: 'group', round: 3, homeCode: a, awayCode: d, played: false },
      { id: `${competition}_g${g}_r3_2`, phase: 'group', round: 3, homeCode: b, awayCode: c, played: false }
    );
  }

  return {
    season,
    competition,
    competitionName: getCompetitionDisplayName(competition),
    userNationCode,
    phase: 'group',
    groupRound: 1,
    teamCodes: picked,
    table: emptyIntlTable(picked),
    fixtures,
    userGoals: 0,
    userAssists: 0,
    nationResults: {},
    completed: false,
  };
}

/**
 * Bonus points for Ballon d'Or scoring based on international tournament finish.
 * World Cup > Euro/Copa > Asian Cup/AFCON.
 */
export function getBallonDorIntlBonus(
  result: IntlNationResult | undefined,
  userGoals = 0,
  userAssists = 0
): number {
  if (!result) return 0;
  const weight =
    result.competition === 'world_cup'
      ? 1.0
      : result.competition === 'euro' || result.competition === 'copa_america'
        ? 0.72
        : 0.45;

  const finishBase =
    result.finish === 'champion'
      ? 45
      : result.finish === 'runner_up'
        ? 26
        : result.finish === 'sf'
          ? 16
          : result.finish === 'qf'
            ? 9
            : result.finish === 'r16'
              ? 4
              : 0;

  const perfBonus = (userGoals * 2.2 + userAssists * 1.4) * weight;
  return Math.round((finishBase * weight + perfBonus) * 10) / 10;
}

/**
 * Bonus points for NXGN 50 ranking based on international tournament finish.
 */
export function getNxgnIntlBonus(result: IntlNationResult | undefined): number {
  if (!result) return 0;
  const weight =
    result.competition === 'world_cup'
      ? 1.0
      : result.competition === 'euro' || result.competition === 'copa_america'
        ? 0.7
        : 0.45;

  const base =
    result.finish === 'champion'
      ? 8
      : result.finish === 'runner_up'
        ? 5.5
        : result.finish === 'sf'
          ? 3.8
          : result.finish === 'qf'
            ? 2.2
            : result.finish === 'r16'
              ? 1.0
              : 0;

  return Math.round(base * weight * 10) / 10;
}

export function getNextUserIntlFixture(state: InternationalState): IntlFixture | null {
  if (state.completed) return null;
  const userCode = state.userNationCode;
  return (
    state.fixtures.find(
      (f) => !f.played && (f.homeCode === userCode || f.awayCode === userCode)
    ) ?? null
  );
}

function recordGroupMatch(
  table: Record<string, IntlTableRow>,
  homeCode: string,
  awayCode: string,
  hg: number,
  ag: number
): void {
  const h = table[homeCode];
  const a = table[awayCode];
  if (!h || !a) return;
  h.played += 1;
  a.played += 1;
  h.gf += hg;
  h.ga += ag;
  a.gf += ag;
  a.ga += hg;
  if (hg > ag) {
    h.w += 1;
    h.pts += 3;
    a.l += 1;
  } else if (ag > hg) {
    a.w += 1;
    a.pts += 3;
    h.l += 1;
  } else {
    h.d += 1;
    a.d += 1;
    h.pts += 1;
    a.pts += 1;
  }
}

function buildGroupAdvancers(state: InternationalState): string[] {
  const advancers: string[] = [];
  for (let g = 0; g < 4; g++) {
    const groupFixtures = state.fixtures.filter((f) => f.id.includes(`_g${g}_`));
    const codes = Array.from(
      new Set(groupFixtures.flatMap((f) => [f.homeCode, f.awayCode]))
    );
    const rows = codes
      .map((code) => state.table[code])
      .filter((r): r is IntlTableRow => Boolean(r))
      .sort((a, b) => {
        if (b.pts !== a.pts) return b.pts - a.pts;
        const gdA = a.gf - a.ga;
        const gdB = b.gf - b.ga;
        if (gdB !== gdA) return gdB - gdA;
        if (b.gf !== a.gf) return b.gf - a.gf;
        return getNationByCode(b.code).ovr - getNationByCode(a.code).ovr;
      });
    // Top 2 from each group advance to Quarter-Finals (8 teams)
    for (const r of rows.slice(0, 2)) {
      advancers.push(r.code);
    }
    for (const r of rows.slice(2)) {
      const team = getNationByCode(r.code);
      state.nationResults[r.code] = {
        code: r.code,
        name: team.name,
        competition: state.competition,
        finish: 'group',
      };
    }
  }
  return advancers;
}

/**
 * Simulates the current round of the Asian Cup / World Cup off-season tournament.
 * Advances: group R1 -> R2 -> R3 -> QF -> SF -> Final -> completed.
 */
export function simulateInternationalRound(state: InternationalState): {
  userResultLabel: string;
  completed: boolean;
} {
  if (state.completed) {
    return { userResultLabel: '대회 종료', completed: true };
  }

  let userResultLabel = '';

  if (state.phase === 'group') {
    const round = state.groupRound;
    const roundFixtures = state.fixtures.filter((f) => f.phase === 'group' && f.round === round);
    for (const f of roundFixtures) {
      if (f.played) continue;
      const res = simSingleMatch(f.homeCode, f.awayCode, false);
      f.played = true;
      f.homeGoals = res.homeGoals;
      f.awayGoals = res.awayGoals;
      f.winnerCode = res.winnerCode;
      recordGroupMatch(state.table, f.homeCode, f.awayCode, res.homeGoals, res.awayGoals);

      if (f.homeCode === state.userNationCode || f.awayCode === state.userNationCode) {
        const isHome = f.homeCode === state.userNationCode;
        const ug = isHome ? res.homeGoals : res.awayGoals;
        const og = isHome ? res.awayGoals : res.homeGoals;
        const opp = getNationByCode(isHome ? f.awayCode : f.homeCode).name;
        if (ug > 0 && Math.random() < 0.55) state.userGoals += Math.max(1, Math.round(ug * 0.5));
        if (ug > 1 && Math.random() < 0.4) state.userAssists += 1;
        userResultLabel = `vs ${opp} ${ug}:${og}`;
      }
    }

    state.groupRound += 1;
    if (state.groupRound > 3) {
      const advancers = buildGroupAdvancers(state);
      const userEliminated = !advancers.includes(state.userNationCode);
      if (userEliminated) {
        state.userFinish = 'group';
      }
      const qfPairs = shuffle(advancers);
      for (let i = 0; i < qfPairs.length; i += 2) {
        if (!qfPairs[i + 1]) continue;
        state.fixtures.push({
          id: `${state.competition}_qf_${i / 2}`,
          phase: 'qf',
          round: 1,
          homeCode: qfPairs[i],
          awayCode: qfPairs[i + 1],
          played: false,
        });
      }
      state.phase = 'qf';
      if (userEliminated) {
        // User is out in groups: finish simulating the rest of the bracket automatically
        // so the player doesn't have to click through dead rounds.
        while (!state.completed) {
          simulateInternationalRound(state);
        }
        const champName = state.championCode ? getNationByCode(state.championCode).name : '';
        userResultLabel = `${userResultLabel} (조별 탈락${champName ? ` · 우승: ${champName}` : ''})`;
      }
    }
    return { userResultLabel, completed: state.completed };
  }

  // Knockout phase: qf -> sf -> final
  const koPhase = state.phase;
  const phaseFixtures = state.fixtures.filter((f) => f.phase === koPhase && !f.played);
  const winners: string[] = [];
  const loserFinish: IntlFinish = koPhase === 'final' ? 'runner_up' : koPhase === 'sf' ? 'sf' : 'qf';

  for (const f of phaseFixtures) {
    const res = simSingleMatch(f.homeCode, f.awayCode, true);
    f.played = true;
    f.homeGoals = res.homeGoals;
    f.awayGoals = res.awayGoals;
    f.winnerCode = res.winnerCode ?? f.homeCode;
    f.penalties = res.penalties;
    const loserCode = f.winnerCode === f.homeCode ? f.awayCode : f.homeCode;
    const loserTeam = getNationByCode(loserCode);
    state.nationResults[loserCode] = {
      code: loserCode,
      name: loserTeam.name,
      competition: state.competition,
      finish: loserFinish,
    };
    if (loserCode === state.userNationCode) {
      state.userFinish = loserFinish;
    }
    winners.push(f.winnerCode);

    if (f.homeCode === state.userNationCode || f.awayCode === state.userNationCode) {
      const isHome = f.homeCode === state.userNationCode;
      const ug = isHome ? res.homeGoals : res.awayGoals;
      const og = isHome ? res.awayGoals : res.homeGoals;
      const opp = getNationByCode(isHome ? f.awayCode : f.homeCode).name;
      if (ug > 0 && Math.random() < 0.6) state.userGoals += Math.max(1, Math.round(ug * 0.5));
      if (ug > 1 && Math.random() < 0.4) state.userAssists += 1;
      userResultLabel = `vs ${opp} ${ug}:${og}${res.penalties ? ' (승부차기)' : ''}`;
    }
  }

  if (koPhase === 'qf') {
    for (let i = 0; i < winners.length; i += 2) {
      if (!winners[i + 1]) continue;
      state.fixtures.push({
        id: `${state.competition}_sf_${i / 2}`,
        phase: 'sf',
        round: 1,
        homeCode: winners[i],
        awayCode: winners[i + 1],
        played: false,
      });
    }
    state.phase = 'sf';
  } else if (koPhase === 'sf') {
    if (winners.length >= 2) {
      state.fixtures.push({
        id: `${state.competition}_final_0`,
        phase: 'final',
        round: 1,
        homeCode: winners[0],
        awayCode: winners[1],
        played: false,
      });
    }
    state.phase = 'final';
  } else if (koPhase === 'final') {
    const champCode = winners[0];
    if (champCode) {
      const champTeam = getNationByCode(champCode);
      state.championCode = champCode;
      state.nationResults[champCode] = {
        code: champCode,
        name: champTeam.name,
        competition: state.competition,
        finish: 'champion',
      };
      if (champCode === state.userNationCode) {
        state.userFinish = 'champion';
        state.phase = 'champion';
      } else {
        state.phase = 'eliminated';
      }
    } else {
      state.phase = 'eliminated';
    }
    state.completed = true;
  }

  // If the user was eliminated in QF or SF, auto-simulate remaining rounds to finish cleanly
  if (
    !state.completed &&
    (state.userFinish === 'qf' || state.userFinish === 'sf')
  ) {
    while (!state.completed) {
      simulateInternationalRound(state);
    }
    const champName = state.championCode ? getNationByCode(state.championCode).name : '';
    const finishLabel = state.userFinish === 'qf' ? '8강 탈락' : '4강 탈락';
    userResultLabel = `${userResultLabel} (${finishLabel}${champName ? ` · 우승: ${champName}` : ''})`;
  }

  return { userResultLabel, completed: state.completed };
}

export function getIntlFinishLabel(finish: IntlFinish): string {
  switch (finish) {
    case 'champion':
      return '우승';
    case 'runner_up':
      return '준우승';
    case 'sf':
      return '4강';
    case 'qf':
      return '8강';
    case 'r16':
      return '16강';
    case 'group':
      return '조별리그';
  }
}

/**
 * Checks if the user makes the national team squad (same rules for both Asian Cup & World Cup):
 * - Midfielders (CAM/CM): top 6 OVR among CDM/CM/CAM
 * - Wingers (LW/RW): top 6 OVR among LM/RM/LW/RW
 * - Strikers (ST): top 2 OVR among ST/CF
 */
export function isUserCalledUpToNationalTeam(
  userPosition: 'ST' | 'LW' | 'RW' | 'CAM' | 'CM',
  userOvr: number,
  nationCode: string = USER_DEFAULT_NATION_CODE
): { calledUp: boolean; rank: number; cutoff: number; poolLabel: string } {
  const isMid = userPosition === 'CAM' || userPosition === 'CM';
  const isWing = userPosition === 'LW' || userPosition === 'RW';
  const posGroup = isMid
    ? new Set(['CDM', 'CM', 'CAM'])
    : isWing
      ? new Set(['LM', 'RM', 'LW', 'RW'])
      : new Set(['ST', 'CF']);
  const cutoff = isMid || isWing ? 6 : 2;
  const poolLabel = isMid ? 'CDM/CM/CAM' : isWing ? 'LM/RM/LW/RW' : 'ST';

  const poolOvrs: number[] = [];
  for (const club of ALL_CLUBS) {
    for (const p of club.players) {
      if (resolveNationCode(p.nationality) !== nationCode) continue;
      if (posGroup.has(p.position.toUpperCase())) {
        poolOvrs.push(p.ovr);
      }
    }
  }
  poolOvrs.sort((a, b) => b - a);
  const higherCount = poolOvrs.filter((ovr) => ovr > userOvr).length;
  const rank = higherCount + 1;
  return {
    calledUp: rank <= cutoff,
    rank,
    cutoff,
    poolLabel,
  };
}

const NATION_KITS: Record<
  string,
  { jersey: string; shorts: string; sock: string; accent: string }
> = {
  KOR: { jersey: '#d61f38', shorts: '#151922', sock: '#d61f38', accent: '#f4f7f2' },
  JPN: { jersey: '#1034a6', shorts: '#f4f7f2', sock: '#1034a6', accent: '#f4f7f2' },
  IRN: { jersey: '#f4f7f2', shorts: '#f4f7f2', sock: '#d62828', accent: '#1e7e34' },
  AUS: { jersey: '#f6c700', shorts: '#006b3c', sock: '#f6c700', accent: '#006b3c' },
  SAU: { jersey: '#006c35', shorts: '#f4f7f2', sock: '#006c35', accent: '#f4f7f2' },
  QAT: { jersey: '#6b122b', shorts: '#6b122b', sock: '#f4f7f2', accent: '#f4f7f2' },
  CHN: { jersey: '#cc1c1c', shorts: '#cc1c1c', sock: '#ffd147', accent: '#ffd147' },
  FRA: { jersey: '#1b3668', shorts: '#f4f7f2', sock: '#d62828', accent: '#ffd147' },
  ESP: { jersey: '#c8102e', shorts: '#1a2f63', sock: '#1a2f63', accent: '#ffd147' },
  ENG: { jersey: '#f4f7f2', shorts: '#152242', sock: '#f4f7f2', accent: '#c8102e' },
  GER: { jersey: '#f4f7f2', shorts: '#17191d', sock: '#f4f7f2', accent: '#d62828' },
  POR: { jersey: '#b51923', shorts: '#136b38', sock: '#b51923', accent: '#ffd147' },
  NED: { jersey: '#f36c21', shorts: '#f4f7f2', sock: '#f36c21', accent: '#17191d' },
  ITA: { jersey: '#1b5ec7', shorts: '#f4f7f2', sock: '#1b5ec7', accent: '#f4f7f2' },
  BEL: { jersey: '#b5122b', shorts: '#17191d', sock: '#b5122b', accent: '#ffd147' },
  CRO: { jersey: '#d62828', shorts: '#f4f7f2', sock: '#1b5ec7', accent: '#f4f7f2' },
  ARG: { jersey: '#75aadb', shorts: '#f4f7f2', sock: '#f4f7f2', accent: '#ffd147' },
  BRA: { jersey: '#f5d000', shorts: '#1a4f9c', sock: '#f4f7f2', accent: '#008b47' },
  URU: { jersey: '#6fb3e0', shorts: '#17191d', sock: '#17191d', accent: '#f4f7f2' },
  COL: { jersey: '#fcd116', shorts: '#003893', sock: '#ce1126', accent: '#003893' },
  MAR: { jersey: '#c1272d', shorts: '#006233', sock: '#c1272d', accent: '#f4f7f2' },
  SEN: { jersey: '#f4f7f2', shorts: '#00853f', sock: '#f4f7f2', accent: '#fdef42' },
  NGA: { jersey: '#008751', shorts: '#f4f7f2', sock: '#008751', accent: '#f4f7f2' },
  EGY: { jersey: '#c8102e', shorts: '#f4f7f2', sock: '#17191d', accent: '#ffd147' },
  USA: { jersey: '#f4f7f2', shorts: '#1b3668', sock: '#d62828', accent: '#1b3668' },
  MEX: { jersey: '#006847', shorts: '#f4f7f2', sock: '#ce1126', accent: '#f4f7f2' },
  CAN: { jersey: '#d80621', shorts: '#d80621', sock: '#d80621', accent: '#f4f7f2' },
};

const NATIONAL_SQUAD_CACHE = new Map<string, RealClub>();
let cachedAgingSeason = -1;

function makeFillerPlayer(code: string, teamName: string, pos: string, ovr: number, idx: number): RealPlayer {
  const safeOvr = Math.max(60, Math.min(86, Math.round(ovr)));
  const isGk = pos === 'GK';
  const isDef = ['CB', 'LB', 'RB'].includes(pos);
  const isAtt = ['ST', 'CF', 'LW', 'RW'].includes(pos);
  return {
    name: `${code} Player ${idx}`,
    koName: `${teamName} ${idx}`,
    nationality: code,
    position: pos,
    ovr: safeOvr,
    pace: isGk ? safeOvr - 4 : safeOvr + (isAtt ? 3 : 0),
    shooting: isGk ? safeOvr - 12 : isAtt ? safeOvr + 2 : safeOvr - 8,
    passing: safeOvr - (isDef ? 4 : 0),
    dribbling: isGk ? safeOvr - 8 : safeOvr + (isAtt ? 1 : -3),
    defending: isDef ? safeOvr + 3 : isAtt ? Math.max(30, safeOvr - 24) : safeOvr - 5,
    physicality: safeOvr,
    preferredFoot: idx % 4 === 0 ? 'left' : 'right',
    altPositions: [],
  };
}

/**
 * Builds and registers a playable virtual RealClub for a national team (`INTL::<code>`),
 * pulling real matching-nationality players from `clubs.json` first and filling gaps.
 */
export function getOrCreateNationalTeamClub(code: string): RealClub {
  const currentAgingSeason = getAppliedAgingSeason();
  if (cachedAgingSeason !== currentAgingSeason) {
    NATIONAL_SQUAD_CACHE.clear();
    cachedAgingSeason = currentAgingSeason;
  }
  const cached = NATIONAL_SQUAD_CACHE.get(code);
  if (cached) {
    registerExtraClub(cached);
    return cached;
  }
  const team = getNationByCode(code);
  const matching: RealPlayer[] = [];
  const seen = new Set<string>();
  for (const club of ALL_CLUBS) {
    for (const p of club.players) {
      if (resolveNationCode(p.nationality) !== code) continue;
      const key = `${p.name}|${p.position}`;
      if (seen.has(key)) continue;
      seen.add(key);
      matching.push(p);
    }
  }
  matching.sort((a, b) => b.ovr - a.ovr);

  const picked: RealPlayer[] = [];
  const used = new Set<string>();
  const take = (predicate: (p: RealPlayer) => boolean, limit: number) => {
    for (const p of matching) {
      if (picked.filter(predicate).length >= limit) break;
      const key = `${p.name}|${p.position}`;
      if (used.has(key) || !predicate(p)) continue;
      used.add(key);
      picked.push(p);
    }
  };
  take((p) => p.position === 'GK', 2);
  take((p) => ['CB'].includes(p.position), 3);
  take((p) => ['LB', 'RB', 'LWB', 'RWB'].includes(p.position), 3);
  take((p) => ['CDM', 'CM', 'CAM'].includes(p.position), 4);
  take((p) => ['LM', 'RM', 'LW', 'RW'].includes(p.position), 3);
  take((p) => ['ST', 'CF'].includes(p.position), 3);
  for (const p of matching) {
    if (picked.length >= 18) break;
    const key = `${p.name}|${p.position}`;
    if (!used.has(key)) {
      used.add(key);
      picked.push(p);
    }
  }

  const requiredSlots = ['GK', 'CB', 'CB', 'LB', 'RB', 'CM', 'CM', 'CAM', 'LW', 'RW', 'ST', 'CB', 'CM', 'ST'];
  let fillIdx = 1;
  for (const slotPos of requiredSlots) {
    const hasCount = picked.filter((p) => p.position === slotPos).length;
    const need = slotPos === 'CB' || slotPos === 'CM' ? 2 : 1;
    if (hasCount < need) {
      picked.push(makeFillerPlayer(code, team.name, slotPos, team.ovr - (fillIdx % 3), fillIdx++));
    }
  }

  const kit = NATION_KITS[code] ?? {
    jersey: '#1e6de6',
    shorts: '#f4f7f2',
    sock: '#1e6de6',
    accent: '#ffd147',
  };
  const club: RealClub = {
    id: `INTL::${code}`,
    league: 'International',
    name: team.name,
    displayName: team.name,
    shortCode: code,
    ovr: team.ovr,
    kit,
    players: picked.sort((a, b) => b.ovr - a.ovr),
  };
  NATIONAL_SQUAD_CACHE.set(code, club);
  registerExtraClub(club);
  return club;
}

/**
 * Records a live-played international tournament match result, simulates sibling fixtures
 * in the same phase/round, and advances (or completes on elimination).
 */
export function recordUserIntlMatchResult(
  state: InternationalState,
  fixtureId: string,
  fixHomeGoals: number,
  fixAwayGoals: number,
  userGoals = 0,
  userAssists = 0
): {
  phaseLabel: string;
  penalties?: boolean;
  won?: boolean;
  completed: boolean;
  userResultLabel: string;
} {
  const target = state.fixtures.find((f) => f.id === fixtureId);
  if (!target || target.played) {
    return {
      phaseLabel: getIntlPhaseLabel(state.phase, state.groupRound),
      completed: state.completed,
      userResultLabel: '경기 기록 없음',
    };
  }

  const isKnockout = target.phase !== 'group';
  target.played = true;
  target.homeGoals = fixHomeGoals;
  target.awayGoals = fixAwayGoals;

  let penalties = false;
  let winnerCode: string | undefined;
  if (!isKnockout) {
    winnerCode =
      fixHomeGoals > fixAwayGoals
        ? target.homeCode
        : fixAwayGoals > fixHomeGoals
          ? target.awayCode
          : undefined;
    recordGroupMatch(state.table, target.homeCode, target.awayCode, fixHomeGoals, fixAwayGoals);
  } else if (fixHomeGoals !== fixAwayGoals) {
    winnerCode = fixHomeGoals > fixAwayGoals ? target.homeCode : target.awayCode;
  } else {
    penalties = true;
    const h = getNationByCode(target.homeCode).ovr;
    const a = getNationByCode(target.awayCode).ovr;
    const homeWinProb = Math.min(0.68, Math.max(0.32, 0.5 + (h - a) * 0.015));
    winnerCode = Math.random() < homeWinProb ? target.homeCode : target.awayCode;
  }
  target.winnerCode = winnerCode;
  target.penalties = penalties;

  const isUserHome = target.homeCode === state.userNationCode;
  const oppCode = isUserHome ? target.awayCode : target.homeCode;
  const oppName = getNationByCode(oppCode).name;
  const userScore = isUserHome ? fixHomeGoals : fixAwayGoals;
  const oppScore = isUserHome ? fixAwayGoals : fixHomeGoals;
  let userResultLabel = `vs ${oppName} ${userScore}:${oppScore}${penalties ? ' (승부차기)' : ''}`;
  const won =
    winnerCode !== undefined ? winnerCode === state.userNationCode : userScore > oppScore;

  state.userGoals += userGoals;
  state.userAssists += userAssists;

  if (!isKnockout) {
    // Simulate remaining fixtures in the same group round
    const siblings = state.fixtures.filter(
      (f) => f.phase === 'group' && f.round === target.round && !f.played
    );
    for (const f of siblings) {
      const res = simSingleMatch(f.homeCode, f.awayCode, false);
      f.played = true;
      f.homeGoals = res.homeGoals;
      f.awayGoals = res.awayGoals;
      f.winnerCode = res.winnerCode;
      recordGroupMatch(state.table, f.homeCode, f.awayCode, res.homeGoals, res.awayGoals);
    }
    state.groupRound += 1;
    if (state.groupRound > 3) {
      const advancers = buildGroupAdvancers(state);
      const userEliminated = !advancers.includes(state.userNationCode);
      if (userEliminated) {
        state.userFinish = 'group';
      }
      const qfPairs = shuffle(advancers);
      for (let i = 0; i < qfPairs.length; i += 2) {
        if (!qfPairs[i + 1]) continue;
        state.fixtures.push({
          id: `${state.competition}_qf_${i / 2}`,
          phase: 'qf',
          round: 1,
          homeCode: qfPairs[i],
          awayCode: qfPairs[i + 1],
          played: false,
        });
      }
      state.phase = 'qf';
      if (userEliminated) {
        while (!state.completed) {
          simulateInternationalRound(state);
        }
        const champName = state.championCode ? getNationByCode(state.championCode).name : '';
        userResultLabel = `${userResultLabel} (조별 탈락${champName ? ` · 우승: ${champName}` : ''})`;
      }
    }
  } else {
    const koPhase = target.phase;
    const loserFinish: IntlFinish = koPhase === 'final' ? 'runner_up' : koPhase === 'sf' ? 'sf' : 'qf';
    const userLoserCode =
      target.winnerCode === target.homeCode ? target.awayCode : target.homeCode;
    const loserTeam = getNationByCode(userLoserCode);
    state.nationResults[userLoserCode] = {
      code: userLoserCode,
      name: loserTeam.name,
      competition: state.competition,
      finish: loserFinish,
    };
    if (userLoserCode === state.userNationCode) {
      state.userFinish = loserFinish;
    }

    const winners: string[] = [target.winnerCode!];
    const siblings = state.fixtures.filter((f) => f.phase === koPhase && !f.played);
    for (const f of siblings) {
      const res = simSingleMatch(f.homeCode, f.awayCode, true);
      f.played = true;
      f.homeGoals = res.homeGoals;
      f.awayGoals = res.awayGoals;
      f.winnerCode = res.winnerCode ?? f.homeCode;
      f.penalties = res.penalties;
      const lc = f.winnerCode === f.homeCode ? f.awayCode : f.homeCode;
      const lt = getNationByCode(lc);
      state.nationResults[lc] = {
        code: lc,
        name: lt.name,
        competition: state.competition,
        finish: loserFinish,
      };
      winners.push(f.winnerCode);
    }

    if (koPhase === 'qf') {
      for (let i = 0; i < winners.length; i += 2) {
        if (!winners[i + 1]) continue;
        state.fixtures.push({
          id: `${state.competition}_sf_${i / 2}`,
          phase: 'sf',
          round: 1,
          homeCode: winners[i],
          awayCode: winners[i + 1],
          played: false,
        });
      }
      state.phase = 'sf';
    } else if (koPhase === 'sf') {
      if (winners.length >= 2) {
        state.fixtures.push({
          id: `${state.competition}_final_0`,
          phase: 'final',
          round: 1,
          homeCode: winners[0],
          awayCode: winners[1],
          played: false,
        });
      }
      state.phase = 'final';
    } else if (koPhase === 'final') {
      const champCode = winners[0];
      if (champCode) {
        const champTeam = getNationByCode(champCode);
        state.championCode = champCode;
        state.nationResults[champCode] = {
          code: champCode,
          name: champTeam.name,
          competition: state.competition,
          finish: 'champion',
        };
        if (champCode === state.userNationCode) {
          state.userFinish = 'champion';
          state.phase = 'champion';
        } else {
          state.phase = 'eliminated';
        }
      } else {
        state.phase = 'eliminated';
      }
      state.completed = true;
    }

    if (
      !state.completed &&
      (state.userFinish === 'qf' || state.userFinish === 'sf')
    ) {
      while (!state.completed) {
        simulateInternationalRound(state);
      }
      const champName = state.championCode ? getNationByCode(state.championCode).name : '';
      const finishLabel = state.userFinish === 'qf' ? '8강 탈락' : '4강 탈락';
      userResultLabel = `${userResultLabel} (${finishLabel}${champName ? ` · 우승: ${champName}` : ''})`;
    }
  }

  return {
    phaseLabel: getIntlPhaseLabel(state.phase, state.groupRound),
    penalties,
    won,
    completed: state.completed,
    userResultLabel,
  };
}
