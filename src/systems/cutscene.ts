import * as THREE from 'three';
import { buildUserAvatarRig, type UserAvatarRig } from './matchMode';

export type CutsceneKind =
  | 'transfer'
  | 'title'
  | 'golden_boot'
  | 'assist_king'
  | 'retire'
  | 'ballon_dor'
  | 'nxgn'
  | 'intl_title';

export interface CutsceneData {
  kind: CutsceneKind;
  kicker: string;
  title: string;
  subtitle: string;
  badge: string;
  clubJerseyHex: number;
  clubShortsHex: number;
  clubSockHex: number;
  clubColorCss: string;
  accentHex: number;
  accentCss: string;
  league: string;
  userName: string;
  bootHex: number;
  durationSec: number;
}

export interface CutsceneHudState {
  active: boolean;
  kind: CutsceneKind;
  kicker: string;
  title: string;
  subtitle: string;
  badge: string;
  clubColorCss: string;
  accentCss: string;
  progress: number; // 0..1
  queueIndex: number;
  queueTotal: number;
}

const CONFETTI_COUNT = 150;

function buildTrophyCup(goldMat: THREE.Material, darkMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.14, 16), darkMat);
  base.position.y = 0.07;
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.08, 16), goldMat);
  plinth.position.y = 0.18;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 0.26, 12), goldMat);
  stem.position.y = 0.34;
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.11, 0.36, 20), goldMat);
  bowl.position.y = 0.62;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.025, 8, 24), goldMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.8;
  const lid = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), goldMat);
  lid.position.y = 0.78;
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.065), goldMat);
  star.position.y = 1.0;

  for (const sgn of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.022, 8, 16, Math.PI * 1.15), goldMat);
    handle.position.set(sgn * 0.22, 0.62, 0);
    handle.rotation.z = sgn > 0 ? -Math.PI * 0.58 : Math.PI * 0.58;
    handle.rotation.y = sgn > 0 ? 0 : Math.PI;
    g.add(handle);
  }
  g.add(base, plinth, stem, bowl, rim, lid, star);
  return g;
}

function buildGoldenBootPedestal(goldMat: THREE.Material, darkMat: THREE.Material, ringMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.92, 18), darkMat);
  col.position.y = 0.46;
  const topTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.06, 18), goldMat);
  topTrim.position.y = 0.94;
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.022, 8, 28), ringMat);
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 1.15;

  const bootGroup = new THREE.Group();
  bootGroup.position.set(0, 1.12, 0);
  bootGroup.rotation.z = 0.22;
  const sole = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.055, 0.2), goldMat);
  sole.position.set(0.06, -0.04, 0);
  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.18), goldMat);
  upper.position.set(0.04, 0.04, 0);
  const toe = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), goldMat);
  toe.scale.set(1.25, 0.72, 0.95);
  toe.position.set(0.25, 0.025, 0);
  const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.09, 0.26, 12), goldMat);
  ankle.position.set(-0.08, 0.18, 0);
  bootGroup.add(sole, upper, toe, ankle);

  // Studs
  for (const sx of [-0.1, 0.06, 0.22]) {
    for (const sz of [-0.06, 0.06]) {
      const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.04, 6), goldMat);
      stud.position.set(sx, -0.08, sz);
      bootGroup.add(stud);
    }
  }

  g.add(col, topTrim, halo, bootGroup);
  g.userData.spinProp = bootGroup;
  g.userData.halo = halo;
  return g;
}

function buildPlaymakerPedestal(goldMat: THREE.Material, darkMat: THREE.Material, cyanMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.92, 18), darkMat);
  col.position.y = 0.46;
  const topTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.06, 18), cyanMat);
  topTrim.position.y = 0.94;

  const orbGroup = new THREE.Group();
  orbGroup.position.set(0, 1.38, 0);
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), goldMat);
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.024, 8, 28), cyanMat);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.018, 8, 28), goldMat);
  ring2.rotation.x = Math.PI * 0.42;
  orbGroup.add(ball, ring1, ring2);

  g.add(col, topTrim, orbGroup);
  g.userData.spinProp = orbGroup;
  return g;
}

