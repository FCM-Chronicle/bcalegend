import rawData from './clubs.json';
import {
  getClubTactics,
  getFormationSlots,
  type FormationId,
  type FormationSlot,
  type TacticalProfile,
  type TeamSide,
} from './formations';

/** Compact tuple: [name, pos, ovr, pace, sho, pas, dri, def, phy, leftFoot(0|1), altPos, koName?, nationality?, birthYear?] */
type PlayerTuple = [
  string,
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  string,
  string?,
  string?,
  number?,
];

interface RawClub {
  id: string;
  league: string;
  name: string;
  ko: string;
  short: string;
  ovr: number;
  kit: [string, string, string, string];
  players: PlayerTuple[];
}

export interface RealPlayer {
  name: string;
  koName: string;
  nationality: string;
  position: string;
  ovr: number;
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  physicality: number;
  preferredFoot: 'left' | 'right';
  altPositions: string[];
  birthYear?: number;
}

export interface RealClub {
  id: string;
  league: string;
  name: string;
  displayName: string;
  shortCode: string;
  ovr: number;
  kit: {
    jersey: string;
    shorts: string;
    sock: string;
    accent: string;
  };
  players: RealPlayer[];
}

const parsed = rawData as { leagues: string[]; clubs: RawClub[] };

export const ALL_LEAGUES: string[] = parsed.leagues;

export const ALL_CLUBS: RealClub[] = parsed.clubs.map((c) => ({
  id: c.id,
  league: c.league,
  name: c.name,
  displayName: c.ko || c.name,
  shortCode: c.short,
  ovr: c.ovr,
  kit: {
    jersey: c.kit[0],
    shorts: c.kit[1],
    sock: c.kit[2],
    accent: c.kit[3],
  },
  players: c.players.map((p) => ({
    name: p[0],
    koName: p[11] || p[0],
    nationality: p[12] || '',
    position: p[1],
    ovr: p[2],
    pace: p[3],
    shooting: p[4],
    passing: p[5],
    dribbling: p[6],
    defending: p[7],
    physicality: p[8],
    preferredFoot: p[9] === 1 ? 'left' : 'right',
    altPositions: p[10] ? p[10].split(/\s+/).filter(Boolean) : [],
    birthYear: typeof p[13] === 'number' ? p[13] : undefined,
  })),
}));

const CLUB_MAP = new Map<string, RealClub>(ALL_CLUBS.map((c) => [c.id, c]));
const EXTRA_CLUB_MAP = new Map<string, RealClub>();

interface BaseClubSnapshot {
  ovr: number;
  players: RealPlayer[];
}

const BASE_CLUB_SNAPSHOTS = new Map<string, BaseClubSnapshot>(
  ALL_CLUBS.map((c) => [
    c.id,
    {
      ovr: c.ovr,
      players: c.players.map((p) => ({ ...p, altPositions: [...p.altPositions] })),
    },
  ])
);

let lastAppliedAgingSeason = 1;

function hash01(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % 10000) / 10000;
}

function getAiRetirementChance(age: number): number {
  if (age < 35) return 0;
  if (age === 35) return 0.12;
  if (age === 36) return 0.22;
  if (age === 37) return 0.35;
  if (age === 38) return 0.5;
  if (age === 39) return 0.65;
  if (age >= 42) return 1.0;
  return 0.85;
}

function clampStat(v: number, min = 40, max = 96): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}

export function getAppliedAgingSeason(): number {
  return lastAppliedAgingSeason;
}

const REGEN_FIRST_KO = ['민준', '서준', '도윤', '지호', '현우', '준서', '시우', '우진', '건우', '예준', '하준', '태윤'];
const REGEN_LAST_KO = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '서'];
const REGEN_FIRST_INTL = ['Lucas', 'Mateo', 'Leo', 'Hugo', 'Noah', 'Enzo', 'Marco', 'Liam', 'Diego', 'Kai', 'Theo', 'Milan', 'Rafa', 'Davi', 'Alex', 'Julian'];
const REGEN_LAST_INTL = ['Silva', 'Santos', 'Rossi', 'Muller', 'Garcia', 'Lopez', 'Costa', 'Meyer', 'Novak', 'Kovac', 'Moreau', 'Weber', 'Alvarez', 'Reyes', 'Ferreira', 'Bauer'];

