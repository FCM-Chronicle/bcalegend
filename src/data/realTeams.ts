import rawData from './clubs.json';
import {
  getClubTactics,
  getFormationSlots,
  type FormationId,
  type FormationSlot,
  type TacticalProfile,
  type TeamSide,
} from './formations';

/** Compact tuple: [name, pos, ovr, pace, sho, pas, dri, def, phy, leftFoot(0|1), altPos, koName?, nationality?] */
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
  })),
}));

const CLUB_MAP = new Map<string, RealClub>(ALL_CLUBS.map((c) => [c.id, c]));

export const KLEAGUE_CLUBS: RealClub[] = ALL_CLUBS
  .filter((c) => c.league === 'K League 1')
  .sort((a, b) => b.ovr - a.ovr || a.displayName.localeCompare(b.displayName, 'ko'));

export function getClubById(id: string): RealClub {
  return CLUB_MAP.get(id) ?? KLEAGUE_CLUBS[0] ?? ALL_CLUBS[0];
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
