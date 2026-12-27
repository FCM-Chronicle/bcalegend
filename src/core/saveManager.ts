import type { CareerState } from './career';
import { createInitialCareer } from './career';
import { defaultProfile, type PlayerProfile } from './profile';
import type { PlayerStats } from './types';
import { getClubById, getLeagueDisplayName } from '../data/realTeams';
import type { SkyPreset } from '../world/textures';
import type { WeatherPreset } from '../world/weather';

export const STATS_STORAGE_KEY = 'soccer3d_career_v2';
export const SAVE_SLOTS_KEY = 'soccer3d_save_slots_v1';
export const CONTROLS_STORAGE_KEY = 'soccer3d_controls_v1';
export const MAX_SAVE_SLOTS = 3;

export interface SaveFilePayload {
  format: 'striker-1st-save';
  version: 1;
  savedAt: string;
  label?: string;
  profile: PlayerProfile;
  stats: PlayerStats;
  career: CareerState;
}

export interface SaveSlotSummary {
  slotIndex: number;
  savedAt: string;
  label: string;
  playerName: string;
  clubName: string;
  leagueName: string;
  season: number;
  round: number;
  totalRounds: number;
  ovr: number;
  level: number;
  careerGoals: number;
  payload: SaveFilePayload;
}

export interface ControlsSettings {
  mouseSensitivity: number; // multiplier: 0.4 .. 2.2 (default 1.0)
  skyPreset: SkyPreset;
  weatherPreset: WeatherPreset;
}

export function defaultStats(): PlayerStats {
  return {
    level: 1,
    xp: 0,
    xpToNext: 180,
    dribble: 64,
    shooting: 63,
    speed: 65,
    control: 62,
    totalGoals: 0,
    totalConesPassed: 0,
    bestTimes: {},
  };
}

export function loadStats(): PlayerStats {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return defaultStats();
    const parsed = JSON.parse(raw) as Partial<PlayerStats>;
    return { ...defaultStats(), ...parsed };
  } catch {
    return defaultStats();
  }
}

