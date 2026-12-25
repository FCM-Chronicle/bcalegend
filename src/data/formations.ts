export type TeamSide = 'home' | 'away';
export type PlayerRole = 'GK' | 'DF' | 'MF' | 'FW';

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
  kitColors?: { jersey: number; shorts: number; sock: number };
}

/**
 * Classic 4-3-3 formations for both Home (Blue, attacks -Z) and Away (Red, attacks +Z).
 * User plays as Home #9 Striker (center forward)!
 */
export const HOME_433: FormationSlot[] = [
  { id: 'h_gk', team: 'home', role: 'GK', number: 1, label: 'GK', x: 0, z: 50.8, speed: 5.5 },
  { id: 'h_lb', team: 'home', role: 'DF', number: 3, label: 'LB', x: -20, z: 32, speed: 6.4 },
  { id: 'h_lcb', team: 'home', role: 'DF', number: 4, label: 'CB', x: -7.5, z: 34, speed: 6.0 },
  { id: 'h_rcb', team: 'home', role: 'DF', number: 5, label: 'CB', x: 7.5, z: 34, speed: 6.0 },
  { id: 'h_rb', team: 'home', role: 'DF', number: 2, label: 'RB', x: 20, z: 32, speed: 6.4 },
  { id: 'h_lcm', team: 'home', role: 'MF', number: 8, label: 'CM', x: -13, z: 16, speed: 6.5 },
  { id: 'h_cdm', team: 'home', role: 'MF', number: 6, label: 'CDM', x: 0, z: 20, speed: 6.3 },
  { id: 'h_rcm', team: 'home', role: 'MF', number: 10, label: 'AM', x: 13, z: 14, speed: 6.6 },
  { id: 'h_lw', team: 'home', role: 'FW', number: 11, label: 'LW', x: -21, z: 3.5, speed: 7.0 },
  { id: 'h_st', team: 'home', role: 'FW', number: 9, label: 'ST', x: 0, z: 1.8, isUser: true, speed: 7.2 },
  { id: 'h_rw', team: 'home', role: 'FW', number: 7, label: 'RW', x: 21, z: 3.5, speed: 7.0 },
];

export const AWAY_433: FormationSlot[] = [
  { id: 'a_gk', team: 'away', role: 'GK', number: 1, label: 'GK', x: 0, z: -50.8, speed: 5.5 },
  { id: 'a_lb', team: 'away', role: 'DF', number: 2, label: 'RB', x: -20, z: -32, speed: 6.2 },
  { id: 'a_lcb', team: 'away', role: 'DF', number: 4, label: 'CB', x: -7.5, z: -34, speed: 5.8 },
  { id: 'a_rcb', team: 'away', role: 'DF', number: 5, label: 'CB', x: 7.5, z: -34, speed: 5.8 },
  { id: 'a_rb', team: 'away', role: 'DF', number: 3, label: 'LB', x: 20, z: -32, speed: 6.2 },
  { id: 'a_lcm', team: 'away', role: 'MF', number: 8, label: 'CM', x: -13, z: -15, speed: 6.2 },
  { id: 'a_cdm', team: 'away', role: 'MF', number: 6, label: 'CDM', x: 0, z: -19, speed: 6.0 },
  { id: 'a_rcm', team: 'away', role: 'MF', number: 10, label: 'AM', x: 13, z: -15, speed: 6.3 },
  { id: 'a_lw', team: 'away', role: 'FW', number: 11, label: 'RW', x: -21, z: -5.5, speed: 6.6 },
  { id: 'a_st', team: 'away', role: 'FW', number: 9, label: 'ST', x: 0, z: -6.5, speed: 6.7 },
  { id: 'a_rw', team: 'away', role: 'FW', number: 7, label: 'LW', x: 21, z: -5.5, speed: 6.6 },
];
