import * as THREE from 'three';
import clubTeamIdsRaw from '../data/clubTeamIds.json';

const CLUB_TEAM_IDS = clubTeamIdsRaw as Record<string, number>;

export interface RealKitParts {
  frontMat: THREE.MeshStandardMaterial;
  leftSleeveMat: THREE.MeshStandardMaterial;
  rightSleeveMat: THREE.MeshStandardMaterial;
  shoulderMat: THREE.MeshStandardMaterial;
}

const partsCache = new Map<string, Promise<RealKitParts | null>>();

/** Returns local `/kits/{teamId}_{kitType}.png` URL if club has a mapped FC27 team ID. */
export function getClubKitUrl(clubId: string, kitType: 0 | 1 = 0): string | undefined {
  const teamId = CLUB_TEAM_IDS[clubId];
  if (!teamId) return undefined;
  return `/kits/${teamId}_${kitType}.png`;
}

function makeCanvasTexture(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  outW: number,
  outH: number,
  fillBg?: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;
  if (fillBg) {
    ctx.fillStyle = fillBg;
    ctx.fillRect(0, 0, outW, outH);
  } else {
    ctx.clearRect(0, 0, outW, outH);
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy =
    typeof window !== 'undefined' &&
    (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window)
      ? 1
      : 2;
  tex.needsUpdate = true;
  return tex;
}

/** Samples average non-transparent color from a region of the kit PNG for seamless shoulder/sleeve fill. */
function sampleRegionColor(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  const data = ctx.getImageData(0, 0, sw, sh).data;
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 200) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      count++;
    }
  }
  if (count === 0) return '#22262e';
  const rr = Math.round(r / count).toString(16).padStart(2, '0');
  const gg = Math.round(g / count).toString(16).padStart(2, '0');
  const bb = Math.round(b / count).toString(16).padStart(2, '0');
  return `#${rr}${gg}${bb}`;
}

/**
 * Loads a 256×256 FC27 front-view kit PNG once, slices it into:
 * - Torso front (x=74..182, y=22..224)
 * - Viewer's left sleeve → player's RIGHT arm (x=46..78, y=42..108)
 * - Viewer's right sleeve → player's LEFT arm (x=176..208, y=42..108)
 * Returns cached Three.js materials (or null if PNG missing / 404).
 */
export function loadRealKitParts(url: string): Promise<RealKitParts | null> {
  const existing = partsCache.get(url);
  if (existing) return existing;

  const promise = new Promise<RealKitParts | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || 256;
        const h = img.naturalHeight || 256;
        const sx = (v: number) => Math.round((v / 256) * w);
        const sy = (v: number) => Math.round((v / 256) * h);

        // Dominant sleeve color used as seamless backing so transparent sleeve corners never turn black
        const baseSleeveCss = sampleRegionColor(img, sx(52), sy(60), sx(20), sy(36));

        // Torso front crop (full chest, crest, brand logo, sponsor, hem)
        const frontTex = makeCanvasTexture(
          img,
          sx(74),
          sy(22),
          sx(108),
          sy(202),
          256,
          256
        );
        const frontMat = new THREE.MeshStandardMaterial({
          map: frontTex,
          transparent: true,
          alphaTest: 0.15,
          roughness: 0.62,
          metalness: 0.02,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });

        // Viewer's LEFT sleeve = player's RIGHT arm (+X)
        const rightSleeveTex = makeCanvasTexture(
          img,
          sx(46),
          sy(42),
          sx(32),
          sy(66),
          128,
          128,
          baseSleeveCss
        );
        const rightSleeveMat = new THREE.MeshStandardMaterial({
          map: rightSleeveTex,
          roughness: 0.65,
          metalness: 0.02,
        });

        // Viewer's RIGHT sleeve = player's LEFT arm (-X)
        const leftSleeveTex = makeCanvasTexture(
          img,
          sx(176),
          sy(42),
          sx(32),
          sy(66),
          128,
          128,
          baseSleeveCss
        );
        const leftSleeveMat = new THREE.MeshStandardMaterial({
          map: leftSleeveTex,
          roughness: 0.65,
          metalness: 0.02,
        });

        const shoulderMat = new THREE.MeshStandardMaterial({
          color: baseSleeveCss,
          roughness: 0.65,
          metalness: 0.02,
        });

        resolve({ frontMat, leftSleeveMat, rightSleeveMat, shoulderMat });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });

  partsCache.set(url, promise);
  return promise;
}