/** Computes a realistic individual potential ceiling so not every player reaches max OVR. */
function rollPotentialCap(seed: string, currentOvr: number, baseAge: number, baseClubOvr: number): number {
  const tier = hash01(`${seed}|potTier`);
  const jitter = hash01(`${seed}|potJit`);

  if (baseAge <= 23) {
    // 15% limited/bust, 45% normal/squad, 28% strong starter, 12% star
    if (tier < 0.15) {
      return Math.min(93, Math.max(currentOvr + 1, Math.min(currentOvr + 4, baseClubOvr - 5 + Math.round(jitter * 3))));
    }
    if (tier < 0.60) {
      return Math.min(94, Math.max(currentOvr + 3, Math.min(currentOvr + 7, baseClubOvr - 2 + Math.round(jitter * 3))));
    }
    if (tier < 0.88) {
      return Math.min(95, Math.max(currentOvr + 5, Math.min(currentOvr + 10, baseClubOvr + Math.round(jitter * 2))));
    }
    return Math.min(96, Math.max(currentOvr + 7, Math.min(currentOvr + 13, baseClubOvr + 2 + Math.round(jitter * 3))));
  }

  // Older/prime players: modest remaining upside
  if (tier < 0.45) return currentOvr;
  if (tier < 0.82) return Math.min(95, currentOvr + 1);
  return Math.min(96, currentOvr + 2);
}

function makeRegenPlayer(
  club: RealClub,
  baseClubOvr: number,
  retiredBase: RealPlayer,
  retireYear: number,
  yearsElapsed: number,
  startYear: number
): RealPlayer {
  const seed = `${club.id}|regen|${retiredBase.name}|${retireYear}`;
  const r1 = hash01(`${seed}|1`);
  const r2 = hash01(`${seed}|2`);
  const r3 = hash01(`${seed}|3`);
  const r4 = hash01(`${seed}|4`);
  const growthPace = 0.6 + hash01(`${seed}|pace`) * 0.55; // some develop faster, some plateau early

  const isKo = retiredBase.nationality.toLowerCase().includes('korea');
  const firstName = isKo
    ? REGEN_FIRST_KO[Math.floor(r1 * REGEN_FIRST_KO.length)]
    : REGEN_FIRST_INTL[Math.floor(r1 * REGEN_FIRST_INTL.length)];
  const lastName = isKo
    ? REGEN_LAST_KO[Math.floor(r2 * REGEN_LAST_KO.length)]
    : REGEN_LAST_INTL[Math.floor(r2 * REGEN_LAST_INTL.length)];
  const fullName = isKo ? `${lastName}${firstName}` : `${firstName} ${lastName}`;

  const debutAge = 17 + Math.floor(r3 * 3); // 17..19 at debut
  const birthYear = startYear + retireYear - debutAge;
  const ageNow = startYear + yearsElapsed - birthYear;

  const isGk = retiredBase.position === 'GK';
  const isDef = ['CB', 'LB', 'RB', 'LWB', 'RWB', 'CDM'].includes(retiredBase.position);
  const isAtt = ['ST', 'CF', 'LW', 'RW'].includes(retiredBase.position);

  // Debut noticeably below club average so they have to earn a spot
  const debutOvr = clampStat(baseClubOvr - 12 + Math.round(r4 * 6), 54, 81);
  const tier = hash01(`${seed}|potTier`);
  const jitter = hash01(`${seed}|potJit`);
  // Balanced regen potential distribution so club OVR stays anchored (no runaway inflation!)
  const maxGrowthOvr = Math.min(
    95,
    tier < 0.2
      ? baseClubOvr - 6 + Math.round(jitter * 3)
      : tier < 0.65
        ? baseClubOvr - 2 + Math.round(jitter * 3)
        : tier < 0.9
          ? baseClubOvr + 1 + Math.round(jitter * 2)
          : baseClubOvr + 3 + Math.round(jitter * 2)
  );

  let ovr = debutOvr;
  const ageYears = Math.max(0, yearsElapsed - retireYear);
  for (let dy = 1; dy <= ageYears; dy++) {
    const a = debutAge + dy;
    const gr = hash01(`${seed}|g|${dy}`);
    const eff = gr / growthPace;
    if (a <= 20) {
      const gain = eff < 0.25 ? 3 : eff < 0.7 ? 2 : eff < 1.15 ? 1 : 0;
      ovr = Math.min(maxGrowthOvr, ovr + gain);
    } else if (a <= 23) {
      const gain = eff < 0.35 ? 2 : eff < 0.85 ? 1 : 0;
      ovr = Math.min(maxGrowthOvr, ovr + gain);
    } else if (a <= 26) {
      if (eff < 0.3 && ovr < maxGrowthOvr) ovr += 1;
    } else if (a >= 32) {
      const drop = a >= 37 ? 3 : a >= 34 ? 2 : 1;
      ovr = Math.max(52, ovr - drop);
    }
  }

  return {
    name: fullName,
    koName: fullName,
    nationality: retiredBase.nationality,
    position: retiredBase.position,
    ovr,
    pace: clampStat(isGk ? ovr - 5 : ovr + (isAtt ? 4 : isDef ? 0 : 2) - (ageNow >= 32 ? 3 : 0), 40, 96),
    shooting: clampStat(isGk ? ovr - 18 : isAtt ? ovr + 3 : ovr - 8, 35, 96),
    passing: clampStat(isGk ? ovr - 6 : isDef ? ovr - 4 : ovr + 1, 40, 96),
    dribbling: clampStat(isGk ? ovr - 10 : isAtt ? ovr + 2 : isDef ? ovr - 6 : ovr + 1, 40, 96),
    defending: clampStat(isGk ? ovr - 22 : isDef ? ovr + 3 : isAtt ? Math.max(30, ovr - 28) : ovr - 6, 30, 96),
    physicality: clampStat(ovr - (ageNow <= 19 ? 4 : ageNow >= 33 ? 3 : 0), 40, 96),
    preferredFoot: r3 < 0.25 ? 'left' : 'right',
    altPositions: [...retiredBase.altPositions],
    birthYear,
  };
}

