import * as THREE from 'three';
import { COLORS } from '../core/constants';

const IS_MOBILE_TEX =
  typeof window !== 'undefined' &&
  (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);
const TEX_ANISO = IS_MOBILE_TEX ? 1 : 4;

export function createGrassTexture(): THREE.CanvasTexture {
  const width = IS_MOBILE_TEX ? 512 : 1024;
  const height = IS_MOBILE_TEX ? 512 : 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Alternating horizontal mowing bands
  const stripeCount = 12;
  const stripeH = height / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? COLORS.GRASS_DARK : COLORS.GRASS_LIGHT;
    ctx.fillRect(0, i * stripeH, width, stripeH + 1);
  }

  // Subtle vertical grass mowing pass contrast
  ctx.globalAlpha = 0.045;
  for (let x = 0; x < width; x += 64) {
    ctx.fillStyle = (x / 64) % 2 === 0 ? '#ffffff' : '#000000';
    ctx.fillRect(x, 0, 32, height);
  }

  // Fine organic blade grain noise
  ctx.globalAlpha = 1;
  const bladeCount = IS_MOBILE_TEX ? 12000 : 42000;
  for (let i = 0; i < bladeCount; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const shade = Math.random();
    if (shade < 0.45) {
      ctx.fillStyle = 'rgba(20, 62, 22, 0.22)';
    } else if (shade < 0.85) {
      ctx.fillStyle = 'rgba(116, 186, 82, 0.16)';
    } else {
      ctx.fillStyle = 'rgba(218, 225, 145, 0.12)';
    }
    ctx.fillRect(x, y, 1.5, 2.5 + Math.random() * 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = TEX_ANISO;
  return tex;
}

export function createSoccerBallTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size / 2;
  const ctx = canvas.getContext('2d')!;

  // Clean slightly off-white leather base
  ctx.fillStyle = '#f2f3ef';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle seam grain
  ctx.strokeStyle = 'rgba(30, 35, 42, 0.12)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 20; i++) {
    const y = (i / 20) * canvas.height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  // Draw crisp icosahedral-inspired bold pentagon patches so rolling spin is unmistakably visible
  const drawPatch = (cx: number, cy: number, r: number, color: string, accent: string, sides = 5) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r * 1.08;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = accent;
    ctx.stroke();

    // Seam rays radiating outward
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(40,46,52,0.28)';
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r * 1.08);
      ctx.lineTo(Math.cos(a) * r * 1.9, Math.sin(a) * r * 1.95);
      ctx.stroke();
    }
    ctx.restore();
  };

  // Equatorial patches
  const eqCount = 5;
  for (let i = 0; i < eqCount; i++) {
    const u = ((i + 0.5) / eqCount) * canvas.width;
    drawPatch(u, canvas.height * 0.34, 48, '#171c22', '#ff6426');
    const u2 = (i / eqCount) * canvas.width;
    drawPatch(u2, canvas.height * 0.66, 48, '#171c22', '#ff6426');
  }
  // Wrap-around seam duplicate for x=0
  drawPatch(canvas.width, canvas.height * 0.66, 48, '#171c22', '#ff6426');

  // Polar caps
  ctx.fillStyle = '#171c22';
  ctx.fillRect(0, 0, canvas.width, 32);
  ctx.fillRect(0, canvas.height - 32, canvas.width, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = TEX_ANISO;
  return tex;
}

export function createNetTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.lineWidth = 8.5;

  // Diamond / square soccer mesh pattern
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(size, size);
  ctx.moveTo(size, 0);
  ctx.lineTo(0, size);
  ctx.stroke();

  // Knot highlight at center
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 5.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = TEX_ANISO;
  return tex;
}

export type SkyPreset = 'day' | 'sunset' | 'night' | 'incursion';

export function createSkyTexture(): THREE.CanvasTexture {
  return createSkyTextureForPreset('day');
}

