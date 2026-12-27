import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { loadRealKitParts } from './realKitLoader';

/**
 * Stylized Roblox R15-inspired footballer model library:
 * - Clean chamfered RoundedBoxGeometry limbs, torso & pelvis (zero seam gaps or acne!)
 * - Classic smooth beveled cylinder head with crisp 512px 2D cartoon expression decals
 * - High-contrast flat-back jersey name & number printing
 * - Shared 8-keyframe Walk/Jog/Sprint locomotion engine + ground-contact foot solver
 */

export type FaceExpression = 'determined' | 'smile' | 'focused' | 'smirk';

function buildR15HeadGeo(): THREE.LatheGeometry {
  // Smooth beveled cylindrical Roblox head: height 0.30 (-0.15..+0.15), width 0.30 (r=0.15)
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.150),
    new THREE.Vector2(0.095, -0.150),
    new THREE.Vector2(0.128, -0.136),
    new THREE.Vector2(0.146, -0.106),
    new THREE.Vector2(0.150, -0.068),
    new THREE.Vector2(0.150, 0.068),
    new THREE.Vector2(0.146, 0.106),
    new THREE.Vector2(0.128, 0.136),
    new THREE.Vector2(0.095, 0.150),
    new THREE.Vector2(0.0, 0.150),
  ];
  const g = new THREE.LatheGeometry(pts, 28);
  g.computeVertexNormals();
  return g;
}

// Curved face decal strictly covering front of beveled cylinder head (+Z)
function buildFaceDecalGeo(): THREE.CylinderGeometry {
  // Open arc centered at +Z (thetaStart = -0.68, thetaLength = 1.36)
  const g = new THREE.CylinderGeometry(0.1525, 0.1525, 0.23, 20, 1, true, -0.72, 1.44);
  return g;
}

// Crisp flat back-print plane conformal to flat R15 torso back (-Z)
function buildBackPrintGeo(): THREE.PlaneGeometry {
  return new THREE.PlaneGeometry(0.42, 0.44);
}

// Crisp flat front-jersey crest/stripe decal conformal to flat R15 torso front (+Z)
function buildFrontPrintGeo(): THREE.PlaneGeometry {
  return new THREE.PlaneGeometry(0.44, 0.48);
}

