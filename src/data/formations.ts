export type TeamSide = 'home' | 'away';
export type PlayerRole = 'GK' | 'DF' | 'MF' | 'FW';

export type FormationId = '4-3-3' | '4-4-2' | '4-2-3-1' | '3-5-2' | '5-4-1';
export type TacticStyle = 'high_press' | 'possession' | 'counter' | 'wing_play' | 'low_block';

export interface TacticalProfile {
  style: TacticStyle;
  formation: FormationId;
  /** Pressing reach & intensity multiplier (0.75..1.3) */
  pressIntensity: number;
  /** Defensive line offset in meters (+ pushes higher upfield, - sits deeper) */
  lineShift: number;
  /** Risk tolerance on forward/through passes (0.7..1.3) */
  passRisk: number;
  /** Horizontal shape width multiplier (0.85..1.18) */
  widthScale: number;
  /** Long/early shot distance bonus in meters (-3..+4) */
  shotRangeBonus: number;
  /** Likelihood of crossing/lofting into the box (0.1..0.6) */
  crossBias: number;
}

export interface FormationSlot {
  id: string;
  team: TeamSide;
  role: PlayerRole;
  number: number;
  label: string;
  /** Default kickoff/neutral anchor on the 105m x 68m pitch */
  x: number;
  z: number;
  /** If true, this slot is controlled by the human player in 1st-person */
  isUser?: boolean;
  speed: number;
  /** Real player info from clubs dataset */
  playerName?: string;
  ovr?: number;
  shooting?: number;
  passing?: number;
  dribbling?: number;
  defending?: number;
  league?: string;
  clubId?: string;
  kitType?: 0 | 1;
  kitColors?: { jersey: number; shorts: number; sock: number };
}

type SlotTemplate = Omit<FormationSlot, 'id' | 'team'> & { suffix: string };