function buildBallonDorPedestal(goldMat: THREE.Material, darkMat: THREE.Material, ringMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.88, 20), darkMat);
  col.position.y = 0.44;
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.31, 0.14, 16), goldMat);
  plinth.position.y = 0.94;
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), goldMat);
  rock.scale.set(1.15, 0.55, 1.05);
  rock.position.y = 1.08;

  const orbGroup = new THREE.Group();
  orbGroup.position.set(0, 1.38, 0);
  const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 2), goldMat);
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.012, 6, 28), darkMat);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.02, 8, 32), ringMat);
  halo.rotation.x = Math.PI * 0.45;
  orbGroup.add(sphere, seam, halo);

  g.add(col, plinth, rock, orbGroup);
  g.userData.spinProp = orbGroup;
  return g;
}

function buildNxgnPedestal(emeraldMat: THREE.Material, darkMat: THREE.Material, goldMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.92, 6), darkMat);
  col.position.y = 0.46;
  const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.28, 0.06, 6), emeraldMat);
  trim.position.y = 0.95;

  const starGroup = new THREE.Group();
  starGroup.position.set(0, 1.4, 0);
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), emeraldMat);
  crystal.scale.set(0.85, 1.25, 0.85);
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.02, 8, 30), goldMat);
  ring1.rotation.x = Math.PI * 0.35;
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.016, 8, 30), emeraldMat);
  ring2.rotation.y = Math.PI * 0.4;
  starGroup.add(crystal, ring1, ring2);

  g.add(col, trim, starGroup);
  g.userData.spinProp = starGroup;
  return g;
}

function buildIntlGlobeCup(goldMat: THREE.Material, darkMat: THREE.Material, accentMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.12, 20), darkMat);
  base.position.y = 0.06;
  const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.2, 0.04, 20), accentMat);
  band1.position.y = 0.14;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.15, 0.42, 16), goldMat);
  stem.position.y = 0.36;
  const flare = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.085, 0.18, 16), goldMat);
  flare.position.y = 0.62;
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 16), goldMat);
  globe.position.y = 0.82;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.018, 8, 24), accentMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.82;
  g.add(base, band1, stem, flare, globe, ring);
  return g;
}

/**
 * Real-time 3D Cinematic Cutscene engine running directly inside the active stadium!
 * Supports queued sequences (e.g., Title -> Golden Boot -> Assist King treble celebration).
 */
export class CinematicCutscenePlayer {
  readonly group = new THREE.Group();
  private queue: CutsceneData[] = [];
  private current: CutsceneData | null = null;
  private queueTotal = 0;
  private queueIndex = 0;
  private timer = 0;

  private avatar: UserAvatarRig | null = null;
  private stageRing!: THREE.Mesh;
  private stageRingOuter!: THREE.Mesh;
  private spotBeam!: THREE.Mesh;
  private stageDisc!: THREE.Mesh;
  private trophyCup!: THREE.Group;
  private intlCup!: THREE.Group;
  private bootPedestal!: THREE.Group;
  private playmakerPedestal!: THREE.Group;
  private ballonDorPedestal!: THREE.Group;
  private nxgnPedestal!: THREE.Group;
  private confetti!: THREE.InstancedMesh;

