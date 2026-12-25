export type PreferredPosition = 'ST' | 'LW' | 'RW' | 'CAM' | 'CM';
export type PlayStyle = 'speed' | 'finisher' | 'technician';
export type PreferredFoot = 'right' | 'left';

export interface PlayerProfile {
  name: string;
  number: number;
  position: PreferredPosition;
  playStyle: PlayStyle;
  foot: PreferredFoot;
  bootColor: number; // hex color for 3D first-person boots
  clubId: string;    // starting career club (K League 1!)
  opponentClubId: string; // selected match opponent club
  configured: boolean;
}

export const PROFILE_STORAGE_KEY = 'soccer3d_profile_v1';

export const BOOT_COLOR_OPTIONS: Array<{ label: string; hex: number; css: string }> = [
  { label: '오렌지', hex: 0xff5a1f, css: '#ff5a1f' },
  { label: '네온 라임', hex: 0xc4ff2c, css: '#c4ff2c' },
  { label: '골드', hex: 0xffd147, css: '#ffd147' },
  { label: '일렉 블루', hex: 0x2d8cff, css: '#2d8cff' },
  { label: '화이트', hex: 0xf4f7f2, css: '#f4f7f2' },
];

export const POSITION_OPTIONS: Array<{
  id: PreferredPosition;
  slotId: string;
  label: string;
  shortLabel: string;
}> = [
  { id: 'ST', slotId: 'h_st', label: '스트라이커', shortLabel: 'ST' },
  { id: 'LW', slotId: 'h_lw', label: '좌측 윙어', shortLabel: 'LW' },
  { id: 'RW', slotId: 'h_rw', label: '우측 윙어', shortLabel: 'RW' },
  { id: 'CAM', slotId: 'h_rcm', label: '공격형 MF', shortLabel: 'CAM' },
  { id: 'CM', slotId: 'h_lcm', label: '중앙 MF', shortLabel: 'CM' },
];

export const PLAYSTYLE_OPTIONS: Array<{
  id: PlayStyle;
  label: string;
  bonusText: string;
  bonus: { dribble: number; shooting: number; speed: number; control: number };
}> = [
  {
    id: 'speed',
    label: '스피드형',
    bonusText: '스피드 +4 · 드리블 +2',
    bonus: { dribble: 2, shooting: 0, speed: 4, control: 0 },
  },
  {
    id: 'finisher',
    label: '피니셔형',
    bonusText: '슈팅 +4 · 볼 컨트롤 +2',
    bonus: { dribble: 0, shooting: 4, speed: 0, control: 2 },
  },
  {
    id: 'technician',
    label: '테크니션',
    bonusText: '드리블 +4 · 볼 컨트롤 +2',
    bonus: { dribble: 4, shooting: 0, speed: 0, control: 2 },
  },
];

export function defaultProfile(): PlayerProfile {
  return {
    name: 'STRIKER',
    number: 9,
    position: 'ST',
    playStyle: 'finisher',
    foot: 'right',
    bootColor: 0xff5a1f,
    clubId: 'K League 1::Ulsan HD FC',
    opponentClubId: 'K League 1::Jeonbuk Hyundai',
    configured: false,
  };
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return defaultProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return { ...defaultProfile(), ...parsed };
  } catch {
    return defaultProfile();
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

export function getSlotIdForPosition(pos: PreferredPosition): string {
  return POSITION_OPTIONS.find((p) => p.id === pos)?.slotId ?? 'h_st';
}

export function getPlayStyleBonus(style: PlayStyle) {
  return PLAYSTYLE_OPTIONS.find((s) => s.id === style)?.bonus ?? PLAYSTYLE_OPTIONS[1].bonus;
}