/**
 * Deterministically ages, grows, declines, retires, and replaces AI players across ALL_CLUBS
 * for the given career season (Season 1 = 2027).
 * Applies automatically to both new and in-progress saves on load/season advance.
 * Young players have varied potential tiers & growth speeds to prevent OVR inflation,
 * and retiring veterans are replaced by academy regens with zero localStorage bloat.
 */
export function applyWorldPlayerAgingForSeason(season: number): void {
  const safeSeason = Math.max(1, Math.round(season));
  if (safeSeason === lastAppliedAgingSeason) return;
  lastAppliedAgingSeason = safeSeason;

  const yearsElapsed = safeSeason - 1;
  const startYear = 2027;
  const currentYear = startYear + yearsElapsed;

  for (const club of ALL_CLUBS) {
    const base = BASE_CLUB_SNAPSHOTS.get(club.id);
    if (!base) continue;

    if (yearsElapsed === 0) {
      club.ovr = base.ovr;
      club.players = base.players.map((p) => ({ ...p, altPositions: [...p.altPositions] }));
      continue;
    }

    const activePlayers: RealPlayer[] = [];

    for (const bp of base.players) {
      const birthYear = bp.birthYear ?? startYear - 25;
      const baseAge = startYear - birthYear;

      let ovr = bp.ovr;
      let pace = bp.pace;
      let shooting = bp.shooting;
      let passing = bp.passing;
      let dribbling = bp.dribbling;
      let defending = bp.defending;
      let physicality = bp.physicality;
      let retiredYear = 0;

      const pSeed = `${club.id}|${bp.name}`;
      const maxGrowthOvr = rollPotentialCap(pSeed, bp.ovr, baseAge, base.ovr);
      const growthPace = 0.6 + hash01(`${pSeed}|pace`) * 0.55;

      for (let y = 1; y <= yearsElapsed; y++) {
        const age = baseAge + y;
        const r = hash01(`${pSeed}|${y}`);

        // Check retirement for older players
        const retChance = getAiRetirementChance(age);
        if (retChance > 0 && r < retChance) {
          retiredYear = y;
          break;
        }

        const eff = r / growthPace;
        if (age <= 20) {
          const gain = eff < 0.28 ? 3 : eff < 0.72 ? 2 : eff < 1.15 ? 1 : 0;
          if (gain > 0) {
            ovr = Math.min(maxGrowthOvr, ovr + gain);
            pace = clampStat(pace + gain);
            shooting = clampStat(shooting + gain);
            passing = clampStat(passing + gain);
            dribbling = clampStat(dribbling + gain);
            defending = clampStat(defending + Math.max(0, gain - 1));
            physicality = clampStat(physicality + gain);
          }
        } else if (age <= 23) {
          const gain = eff < 0.35 ? 2 : eff < 0.85 ? 1 : 0;
          if (gain > 0) {
            ovr = Math.min(maxGrowthOvr, ovr + gain);
            pace = clampStat(pace + gain);
            shooting = clampStat(shooting + gain);
            passing = clampStat(passing + gain);
            dribbling = clampStat(dribbling + gain);
            defending = clampStat(defending + 1);
            physicality = clampStat(physicality + gain);
          }
        } else if (age <= 26) {
          if (eff < 0.28 && ovr < maxGrowthOvr) {
            ovr += 1;
            shooting = clampStat(shooting + 1);
            passing = clampStat(passing + 1);
            dribbling = clampStat(dribbling + 1);
          }
        } else if (age >= 32) {
          const drop = age >= 37 ? 3 : age >= 34 ? 2 : 1;
          ovr = Math.max(48, ovr - drop);
          pace = clampStat(pace - drop - (age >= 34 ? 1 : 0), 40);
          physicality = clampStat(physicality - drop, 40);
          dribbling = clampStat(dribbling - Math.max(0, drop - 1), 42);
          passing = clampStat(passing - (age >= 35 ? 1 : 0), 44);
          shooting = clampStat(shooting - (age >= 36 ? 1 : 0), 44);
          defending = clampStat(defending - (age >= 34 ? 1 : 0), 40);
        }
      }

      if (retiredYear > 0) {
        // Replace retired veteran with a fresh academy regen in the exact same position!
        activePlayers.push(makeRegenPlayer(club, base.ovr, bp, retiredYear, yearsElapsed, startYear));
      } else {
        activePlayers.push({
          ...bp,
          ovr,
          pace,
          shooting,
          passing,
          dribbling,
          defending,
          physicality,
          altPositions: [...bp.altPositions],
        });
      }
    }

    activePlayers.sort((a, b) => b.ovr - a.ovr);
    club.players = activePlayers;

    // Recalculate club OVR from the top 11 active players
    const xi = activePlayers.slice(0, 11);
    if (xi.length > 0) {
      club.ovr = Math.round(xi.reduce((acc, p) => acc + p.ovr, 0) / xi.length);
    }
  }

  void currentYear;
}