export function createSkyTextureForPreset(preset: SkyPreset): THREE.CanvasTexture {
  const width = 512;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  if (preset === 'sunset') {
    grad.addColorStop(0.0, '#1f2347');
    grad.addColorStop(0.28, '#5f2f58');
    grad.addColorStop(0.46, '#c44d3e');
    grad.addColorStop(0.56, '#f48c42');
    grad.addColorStop(0.65, '#ffd085');
    grad.addColorStop(1.0, '#5a3a28');
  } else if (preset === 'night') {
    grad.addColorStop(0.0, '#040814');
    grad.addColorStop(0.32, '#0a1428');
    grad.addColorStop(0.52, '#132440');
    grad.addColorStop(0.62, '#1a2f4a');
    grad.addColorStop(1.0, '#0c161e');
  } else if (preset === 'incursion') {
    // Deep dusk indigo-slate sky with restrained crimson-amber horizon (not oversaturated red)
    grad.addColorStop(0.0, '#0a0d16');
    grad.addColorStop(0.26, '#171929');
    grad.addColorStop(0.46, '#2d1e2b');
    grad.addColorStop(0.58, '#542d32');
    grad.addColorStop(0.68, '#7c463d');
    grad.addColorStop(1.0, '#1c1820');
  } else {
    grad.addColorStop(0.0, COLORS.SKY_TOP);
    grad.addColorStop(0.32, COLORS.SKY_MID);
    grad.addColorStop(0.51, '#b6d2e8');
    grad.addColorStop(0.58, COLORS.SKY_HORIZON);
    grad.addColorStop(0.68, '#d9e3cf');
    grad.addColorStop(1.0, '#78986b');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  if (preset === 'night') {
    // Crisp stadium night stars
    for (let i = 0; i < 220; i++) {
      const sx = Math.random() * width;
      const sy = Math.random() * height * 0.54;
      const r = Math.random() < 0.85 ? 0.9 : 1.7;
      ctx.fillStyle = `rgba(235, 244, 255, ${0.4 + Math.random() * 0.55})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Atmospheric wispy clouds tailored per sky mood
  const cloudColor =
    preset === 'sunset'
      ? 'rgba(255, 196, 138, 0.34)'
      : preset === 'night'
        ? 'rgba(130, 160, 210, 0.10)'
        : preset === 'incursion'
          ? 'rgba(186, 138, 132, 0.16)'
          : 'rgba(255, 250, 242, 0.28)';
  ctx.fillStyle = cloudColor;
  const cloudCount = preset === 'incursion' ? 38 : 26;
  for (let i = 0; i < cloudCount; i++) {
    const cx = Math.random() * width;
    const cy = height * ((preset === 'incursion' ? 0.18 : 0.28) + Math.random() * 0.25);
    const rx = 28 + Math.random() * 76;
    const ry = 4 + Math.random() * (preset === 'incursion' ? 14 : 9);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (preset === 'incursion') {
    // Subtle distant stars + faint dusk dust motes
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(220, 195, 190, ${0.18 + Math.random() * 0.28})`;
      ctx.fillRect(Math.random() * width, Math.random() * height * 0.52, 1.4, 1.4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Procedural ominous alternate Earth texture for the Settings-only Incursion sky! */
export function createIncursionEarthTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Misty twilight blue-slate ocean base (reads naturally as a ghostly alternate Earth)
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0.0, '#1c2b3e');
  oceanGrad.addColorStop(0.5, '#2b435e');
  oceanGrad.addColorStop(1.0, '#152233');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, width, height);

  // Stylized alternate Earth continents in muted slate-olive & dusty ochre
  ctx.fillStyle = '#526558';
  const blobs: Array<[number, number, number, number, number]> = [
    [110, 92, 58, 34, 0.25],
    [145, 162, 32, 46, -0.2],
    [265, 86, 68, 30, -0.15],
    [292, 148, 44, 52, 0.1],
    [390, 96, 56, 36, 0.2],
    [418, 178, 28, 22, -0.1],
  ];
  for (const [cx, cy, rx, ry, rot] of blobs) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(210, 225, 235, 0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Soft atmospheric white-silver cloud swirls across the alternate Earth
  ctx.fillStyle = 'rgba(228, 236, 245, 0.34)';
  for (let i = 0; i < 36; i++) {
    ctx.beginPath();
    ctx.ellipse(
      Math.random() * width,
      Math.random() * height,
      24 + Math.random() * 64,
      5 + Math.random() * 10,
      (Math.random() - 0.5) * 0.4,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Subtle dark terminator crescent shadow on lower-right side
  const shade = ctx.createRadialGradient(width * 0.34, height * 0.35, 30, width * 0.55, height * 0.55, width * 0.62);
  shade.addColorStop(0.0, 'rgba(200, 220, 240, 0.08)');
  shade.addColorStop(0.65, 'rgba(10, 14, 24, 0.22)');
  shade.addColorStop(1.0, 'rgba(8, 10, 18, 0.72)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBoardTexture(label: string, bg: string, accent: string): THREE.CanvasTexture {
  const width = 512;
  const height = 96;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Accent chevron strip
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 22, height);
  ctx.fillRect(width - 22, 0, 22, height);
  ctx.fillRect(0, height - 10, width, 10);

  ctx.fillStyle = '#f5f7f2';
  ctx.font = '800 38px "Oswald", "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, width / 2, height / 2 - 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = TEX_ANISO;
  return tex;
}

export function createRunningTrackTexture(): THREE.CanvasTexture {
  const width = 256;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3d454d';
  ctx.fillRect(0, 0, width, height);

  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
