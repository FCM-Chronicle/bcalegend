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

/**
 * Deterministically ages, grows, declines, and retires all AI players across ALL_CLUBS
 * for the given career season (Season 1 = 2027).
 * Because `club.players` and `club.ovr` are updated in-place from immutable Season 1 snapshots,
 * `buildClubFormation()` automatically picks the new Starting XI based on live aged OVRs
 * and excludes retired players, with zero localStorage bloat.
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
    const retiredFallback: RealPlayer[] = [];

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
      let retired = false;

      const maxGrowthOvr = Math.min(94, bp.ovr + (baseAge <= 20 ? 12 : baseAge <= 23 ? 8 : 4));

      for (let y = 1; y <= yearsElapsed; y++) {
        const age = baseAge + y;
        const r = hash01(`${club.id}|${bp.name}|${y}`);

        // Check retirement for older players
        const retChance = getAiRetirementChance(age);
        if (retChance > 0 && r < retChance) {
          retired = true;
          break;
        }

        if (age <= 21) {
          const gain = r < 0.35 ? 3 : r < 0.8 ? 2 : 1;
          ovr = Math.min(maxGrowthOvr, ovr + gain);
          pace = clampStat(pace + gain);
          shooting = clampStat(shooting + gain);
          passing = clampStat(passing + gain);
          dribbling = clampStat(dribbling + gain);
          defending = clampStat(defending + Math.max(0, gain - 1));
          physicality = clampStat(physicality + gain);
        } else if (age <= 24) {
          const gain = r < 0.45 ? 2 : r < 0.85 ? 1 : 0;
          ovr = Math.min(maxGrowthOvr, ovr + gain);
          pace = clampStat(pace + gain);
          shooting = clampStat(shooting + gain);
          passing = clampStat(passing + gain);
          dribbling = clampStat(dribbling + gain);
          defending = clampStat(defending + (gain > 0 ? 1 : 0));
          physicality = clampStat(physicality + gain);
        } else if (age <= 28) {
          if (r < 0.2 && ovr < maxGrowthOvr) {
            ovr += 1;
            shooting = clampStat(shooting + 1);
            passing = clampStat(passing + 1);
            dribbling = clampStat(dribbling + 1);
          }
        } else if (age >= 31) {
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

      const agedPlayer: RealPlayer = {
        ...bp,
        ovr,
        pace,
        shooting,
        passing,
        dribbling,
        defending,
        physicality,
        altPositions: [...bp.altPositions],
      };

      if (retired) {
        retiredFallback.push(agedPlayer);
      } else {
        activePlayers.push(agedPlayer);
      }
    }

    // Ensure every club always keeps at least 14 playable players (never breaks Starting XI)
    if (activePlayers.length < 14 && retiredFallback.length > 0) {
      retiredFallback.sort((a, b) => (b.birthYear ?? 0) - (a.birthYear ?? 0) || b.ovr - a.ovr);
      while (activePlayers.length < 14 && retiredFallback.length > 0) {
        activePlayers.push(retiredFallback.shift()!);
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

  // Keep variable referenced cleanly for clarity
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