const FORMATIONS_HOME: Record<FormationId, SlotTemplate[]> = {
  '4-3-3': [
    { suffix: 'gk', role: 'GK', number: 1, label: 'GK', x: 0, z: 50.8, speed: 5.5 },
    { suffix: 'lb', role: 'DF', number: 3, label: 'LB', x: -20, z: 32, speed: 6.4 },
    { suffix: 'lcb', role: 'DF', number: 4, label: 'CB', x: -7.5, z: 34, speed: 6.0 },
    { suffix: 'rcb', role: 'DF', number: 5, label: 'CB', x: 7.5, z: 34, speed: 6.0 },
    { suffix: 'rb', role: 'DF', number: 2, label: 'RB', x: 20, z: 32, speed: 6.4 },
    { suffix: 'lcm', role: 'MF', number: 8, label: 'CM', x: -13, z: 16, speed: 6.5 },
    { suffix: 'cdm', role: 'MF', number: 6, label: 'CDM', x: 0, z: 20, speed: 6.3 },
    { suffix: 'rcm', role: 'MF', number: 10, label: 'AM', x: 13, z: 14, speed: 6.6 },
    { suffix: 'lw', role: 'FW', number: 11, label: 'LW', x: -21, z: 3.5, speed: 7.0 },
    { suffix: 'st', role: 'FW', number: 9, label: 'ST', x: 0, z: 1.8, isUser: true, speed: 7.2 },
    { suffix: 'rw', role: 'FW', number: 7, label: 'RW', x: 21, z: 3.5, speed: 7.0 },
  ],
  '4-4-2': [
    { suffix: 'gk', role: 'GK', number: 1, label: 'GK', x: 0, z: 50.8, speed: 5.5 },
    { suffix: 'lb', role: 'DF', number: 3, label: 'LB', x: -20, z: 33, speed: 6.4 },
    { suffix: 'lcb', role: 'DF', number: 4, label: 'CB', x: -7.2, z: 34.5, speed: 6.0 },
    { suffix: 'rcb', role: 'DF', number: 5, label: 'CB', x: 7.2, z: 34.5, speed: 6.0 },
    { suffix: 'rb', role: 'DF', number: 2, label: 'RB', x: 20, z: 33, speed: 6.4 },
    { suffix: 'lw', role: 'MF', number: 11, label: 'LW', x: -21, z: 15, speed: 6.9 },
    { suffix: 'lcm', role: 'MF', number: 8, label: 'CM', x: -7, z: 19, speed: 6.4 },
    { suffix: 'cdm', role: 'MF', number: 6, label: 'CDM', x: 7, z: 19, speed: 6.4 },
    { suffix: 'rw', role: 'MF', number: 7, label: 'RW', x: 21, z: 15, speed: 6.9 },
    { suffix: 'st', role: 'FW', number: 9, label: 'ST', x: -6.5, z: 2.5, isUser: true, speed: 7.2 },
    { suffix: 'rcm', role: 'FW', number: 10, label: 'ST', x: 6.5, z: 4.0, speed: 6.9 },
  ],
  '4-2-3-1': [
    { suffix: 'gk', role: 'GK', number: 1, label: 'GK', x: 0, z: 50.8, speed: 5.5 },
    { suffix: 'lb', role: 'DF', number: 3, label: 'LB', x: -20, z: 33, speed: 6.4 },
    { suffix: 'lcb', role: 'DF', number: 4, label: 'CB', x: -7.5, z: 34.5, speed: 6.0 },
    { suffix: 'rcb', role: 'DF', number: 5, label: 'CB', x: 7.5, z: 34.5, speed: 6.0 },
    { suffix: 'rb', role: 'DF', number: 2, label: 'RB', x: 20, z: 33, speed: 6.4 },
    { suffix: 'cdm', role: 'MF', number: 6, label: 'CDM', x: -8, z: 22, speed: 6.3 },
    { suffix: 'lcm', role: 'MF', number: 8, label: 'CDM', x: 8, z: 22, speed: 6.3 },
    { suffix: 'lw', role: 'MF', number: 11, label: 'LW', x: -19, z: 9, speed: 6.9 },
    { suffix: 'rcm', role: 'MF', number: 10, label: 'AM', x: 0, z: 10, speed: 6.6 },
    { suffix: 'rw', role: 'MF', number: 7, label: 'RW', x: 19, z: 9, speed: 6.9 },
    { suffix: 'st', role: 'FW', number: 9, label: 'ST', x: 0, z: 1.8, isUser: true, speed: 7.2 },
  ],
  '3-5-2': [
    { suffix: 'gk', role: 'GK', number: 1, label: 'GK', x: 0, z: 50.8, speed: 5.5 },
    { suffix: 'lcb', role: 'DF', number: 4, label: 'CB', x: -13, z: 34.5, speed: 6.1 },
    { suffix: 'cdm', role: 'DF', number: 5, label: 'CB', x: 0, z: 35.5, speed: 6.0 },
    { suffix: 'rcb', role: 'DF', number: 2, label: 'CB', x: 13, z: 34.5, speed: 6.1 },
    { suffix: 'lb', role: 'MF', number: 3, label: 'LB', x: -23, z: 17, speed: 6.9 },
    { suffix: 'lcm', role: 'MF', number: 8, label: 'CM', x: -9, z: 20, speed: 6.4 },
    { suffix: 'rcm', role: 'MF', number: 10, label: 'AM', x: 0, z: 13, speed: 6.6 },
    { suffix: 'rb', role: 'MF', number: 14, label: 'CM', x: 9, z: 20, speed: 6.4 },
    { suffix: 'rw', role: 'MF', number: 7, label: 'RW', x: 23, z: 17, speed: 6.9 },
    { suffix: 'lw', role: 'FW', number: 11, label: 'ST', x: -7, z: 3.5, speed: 7.0 },
    { suffix: 'st', role: 'FW', number: 9, label: 'ST', x: 7, z: 2.0, isUser: true, speed: 7.2 },
  ],
  '5-4-1': [
    { suffix: 'gk', role: 'GK', number: 1, label: 'GK', x: 0, z: 50.8, speed: 5.5 },
    { suffix: 'lb', role: 'DF', number: 3, label: 'LB', x: -22, z: 34, speed: 6.5 },
    { suffix: 'lcb', role: 'DF', number: 4, label: 'CB', x: -10, z: 37, speed: 5.9 },
    { suffix: 'cdm', role: 'DF', number: 6, label: 'CB', x: 0, z: 38, speed: 5.9 },
    { suffix: 'rcb', role: 'DF', number: 5, label: 'CB', x: 10, z: 37, speed: 5.9 },
    { suffix: 'rb', role: 'DF', number: 2, label: 'RB', x: 22, z: 34, speed: 6.5 },
    { suffix: 'lw', role: 'MF', number: 11, label: 'LW', x: -18, z: 18, speed: 6.7 },
    { suffix: 'lcm', role: 'MF', number: 8, label: 'CM', x: -6.5, z: 22, speed: 6.3 },
    { suffix: 'rcm', role: 'MF', number: 10, label: 'CM', x: 6.5, z: 22, speed: 6.3 },
    { suffix: 'rw', role: 'MF', number: 7, label: 'RW', x: 18, z: 18, speed: 6.7 },
    { suffix: 'st', role: 'FW', number: 9, label: 'ST', x: 0, z: 3.5, isUser: true, speed: 7.2 },
  ],
};