export function saveStats(stats: PlayerStats): void {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

export function calcPlayerOvr(stats: PlayerStats): number {
  return Math.round((stats.dribble + stats.shooting + stats.speed + stats.control) / 4);
}

export function loadControlsSettings(): ControlsSettings {
  try {
    const raw = localStorage.getItem(CONTROLS_STORAGE_KEY);
    if (!raw) return { mouseSensitivity: 1.0, skyPreset: 'day', weatherPreset: 'clear' };
    const parsed = JSON.parse(raw) as Partial<ControlsSettings>;
    const sens = Number(parsed.mouseSensitivity);
    const sky =
      parsed.skyPreset === 'day' ||
      parsed.skyPreset === 'sunset' ||
      parsed.skyPreset === 'night' ||
      parsed.skyPreset === 'incursion'
        ? parsed.skyPreset
        : 'day';
    const weather =
      parsed.weatherPreset === 'clear' ||
      parsed.weatherPreset === 'rain' ||
      parsed.weatherPreset === 'snow' ||
      parsed.weatherPreset === 'fog'
        ? parsed.weatherPreset
        : 'clear';
    return {
      mouseSensitivity: Number.isFinite(sens) ? Math.max(0.4, Math.min(2.2, sens)) : 1.0,
      skyPreset: sky,
      weatherPreset: weather,
    };
  } catch {
    return { mouseSensitivity: 1.0, skyPreset: 'day', weatherPreset: 'clear' };
  }
}

export function saveControlsSettings(settings: ControlsSettings): void {
  try {
    const clean: ControlsSettings = {
      mouseSensitivity: Math.max(0.4, Math.min(2.2, settings.mouseSensitivity)),
      skyPreset: settings.skyPreset,
      weatherPreset: settings.weatherPreset,
    };
    localStorage.setItem(CONTROLS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage errors
  }
}

export function buildSavePayload(
  profile: PlayerProfile,
  stats: PlayerStats,
  career: CareerState,
  label?: string
): SaveFilePayload {
  return {
    format: 'striker-1st-save',
    version: 1,
    savedAt: new Date().toISOString(),
    label,
    profile: structuredClone(profile),
    stats: structuredClone(stats),
    career: structuredClone(career),
  };
}

function summarizePayload(slotIndex: number, payload: SaveFilePayload): SaveSlotSummary {
  const club = getClubById(payload.career.clubId || payload.profile.clubId);
  return {
    slotIndex,
    savedAt: payload.savedAt,
    label: payload.label || `슬롯 ${slotIndex + 1}`,
    playerName: payload.profile.name,
    clubName: club.displayName,
    leagueName: getLeagueDisplayName(payload.career.league || club.league),
    season: payload.career.season,
    round: payload.career.round,
    totalRounds: payload.career.totalRounds,
    ovr: calcPlayerOvr(payload.stats),
    level: payload.stats.level,
    careerGoals: payload.career.careerGoals,
    payload,
  };
}

function sanitizeFilenamePart(raw: string): string {
  return raw
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20) || 'save';
}

export function formatSaveTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function exportSaveToFile(payload: SaveFilePayload): string {
  const d = new Date(payload.savedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateStamp = Number.isNaN(d.getTime())
    ? 'backup'
    : `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
  const clubName = getClubById(payload.career.clubId || payload.profile.clubId).displayName;
  const filename = `striker1st_S${payload.career.season}_${sanitizeFilenamePart(clubName)}_${sanitizeFilenamePart(payload.profile.name)}_${dateStamp}.json`;

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export function parseSaveFileText(
  rawText: string
): { ok: true; payload: SaveFilePayload } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: '올바른 JSON 세이브 파일이 아닙니다.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: '세이브 파일 형식이 손상되었습니다.' };
  }

  const obj = parsed as Partial<SaveFilePayload> & Record<string, unknown>;
  if (obj.format && obj.format !== 'striker-1st-save') {
    return { ok: false, error: 'STRIKER 1ST 세이브 파일이 아닙니다.' };
  }
  if (!obj.profile || typeof obj.profile !== 'object' || !obj.stats || typeof obj.stats !== 'object' || !obj.career || typeof obj.career !== 'object') {
    return { ok: false, error: '필수 데이터(profile, stats, career)가 누락되었습니다.' };
  }

  const rawProfile = obj.profile as Partial<PlayerProfile>;
  const safeName =
    typeof rawProfile.name === 'string'
      ? rawProfile.name.replace(/[<>]/g, '').trim().slice(0, 16) || defaultProfile().name
      : defaultProfile().name;
  const mergedProfile: PlayerProfile = {
    ...defaultProfile(),
    ...rawProfile,
    name: safeName,
    number: Number.isFinite(Number(rawProfile.number))
      ? Math.max(1, Math.min(99, Math.round(Number(rawProfile.number))))
      : defaultProfile().number,
  };

  const clampStat = (val: unknown, fallback: number): number => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.max(1, Math.min(99, Math.round(n))) : fallback;
  };
  const clampNum = (val: unknown, fallback: number, min = 0, max = 1e9): number => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  const defStats = defaultStats();
  const rawStats = obj.stats as Partial<PlayerStats>;
  const mergedStats: PlayerStats = {
    ...defStats,
    ...rawStats,
    level: Math.max(1, Number(rawStats.level) || defStats.level),
    xp: Math.max(0, Number(rawStats.xp) || 0),
    xpToNext: Math.max(50, Number(rawStats.xpToNext) || defStats.xpToNext),
    dribble: clampStat(rawStats.dribble, defStats.dribble),
    shooting: clampStat(rawStats.shooting, defStats.shooting),
    speed: clampStat(rawStats.speed, defStats.speed),
    control: clampStat(rawStats.control, defStats.control),
    totalGoals: Math.max(0, Number(rawStats.totalGoals) || 0),
    totalConesPassed: Math.max(0, Number(rawStats.totalConesPassed) || 0),
    bestTimes: rawStats.bestTimes && typeof rawStats.bestTimes === 'object' ? { ...rawStats.bestTimes } : {},
  };

  const rawCareer = obj.career as Partial<CareerState>;
  const fallbackClub = getClubById(rawCareer.clubId ?? mergedProfile.clubId);
  const fallbackClubId = fallbackClub.id;
  const baseCareer = createInitialCareer(fallbackClubId, mergedProfile.name);
  const rawWage = Number(rawCareer.wageK);
  const mergedCareer: CareerState = {
    ...baseCareer,
    ...rawCareer,
    clubId: fallbackClubId,
    league: fallbackClub.league,
    season: Math.round(clampNum(rawCareer.season, baseCareer.season, 1, 99)),
    age: Math.round(clampNum(rawCareer.age, baseCareer.age, 16, 48)),
    round: Math.round(clampNum(rawCareer.round, baseCareer.round, 1, 60)),
    totalRounds: Math.round(clampNum(rawCareer.totalRounds, baseCareer.totalRounds, 1, 60)),
    sp: Math.round(clampNum(rawCareer.sp, baseCareer.sp, 0, 9999)),
    cashK: Math.round(clampNum(rawCareer.cashK, baseCareer.cashK, 0, 1e8)),
    wageK: Number.isFinite(rawWage) && rawWage > 0 ? Math.round(rawWage) : baseCareer.wageK,
    matchesPlayed: Math.round(clampNum(rawCareer.matchesPlayed, baseCareer.matchesPlayed, 0, 9999)),
    seasonMatchesPlayed: Math.round(clampNum(rawCareer.seasonMatchesPlayed, baseCareer.seasonMatchesPlayed, 0, 100)),
    trainingSessionsLeft: Math.round(clampNum(rawCareer.trainingSessionsLeft, baseCareer.trainingSessionsLeft, 0, 20)),
    rejectedClubIds: Array.isArray(rawCareer.rejectedClubIds) ? [...rawCareer.rejectedClubIds] : [],
    trophies: Array.isArray(rawCareer.trophies)
      ? rawCareer.trophies.filter((t): t is string => typeof t === 'string').map((t) => t.replace(/[<>]/g, '').slice(0, 80))
      : [],
    ownedItems: Array.isArray(rawCareer.ownedItems)
      ? rawCareer.ownedItems.filter((t): t is string => typeof t === 'string')
      : [],
    recentResults: Array.isArray(rawCareer.recentResults) ? [...rawCareer.recentResults] : [],
    history: Array.isArray(rawCareer.history) ? [...rawCareer.history] : [],
    fixtures: Array.isArray(rawCareer.fixtures) && rawCareer.fixtures.length > 0 ? [...rawCareer.fixtures] : baseCareer.fixtures,
    table: rawCareer.table && typeof rawCareer.table === 'object' && Object.keys(rawCareer.table).length > 0 ? { ...rawCareer.table } : baseCareer.table,
    scorers: Array.isArray(rawCareer.scorers) && rawCareer.scorers.length > 0 ? [...rawCareer.scorers] : baseCareer.scorers,
    assisters: Array.isArray(rawCareer.assisters) && rawCareer.assisters.length > 0 ? [...rawCareer.assisters] : baseCareer.assisters,
  };

  // Keep profile club aligned with career club on load
  mergedProfile.clubId = mergedCareer.clubId;
  mergedProfile.configured = true;

  return {
    ok: true,
    payload: {
      format: 'striker-1st-save',
      version: 1,
      savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : new Date().toISOString(),
      label: typeof obj.label === 'string' ? obj.label.replace(/[<>]/g, '').slice(0, 32) : undefined,
      profile: mergedProfile,
      stats: mergedStats,
      career: mergedCareer,
    },
  };
}

function readRawSlots(): Array<SaveFilePayload | null> {
  try {
    const raw = localStorage.getItem(SAVE_SLOTS_KEY);
    if (!raw) return Array(MAX_SAVE_SLOTS).fill(null);
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return Array(MAX_SAVE_SLOTS).fill(null);
    return Array.from({ length: MAX_SAVE_SLOTS }, (_, i) => {
      const item = parsed[i];
      if (!item || typeof item !== 'object') return null;
      const checked = parseSaveFileText(JSON.stringify(item));
      return checked.ok ? checked.payload : null;
    });
  } catch {
    return Array(MAX_SAVE_SLOTS).fill(null);
  }
}

function writeRawSlots(slots: Array<SaveFilePayload | null>): void {
  try {
    localStorage.setItem(SAVE_SLOTS_KEY, JSON.stringify(slots));
  } catch {
    // ignore storage errors
  }
}

export function listSaveSlots(): Array<SaveSlotSummary | null> {
  return readRawSlots().map((payload, idx) => (payload ? summarizePayload(idx, payload) : null));
}

export function saveToSlot(
  slotIndex: number,
  profile: PlayerProfile,
  stats: PlayerStats,
  career: CareerState,
  label?: string
): SaveSlotSummary {
  const safeIdx = Math.max(0, Math.min(MAX_SAVE_SLOTS - 1, slotIndex));
  const payload = buildSavePayload(profile, stats, career, label || `슬롯 ${safeIdx + 1}`);
  const slots = readRawSlots();
  slots[safeIdx] = payload;
  writeRawSlots(slots);
  return summarizePayload(safeIdx, payload);
}

export function loadFromSlot(slotIndex: number): SaveFilePayload | null {
  const safeIdx = Math.max(0, Math.min(MAX_SAVE_SLOTS - 1, slotIndex));
  const slots = readRawSlots();
  return slots[safeIdx] ?? null;
}

export function deleteSaveSlot(slotIndex: number): void {
  const safeIdx = Math.max(0, Math.min(MAX_SAVE_SLOTS - 1, slotIndex));
  const slots = readRawSlots();
  slots[safeIdx] = null;
  writeRawSlots(slots);
}