/** Registers a dynamically built club (e.g. a national team squad) so matchMode can load it cleanly. */
export function registerExtraClub(club: RealClub): void {
  EXTRA_CLUB_MAP.set(club.id, club);
}

export const KLEAGUE_CLUBS: RealClub[] = ALL_CLUBS
  .filter((c) => c.league === 'K League 1')
  .sort((a, b) => b.ovr - a.ovr || a.displayName.localeCompare(b.displayName, 'ko'));

export function getClubById(id: string): RealClub {
  return CLUB_MAP.get(id) ?? EXTRA_CLUB_MAP.get(id) ?? KLEAGUE_CLUBS[0] ?? ALL_CLUBS[0];
}

export function getClubsByLeague(league: string): RealClub[] {
  return ALL_CLUBS
    .filter((c) => c.league === league)
    .sort((a, b) => b.ovr - a.ovr || a.displayName.localeCompare(b.displayName, 'ko'));
}

const KLEAGUE_RIVALS: Record<string, string> = {
  'K League 1::Ulsan HD FC': 'K League 1::Jeonbuk Hyundai',
  'K League 1::Jeonbuk Hyundai': 'K League 1::Ulsan HD FC',
  'K League 1::FC Seoul': 'K League 1::Incheon United',
  'K League 1::Incheon United': 'K League 1::FC Seoul',
  'K League 1::Pohang Steelers': 'K League 1::Ulsan HD FC',
  'K League 1::Daejeon Hana': 'K League 1::Jeonbuk Hyundai',
  'K League 1::Gangwon FC': 'K League 1::FC Seoul',
  'K League 1::Gimcheon Sangmu': 'K League 1::Pohang Steelers',
  'K League 1::Gwangju FC': 'K League 1::Jeonbuk Hyundai',
  'K League 1::Jeju United': 'K League 1::Incheon United',
  'K League 1::FC Anyang': 'K League 1::FC Seoul',
  'K League 1::Bucheon FC 1995': 'K League 1::Incheon United',
};