function makeSlots(formation: FormationId, team: TeamSide): FormationSlot[] {
  const prefix = team === 'home' ? 'h_' : 'a_';
  const zSign = team === 'home' ? 1 : -1;
  return FORMATIONS_HOME[formation].map((t) => ({
    id: `${prefix}${t.suffix}`,
    team,
    role: t.role,
    number: t.number,
    label: t.label,
    x: team === 'home' ? t.x : -t.x,
    z: t.z * zSign,
    isUser: team === 'home' ? t.isUser : undefined,
    speed: t.speed,
  }));
}

export function getFormationSlots(formation: FormationId, team: TeamSide): FormationSlot[] {
  return makeSlots(formation, team);
}

/** Classic 4-3-3 defaults kept for direct lookups */
export const HOME_433: FormationSlot[] = makeSlots('4-3-3', 'home');
export const AWAY_433: FormationSlot[] = makeSlots('4-3-3', 'away');

function hashId(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getClubTactics(clubId: string, clubOvr: number): TacticalProfile {
  const h = hashId(clubId);
  const forms: FormationId[] = ['4-3-3', '4-4-2', '4-2-3-1', '3-5-2', '5-4-1'];
  // Stronger clubs favor proactive shapes; weaker clubs more often pick 4-4-2 / 5-4-1
  const formation: FormationId =
    clubOvr >= 79
      ? forms[h % 4]
      : clubOvr <= 66
        ? (h % 5 === 0 ? '4-3-3' : forms[1 + (h % 4)])
        : forms[h % forms.length];

  const stylePool: TacticStyle[] =
    formation === '5-4-1'
      ? ['low_block', 'counter']
      : formation === '4-3-3'
        ? ['high_press', 'possession', 'wing_play']
        : formation === '3-5-2'
          ? ['wing_play', 'high_press', 'counter']
          : ['possession', 'counter', 'high_press', 'wing_play'];
  const style = stylePool[(h >> 3) % stylePool.length];

  switch (style) {
    case 'high_press':
      return { style, formation, pressIntensity: 1.24, lineShift: 5.5, passRisk: 1.1, widthScale: 1.04, shotRangeBonus: 2.0, crossBias: 0.25 };
    case 'possession':
      return { style, formation, pressIntensity: 1.04, lineShift: 3.0, passRisk: 0.85, widthScale: 1.12, shotRangeBonus: -1.5, crossBias: 0.18 };
    case 'counter':
      return { style, formation, pressIntensity: 0.92, lineShift: -5.5, passRisk: 1.28, widthScale: 0.94, shotRangeBonus: 2.5, crossBias: 0.32 };
    case 'wing_play':
      return { style, formation, pressIntensity: 1.05, lineShift: 1.5, passRisk: 1.05, widthScale: 1.16, shotRangeBonus: 0.5, crossBias: 0.58 };
    case 'low_block':
      return { style, formation, pressIntensity: 0.82, lineShift: -8.5, passRisk: 0.9, widthScale: 0.88, shotRangeBonus: -2.0, crossBias: 0.22 };
  }
}

export const DEFAULT_TACTICS: TacticalProfile = {
  style: 'possession',
  formation: '4-3-3',
  pressIntensity: 1.0,
  lineShift: 0,
  passRisk: 1.0,
  widthScale: 1.0,
  shotRangeBonus: 0,
  crossBias: 0.25,
};
