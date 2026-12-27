/**
 * Lightweight inline SVG line-icon set (16px, 1.5 stroke, currentColor).
 * Keeps zero runtime dependencies and uniform stroke weight across the entire UI.
 */
export type IconName =
  | 'wrench'
  | 'sun'
  | 'sunset'
  | 'moon'
  | 'alert'
  | 'rain'
  | 'snow'
  | 'fog'
  | 'plane'
  | 'trophy'
  | 'award'
  | 'target'
  | 'logOut'
  | 'crown'
  | 'download'
  | 'upload'
  | 'bolt'
  | 'activity'
  | 'lock'
  | 'unlock'
  | 'check'
  | 'x'
  | 'smartphone'
  | 'pause'
  | 'volumeOn'
  | 'volumeOff'
  | 'chevronRight'
  | 'chevronUp';

const PATHS: Record<IconName, string> = {
  wrench:
    '<path d="M14.7 6.3a4 4 0 0 1-5.4 5.4L4.7 16.3a2 2 0 1 1-2.8-2.8l4.6-4.6a4 4 0 0 1 5.4-5.4L9.7 5.7l1.8 1.8z" transform="scale(0.88) translate(1,1)"/>',
  sun:
    '<circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1"/>',
  sunset:
    '<path d="M2 11.5h12M4.5 11.5a3.5 3.5 0 0 1 7 0M8 3.5v2M3.8 6l1.1 1.1M12.2 6l-1.1 1.1M4.5 13.8h7"/>',
  moon: '<path d="M13 9.7A5.2 5.2 0 0 1 6.3 3a5.2 5.2 0 1 0 6.7 6.7z"/>',
  alert: '<circle cx="8" cy="8" r="6"/><path d="M8 5v3.5M8 11h.01"/>',
  rain:
    '<path d="M4.5 9.5h7a2.5 2.5 0 0 0 .4-4.96A3.7 3.7 0 0 0 4.9 4a2.8 2.8 0 0 0-.4 5.5z"/><path d="M5.5 11.5l-.8 2M8.3 11.5l-.8 2M11.1 11.5l-.8 2"/>',
  snow:
    '<path d="M8 2v12M2.8 5l10.4 6M13.2 5L2.8 11"/>',
  fog: '<path d="M2.5 6h11M3.5 9h9M2 12h12"/>',
  plane:
    '<path d="M14 2L7 9M14 2l-4 12-3-5-5-3 12-4z"/>',
  trophy:
    '<path d="M5 2.5h6v3.5a3 3 0 0 1-6 0V2.5z"/><path d="M5 4H3a1.5 1.5 0 0 0 1.5 2.6M11 4h2a1.5 1.5 0 0 1-1.5 2.6M8 9v3M5.5 13.5h5"/>',
  award:
    '<circle cx="8" cy="6" r="3.5"/><path d="M6 9l-1 5 3-1.6L11 14l-1-5"/>',
  target:
    '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2.5"/><path d="M8 8h.01"/>',
  logOut:
    '<path d="M6 2.5H3.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H6M10.5 11l3-3-3-3M13.5 8H6"/>',
  crown:
    '<path d="M2.5 11.5l1-6.5 3 2.5L8 3.5l1.5 4 3-2.5 1 6.5zM3 13.5h10"/>',
  download:
    '<path d="M8 2.5v7.5M5 7l3 3 3-3M2.5 12v1a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-1"/>',
  upload:
    '<path d="M8 10V2.5M5 5.5l3-3 3 3M2.5 12v1a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-1"/>',
  bolt: '<path d="M9 1.5L3.5 9H8l-1 5.5L12.5 7H8l1-5.5z"/>',
  activity: '<path d="M2 8h2.5l2-4.5 3 9 2-4.5H14"/>',
  lock:
    '<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
  unlock:
    '<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.6-1.3"/>',
  check: '<path d="M3.5 8.5l3 3 6-6.5"/>',
  x: '<path d="M4 4l8 8M12 4l-8 8"/>',
  smartphone:
    '<rect x="4.5" y="1.8" width="7" height="12.4" rx="1.4"/><path d="M7.5 11.8h1"/>',
  pause: '<path d="M6 3.5v9M10 3.5v9"/>',
  volumeOn:
    '<path d="M3 6.2h2.6L9 3.5v9L5.6 9.8H3zM11.3 5.5a3.5 3.5 0 0 1 0 5M13.2 3.8a6 6 0 0 1 0 8.4"/>',
  volumeOff:
    '<path d="M3 6.2h2.6L9 3.5v9L5.6 9.8H3zM11.5 6l3 4M14.5 6l-3 4"/>',
  chevronRight: '<path d="M6 3.5l4.5 4.5L6 12.5"/>',
  chevronUp: '<path d="M3.5 10L8 5.5l4.5 4.5"/>',
};

export function icon(name: IconName, className = ''): string {
  const cls = className ? `ui-icon ${className}` : 'ui-icon';
  return `<svg class="${cls}" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
}