const LEAGUE_DISPLAY_NAMES: Record<string, string> = {
  'K League 1': 'K리그 1',
  'Premier League': '프리미어리그',
  'EFL Championship': 'EFL 챔피언십',
  'EFL League One': 'EFL 리그 원',
  'EFL League Two': 'EFL 리그 투',
  'LALIGA EA SPORTS': '라리가',
  'LALIGA HYPERMOTION': '라리가 2 (하이퍼모션)',
  Bundesliga: '분데스리가',
  'Bundesliga 2': '2. 분데스리가',
  '3. Liga': '3. 리가',
  'Serie A Enilive': '세리에 A',
  'Serie BKT': '세리에 B',
  "Ligue 1 McDonald's": '리그 1',
  'Ligue 2 BKT': '리그 2',
  Eredivisie: '에레디비시',
  'Liga Portugal': '프리메이라리가',
  'Scottish Premiership': '스코틀랜드 리그',
  'Trendyol Süper Lig': '튀르키예 쉬페르리그',
  MLS: 'MLS',
  'ROSHN Saudi League': '사우디 리그',
  CSL: '중국 슈퍼리그',
};

const LEAGUE_TIER_MULT: Record<string, number> = {
  'Premier League': 1.32,
  'LALIGA EA SPORTS': 1.28,
  Bundesliga: 1.24,
  'Serie A Enilive': 1.22,
  "Ligue 1 McDonald's": 1.16,
  'Liga Portugal': 1.08,
  Eredivisie: 1.08,
  'EFL Championship': 1.02,
  'LALIGA HYPERMOTION': 0.92,
  'Bundesliga 2': 0.92,
  'Serie BKT': 0.90,
  'Ligue 2 BKT': 0.88,
  'EFL League One': 0.78,
  '3. Liga': 0.74,
  'EFL League Two': 0.68,
  MLS: 1.02,
  'ROSHN Saudi League': 1.05,
  'Trendyol Süper Lig': 1.0,
  'Scottish Premiership': 0.96,
  'K League 1': 0.85,
  CSL: 0.82,
};

export type StadiumTier = 'low' | 'mid' | 'elite';

export function getStadiumTierForLeague(league: string, clubOvr?: number): StadiumTier {
  if (
    league === 'International' ||
    league === 'Premier League' ||
    league === 'LALIGA EA SPORTS' ||
    league === 'Bundesliga' ||
    league === 'Serie A Enilive' ||
    league === "Ligue 1 McDonald's"
  ) {
    return 'elite';
  }
  if (
    league === 'K League 1' ||
    league === 'CSL' ||
    league === 'Scottish Premiership' ||
    league === 'EFL League One' ||
    league === 'EFL League Two' ||
    league === '3. Liga'
  ) {
    return 'low';
  }
  if (clubOvr !== undefined && clubOvr >= 84) {
    return 'elite';
  }
  return 'mid';
}

export function getStadiumTierLabel(tier: StadiumTier): string {
  if (tier === 'elite') return '메가 아레나';
  if (tier === 'mid') return '프로 스타디움';
  return '지역 경기장';
}

export function getLeagueDisplayName(league: string): string {
  return LEAGUE_DISPLAY_NAMES[league] ?? league;
}

export function getLeagueTierMult(league: string): number {
  return LEAGUE_TIER_MULT[league] ?? 1.0;
}

export function getDefaultRivalClub(homeClubId: string): RealClub {
  const rivalId = KLEAGUE_RIVALS[homeClubId];
  if (rivalId && CLUB_MAP.has(rivalId)) return CLUB_MAP.get(rivalId)!;
  const homeClub = getClubById(homeClubId);
  const sameLeague = getClubsByLeague(homeClub.league).filter((c) => c.id !== homeClubId);
  if (sameLeague.length > 0) return sameLeague[0];
  return KLEAGUE_CLUBS.find((c) => c.id !== homeClubId) ?? KLEAGUE_CLUBS[0];
}

function hexToNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

