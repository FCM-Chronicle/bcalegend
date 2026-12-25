import * as THREE from 'three';
import { COLORS } from '../core/constants';

export function createGrassTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 1024;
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
  for (let i = 0; i < 42000; i++) {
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
  tex.anisotropy = 8;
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
  tex.anisotropy = 8;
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
  tex.anisotropy = 4;
  return tex;
}

export function createSkyTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0.0, COLORS.SKY_TOP);
  grad.addColorStop(0.32, COLORS.SKY_MID);
  grad.addColorStop(0.51, '#b6d2e8');
  grad.addColorStop(0.58, COLORS.SKY_HORIZON);
  grad.addColorStop(0.68, '#d9e3cf');
  grad.addColorStop(1.0, '#78986b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Soft wispy high-altitude clouds
  ctx.fillStyle = 'rgba(255, 250, 242, 0.28)';
  for (let i = 0; i < 26; i++) {
    const cx = Math.random() * width;
    const cy = height * (0.28 + Math.random() * 0.2);
    const rx = 28 + Math.random() * 68;
    const ry = 4 + Math.random() * 9;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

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
  tex.anisotropy = 4;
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