export const SHARED_PLAYER_GEO = {
  // R15 Upper & Lower Torso (zero waist seam, clean sporty fit!)
  torso: new RoundedBoxGeometry(0.48, 0.56, 0.26, 3, 0.042),
  pelvis: new RoundedBoxGeometry(0.47, 0.20, 0.255, 3, 0.04),
  backPrint: buildBackPrintGeo(),
  frontPrint: buildFrontPrintGeo(),
  collar: new THREE.TorusGeometry(0.095, 0.018, 8, 22),
  neck: new THREE.CylinderGeometry(0.072, 0.082, 0.09, 18),
  // R15 Iconic Beveled Head + 2D Face Decal
  head: buildR15HeadGeo(),
  faceDecal: buildFaceDecalGeo(),
  // Clean stylized Roblox hair geometries
  hairCap: new THREE.SphereGeometry(0.166, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
  hairBack: new RoundedBoxGeometry(0.326, 0.20, 0.16, 2, 0.048),
  hairTopBlock: new RoundedBoxGeometry(0.33, 0.11, 0.30, 3, 0.042),
  hairFringe: new RoundedBoxGeometry(0.31, 0.075, 0.11, 2, 0.028),
  hairSpike: new RoundedBoxGeometry(0.095, 0.125, 0.13, 2, 0.028),
  hairAfro: new RoundedBoxGeometry(0.39, 0.32, 0.37, 4, 0.12),
  hairBun: new THREE.SphereGeometry(0.072, 14, 12),
  hairBand: new THREE.TorusGeometry(0.158, 0.014, 8, 24),
  // R15 Legs: Upper Leg (shorts + bare thigh), Lower Leg (bare knee + knee-high sock), Boot!
  thighShorts: new RoundedBoxGeometry(0.215, 0.24, 0.225, 3, 0.04),
  thighSkin: new RoundedBoxGeometry(0.198, 0.17, 0.205, 3, 0.036),
  hipCap: new THREE.SphereGeometry(0.102, 14, 10),
  kneeJoint: new THREE.SphereGeometry(0.092, 12, 10),
  calfSkin: new RoundedBoxGeometry(0.194, 0.085, 0.20, 2, 0.026),
  calfSock: new RoundedBoxGeometry(0.192, 0.28, 0.198, 3, 0.036),
  sockBand: new RoundedBoxGeometry(0.20, 0.044, 0.206, 2, 0.012),
  // Chunky sporty R15 football cleats!
  boot: new RoundedBoxGeometry(0.204, 0.105, 0.295, 3, 0.032),
  bootSole: new RoundedBoxGeometry(0.212, 0.024, 0.305, 2, 0.008),
  bootLace: new THREE.BoxGeometry(0.10, 0.014, 0.095),
  bootAccent: new THREE.BoxGeometry(0.014, 0.034, 0.165),
  // R15 Arms: Upper Arm (sleeve + skin), Lower Arm (forearm + blocky rounded hand/glove!)
  armSleeve: new RoundedBoxGeometry(0.192, 0.215, 0.196, 3, 0.04),
  sleeveCuff: new RoundedBoxGeometry(0.198, 0.034, 0.202, 2, 0.01),
  armUpperSkin: new RoundedBoxGeometry(0.172, 0.125, 0.176, 3, 0.034),
  shoulderCap: new THREE.SphereGeometry(0.094, 12, 10),
  elbowJoint: new THREE.SphereGeometry(0.082, 12, 10),
  foreArm: new RoundedBoxGeometry(0.168, 0.25, 0.172, 3, 0.036),
  armband: new RoundedBoxGeometry(0.204, 0.056, 0.208, 2, 0.012),
  hand: new RoundedBoxGeometry(0.16, 0.115, 0.155, 3, 0.038),
  glove: new RoundedBoxGeometry(0.195, 0.155, 0.175, 3, 0.044),
  gloveStrap: new RoundedBoxGeometry(0.186, 0.034, 0.186, 2, 0.01),
  // Utility markers
  shadow: new THREE.CircleGeometry(0.48, 22),
  stunRing: new THREE.TorusGeometry(0.28, 0.032, 6, 18),
  ownerRing: new THREE.RingGeometry(0.54, 0.66, 28),
};

// ============================================================================
// MATERIALS & 2D CARTOON FACE DECALS
// ============================================================================
const skinMatCache = new Map<number, THREE.MeshStandardMaterial>();
export function getSkinMaterial(skinHex: number): THREE.MeshStandardMaterial {
  let m = skinMatCache.get(skinHex);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({
    color: skinHex,
    roughness: 0.56,
    metalness: 0.0,
  });
  skinMatCache.set(skinHex, m);
  return m;
}

const hairMatCache = new Map<number, THREE.MeshStandardMaterial>();
export function getHairMaterial(hairHex: number): THREE.MeshStandardMaterial {
  let m = hairMatCache.get(hairHex);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({
    color: hairHex,
    roughness: 0.62,
    metalness: 0.04,
  });
  hairMatCache.set(hairHex, m);
  return m;
}

const faceMatCache = new Map<string, THREE.MeshBasicMaterial>();
export function getR15FaceMaterial(
  hairHex: number,
  expression: FaceExpression,
  hasBeard: boolean
): THREE.MeshBasicMaterial {
  const key = `r15face_${hairHex}_${expression}_${hasBeard ? 1 : 0}`;
  const existing = faceMatCache.get(key);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const hairCss = '#' + hairHex.toString(16).padStart(6, '0');
  const darkInk = '#161920';

  // Optional clean stylized jawline beard/stubble
  if (hasBeard) {
    ctx.fillStyle = hairCss;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(46, 178);
    ctx.quadraticCurveTo(128, 252, 210, 178);
    ctx.lineTo(202, 168);
    ctx.quadraticCurveTo(128, 216, 54, 168);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Subtle rosy cheeks for extra charm
  ctx.fillStyle = 'rgba(232, 118, 108, 0.22)';
  ctx.beginPath();
  ctx.ellipse(58, 146, 20, 10, 0, 0, Math.PI * 2);
  ctx.ellipse(198, 146, 20, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp Roblox-style expressive eyebrows
  ctx.strokeStyle = darkInk;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  if (expression === 'determined' || expression === 'focused') {
    ctx.beginPath();
    ctx.moveTo(56, 72);
    ctx.lineTo(100, 88);
    ctx.moveTo(200, 72);
    ctx.lineTo(156, 88);
    ctx.stroke();
  } else if (expression === 'smirk') {
    ctx.beginPath();
    ctx.moveTo(58, 80);
    ctx.quadraticCurveTo(80, 68, 102, 80);
    ctx.moveTo(154, 72);
    ctx.lineTo(200, 82);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(58, 80);
    ctx.quadraticCurveTo(80, 64, 102, 78);
    ctx.moveTo(154, 78);
    ctx.quadraticCurveTo(176, 64, 198, 80);
    ctx.stroke();
  }

  // Big crisp cartoon eyes + shiny white catchlights!
  for (const ex of [82, 174]) {
    ctx.fillStyle = darkInk;
    ctx.beginPath();
    ctx.ellipse(ex, 116, 15, expression === 'focused' ? 16 : 21, 0, 0, Math.PI * 2);
    ctx.fill();
    // Bright highlight dot
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex + 5, 108, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex - 4, 122, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Clean iconic mouth expression
  ctx.strokeStyle = darkInk;
  ctx.lineWidth = 8.5;
  ctx.lineCap = 'round';
  if (expression === 'smile') {
    ctx.beginPath();
    ctx.moveTo(92, 168);
    ctx.quadraticCurveTo(128, 206, 164, 168);
    ctx.stroke();
  } else if (expression === 'smirk') {
    ctx.beginPath();
    ctx.moveTo(98, 178);
    ctx.quadraticCurveTo(136, 186, 166, 164);
    ctx.stroke();
  } else if (expression === 'focused') {
    ctx.beginPath();
    ctx.moveTo(100, 178);
    ctx.quadraticCurveTo(128, 172, 156, 178);
    ctx.stroke();
  } else {
    // confident determined half-grin
    ctx.beginPath();
    ctx.moveTo(94, 172);
    ctx.quadraticCurveTo(128, 194, 162, 170);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  faceMatCache.set(key, mat);
  return mat;
}

const frontPrintMatCache = new Map<number, THREE.MeshBasicMaterial>();
export function getJerseyFrontPrintMaterial(jerseyHex: number): THREE.MeshBasicMaterial {
  const existing = frontPrintMatCache.get(jerseyHex);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const r = (jerseyHex >> 16) & 255;
  const g = (jerseyHex >> 8) & 255;
  const b = jerseyHex & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const ink = lum > 0.68 ? '#181c24' : '#f8fafc';
  const accent = lum > 0.68 ? 'rgba(24,28,36,0.16)' : 'rgba(255,255,255,0.2)';

  // Subtle modern diagonal sash / sporty chest band
  ctx.fillStyle = accent;
  ctx.fillRect(0, 108, 256, 36);

  // Crisp gold shield club crest on left chest (+X from viewer's right)
  ctx.fillStyle = '#ffd24a';
  ctx.beginPath();
  ctx.moveTo(164, 52);
  ctx.lineTo(198, 52);
  ctx.lineTo(198, 84);
  ctx.quadraticCurveTo(181, 102, 164, 84);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Minimalist athletic swoosh/brand bar on right chest
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.moveTo(56, 72);
  ctx.quadraticCurveTo(72, 86, 98, 66);
  ctx.quadraticCurveTo(76, 74, 56, 66);
  ctx.closePath();
  ctx.fill();

  // Clean sponsor emblem wordmark across chest
  ctx.font = '700 28px "Oswald", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  ctx.fillText('STRIKER', 128, 127);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  frontPrintMatCache.set(jerseyHex, mat);
  return mat;
}

const jerseyMatCache = new Map<number, THREE.MeshStandardMaterial>();
export function getRichJerseyMaterial(jerseyHex: number): THREE.MeshStandardMaterial {
  const existing = jerseyMatCache.get(jerseyHex);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const hexCss = '#' + jerseyHex.toString(16).padStart(6, '0');
  ctx.fillStyle = hexCss;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle tonal vertical athletic jersey stripes
  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = x % 64 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, 0, 16, 256);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    color: jerseyHex, // keeps kit.jersey.color.getHex() accurate for back prints!
    roughness: 0.65,
    metalness: 0.02,
  });
  jerseyMatCache.set(jerseyHex, mat);
  return mat;
}

// ============================================================================
// KEYFRAME LOCOMOTION ENGINE (Walk / Jog / Sprint) + FOOT GROUNDING SOLVER
// ============================================================================
const WALK_LEG_RX  = [-0.38, -0.18,  0.04,  0.28,  0.34,  0.08, -0.22, -0.38];
const WALK_SHIN_RX = [ 0.06,  0.20,  0.12,  0.06,  0.32,  0.50,  0.30,  0.10];
const WALK_ARM_RX  = [ 0.28,  0.12, -0.04, -0.22, -0.28, -0.10,  0.08,  0.24];
const WALK_FORE_RX = [-0.18, -0.22, -0.24, -0.30, -0.30, -0.26, -0.20, -0.16];

// Crisp, grounded athletic R15 sprint (tight drive, zero floppy wobble!)
const RUN_LEG_RX   = [-0.74, -0.32,  0.10,  0.50,  0.52, -0.02, -0.66, -0.90];
const RUN_SHIN_RX  = [ 0.16,  0.34,  0.24,  0.18,  0.68,  1.18,  1.00,  0.38];
const RUN_ARM_RX   = [ 0.82,  0.30, -0.22, -0.82, -0.88, -0.22,  0.36,  0.84];
const RUN_FORE_RX  = [-1.02, -1.20, -1.36, -1.48, -1.42, -1.24, -1.06, -0.98];

function sampleCyclic(arr: readonly number[], phase01: number): number {
  const n = arr.length;
  const wrapped = ((phase01 % 1) + 1) % 1;
  const f = wrapped * n;
  const i0 = Math.floor(f) % n;
  const i1 = (i0 + 1) % n;
  const t = f - Math.floor(f);
  const s = t * t * (3 - 2 * t);
  return arr[i0] + (arr[i1] - arr[i0]) * s;
}

export interface LocomotionPose {
  leftLegRx: number;
  rightLegRx: number;
  leftShinRx: number;
  rightShinRx: number;
  leftArmRx: number;
  rightArmRx: number;
  leftForeRx: number;
  rightForeRx: number;
  torsoLeanX: number;
  torsoTwistY: number;
  torsoRollZ: number;
  groundShiftY: number;
  cadenceCyclesPerSec: number;
}

const HIP_Y = 0.79;
const THIGH_LEN = 0.365;
const SHIN_LEN = 0.425;

export function computeGroundShiftY(
  leftLegRx: number,
  leftShinRx: number,
  rightLegRx: number,
  rightShinRx: number
): number {
  const lFootY = HIP_Y - THIGH_LEN * Math.cos(leftLegRx) - SHIN_LEN * Math.cos(leftLegRx + leftShinRx);
  const rFootY = HIP_Y - THIGH_LEN * Math.cos(rightLegRx) - SHIN_LEN * Math.cos(rightLegRx + rightShinRx);
  return -Math.min(lFootY, rFootY);
}

export function sampleWalkPose(phase01: number): LocomotionPose {
  const pL = phase01;
  const pR = phase01 + 0.5;
  const lLegRx = sampleCyclic(WALK_LEG_RX, pL);
  const rLegRx = sampleCyclic(WALK_LEG_RX, pR);
  const lShinRx = sampleCyclic(WALK_SHIN_RX, pL);
  const rShinRx = sampleCyclic(WALK_SHIN_RX, pR);
  const lArmRx = sampleCyclic(WALK_ARM_RX, pL);
  const rArmRx = sampleCyclic(WALK_ARM_RX, pR);
  const lForeRx = sampleCyclic(WALK_FORE_RX, pL);
  const rForeRx = sampleCyclic(WALK_FORE_RX, pR);
  return {
    leftLegRx: lLegRx,
    rightLegRx: rLegRx,
    leftShinRx: lShinRx,
    rightShinRx: rShinRx,
    leftArmRx: lArmRx,
    rightArmRx: rArmRx,
    leftForeRx: lForeRx,
    rightForeRx: rForeRx,
    torsoLeanX: 0.03,
    torsoTwistY: (lLegRx - rLegRx) * 0.035,
    torsoRollZ: 0,
    groundShiftY: computeGroundShiftY(lLegRx, lShinRx, rLegRx, rShinRx),
    cadenceCyclesPerSec: 0.92,
  };
}

export function sampleRunPose(phase01: number, speedMs: number, isCarrier = false): LocomotionPose {
  const sprintBlend = Math.max(0, Math.min(1, (speedMs - 4.2) / 3.2));
  const strideTrim = isCarrier ? 0.88 : 0.94 + sprintBlend * 0.12;
  const pL = phase01;
  const pR = phase01 + 0.5;
  const lLegRx = sampleCyclic(RUN_LEG_RX, pL) * strideTrim;
  const rLegRx = sampleCyclic(RUN_LEG_RX, pR) * strideTrim;
  const lShinRx = sampleCyclic(RUN_SHIN_RX, pL) * strideTrim;
  const rShinRx = sampleCyclic(RUN_SHIN_RX, pR) * strideTrim;
  const armTrim = isCarrier ? 0.82 : 0.94 + sprintBlend * 0.12;
  const lArmRx = sampleCyclic(RUN_ARM_RX, pL) * armTrim;
  const rArmRx = sampleCyclic(RUN_ARM_RX, pR) * armTrim;
  const lForeRx = sampleCyclic(RUN_FORE_RX, pL);
  const rForeRx = sampleCyclic(RUN_FORE_RX, pR);
  // Real sprint posture: LOWERS the center of mass & drives torso forward — zero squishy bounce/wobble!
  const crouchDropY = -0.045 - sprintBlend * 0.075;
  return {
    leftLegRx: lLegRx,
    rightLegRx: rLegRx,
    leftShinRx: lShinRx,
    rightShinRx: rShinRx,
    leftArmRx: lArmRx,
    rightArmRx: rArmRx,
    leftForeRx: lForeRx,
    rightForeRx: rForeRx,
    torsoLeanX: isCarrier ? 0.24 + sprintBlend * 0.10 : 0.22 + sprintBlend * 0.24,
    torsoTwistY: (lLegRx - rLegRx) * 0.055,
    torsoRollZ: Math.sin(phase01 * Math.PI * 2) * 0.012,
    groundShiftY: computeGroundShiftY(lLegRx, lShinRx, rLegRx, rShinRx) + crouchDropY,
    cadenceCyclesPerSec: Math.max(1.25, Math.min(2.3, 0.82 + speedMs * 0.175)),
  };
}

/** Dedicated first-touch ball receiving / trapping animation (foot cushion OR aerial chest trap!) */
export interface ReceivePose {
  leftLegRx: number;
  rightLegRx: number;
  leftShinRx: number;
  rightShinRx: number;
  leftArmRx: number;
  rightArmRx: number;
  leftArmRz: number;
  rightArmRz: number;
  leftForeRx: number;
  rightForeRx: number;
  torsoLeanX: number;
  groundShiftY: number;
}

export function sampleReceivePose(progress01: number, isAerial: boolean): ReceivePose {
  const p = Math.max(0, Math.min(1, progress01));
  // Smooth arch: reach out to meet ball (0..0.38), cushion softly back (0.38..0.72), recover (0.72..1.0)
  const reach = p < 0.38 ? p / 0.38 : 1 - Math.min(1, (p - 0.38) / 0.34);
  const eReach = reach * reach * (3 - 2 * reach);
  const cushion = p < 0.30 ? 0 : Math.sin(Math.min(1, (p - 0.30) / 0.70) * Math.PI);

  if (isAerial) {
    // Chest trap: lean chest back gently, arms wide open, knees cushioned low!
    const lLeg = -0.18 * cushion;
    const rLeg = 0.08 * cushion;
    const lShin = 0.34 * cushion + 0.08;
    const rShin = 0.28 * cushion + 0.08;
    return {
      leftLegRx: lLeg,
      rightLegRx: rLeg,
      leftShinRx: lShin,
      rightShinRx: rShin,
      leftArmRx: -0.25 * cushion,
      rightArmRx: -0.25 * cushion,
      leftArmRz: -0.14 - 0.78 * cushion,
      rightArmRz: 0.14 + 0.78 * cushion,
      leftForeRx: -0.58 * cushion - 0.22,
      rightForeRx: -0.58 * cushion - 0.22,
      torsoLeanX: -0.26 * cushion,
      groundShiftY: computeGroundShiftY(lLeg, lShin, rLeg, rShin),
    };
  }

  // Foot cushion trap: plant left leg bent, reach right foot forward then cushion softly backward!
  const lLeg = -0.16 * cushion;
  const lShin = 0.08 + 0.30 * cushion;
  const rLeg = -0.46 * eReach + 0.14 * cushion;
  const rShin = 0.12 + 0.38 * cushion;
  return {
    leftLegRx: lLeg,
    rightLegRx: rLeg,
    leftShinRx: lShin,
    rightShinRx: rShin,
    leftArmRx: -0.20 * cushion,
    rightArmRx: 0.12 * cushion,
    leftArmRz: -0.16 - 0.56 * cushion,
    rightArmRz: 0.16 + 0.42 * cushion,
    leftForeRx: -0.48 * cushion - 0.22,
    rightForeRx: -0.45 * cushion - 0.22,
    torsoLeanX: 0.14 * cushion + 0.04,
    groundShiftY: computeGroundShiftY(lLeg, lShin, rLeg, rShin),
  };
}

export function sampleLocomotionPose(
  phase01: number,
  speedMs: number,
  isCarrier = false
): LocomotionPose {
  // Crisp separation: true Walk (<1.8 m/s), smooth transition (1.8..3.6 m/s), full athletic Run (>3.6 m/s)!
  if (speedMs <= 1.8) return sampleWalkPose(phase01);
  if (speedMs >= 3.6) return sampleRunPose(phase01, speedMs, isCarrier);
  const t = (speedMs - 1.8) / 1.8;
  const s = t * t * (3 - 2 * t);
  const w = sampleWalkPose(phase01);
  const r = sampleRunPose(phase01, speedMs, isCarrier);
  const lerp = (a: number, b: number) => a + (b - a) * s;
  const lLeg = lerp(w.leftLegRx, r.leftLegRx);
  const rLeg = lerp(w.rightLegRx, r.rightLegRx);
  const lShin = lerp(w.leftShinRx, r.leftShinRx);
  const rShin = lerp(w.rightShinRx, r.rightShinRx);
  return {
    leftLegRx: lLeg,
    rightLegRx: rLeg,
    leftShinRx: lShin,
    rightShinRx: rShin,
    leftArmRx: lerp(w.leftArmRx, r.leftArmRx),
    rightArmRx: lerp(w.rightArmRx, r.rightArmRx),
    leftForeRx: lerp(w.leftForeRx, r.leftForeRx),
    rightForeRx: lerp(w.rightForeRx, r.rightForeRx),
    torsoLeanX: lerp(w.torsoLeanX, r.torsoLeanX),
    torsoTwistY: lerp(w.torsoTwistY, r.torsoTwistY),
    torsoRollZ: lerp(w.torsoRollZ, r.torsoRollZ),
    groundShiftY: lerp(w.groundShiftY, r.groundShiftY),
    cadenceCyclesPerSec: lerp(w.cadenceCyclesPerSec, r.cadenceCyclesPerSec),
  };
}

// ============================================================================
// UNIFIED ROBLOX R15 CHARACTER RIG BUILDER (used by AI, Avatar, Cutscene, Training!)
// ============================================================================
export type R15HairStyle = 'short' | 'buzz' | 'spiky' | 'swept' | 'sidepart' | 'afro' | 'bun';

export interface R15RigOptions {
  jerseyMat: THREE.MeshStandardMaterial;
  shortsMat: THREE.MeshStandardMaterial;
  sockMat: THREE.MeshStandardMaterial;
  skinMat: THREE.MeshStandardMaterial;
  hairMat: THREE.MeshStandardMaterial;
  bootMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  soleMat: THREE.MeshStandardMaterial;
  gloveMat?: THREE.MeshStandardMaterial;
  backPrintMat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
  hairStyle: R15HairStyle;
  expression: FaceExpression;
  hairHex: number;
  hasBeard: boolean;
  isGk?: boolean;
  isCaptain?: boolean;
  captainMat?: THREE.MeshStandardMaterial;
  kitUrl?: string;
  body: THREE.Group;
  upperBody: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftShin: THREE.Group;
  rightShin: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftFore: THREE.Group;
  rightFore: THREE.Group;
}

export function addR15Hair(parent: THREE.Group, style: R15HairStyle, hairMat: THREE.MeshStandardMaterial): void {
  // Head center y = 1.62 (range 1.47..1.77). Eyes sit around y = 1.60, brows y = 1.635.
  // Keep ALL front hair edges STRICTLY above y = 1.675 so hair NEVER covers eyes like a blindfold!
  if (style === 'buzz') {
    const cap = new THREE.Mesh(SHARED_PLAYER_GEO.hairCap, hairMat);
    cap.scale.set(0.95, 0.56, 0.96);
    cap.position.set(0, 1.692, -0.012);
    cap.rotation.x = -0.22;
    parent.add(cap);
    return;
  }

  if (style === 'afro') {
    const puff = new THREE.Mesh(SHARED_PLAYER_GEO.hairAfro, hairMat);
    puff.scale.set(0.98, 0.82, 0.96);
    puff.position.set(0, 1.742, -0.024);
    puff.castShadow = true;
    parent.add(puff);
    return;
  }

  // Raised tilted crown cap leaves forehead & eyes 100% open and clear!
  const cap = new THREE.Mesh(SHARED_PLAYER_GEO.hairCap, hairMat);
  cap.scale.set(1.0, 0.60, 1.0);
  cap.position.set(0, 1.698, -0.014);
  cap.rotation.x = -0.24;
  cap.castShadow = true;
  parent.add(cap);

  // Back-only tapered block so hair wraps the back of the head without creeping onto cheeks/eyes
  const back = new THREE.Mesh(SHARED_PLAYER_GEO.hairBack, hairMat);
  back.scale.set(0.96, 0.88, 0.72);
  back.position.set(0, 1.638, -0.118);
  back.castShadow = true;
  parent.add(back);

  if (style === 'short') {
    const top = new THREE.Mesh(SHARED_PLAYER_GEO.hairTopBlock, hairMat);
    top.scale.set(0.98, 0.85, 0.96);
    top.position.set(0, 1.762, -0.008);
    top.castShadow = true;
    parent.add(top);
    const fringe = new THREE.Mesh(SHARED_PLAYER_GEO.hairFringe, hairMat);
    fringe.scale.set(0.94, 0.62, 0.85);
    fringe.position.set(0, 1.732, 0.118);
    fringe.rotation.x = 0.08;
    parent.add(fringe);
  } else if (style === 'spiky') {
    const top = new THREE.Mesh(SHARED_PLAYER_GEO.hairTopBlock, hairMat);
    top.scale.set(0.96, 0.82, 0.92);
    top.position.set(0, 1.762, -0.012);
    parent.add(top);
    for (const [sx, sy, sz, rx, rz] of [
      [-0.088, 1.812, 0.055, -0.25, 0.25],
      [0.0, 1.832, 0.070, -0.30, 0.0],
      [0.088, 1.812, 0.055, -0.25, -0.25],
      [-0.065, 1.808, -0.055, 0.28, 0.2],
      [0.065, 1.808, -0.055, 0.28, -0.2],
    ]) {
      const sp = new THREE.Mesh(SHARED_PLAYER_GEO.hairSpike, hairMat);
      sp.position.set(sx, sy, sz);
      sp.rotation.set(rx, 0, rz);
      sp.castShadow = true;
      parent.add(sp);
    }
  } else if (style === 'swept') {
    const top = new THREE.Mesh(SHARED_PLAYER_GEO.hairTopBlock, hairMat);
    top.scale.set(0.98, 0.96, 1.06);
    top.position.set(0, 1.765, -0.032);
    top.rotation.x = -0.22;
    top.castShadow = true;
    parent.add(top);
  } else if (style === 'sidepart') {
    const top = new THREE.Mesh(SHARED_PLAYER_GEO.hairTopBlock, hairMat);
    top.scale.set(0.98, 0.92, 0.98);
    top.position.set(0.020, 1.766, -0.004);
    top.rotation.z = -0.10;
    top.castShadow = true;
    parent.add(top);
    const fringe = new THREE.Mesh(SHARED_PLAYER_GEO.hairFringe, hairMat);
    fringe.scale.set(0.92, 0.60, 0.80);
    fringe.position.set(0.022, 1.734, 0.118);
    fringe.rotation.z = -0.10;
    parent.add(fringe);
  } else if (style === 'bun') {
    const band = new THREE.Mesh(SHARED_PLAYER_GEO.hairBand, hairMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 1.716, -0.004);
    parent.add(band);
    const bun = new THREE.Mesh(SHARED_PLAYER_GEO.hairBun, hairMat);
    bun.position.set(0, 1.695, -0.188);
    bun.castShadow = true;
    parent.add(bun);
  }
}

/** Assembles a complete, seamless Roblox R15 footballer into the supplied joint groups. */
export function assembleR15Rig(opts: R15RigOptions): void {
  const {
    jerseyMat,
    shortsMat,
    sockMat,
    skinMat,
    hairMat,
    bootMat,
    accentMat,
    trimMat,
    soleMat,
    gloveMat,
    backPrintMat,
    body,
    upperBody,
    leftLeg,
    rightLeg,
    leftShin,
    rightShin,
    leftArm,
    rightArm,
    leftFore,
    rightFore,
  } = opts;

  // Waist pivot at y = 0.84 so upper torso lean/twist NEVER tilts grounded legs!
  upperBody.position.set(0, 0.84, 0);
  body.add(upperBody);
  const upperOffset = new THREE.Group();
  upperOffset.position.y = -0.84;
  upperBody.add(upperOffset);

  // Lower Torso (Shorts waist block — flush with torso bottom!)
  const pelvis = new THREE.Mesh(SHARED_PLAYER_GEO.pelvis, shortsMat);
  pelvis.position.y = 0.83;
  pelvis.castShadow = true;
  body.add(pelvis);

  // Upper Torso (Chamfered athletic jersey block)
  const torso = new THREE.Mesh(SHARED_PLAYER_GEO.torso, jerseyMat);
  torso.position.y = 1.15;
  torso.castShadow = true;
  upperOffset.add(torso);

  // Flat ultra-crisp Front & Back jersey decals
  const frontPrint: THREE.Mesh<THREE.PlaneGeometry, THREE.Material> = new THREE.Mesh(
    SHARED_PLAYER_GEO.frontPrint,
    getJerseyFrontPrintMaterial(jerseyMat.color.getHex())
  );
  frontPrint.position.set(0, 1.16, 0.132);
  upperOffset.add(frontPrint);

  const backPrint = new THREE.Mesh(SHARED_PLAYER_GEO.backPrint, backPrintMat);
  backPrint.position.set(0, 1.16, -0.132);
  backPrint.rotation.y = Math.PI;
  upperOffset.add(backPrint);

  // Collar + Neck + Iconic Beveled Cylinder Head + Crisp 2D Face Decal + Hair
  const collar = new THREE.Mesh(SHARED_PLAYER_GEO.collar, trimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.432;
  upperOffset.add(collar);

  const neck = new THREE.Mesh(SHARED_PLAYER_GEO.neck, skinMat);
  neck.position.y = 1.462;
  upperOffset.add(neck);

  const head = new THREE.Mesh(SHARED_PLAYER_GEO.head, skinMat);
  head.position.y = 1.62;
  head.castShadow = true;
  upperOffset.add(head);

  const faceDecal = new THREE.Mesh(
    SHARED_PLAYER_GEO.faceDecal,
    getR15FaceMaterial(opts.hairHex, opts.expression, opts.hasBeard)
  );
  faceDecal.position.y = 1.592;
  upperOffset.add(faceDecal);

  addR15Hair(upperOffset, opts.hairStyle, hairMat);

  // R15 Legs: hip pivot at y = 0.79, knee pivot at -0.365, sole bottom at -0.425 (exact y=0!)
  const setupLeg = (leg: THREE.Group, shin: THREE.Group, x: number) => {
    leg.position.set(x, 0.79, 0);

    const hipCap = new THREE.Mesh(SHARED_PLAYER_GEO.hipCap, shortsMat);
    hipCap.position.set(0, 0.015, 0);
    leg.add(hipCap);

    const shorts = new THREE.Mesh(SHARED_PLAYER_GEO.thighShorts, shortsMat);
    shorts.position.y = -0.115;
    shorts.castShadow = true;
    leg.add(shorts);

    const thighSkin = new THREE.Mesh(SHARED_PLAYER_GEO.thighSkin, skinMat);
    thighSkin.position.y = -0.285;
    thighSkin.castShadow = true;
    leg.add(thighSkin);

    shin.position.set(0, -0.365, 0);
    const knee = new THREE.Mesh(SHARED_PLAYER_GEO.kneeJoint, skinMat);
    knee.position.y = 0.0;
    const calfSkin = new THREE.Mesh(SHARED_PLAYER_GEO.calfSkin, skinMat);
    calfSkin.position.y = -0.048;
    const sockBand = new THREE.Mesh(SHARED_PLAYER_GEO.sockBand, trimMat);
    sockBand.position.y = -0.095;
    const calfSock = new THREE.Mesh(SHARED_PLAYER_GEO.calfSock, sockMat);
    calfSock.position.y = -0.23;
    calfSock.castShadow = true;

    // Chunky sporty R15 football cleat seated cleanly at y = -0.425!
    const boot = new THREE.Mesh(SHARED_PLAYER_GEO.boot, bootMat);
    boot.position.set(0, -0.362, 0.045);
    boot.castShadow = true;
    const sole = new THREE.Mesh(SHARED_PLAYER_GEO.bootSole, soleMat);
    sole.position.set(0, -0.413, 0.045);
    const lace = new THREE.Mesh(SHARED_PLAYER_GEO.bootLace, accentMat);
    lace.position.set(0, -0.309, 0.088);
    const accentL = new THREE.Mesh(SHARED_PLAYER_GEO.bootAccent, accentMat);
    accentL.position.set(-0.099, -0.364, 0.055);
    const accentR = new THREE.Mesh(SHARED_PLAYER_GEO.bootAccent, accentMat);
    accentR.position.set(0.099, -0.364, 0.055);

    shin.add(knee, calfSkin, sockBand, calfSock, boot, sole, lace, accentL, accentR);
    leg.add(shin);
    body.add(leg);
  };
  setupLeg(leftLeg, leftShin, -0.122);
  setupLeg(rightLeg, rightShin, 0.122);

  // R15 Arms: shoulder pivot flush against torso sides (x = ±0.325, y = 1.335)
  let leftSleeveMesh: THREE.Mesh | null = null;
  let rightSleeveMesh: THREE.Mesh | null = null;
  let leftCapMesh: THREE.Mesh | null = null;
  let rightCapMesh: THREE.Mesh | null = null;

  const setupArm = (arm: THREE.Group, fore: THREE.Group, x: number, isLeft: boolean) => {
    arm.position.set(x, 1.335, 0);

    const cap = new THREE.Mesh(SHARED_PLAYER_GEO.shoulderCap, jerseyMat);
    cap.position.y = 0.0;
    arm.add(cap);

    const sleeve = new THREE.Mesh(SHARED_PLAYER_GEO.armSleeve, jerseyMat);
    sleeve.position.y = -0.095;
    sleeve.castShadow = true;
    arm.add(sleeve);

    if (isLeft) {
      leftSleeveMesh = sleeve;
      leftCapMesh = cap;
    } else {
      rightSleeveMesh = sleeve;
      rightCapMesh = cap;
    }

    const cuff = new THREE.Mesh(SHARED_PLAYER_GEO.sleeveCuff, trimMat);
    cuff.position.y = -0.198;
    arm.add(cuff);

    const upperSkin = new THREE.Mesh(SHARED_PLAYER_GEO.armUpperSkin, skinMat);
    upperSkin.position.y = -0.255;
    upperSkin.castShadow = true;
    arm.add(upperSkin);

    if (opts.isCaptain && isLeft && opts.captainMat) {
      const band = new THREE.Mesh(SHARED_PLAYER_GEO.armband, opts.captainMat);
      band.position.y = -0.135;
      arm.add(band);
    }

    fore.position.set(0, -0.315, 0);
    const elbow = new THREE.Mesh(SHARED_PLAYER_GEO.elbowJoint, skinMat);
    const foreMesh = new THREE.Mesh(SHARED_PLAYER_GEO.foreArm, skinMat);
    foreMesh.position.y = -0.118;
    foreMesh.castShadow = true;

    if (opts.isGk && gloveMat) {
      const strap = new THREE.Mesh(SHARED_PLAYER_GEO.gloveStrap, trimMat);
      strap.position.y = -0.232;
      const gMesh = new THREE.Mesh(SHARED_PLAYER_GEO.glove, gloveMat);
      gMesh.position.y = -0.295;
      gMesh.castShadow = true;
      fore.add(elbow, foreMesh, strap, gMesh);
    } else {
      const hand = new THREE.Mesh(SHARED_PLAYER_GEO.hand, skinMat);
      hand.position.y = -0.268;
      hand.castShadow = true;
      fore.add(elbow, foreMesh, hand);
    }

    arm.add(fore);
    upperOffset.add(arm);
  };
  setupArm(leftArm, leftFore, -0.325, true);
  setupArm(rightArm, rightFore, 0.325, false);

  // Upgrade front torso & all arm sleeve faces with real downloaded FC27 kit PNG (when available)
  if (opts.kitUrl) {
    loadRealKitParts(opts.kitUrl).then((parts) => {
      if (!parts) return;
      frontPrint.material = parts.frontMat;
      if (leftSleeveMesh) leftSleeveMesh.material = parts.leftSleeveMat;
      if (rightSleeveMesh) rightSleeveMesh.material = parts.rightSleeveMat;
      if (leftCapMesh) leftCapMesh.material = parts.shoulderMat;
      if (rightCapMesh) rightCapMesh.material = parts.shoulderMat;
    });
  }
}