function hexToRgb(hex: string): [number, number, number] {
  const n = hexToNum(hex);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Ensures the Away team wears a visually distinct contrast kit if primary jerseys clash */
export function resolveTeamKits(homeClub: RealClub, awayClub: RealClub): {
  home: { jersey: number; shorts: number; sock: number };
  away: { jersey: number; shorts: number; sock: number };
  awaySwitched: boolean;
} {
  const [hr, hg, hb] = hexToRgb(homeClub.kit.jersey);
  const [ar, ag, ab] = hexToRgb(awayClub.kit.jersey);
  const dist = Math.hypot(hr - ar, hg - ag, hb - ab);

  const homeKit = {
    jersey: hexToNum(homeClub.kit.jersey),
    shorts: hexToNum(homeClub.kit.shorts),
    sock: hexToNum(homeClub.kit.sock),
  };

  if (dist < 115) {
    // High-contrast away fallback (white/dark-slate or deep crimson if home is already light!)
    const homeLum = hr * 0.299 + hg * 0.587 + hb * 0.114;
    const awayKit =
      homeLum > 175
        ? { jersey: 0xc81d25, shorts: 0x191b1f, sock: 0xc81d25 }
        : { jersey: 0xf4f6f2, shorts: 0x1e252c, sock: 0xf4f6f2 };
    return { home: homeKit, away: awayKit, awaySwitched: true };
  }

  return {
    home: homeKit,
    away: {
      jersey: hexToNum(awayClub.kit.jersey),
      shorts: hexToNum(awayClub.kit.shorts),
      sock: hexToNum(awayClub.kit.sock),
    },
    awaySwitched: false,
  };
}

/** Preferred position matching map for 4-3-3 slots */
const SLOT_POS_PRIORITY: Record<string, string[]> = {
  GK: ['GK'],
  LB: ['LB', 'LWB', 'LM', 'CB'],
  CB: ['CB', 'CDM', 'RB', 'LB'],
  RB: ['RB', 'RWB', 'RM', 'CB'],
  CDM: ['CDM', 'CM', 'CB', 'CAM'],
  CM: ['CM', 'CDM', 'CAM', 'LM', 'RM'],
  AM: ['CAM', 'CM', 'LW', 'RW', 'ST'],
  LW: ['LW', 'LM', 'ST', 'CAM', 'RW'],
  RW: ['RW', 'RM', 'ST', 'CAM', 'LW'],
  ST: ['ST', 'CF', 'LW', 'RW', 'CAM'],
};

function scoreForSlot(p: RealPlayer, slotLabel: string): number {
  if (slotLabel === 'GK') {
    return p.position === 'GK' ? 1000 + p.ovr : p.ovr - 200;
  }
  if (p.position === 'GK') return -500;
  const prefs = SLOT_POS_PRIORITY[slotLabel] ?? ['CM'];
  const mainIdx = prefs.indexOf(p.position);
  if (mainIdx === 0) return 120 + p.ovr;
  if (mainIdx === 1) return 105 + p.ovr;
  if (mainIdx >= 2) return 90 + p.ovr;
  let altBest = -1;
  for (const ap of p.altPositions) {
    const idx = prefs.indexOf(ap);
    if (idx !== -1 && (altBest === -1 || idx < altBest)) altBest = idx;
  }
  if (altBest === 0) return 110 + p.ovr;
  if (altBest === 1) return 98 + p.ovr;
  if (altBest >= 2) return 85 + p.ovr;
  return p.ovr + 40;
}

/** Converts real pace (45..99) into noticeably differentiated 3D field speed (m/s) */
function paceToFieldSpeed(pace: number, isGk: boolean): number {
  if (isGk) return 4.8;
  return Math.max(5.05, Math.min(7.95, 5.0 + ((pace - 48) / 48) * 2.85));
}

/**
 * Picks the strongest real 4-3-3 Starting XI from a club's roster,
 * preserving each player's real name, OVR, pace, shooting, passing, dribbling & defending.
 */
export function buildClubFormation(
  club: RealClub,
  team: TeamSide,
  kitColors: { jersey: number; shorts: number; sock: number },
  formationOverride?: FormationId,
  kitType: 0 | 1 = 0
): FormationSlot[] {
  const tactics: TacticalProfile = getClubTactics(club.id, club.ovr);
  const chosenForm = formationOverride ?? tactics.formation;
  const base = getFormationSlots(chosenForm, team);
  const used = new Set<number>();

  return base.map((slot) => {
    let bestIdx = -1;
    let bestScore = -9999;
    for (let i = 0; i < club.players.length; i++) {
      if (used.has(i)) continue;
      const s = scoreForSlot(club.players[i], slot.label);
      if (s > bestScore) {
        bestScore = s;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      used.add(bestIdx);
      const p = club.players[bestIdx];
      return {
        ...slot,
        playerName: p.name,
        ovr: p.ovr,
        shooting: p.shooting,
        passing: p.passing,
        dribbling: p.dribbling,
        defending: p.defending,
        speed: paceToFieldSpeed(p.pace, slot.role === 'GK'),
        league: club.league,
        clubId: club.id,
        kitType,
        kitColors,
      };
    }
    return { ...slot, playerName: club.shortCode, ovr: club.ovr, league: club.league, clubId: club.id, kitType, kitColors };
  });
}

/** Returns top 3 star players summary string (for club picker cards) */
export function getClubStarsLabel(club: RealClub): string {
  return club.players
    .slice(0, 3)
    .map((p) => `${p.name} ${p.ovr}`)
    .join(' · ');
}