  private readonly goldMat = new THREE.MeshStandardMaterial({
    color: 0xffd24a,
    metalness: 0.85,
    roughness: 0.2,
    emissive: 0x4d3400,
    emissiveIntensity: 0.35,
  });
  private readonly darkPedestalMat = new THREE.MeshStandardMaterial({
    color: 0x161b26,
    metalness: 0.35,
    roughness: 0.5,
  });
  private readonly cyanGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    metalness: 0.7,
    roughness: 0.25,
    emissive: 0x0b4f78,
    emissiveIntensity: 0.55,
  });
  private readonly emeraldGlowMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    metalness: 0.75,
    roughness: 0.2,
    emissive: 0x065f46,
    emissiveIntensity: 0.6,
  });
  private readonly spotMat = new THREE.MeshBasicMaterial({
    color: 0xffdd80,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  private readonly ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd147,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });
  private readonly ringOuterMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
  });

  // Confetti physics state
  private readonly cPos: Float32Array = new Float32Array(CONFETTI_COUNT * 3);
  private readonly cVel: Float32Array = new Float32Array(CONFETTI_COUNT * 3);
  private readonly cRot: Float32Array = new Float32Array(CONFETTI_COUNT * 3);
  private readonly dummy = new THREE.Object3D();

  constructor() {
    this.buildStageAndProps();
    this.group.visible = false;
  }

  private buildStageAndProps(): void {
    // Low circular broadcast podium at pitch center
    this.stageDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(2.3, 2.55, 0.12, 32),
      new THREE.MeshStandardMaterial({ color: 0x141b24, roughness: 0.4, metalness: 0.4 })
    );
    this.stageDisc.position.y = 0.06;
    this.group.add(this.stageDisc);

    this.stageRing = new THREE.Mesh(new THREE.RingGeometry(2.15, 2.38, 40), this.ringMat);
    this.stageRing.rotation.x = -Math.PI / 2;
    this.stageRing.position.y = 0.126;
    this.group.add(this.stageRing);

    this.stageRingOuter = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.36, 48), this.ringOuterMat);
    this.stageRingOuter.rotation.x = -Math.PI / 2;
    this.stageRingOuter.position.y = 0.03;
    this.group.add(this.stageRingOuter);

    // Dramatic volumetric-style stadium spotlight cone
    this.spotBeam = new THREE.Mesh(
      new THREE.ConeGeometry(4.2, 16, 28, 1, true),
      this.spotMat
    );
    this.spotBeam.position.set(0, 8.0, 0);
    this.group.add(this.spotBeam);

    // Props
    this.trophyCup = buildTrophyCup(this.goldMat, this.darkPedestalMat);
    this.trophyCup.visible = false;
    this.group.add(this.trophyCup);

    this.intlCup = buildIntlGlobeCup(this.goldMat, this.darkPedestalMat, this.emeraldGlowMat);
    this.intlCup.visible = false;
    this.group.add(this.intlCup);

    this.bootPedestal = buildGoldenBootPedestal(this.goldMat, this.darkPedestalMat, this.ringMat);
    this.bootPedestal.position.set(1.05, 0.12, 0.25);
    this.bootPedestal.visible = false;
    this.group.add(this.bootPedestal);

    this.playmakerPedestal = buildPlaymakerPedestal(this.goldMat, this.darkPedestalMat, this.cyanGlowMat);
    this.playmakerPedestal.position.set(1.05, 0.12, 0.25);
    this.playmakerPedestal.visible = false;
    this.group.add(this.playmakerPedestal);

    this.ballonDorPedestal = buildBallonDorPedestal(this.goldMat, this.darkPedestalMat, this.ringMat);
    this.ballonDorPedestal.position.set(1.05, 0.12, 0.22);
    this.ballonDorPedestal.visible = false;
    this.group.add(this.ballonDorPedestal);

    this.nxgnPedestal = buildNxgnPedestal(this.emeraldGlowMat, this.darkPedestalMat, this.goldMat);
    this.nxgnPedestal.position.set(1.05, 0.12, 0.22);
    this.nxgnPedestal.visible = false;
    this.group.add(this.nxgnPedestal);

    // Single-draw-call tumbling confetti shower!
    const geo = new THREE.PlaneGeometry(0.18, 0.095);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    this.confetti = new THREE.InstancedMesh(geo, mat, CONFETTI_COUNT);
    this.confetti.frustumCulled = false;
    this.group.add(this.confetti);
  }

  private resetConfetti(accentHex: number, clubHex: number): void {
    const palette = [0xffd24a, 0xffffff, accentHex, clubHex, 0xffe8a3];
    const tmpColor = new THREE.Color();
    for (let i = 0; i < CONFETTI_COUNT; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 0.6 + Math.random() * 6.8;
      this.cPos[i * 3] = Math.cos(a) * rad;
      this.cPos[i * 3 + 1] = 2.0 + Math.random() * 10.5;
      this.cPos[i * 3 + 2] = Math.sin(a) * rad;
      this.cVel[i * 3] = (Math.random() - 0.5) * 0.9;
      this.cVel[i * 3 + 1] = -(1.15 + Math.random() * 1.45);
      this.cVel[i * 3 + 2] = (Math.random() - 0.5) * 0.9;
      this.cRot[i * 3] = Math.random() * Math.PI * 2;
      this.cRot[i * 3 + 1] = Math.random() * Math.PI * 2;
      this.cRot[i * 3 + 2] = (Math.random() - 0.5) * 6;
      tmpColor.setHex(palette[i % palette.length]);
      this.confetti.setColorAt(i, tmpColor);
    }
    if (this.confetti.instanceColor) {
      this.confetti.instanceColor.needsUpdate = true;
    }
  }

  enqueue(items: CutsceneData[]): void {
    if (items.length === 0) return;
    if (!this.current) {
      this.queue = [...items];
      this.queueTotal = items.length;
      this.queueIndex = 0;
      this.startNext();
    } else {
      this.queue.push(...items);
      this.queueTotal += items.length;
    }
  }

  private startNext(): void {
    const next = this.queue.shift() ?? null;
    this.current = next;
    if (!next) {
      this.group.visible = false;
      return;
    }
    this.queueIndex += 1;
    this.timer = 0;

    if (this.avatar) {
      this.group.remove(this.avatar.group);
    }
    this.avatar = buildUserAvatarRig(
      next.clubJerseyHex,
      next.clubShortsHex,
      next.clubSockHex,
      next.bootHex,
      next.userName,
      next.league
    );
    this.avatar.group.visible = true;
    this.avatar.group.position.set(0, 0.12, 0);
    this.avatar.group.rotation.y = 0; // faces +Z toward hero camera
    this.group.add(this.avatar.group);

    this.ringMat.color.setHex(next.accentHex);
    this.ringOuterMat.color.setHex(next.clubJerseyHex);
    this.spotMat.color.setHex(next.accentHex);

    this.trophyCup.visible = next.kind === 'title';
    this.intlCup.visible = next.kind === 'intl_title';
    this.bootPedestal.visible = next.kind === 'golden_boot';
    this.playmakerPedestal.visible = next.kind === 'assist_king';
    this.ballonDorPedestal.visible = next.kind === 'ballon_dor';
    this.nxgnPedestal.visible = next.kind === 'nxgn';

    this.resetConfetti(next.accentHex, next.clubJerseyHex);
    this.group.visible = true;
  }

  isActive(): boolean {
    return this.current !== null;
  }

  getHudState(): CutsceneHudState | null {
    if (!this.current) return null;
    return {
      active: true,
      kind: this.current.kind,
      kicker: this.current.kicker,
      title: this.current.title,
      subtitle: this.current.subtitle,
      badge: this.current.badge,
      clubColorCss: this.current.clubColorCss,
      accentCss: this.current.accentCss,
      progress: Math.max(0, Math.min(1, this.timer / Math.max(1, this.current.durationSec))),
      queueIndex: this.queueIndex,
      queueTotal: this.queueTotal,
    };
  }

  skipCurrent(): boolean {
    if (!this.current) return false;
    // Prevent accidental Space/Enter held at match end from skipping Golden Boot / Title cutscenes!
    if (this.timer < 0.85) return true;
    this.startNext();
    return this.current !== null;
  }

  stopAll(): void {
    this.queue = [];
    this.current = null;
    this.group.visible = false;
  }

  /** Advances animation, tumbling confetti, hero avatar poses & broadcast camera! Returns true if just ended entire queue. */
  update(dt: number, camera: THREE.PerspectiveCamera): boolean {
    if (!this.current) return false;
    this.timer += dt;
    const t = this.timer;
    const p = Math.min(1, t / Math.max(1, this.current.durationSec));
    const kind = this.current.kind;

    // Pulse stage rings
    const pulse = 1 + Math.sin(t * 3.8) * 0.04;
    this.stageRingOuter.scale.set(pulse, pulse, 1);

    // Update tumbling confetti
    for (let i = 0; i < CONFETTI_COUNT; i++) {
      this.cPos[i * 3] += (this.cVel[i * 3] + Math.sin(t * 2.2 + i) * 0.45) * dt;
      this.cPos[i * 3 + 1] += this.cVel[i * 3 + 1] * dt;
      this.cPos[i * 3 + 2] += (this.cVel[i * 3 + 2] + Math.cos(t * 1.9 + i) * 0.45) * dt;
      if (this.cPos[i * 3 + 1] < 0.05) {
        this.cPos[i * 3 + 1] = 10.5 + Math.random() * 2.5;
      }
      this.cRot[i * 3] += this.cRot[i * 3 + 2] * dt;
      this.cRot[i * 3 + 1] += 2.4 * dt;

      this.dummy.position.set(this.cPos[i * 3], this.cPos[i * 3 + 1], this.cPos[i * 3 + 2]);
      this.dummy.rotation.set(this.cRot[i * 3], this.cRot[i * 3 + 1], 0);
      this.dummy.updateMatrix();
      this.confetti.setMatrixAt(i, this.dummy.matrix);
    }
    this.confetti.instanceMatrix.needsUpdate = true;

    // Animate props
    if (this.bootPedestal.visible) {
      const sp = this.bootPedestal.userData.spinProp as THREE.Object3D;
      sp.rotation.y = t * 1.35;
      sp.position.y = 1.12 + Math.sin(t * 2.8) * 0.06;
    }
    if (this.playmakerPedestal.visible) {
      const sp = this.playmakerPedestal.userData.spinProp as THREE.Object3D;
      sp.rotation.y = t * 1.15;
      sp.rotation.x = Math.sin(t * 1.5) * 0.2;
      sp.position.y = 1.38 + Math.sin(t * 2.8) * 0.06;
    }
    if (this.ballonDorPedestal.visible) {
      const sp = this.ballonDorPedestal.userData.spinProp as THREE.Object3D;
      sp.rotation.y = t * 1.25;
      sp.position.y = 1.38 + Math.sin(t * 2.5) * 0.055;
    }
    if (this.nxgnPedestal.visible) {
      const sp = this.nxgnPedestal.userData.spinProp as THREE.Object3D;
      sp.rotation.y = t * 1.65;
      sp.rotation.z = Math.sin(t * 1.8) * 0.14;
      sp.position.y = 1.4 + Math.sin(t * 3.1) * 0.065;
    }

    // Hero striker poses
    if (this.avatar) {
      const av = this.avatar;
      av.body.position.set(0, 0, 0);
      av.body.rotation.set(0, 0, 0);
      av.leftLeg.rotation.set(0, 0, 0);
      av.rightLeg.rotation.set(0, 0, 0);
      av.leftShin.rotation.set(0, 0, 0);
      av.rightShin.rotation.set(0, 0, 0);
      av.leftArm.rotation.set(0, 0, 0);
      av.rightArm.rotation.set(0, 0, 0);
      av.leftFore.rotation.set(0, 0, 0);
      av.rightFore.rotation.set(0, 0, 0);

      const smooth = (x: number) => {
        const c = Math.max(0, Math.min(1, x));
        return c * c * (3 - 2 * c);
      };
      if (kind === 'title' || kind === 'intl_title') {
        const lift = smooth(t / 0.85);
        const bounce = Math.abs(Math.sin(t * 4.8)) * 0.055 * lift;
        av.body.position.y = bounce;
        // Proud chest-up lean back (negative X on upright torso!)
        av.body.rotation.x = -0.07 * lift;
        av.leftArm.rotation.set(-2.55 * lift, 0, -0.18 * lift);
        av.rightArm.rotation.set(-2.55 * lift, 0, 0.18 * lift);
        av.leftFore.rotation.set(-0.18 * lift, 0, 0);
        av.rightFore.rotation.set(-0.18 * lift, 0, 0);
        av.leftLeg.rotation.set(-0.04, 0, -0.10);
        av.rightLeg.rotation.set(-0.04, 0, 0.10);
        av.leftShin.rotation.x = 0.08;
        av.rightShin.rotation.x = 0.08;

        const cupObj = kind === 'intl_title' ? this.intlCup : this.trophyCup;
        cupObj.position.set(0, 1.88 * av.body.scale.y + bounce + lift * 0.14, 0.18);
        cupObj.rotation.y = Math.sin(t * 1.3) * 0.24;
      } else if (kind === 'ballon_dor') {
        const ease = smooth(t / 0.75);
        const sway = Math.sin(t * 1.9) * 0.06;
        av.body.rotation.y = -0.24 + sway;
        av.body.rotation.x = -0.05 * ease;
        av.rightArm.rotation.set(-1.35 * ease, 0, 0.48 * ease);
        av.rightFore.rotation.set(-0.35 * ease, 0, 0);
        av.leftArm.rotation.set(-0.55 * ease, 0, -0.45 * ease);
        av.leftFore.rotation.set(-0.62 * ease, 0, 0);
        av.leftLeg.rotation.z = -0.08;
        av.rightLeg.rotation.z = 0.08;
      } else if (kind === 'nxgn') {
        const ease = smooth(t / 0.7);
        const pump = Math.sin(t * 4.2) * 0.09;
        av.body.rotation.y = -0.2 + Math.sin(t * 1.4) * 0.08;
        av.body.position.y = Math.abs(Math.sin(t * 3.8)) * 0.03 * ease;
        av.leftArm.rotation.set(-2.15 * ease + pump, 0, -0.32 * ease);
        av.rightArm.rotation.set(-0.78 * ease, 0, 0.52 * ease);
        av.leftFore.rotation.set(-0.3 * ease, 0, 0);
        av.rightFore.rotation.set(-0.48 * ease, 0, 0);
        av.leftLeg.rotation.z = -0.09;
        av.rightLeg.rotation.z = 0.09;
      } else if (kind === 'transfer') {
        const open = smooth(t / 0.9);
        const breath = Math.sin(t * 2.2) * 0.012;
        av.body.rotation.y = Math.sin(t * 0.8) * 0.28;
        av.body.position.y = breath;
        av.body.rotation.x = -0.03 * open;
        av.leftArm.rotation.set(-0.28 * open, 0, -0.78 * open);
        av.rightArm.rotation.set(-0.34 * open, 0, 0.78 * open);
        av.leftFore.rotation.set(-0.55 * open, 0, 0);
        av.rightFore.rotation.set(-0.55 * open, 0, 0);
        av.leftLeg.rotation.z = -0.08;
        av.rightLeg.rotation.z = 0.08;
      } else if (kind === 'golden_boot') {
        const ease = smooth(t / 0.7);
        const pump = Math.sin(t * 3.8) * 0.08;
        av.body.rotation.y = -0.22;
        av.body.rotation.x = -0.03 * ease;
        av.rightArm.rotation.set(-1.15 * ease, 0, 0.42 * ease);
        av.rightFore.rotation.set(-0.45 * ease, 0, 0);
        av.leftArm.rotation.set(-1.45 * ease + pump, 0, -0.34 * ease);
        av.leftFore.rotation.set(-0.72 * ease, 0, 0);
        av.leftLeg.rotation.z = -0.08;
        av.rightLeg.rotation.z = 0.08;
      } else if (kind === 'retire') {
        // Smooth emotional farewell: warm wave -> genuine respectful FORWARD bow (+X!) -> arms raised!
        const w1 = smooth(p / 0.08) * (1 - smooth((p - 0.36) / 0.10));
        const w2 = smooth((p - 0.40) / 0.12) * (1 - smooth((p - 0.66) / 0.12));
        const w3 = smooth((p - 0.70) / 0.14);
        const wave = Math.sin(t * 5.2) * 0.22;
        av.body.rotation.y = Math.sin(t * 0.8) * 0.24 * w1;
        // Positive X bends upright torso FORWARD (genuine respectful bow, not limbo backbend!)
        av.body.rotation.x = 0.44 * w2 - 0.06 * w3;
        av.leftArm.rotation.set(-0.22 * w1 + 0.16 * w2 - 2.05 * w3, 0, -0.26 * w1 - 0.14 * w2 - 0.48 * w3);
        av.rightArm.rotation.set(-2.15 * w1 + 0.16 * w2 - 2.05 * w3, 0, (0.42 + wave) * w1 + 0.14 * w2 + 0.48 * w3);
        av.leftFore.rotation.set(-0.32 * w1 - 0.18 * w2 - 0.22 * w3, 0, 0);
        av.rightFore.rotation.set(-0.38 * w1 - 0.18 * w2 - 0.22 * w3, 0, 0);
        av.leftLeg.rotation.z = -0.06;
        av.rightLeg.rotation.z = 0.06;
      } else {
        // assist_king maestro pose
        const open = smooth(t / 0.8);
        av.body.rotation.y = -0.18 + Math.sin(t * 1.1) * 0.14;
        av.leftArm.rotation.set(-0.48 * open, 0, -0.78 * open);
        av.rightArm.rotation.set(-0.98 * open, 0, 0.56 * open);
        av.leftFore.rotation.set(-0.48 * open, 0, 0);
        av.rightFore.rotation.set(-0.48 * open, 0, 0);
        av.leftLeg.rotation.z = -0.07;
        av.rightLeg.rotation.z = 0.07;
      }
    }

    // Heroic Broadcast Camera Choreography
    if (kind === 'transfer') {
      // Sweeps low-angle side -> front reveal -> majestic pull-back displaying the entire NEW stadium!
      const angle = -1.15 + p * 1.9;
      const dist = p < 0.55 ? 6.2 - p * 1.6 : 5.3 + (p - 0.55) * 14.0;
      const height = p < 0.55 ? 1.55 + p * 0.9 : 2.05 + (p - 0.55) * 6.5;
      camera.position.set(Math.sin(angle) * dist, height, Math.cos(angle) * dist);
      camera.lookAt(0, p < 0.55 ? 1.3 : 1.9, 0);
    } else if (kind === 'title' || kind === 'intl_title') {
      // Dramatic 360° orbit looking slightly upward at the trophy lifted high!
      const angle = -0.5 + p * Math.PI * 1.85;
      const dist = 5.4 + Math.sin(p * Math.PI) * 1.4;
      const height = 1.65 + Math.sin(p * Math.PI) * 1.55;
      camera.position.set(Math.sin(angle) * dist, height, Math.cos(angle) * dist);
      camera.lookAt(0, 1.55, 0);
    } else if (kind === 'ballon_dor') {
      // Prestigious golden gala sweep orbiting player & Ballon d'Or sphere pedestal
      const angle = -0.75 + p * 1.45;
      const dist = 5.4 - Math.sin(p * Math.PI) * 1.1;
      const height = 1.6 + Math.sin(p * Math.PI) * 0.55;
      camera.position.set(0.45 + Math.sin(angle) * dist, height, Math.cos(angle) * dist);
      camera.lookAt(0.45, 1.32, 0.1);
    } else if (kind === 'nxgn') {
      // Dynamic energetic low-angle push-in framing wonderkid & emerald star crystal
      const angle = 0.65 - p * 1.25;
      const dist = 5.7 - p * 1.35;
      const height = 1.45 + p * 0.55;
      camera.position.set(0.42 + Math.sin(angle) * dist, height, Math.cos(angle) * dist);
      camera.lookAt(0.42, 1.3, 0.1);
    } else if (kind === 'retire') {
      // Sweeping nostalgic farewell crane pulling slowly back across the full stadium!
      const angle = -0.65 + p * 1.15;
      const dist = 5.4 + p * 12.5;
      const height = 1.65 + p * 5.8;
      camera.position.set(Math.sin(angle) * dist, height, Math.cos(angle) * dist);
      camera.lookAt(0, 1.35 + p * 0.6, 0);
    } else {
      // Golden Boot & Assist King smooth push-in framing player + trophy pedestal!
      const angle = -0.45 + p * 0.9;
      const dist = 5.8 - p * 1.5;
      const height = 1.7 + Math.sin(p * Math.PI) * 0.45;
      camera.position.set(0.42 + Math.sin(angle) * dist, height, Math.cos(angle) * dist);
      camera.lookAt(0.42, 1.25, 0.1);
    }

    if (Math.abs(camera.fov - 46) > 0.3) {
      camera.fov += (46 - camera.fov) * 0.12;
      camera.updateProjectionMatrix();
    }

    if (this.timer >= this.current.durationSec) {
      this.startNext();
      if (!this.current) {
        return true;
      }
    }
    return false;
  }
}
