import * as THREE from 'three';
import { BALL, GOAL, MATCH_PITCH } from '../core/constants';
import type { FormationSlot, TeamSide } from '../data/formations';
import type { SoccerBall } from './ball';

// Shared geometry pool so 21 AI players stay lightweight and silky 60 FPS!
const SHARED_GEO = {
  torso: new THREE.BoxGeometry(0.48, 0.62, 0.26),
  pelvis: new THREE.BoxGeometry(0.46, 0.26, 0.25),
  head: new THREE.SphereGeometry(0.165, 10, 8),
  hair: new THREE.SphereGeometry(0.172, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
  thigh: new THREE.CylinderGeometry(0.088, 0.075, 0.36, 7),
  calf: new THREE.CylinderGeometry(0.068, 0.056, 0.38, 7),
  boot: new THREE.BoxGeometry(0.12, 0.09, 0.24),
  upperArm: new THREE.CylinderGeometry(0.064, 0.056, 0.34, 7),
  foreArm: new THREE.CylinderGeometry(0.052, 0.044, 0.28, 7),
  hand: new THREE.SphereGeometry(0.06, 8, 8),
  glove: new THREE.SphereGeometry(0.088, 8, 8),
  shadow: new THREE.CircleGeometry(0.46, 12),
  stunRing: new THREE.TorusGeometry(0.28, 0.035, 6, 16),
  ownerRing: new THREE.RingGeometry(0.56, 0.68, 20),
};

const MAT_SKIN = new THREE.MeshStandardMaterial({ color: 0xe2b494, roughness: 0.72 });
const MAT_HAIR = new THREE.MeshStandardMaterial({ color: 0x1c1e24, roughness: 0.85 });
const MAT_BOOT = new THREE.MeshStandardMaterial({ color: 0x171b20, roughness: 0.4 });
const MAT_SHADOW = new THREE.MeshBasicMaterial({
  color: 0x0b1f0d,
  transparent: true,
  opacity: 0.3,
  depthWrite: false,
});
const MAT_STUN = new THREE.MeshBasicMaterial({ color: 0xffe042 });

export interface TeamKitMats {
  jersey: THREE.MeshStandardMaterial;
  shorts: THREE.MeshStandardMaterial;
  sock: THREE.MeshStandardMaterial;
  glove?: THREE.MeshStandardMaterial;
}

export function createTeamKitMats(colors: { jersey: number; shorts: number; sock: number }): TeamKitMats {
  return {
    jersey: new THREE.MeshStandardMaterial({ color: colors.jersey, roughness: 0.52 }),
    shorts: new THREE.MeshStandardMaterial({ color: colors.shorts, roughness: 0.72 }),
    sock: new THREE.MeshStandardMaterial({ color: colors.sock, roughness: 0.72 }),
  };
}

function makeNameSprite(name: string, ovr: number | undefined, team: TeamSide): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 56;
  const ctx = canvas.getContext('2d')!;
  const label = name.length > 14 ? name.split(' ').slice(-1)[0] : name;
  const text = ovr ? `${label} ${ovr}` : label;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = 'bold 24px "Noto Sans KR", sans-serif';
  const tw = Math.min(234, Math.max(96, ctx.measureText(text).width + 30));
  const x = (canvas.width - tw) / 2;
  const y = 8;
  const h = 38;
  const r = 19;

  ctx.fillStyle = team === 'home' ? 'rgba(14, 34, 62, 0.78)' : 'rgba(56, 16, 20, 0.78)';
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + tw - r, y);
  ctx.quadraticCurveTo(x + tw, y, x + tw, y + r);
  ctx.lineTo(x + tw, y + h - r);
  ctx.quadraticCurveTo(x + tw, y + h, x + tw - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = team === 'home' ? 'rgba(115, 190, 255, 0.65)' : 'rgba(255, 120, 128, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, y + h / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.75, 0.38, 1);
  sprite.position.y = 2.18;
  return sprite;
}

const TEAM_MATS: Record<string, TeamKitMats> = {
  home: {
    jersey: new THREE.MeshStandardMaterial({ color: 0x1e6de6, roughness: 0.5 }),
    shorts: new THREE.MeshStandardMaterial({ color: 0xf4f7f2, roughness: 0.7 }),
    sock: new THREE.MeshStandardMaterial({ color: 0x1e6de6, roughness: 0.7 }),
  },
  away: {
    jersey: new THREE.MeshStandardMaterial({ color: 0xd63031, roughness: 0.5 }),
    shorts: new THREE.MeshStandardMaterial({ color: 0x1e272e, roughness: 0.7 }),
    sock: new THREE.MeshStandardMaterial({ color: 0xd63031, roughness: 0.7 }),
  },
  home_gk: {
    jersey: new THREE.MeshStandardMaterial({ color: 0xc4ff2c, roughness: 0.5 }),
    shorts: new THREE.MeshStandardMaterial({ color: 0x162229, roughness: 0.7 }),
    sock: new THREE.MeshStandardMaterial({ color: 0xc4ff2c, roughness: 0.7 }),
    glove: new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.45 }),
  },
  away_gk: {
    jersey: new THREE.MeshStandardMaterial({ color: 0xff9f1a, roughness: 0.5 }),
    shorts: new THREE.MeshStandardMaterial({ color: 0x162229, roughness: 0.7 }),
    sock: new THREE.MeshStandardMaterial({ color: 0xff9f1a, roughness: 0.7 }),
    glove: new THREE.MeshStandardMaterial({ color: 0xf4f7f2, roughness: 0.45 }),
  },
};

export interface MatchActionEvent {
  kind: 'pass' | 'shot' | 'save' | 'tackle' | 'beat' | 'clear';
  team: TeamSide;
  speed: number;
  toUser?: boolean;
  isThrough?: boolean;
}

export interface MatchAIContext {
  possession: TeamSide | null;
  ballCarrier: MatchAIPlayer | 'user' | null;
  userPos: THREE.Vector3;
  userVel: THREE.Vector3;
  userHasBall: boolean;
  homePlayers: MatchAIPlayer[];
  awayPlayers: MatchAIPlayer[];
  allPlayers: MatchAIPlayer[];
  role: 'press' | 'cover' | 'shape';
  markTarget: { x: number; z: number } | null;
  userCalledPass: boolean;
  lastPasser?: MatchAIPlayer | null;
  elapsedTotal: number;
}

/** Perpendicular distance from point (px, pz) to line segment (ax, az)-(bx, bz) */
function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 0.0001) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

/**
 * Smart articulated 3D match player for 11v11 full-pitch football:
 * - Dynamic Attacking vs Defending phase positioning + offside-aware forward runs
 * - Boids personal-space separation (eliminates swarming clumps!)
 * - Real close-control dribbling that steers away from oncoming tacklers
 * - Evaluated passing brain (checks open lanes, forward gain, receiver openness, & lead through-balls!)
 * - Smart shooting brain (checks clear lane, picks opposite corner away from opponent GK, curls diagonally!)
 * - Pro bisector + trajectory-predicting Goalkeeper with smart wide distribution
 */
export class MatchAIPlayer {
  readonly slot: FormationSlot;
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly stunRing: THREE.Mesh;
  private readonly ownerRing: THREE.Mesh;
  private readonly nameSprite: THREE.Sprite | null = null;

  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  private strideTime = 0;
  private stunnedTimer = 0;
  private actionCooldown = 0;
  private tackleCooldown = 0;
  private holdTime = 0; // tracks how long this AI has been carrying the ball
  private diveTimer = 0;
  private diveDir = 0;
  private diveTargetX = 0;
  private diveTargetY = 0;
  private gkReactionTimer = 0;
  private decisionTimer = 0;

  constructor(slot: FormationSlot, customKit?: TeamKitMats) {
    this.slot = slot;
    const isGk = slot.role === 'GK';
    const kitKey = isGk ? `${slot.team}_gk` : slot.team;
    const kit = !isGk && customKit ? customKit : TEAM_MATS[kitKey];

    this.group.add(this.body);

    const shadow = new THREE.Mesh(SHARED_GEO.shadow, MAT_SHADOW);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.018;
    this.group.add(shadow);

    // Subtle ground highlight ring when this AI is currently holding the ball
    this.ownerRing = new THREE.Mesh(
      SHARED_GEO.ownerRing,
      new THREE.MeshBasicMaterial({
        color: slot.team === 'home' ? 0x3d9dff : 0xff4757,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.ownerRing.rotation.x = -Math.PI / 2;
    this.ownerRing.position.y = 0.026;
    this.ownerRing.visible = false;
    this.group.add(this.ownerRing);

    const torso = new THREE.Mesh(SHARED_GEO.torso, kit.jersey);
    torso.position.y = 1.18;
    this.body.add(torso);

    const pelvis = new THREE.Mesh(SHARED_GEO.pelvis, kit.shorts);
    pelvis.position.y = 0.82;
    this.body.add(pelvis);

    const head = new THREE.Mesh(SHARED_GEO.head, MAT_SKIN);
    head.position.y = 1.68;
    this.body.add(head);

    const hair = new THREE.Mesh(SHARED_GEO.hair, MAT_HAIR);
    hair.position.set(0, 1.71, -0.01);
    this.body.add(hair);

    const setupLeg = (leg: THREE.Group, x: number) => {
      leg.position.set(x, 0.78, 0);
      const thigh = new THREE.Mesh(SHARED_GEO.thigh, kit.shorts);
      thigh.position.y = -0.18;
      const calf = new THREE.Mesh(SHARED_GEO.calf, kit.sock);
      calf.position.y = -0.52;
      const boot = new THREE.Mesh(SHARED_GEO.boot, MAT_BOOT);
      boot.position.set(0, -0.73, 0.06);
      leg.add(thigh, calf, boot);
      this.body.add(leg);
    };
    setupLeg(this.leftLeg, -0.13);
    setupLeg(this.rightLeg, 0.13);

    const setupArm = (arm: THREE.Group, x: number) => {
      arm.position.set(x, 1.44, 0);
      const upper = new THREE.Mesh(SHARED_GEO.upperArm, kit.jersey);
      upper.position.y = -0.16;
      const fore = new THREE.Mesh(SHARED_GEO.foreArm, MAT_SKIN);
      fore.position.y = -0.44;
      const hand = new THREE.Mesh(isGk ? SHARED_GEO.glove : SHARED_GEO.hand, kit.glove ?? MAT_SKIN);
      hand.position.y = -0.6;
      arm.add(upper, fore, hand);
      this.body.add(arm);
    };
    setupArm(this.leftArm, -0.3);
    setupArm(this.rightArm, 0.3);

    this.stunRing = new THREE.Mesh(SHARED_GEO.stunRing, MAT_STUN);
    this.stunRing.rotation.x = Math.PI / 2;
    this.stunRing.position.y = 2.02;
    this.stunRing.visible = false;
    this.group.add(this.stunRing);

    if (slot.playerName) {
      this.nameSprite = makeNameSprite(slot.playerName, slot.ovr, slot.team);
      this.nameSprite.visible = false;
      this.group.add(this.nameSprite);
    }

    this.reset();
  }

  get isStunned(): boolean {
    return this.stunnedTimer > 0;
  }

  get hasActionCooldown(): boolean {
    return this.actionCooldown > 0;
  }

  get hasTackleCooldown(): boolean {
    return this.tackleCooldown > 0;
  }

  get canTackle(): boolean {
    return this.stunnedTimer <= 0 && this.tackleCooldown <= 0 && this.actionCooldown <= 0;
  }

  setActionCooldown(duration: number): void {
    this.actionCooldown = Math.max(this.actionCooldown, duration);
  }

  setTackleCooldown(duration: number): void {
    this.tackleCooldown = Math.max(this.tackleCooldown, duration);
  }

  onDispossessed(awayFromX: number, awayFromZ: number, lockDuration = 1.15): void {
    this.actionCooldown = Math.max(this.actionCooldown, lockDuration);
    this.tackleCooldown = Math.max(this.tackleCooldown, lockDuration + 0.35);
    this.holdTime = 0;
    const dx = this.pos.x - awayFromX;
    const dz = this.pos.z - awayFromZ;
    const d = Math.hypot(dx, dz) || 1;
    const nx = dx / d;
    const nz = dz / d;
    // Step back crisply so the dispossessed player cannot immediately overlap or re-steal
    this.pos.x += nx * 0.45;
    this.pos.z += nz * 0.45;
    this.vel.x = nx * 4.2;
    this.vel.z = nz * 4.2;
  }

  onWonTackle(decisionPause = 0.22): void {
    this.holdTime = 0;
    this.tackleCooldown = Math.max(this.tackleCooldown, 0.55);
    this.decisionTimer = Math.max(this.decisionTimer, decisionPause);
  }

  reset(): void {
    this.pos.set(this.slot.x, 0, this.slot.z);
    this.vel.set(0, 0, 0);
    this.stunnedTimer = 0;
    this.actionCooldown = 0;
    this.tackleCooldown = 0;
    this.holdTime = 0;
    this.diveTimer = 0;
    this.diveDir = 0;
    this.gkReactionTimer = 0;
    this.decisionTimer = Math.random() * 0.15;
    this.stunRing.visible = false;
    this.ownerRing.visible = false;
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.slot.team === 'home' ? Math.PI : 0;
  }

  stun(duration = 1.1): void {
    this.stunnedTimer = Math.max(this.stunnedTimer, duration);
    this.actionCooldown = Math.max(this.actionCooldown, duration + 0.25);
    this.tackleCooldown = Math.max(this.tackleCooldown, duration + 0.35);
    this.holdTime = 0;
  }

  update(dt: number, elapsed: number, ball: SoccerBall, ctx: MatchAIContext): MatchActionEvent | null {
    if (this.actionCooldown > 0) this.actionCooldown = Math.max(0, this.actionCooldown - dt);
    if (this.tackleCooldown > 0) this.tackleCooldown = Math.max(0, this.tackleCooldown - dt);
    if (this.decisionTimer > 0) this.decisionTimer = Math.max(0, this.decisionTimer - dt);

    const isCarrier = ctx.ballCarrier === this;
    this.ownerRing.visible = isCarrier && this.stunnedTimer <= 0;
    if (this.nameSprite) {
      const distToUser = Math.hypot(this.pos.x - ctx.userPos.x, this.pos.z - ctx.userPos.z);
      this.nameSprite.visible = distToUser > 2.8 && (isCarrier || distToUser < 18);
    }

    if (this.stunnedTimer > 0) {
      this.stunnedTimer = Math.max(0, this.stunnedTimer - dt);
      this.stunRing.visible = true;
      this.stunRing.rotation.z = elapsed * 6;
      this.body.rotation.z = Math.sin(elapsed * 16) * 0.14;
      this.group.position.copy(this.pos);
      this.holdTime = 0;
      return null;
    }
    this.stunRing.visible = false;
    this.body.rotation.z *= Math.max(0, 1 - dt * 9);

    if (this.slot.role === 'GK') {
      return this.updateGoalkeeper(dt, ball, ctx);
    }

    const attackDir = this.slot.team === 'home' ? -1 : 1; // Home attacks -Z, Away attacks +Z
    const oppGoalZ = attackDir * MATCH_PITCH.HALF_LENGTH;
    const myTeam = this.slot.team === 'home' ? ctx.homePlayers : ctx.awayPlayers;
    const oppTeam = this.slot.team === 'home' ? ctx.awayPlayers : ctx.homePlayers;
    const distToBall = Math.hypot(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);

    // 1. ONLY the exclusive ballCarrier runs dribbling/passing/shooting!
    // This completely eliminates two overlapping AIs fighting over ball.vel on the same frame.
    const teamHasBall = ctx.possession === this.slot.team;
    const oppHasBall = ctx.possession !== null && ctx.possession !== this.slot.team;
    const touchRadius = this.slot.team === 'home' && ctx.userCalledPass ? 2.05 : 1.7;
    const canTouch =
      isCarrier &&
      this.actionCooldown <= 0 &&
      ball.kickCooldown <= 0 &&
      distToBall < touchRadius &&
      ball.pos.y < 1.25;

    let event: MatchActionEvent | null = null;
    if (canTouch) {
      this.holdTime += dt;
      event = this.playBallBrain(dt, ball, ctx, myTeam, oppTeam, attackDir, oppGoalZ);
      if (event && event.kind !== 'tackle') {
        this.holdTime = 0;
      }
    } else if (!isCarrier) {
      this.holdTime = 0;
    }

    // 2. Compute smart off-the-ball movement target (Attack vs Defend vs Press vs Cover!)
    const { targetX, targetZ, moveSpeed } = this.computeTarget(
      ball,
      ctx,
      myTeam,
      oppTeam,
      attackDir,
      teamHasBall,
      oppHasBall,
      isCarrier
    );

    // Boids-style personal space separation (never repel away from the ball/carrier you are actively pressing or carrying!)
    let sepX = 0;
    let sepZ = 0;
    const pressingAICarrier = ctx.role === 'press' && oppHasBall && !ctx.userHasBall && this.canTackle;
    const goingForBall = (isCarrier && distToBall > 0.85) || (pressingAICarrier && distToBall < 3.6);
    if (!goingForBall) {
      const minSpace = ctx.role === 'press' ? 1.35 : 3.2;
      for (const other of ctx.allPlayers) {
        if (other === this || other.slot.role === 'GK') continue;
        // Never let boids push a pressing defender away from the opposing ball carrier!
        if (pressingAICarrier && other === ctx.ballCarrier) continue;
        const sx = this.pos.x - other.pos.x;
        const sz = this.pos.z - other.pos.z;
        const sd = Math.hypot(sx, sz);
        if (sd > 0.01 && sd < minSpace) {
          const push = (1 - sd / minSpace) * (other.slot.team === this.slot.team ? 4.0 : 2.2);
          sepX += (sx / sd) * push;
          sepZ += (sz / sd) * push;
        }
      }
      // Respect human user's personal space when teammate
      if (this.slot.team === 'home' && !isCarrier) {
        const ux = this.pos.x - ctx.userPos.x;
        const uz = this.pos.z - ctx.userPos.z;
        const ud = Math.hypot(ux, uz);
        if (ud > 0.01 && ud < 3.4) {
          const push = (1 - ud / 3.4) * 3.2;
          sepX += (ux / ud) * push;
          sepZ += (uz / ud) * push;
        }
      }
    }

    const dx = targetX - this.pos.x;
    const dz = targetZ - this.pos.z;
    const d = Math.hypot(dx, dz);
    let wishVx = sepX;
    let wishVz = sepZ;
    if (d > 0.12) {
      // Pressers attacking an AI carrier stay at full sprint all the way into tackle contact!
      const desired = pressingAICarrier ? moveSpeed : Math.min(moveSpeed, d * 2.5);
      wishVx += (dx / d) * desired;
      wishVz += (dz / d) * desired;
    }

    const wishMag = Math.hypot(wishVx, wishVz);
    if (wishMag > moveSpeed) {
      wishVx = (wishVx / wishMag) * moveSpeed;
      wishVz = (wishVz / wishMag) * moveSpeed;
    }

    const accel = ctx.role === 'press' || isCarrier ? 11.0 : 7.5;
    this.vel.x += (wishVx - this.vel.x) * Math.min(1, dt * accel);
    this.vel.z += (wishVz - this.vel.z) * Math.min(1, dt * accel);

    this.pos.x = Math.max(-MATCH_PITCH.HALF_WIDTH + 1.2, Math.min(MATCH_PITCH.HALF_WIDTH - 1.2, this.pos.x + this.vel.x * dt));
    this.pos.z = Math.max(-MATCH_PITCH.HALF_LENGTH + 1.4, Math.min(MATCH_PITCH.HALF_LENGTH - 1.4, this.pos.z + this.vel.z * dt));

    // Animate running limbs & facing
    const spd = Math.hypot(this.vel.x, this.vel.z);
    if (spd > 0.3) {
      this.strideTime += dt * (4.4 + spd * 1.12);
      this.group.rotation.y = Math.atan2(this.vel.x, this.vel.z);
    } else {
      this.group.rotation.y = Math.atan2(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);
    }
    const swing = Math.sin(this.strideTime) * Math.min(0.58, spd * 0.085);
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftArm.rotation.x = -swing * 0.65;
    this.rightArm.rotation.x = swing * 0.65;
    this.group.position.copy(this.pos);

    return event;
  }

  /** Computes smart football target based on Possession, Role, Triangle Support & Marking! */
  private computeTarget(
    ball: SoccerBall,
    ctx: MatchAIContext,
    _myTeam: MatchAIPlayer[],
    oppTeam: MatchAIPlayer[],
    attackDir: number,
    teamHasBall: boolean,
    oppHasBall: boolean,
    isCarrier: boolean
  ): { targetX: number; targetZ: number; moveSpeed: number } {
    // Carrying the ball: if ball is slightly out of foot reach (>0.95m), step directly onto it first!
    if (isCarrier) {
      const distBallNow = Math.hypot(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);
      if (distBallNow > 0.95) {
        return {
          targetX: ball.pos.x,
          targetZ: ball.pos.z,
          moveSpeed: this.slot.speed * 1.05,
        };
      }

      const oppGoalZ = attackDir * MATCH_PITCH.HALF_LENGTH;
      let aimX = 0;
      let aimZ = oppGoalZ;

      let closestOpp: { x: number; z: number; d: number } | null = null;
      for (const o of oppTeam) {
        if (o.slot.role === 'GK' || o.isStunned) continue;
        const d = Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z);
        if (!closestOpp || d < closestOpp.d) closestOpp = { x: o.pos.x, z: o.pos.z, d };
      }
      if (this.slot.team === 'away') {
        const ud = Math.hypot(ctx.userPos.x - this.pos.x, ctx.userPos.z - this.pos.z);
        if (!closestOpp || ud < closestOpp.d) closestOpp = { x: ctx.userPos.x, z: ctx.userPos.z, d: ud };
      }

      if (closestOpp && closestOpp.d < 6.5) {
        // Angle away sideways from nearest defender to protect the ball!
        const awayX = this.pos.x >= closestOpp.x ? 1 : -1;
        aimX = Math.max(-22, Math.min(22, this.pos.x + awayX * 9));
        aimZ = this.pos.z + attackDir * 11;
      }
      const openSpace = !closestOpp || closestOpp.d > 7.5;
      const carryMult = openSpace ? 1.18 : 1.12;
      return { targetX: aimX, targetZ: aimZ, moveSpeed: this.slot.speed * carryMult };
    }

    // Pressing: fair jockey against human user, decisive ball-winning press against AI carriers!
    if (ctx.role === 'press') {
      const defendDir = -attackDir; // toward my own goal
      // If recovering from a missed/lost tackle, temporarily drop back to give breathing room!
      if (this.tackleCooldown > 0 || this.actionCooldown > 0) {
        return {
          targetX: ball.pos.x,
          targetZ: ball.pos.z + defendDir * 2.1,
          moveSpeed: this.slot.speed * 0.78,
        };
      }
      const pressingUser = this.slot.team === 'away' && ctx.userHasBall;
      const distBallNow = Math.hypot(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);
      if (pressingUser) {
        // Smarter, tighter jockey & faster closing pace against user for a fun challenge!
        const standOff = distBallNow < 2.0 ? 0.36 : 0.68;
        return {
          targetX: ball.pos.x + ball.vel.x * 0.14,
          targetZ: ball.pos.z + defendDir * standOff,
          moveSpeed: this.slot.speed * (distBallNow < 2.2 ? 0.94 : 1.05),
        };
      }
      // Against an AI carrier or loose ball: drive straight onto the predicted ball point to win the tackle!
      const interceptX = ball.pos.x + ball.vel.x * 0.14;
      const interceptZ = ball.pos.z + ball.vel.z * 0.14;
      return {
        targetX: interceptX,
        targetZ: interceptZ,
        moveSpeed: this.slot.speed * (this.slot.team === 'home' ? 1.18 : 1.12),
      };
    }

    // Cover: shadow the second danger / assigned mark target between ball and own goal!
    if (ctx.role === 'cover' && ctx.markTarget) {
      const defendDir = -attackDir;
      // If our team is defending against an AI carrier who is moving near us, pinch in to help press!
      if (oppHasBall && !ctx.userHasBall) {
        const dBall = Math.hypot(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);
        if (dBall < 10.5) {
          return {
            targetX: ball.pos.x + ball.vel.x * 0.12,
            targetZ: ball.pos.z + defendDir * 1.0,
            moveSpeed: this.slot.speed * 1.1,
          };
        }
      }
      return {
        targetX: ctx.markTarget.x * 0.72 + ball.pos.x * 0.28,
        targetZ: ctx.markTarget.z + defendDir * 1.85,
        moveSpeed: this.slot.speed * 1.03,
      };
    }

    // Off-the-ball Tactical Shape (Attack Phase vs Defend Phase)
    let shiftZ = ball.pos.z * 0.45;
    let widthScale = 1.0;

    if (teamHasBall) {
      // ATTACKING: aggressive runs in behind, box-crashing MFs, and overlapping fullbacks!
      if (this.slot.role === 'FW') {
        const oppDefZ = oppTeam
          .filter((o) => o.slot.role === 'DF')
          .map((o) => o.pos.z)
          .sort((a, b) => (attackDir === -1 ? a - b : b - a));
        const offsideLine = oppDefZ[1] ?? oppDefZ[0] ?? attackDir * 30;
        const desiredZ = ball.pos.z + attackDir * 24;
        const targetRunZ =
          attackDir === -1
            ? Math.max(offsideLine + 0.8, Math.max(-48.5, desiredZ))
            : Math.min(offsideLine - 0.8, Math.min(48.5, desiredZ));
        shiftZ = targetRunZ - this.slot.z;
        widthScale = 1.06;
      } else if (this.slot.role === 'MF') {
        const mfRunZ = ball.pos.z + attackDir * 16;
        shiftZ = Math.max(-44, Math.min(44, mfRunZ)) - this.slot.z;
        widthScale = 0.94;
      } else if (Math.abs(this.slot.x) > 16) {
        // Fullbacks overlap aggressively down the touchlines!
        shiftZ = ball.pos.z * 0.62 + attackDir * 13;
        widthScale = 1.05;
      } else {
        // CBs hold solid halfway rest-defense line
        shiftZ = ball.pos.z * 0.42 + attackDir * 6.5;
        widthScale = 0.88;
      }
    } else if (oppHasBall) {
      // DEFENDING: drop compactly toward our goal and narrow toward the ball side!
      const defendShift = -attackDir * 9.5;
      if (this.slot.role === 'DF') {
        shiftZ = ball.pos.z * 0.48 + defendShift;
        widthScale = 0.7;
      } else if (this.slot.role === 'MF') {
        shiftZ = ball.pos.z * 0.58 + defendShift * 0.88;
        widthScale = 0.76;
      } else {
        shiftZ = ball.pos.z * 0.5 + defendShift * 0.45;
        widthScale = 0.8;
      }
    }

    const ballPullX = ball.pos.x * (oppHasBall ? 0.42 : 0.25);
    const tx = Math.max(-MATCH_PITCH.HALF_WIDTH + 3.5, Math.min(MATCH_PITCH.HALF_WIDTH - 3.5, this.slot.x * widthScale + ballPullX));
    const tz = Math.max(-MATCH_PITCH.HALF_LENGTH + 4, Math.min(MATCH_PITCH.HALF_LENGTH - 4, this.slot.z + shiftZ));
    const runMult = teamHasBall
      ? this.slot.role === 'FW'
        ? 1.16
        : this.slot.role === 'MF'
          ? 1.1
          : Math.abs(this.slot.x) > 16
            ? 1.06
            : 0.98
      : 0.96;
    return { targetX: tx, targetZ: tz, moveSpeed: this.slot.speed * runMult };
  }

  /** Intelligent ball decision tree: Call-for-pass -> Clear Shot -> Scored Pass -> Safe Dribble! */
  private playBallBrain(
    dt: number,
    ball: SoccerBall,
    ctx: MatchAIContext,
    myTeam: MatchAIPlayer[],
    oppTeam: MatchAIPlayer[],
    attackDir: number,
    oppGoalZ: number
  ): MatchActionEvent | null {
    // 1. User called for pass with `F` -> pass ONLY when distance, lane, or loft window is actually sensible!
    if (this.slot.team === 'home' && ctx.userCalledPass) {
      const leadX = ctx.userPos.x + ctx.userVel.x * 0.38;
      const leadZ = ctx.userPos.z + ctx.userVel.z * 0.38 - 0.7;
      const px = leadX - ball.pos.x;
      const pz = leadZ - ball.pos.z;
      const pd = Math.hypot(px, pz) || 1;
      const gain = (leadZ - this.pos.z) * attackDir;

      if (pd >= 4.0 && pd <= 30 && gain > -6) {
        let laneBlocked = false;
        let oppNearUser = 99;
        for (const o of oppTeam) {
          if (o.slot.role === 'GK' || o.isStunned) continue;
          if (distToSegment(o.pos.x, o.pos.z, ball.pos.x, ball.pos.z, leadX, leadZ) < 1.75) {
            laneBlocked = true;
          }
          const du = Math.hypot(o.pos.x - leadX, o.pos.z - leadZ);
          if (du < oppNearUser) oppNearUser = du;
        }
        const canGround = !laneBlocked && oppNearUser >= 1.3;
        const canLoft = laneBlocked && pd >= 14 && oppNearUser >= 2.0;
        if (canGround || canLoft) {
          const passScale = this.slot.passing ? 0.98 + (this.slot.passing / 100) * 0.22 : 1.1;
          const passSpeed = Math.min(30.5, Math.max(20.0, pd * 1.28)) * passScale;
          const liftY = canLoft ? Math.min(3.8, 2.8 + pd * 0.04) : 0.24;
          ball.kick(px / pd, pz / pd, passSpeed, liftY, ball.pos, false, ctx.elapsedTotal, 0);
          this.actionCooldown = 0.72;
          return { kind: 'pass', team: this.slot.team, speed: passSpeed, toUser: true };
        }
      }
    }

    // Measure closest opposing pressure
    let nearestOppDist = 99;
    let nearestOppX = 0;
    let nearestOppZ = 0;
    for (const o of oppTeam) {
      if (o.isStunned) continue;
      const d = Math.hypot(o.pos.x - ball.pos.x, o.pos.z - ball.pos.z);
      if (d < nearestOppDist) {
        nearestOppDist = d;
        nearestOppX = o.pos.x;
        nearestOppZ = o.pos.z;
      }
    }
    if (this.slot.team === 'away') {
      const ud = Math.hypot(ctx.userPos.x - ball.pos.x, ctx.userPos.z - ball.pos.z);
      if (ud < nearestOppDist) {
        nearestOppDist = ud;
        nearestOppX = ctx.userPos.x;
        nearestOppZ = ctx.userPos.z;
      }
    }

    // 2. Smart Shooting Evaluator (only when lane is open, angle is realistic, & aimed away from GK!)
    const distToGoal = Math.hypot(ball.pos.x, oppGoalZ - ball.pos.z);
    if (distToGoal < 24 && Math.abs(ball.pos.x) < 19.5 && this.decisionTimer <= 0) {
      const oppGk = oppTeam.find((o) => o.slot.role === 'GK');
      const gkX = oppGk ? oppGk.pos.x : 0;
      const targetCornerX = gkX >= 0 ? -2.55 + (Math.random() - 0.5) * 0.55 : 2.55 + (Math.random() - 0.5) * 0.55;

      let blocked = false;
      for (const o of oppTeam) {
        if (o.slot.role === 'GK' || o.isStunned) continue;
        if (distToSegment(o.pos.x, o.pos.z, ball.pos.x, ball.pos.z, targetCornerX, oppGoalZ) < 1.25) {
          const dOpp = Math.hypot(o.pos.x - ball.pos.x, o.pos.z - ball.pos.z);
          if (dOpp < distToGoal) {
            blocked = true;
            break;
          }
        }
      }

      if (!blocked && (distToGoal < 15.5 || nearestOppDist > 1.9 || this.holdTime > 0.35)) {
        const sx = targetCornerX - ball.pos.x;
        const sz = oppGoalZ - ball.pos.z;
        const sd = Math.hypot(sx, sz) || 1;
        const shootScale = this.slot.shooting ? 0.92 + (this.slot.shooting / 100) * 0.24 : 1.02;
        const shotSpeed = (24 + Math.random() * 6.0) * shootScale;
        const liftY = distToGoal > 16 ? 3.8 + Math.random() * 1.4 : 2.5 + Math.random() * 1.5;
        const curve = Math.abs(ball.pos.x) > 5 ? (ball.pos.x > 0 ? 3.8 : -3.8) : 0;
        ball.kick(sx / sd, sz / sd, shotSpeed, liftY, ball.pos, true, ctx.elapsedTotal, curve);
        this.actionCooldown = 0.78;
        this.decisionTimer = 0.35;
        return { kind: 'shot', team: this.slot.team, speed: shotSpeed };
      }
    }

    // 3. Crisp ground-first passing + REAL THROUGH-PASSES into open space ahead of runners!
    const underPressure = nearestOppDist < 3.6;
    const shouldLookPass = underPressure || this.holdTime > 0.85;
    if (shouldLookPass && this.decisionTimer <= 0) {
      let bestScore = -999;
      let bestX = 0;
      let bestZ = 0;
      let bestIsUser = false;
      let bestNeedsLoft = false;
      let bestIsThrough = false;

      const evaluateCandidate = (
        mateRef: MatchAIPlayer | null,
        cx: number,
        cz: number,
        vx: number,
        vz: number,
        isUser: boolean
      ) => {
        const dist = Math.hypot(cx - this.pos.x, cz - this.pos.z);
        if (dist < 5.0 || dist > 38) return;

        // Detect forward runner for a true THROUGH-PASS into space ahead of the back line!
        const forwardVel = vz * attackDir;
        const canBeThrough =
          (forwardVel > 1.8 || (mateRef?.slot.role === 'FW' && (cz - this.pos.z) * attackDir > 5.0)) &&
          Math.abs(cz + attackDir * 7.5) < MATCH_PITCH.HALF_LENGTH - 5.5;
        const throughLead = canBeThrough ? Math.min(8.5, Math.max(4.8, 3.6 + forwardVel * 0.72)) : 1.1;

        const tryTargets: Array<{ tx: number; tz: number; isThrough: boolean }> = [
          { tx: cx + vx * 0.34, tz: cz + vz * 0.34 + attackDir * 1.1, isThrough: false },
        ];
        if (canBeThrough) {
          tryTargets.push({
            tx: Math.max(-MATCH_PITCH.HALF_WIDTH + 4, Math.min(MATCH_PITCH.HALF_WIDTH - 4, cx + vx * 0.65)),
            tz: cz + attackDir * throughLead,
            isThrough: true,
          });
        }

        const backPassPenalty = mateRef !== null && mateRef === ctx.lastPasser ? 16 : 0;

        for (const cand of tryTargets) {
          const tx = cand.tx;
          const tz = cand.tz;
          const leadDist = Math.hypot(tx - this.pos.x, tz - this.pos.z);
          if (leadDist < 5.0 || leadDist > 42) continue;

          const gain = (tz - this.pos.z) * attackDir;
          if (gain < (underPressure ? -6 : -1.5)) continue;

          let minLaneClear = 99;
          for (const o of oppTeam) {
            if (o.slot.role === 'GK') continue;
            const ld = distToSegment(o.pos.x, o.pos.z, ball.pos.x, ball.pos.z, tx, tz);
            if (ld < minLaneClear) minLaneClear = ld;
          }
          const rareLongChip = !cand.isThrough && leadDist > 28 && Math.random() < 0.2;
          if (minLaneClear < (cand.isThrough ? 1.45 : 1.55) && !rareLongChip) continue;

          let recOpen = 99;
          for (const o of oppTeam) {
            if (o.slot.role === 'GK') continue;
            const rd = Math.hypot(o.pos.x - tx, o.pos.z - tz);
            if (rd < recOpen) recOpen = rd;
          }
          // Through-balls must lead into genuine space, not straight to a waiting defender!
          if (cand.isThrough && recOpen < 2.2) continue;

          let score =
            gain * 1.65 +
            Math.min(7, minLaneClear) * 1.9 +
            Math.min(9, recOpen) * 1.15 -
            leadDist * 0.13 -
            backPassPenalty;
          if (cand.isThrough) score += 5.8;
          if (isUser) score += cand.isThrough ? 6.5 : 4.5;

          if (score > bestScore) {
            bestScore = score;
            bestX = tx;
            bestZ = tz;
            bestIsUser = isUser;
            bestNeedsLoft = rareLongChip;
            bestIsThrough = cand.isThrough;
          }
        }
      };

      for (const mate of myTeam) {
        if (mate === this || mate.slot.role === 'GK') continue;
        evaluateCandidate(mate, mate.pos.x, mate.pos.z, mate.vel.x, mate.vel.z, false);
      }
      if (this.slot.team === 'home') {
        evaluateCandidate(null, ctx.userPos.x, ctx.userPos.z, ctx.userVel.x, ctx.userVel.z, true);
      }

      if (bestScore > 5.0 || (underPressure && bestScore > 1.5)) {
        const px = bestX - ball.pos.x;
        const pz = bestZ - ball.pos.z;
        const pd = Math.hypot(px, pz) || 1;
        const passScale = this.slot.passing ? 0.96 + (this.slot.passing / 100) * 0.2 : 1.06;
        const teamBoost = this.slot.team === 'home' ? 1.08 : 1.02;
        const throughBoost = bestIsThrough ? 1.08 : 1.0;
        const passSpeed = Math.min(32.5, Math.max(bestIsThrough ? 22.5 : 20.0, pd * 1.28)) * passScale * teamBoost * throughBoost;
        const liftY = bestNeedsLoft ? Math.min(4.0, 2.9 + pd * 0.035) : bestIsThrough ? 0.2 : 0.24;
        ball.kick(px / pd, pz / pd, passSpeed, liftY, ball.pos, false, ctx.elapsedTotal, 0);
        this.actionCooldown = 0.72;
        this.decisionTimer = 0.42;
        return { kind: 'pass', team: this.slot.team, speed: passSpeed, toUser: bestIsUser, isThrough: bestIsThrough };
      }
    }

    // 4. Tight Close-Control Dribble (steer cleanly away from pressing opponent!)
    let dirX = -ball.pos.x * 0.05;
    let dirZ = attackDir;
    if (nearestOppDist < 5.0) {
      // Shield/evade laterally away from pressing defender
      const dodgeX = ball.pos.x >= nearestOppX ? 0.85 : -0.85;
      const dodgeZ = ball.pos.z - nearestOppZ;
      dirX = dodgeX;
      dirZ = attackDir * 0.65 + Math.sign(dodgeZ) * 0.25;
    }
    const dl = Math.hypot(dirX, dirZ) || 1;
    const leadX = this.pos.x + (dirX / dl) * 1.18;
    const leadZ = this.pos.z + (dirZ / dl) * 1.18;
    ball.vel.x += ((leadX - ball.pos.x) * 13.5 - ball.vel.x) * Math.min(1, dt * 14);
    ball.vel.z += ((leadZ - ball.pos.z) * 13.5 - ball.vel.z) * Math.min(1, dt * 14);
    ball.vel.y = 0;

    return null;
  }

  /** Realistic OVR-scaled Goalkeeper AI: human reaction delay, curve error margin & beatable top corners! */
  private updateGoalkeeper(dt: number, ball: SoccerBall, ctx: MatchAIContext): MatchActionEvent | null {
    const lineZ = this.slot.team === 'home' ? MATCH_PITCH.MAX_Z - 0.75 : MATCH_PITCH.MIN_Z + 0.75;
    const outward = this.slot.team === 'home' ? -1 : 1;
    const towardMyGoal = this.slot.team === 'home' ? ball.vel.z > 7.5 : ball.vel.z < -7.5;
    const ovr = this.slot.ovr ?? 68;
    const gkSkill = Math.max(0, Math.min(1, (ovr - 58) / 36)); // 0 (weak K-League backup) .. 1 (world-class 94)

    if (this.diveTimer > 0) {
      this.diveTimer -= dt;
      const diveSpeed = 4.4 + gkSkill * 1.9;
      const dx = this.diveTargetX - this.pos.x;
      this.pos.x = Math.max(
        -GOAL.HALF_WIDTH + 0.4,
        Math.min(GOAL.HALF_WIDTH - 0.4, this.pos.x + Math.sign(dx) * Math.min(Math.abs(dx), diveSpeed * dt))
      );
      const p = 1 - Math.max(0, this.diveTimer) / 0.56;
      this.body.rotation.z = -this.diveDir * Math.sin(p * Math.PI) * 1.15;
      this.body.position.y = Math.sin(p * Math.PI) * Math.min(0.48, Math.max(0.14, this.diveTargetY * 0.22));
      this.leftArm.rotation.set(-0.1, 0, 2.3);
      this.rightArm.rotation.set(-0.1, 0, -2.3);
    } else {
      this.body.rotation.z *= Math.max(0, 1 - dt * 10);
      this.body.position.y *= Math.max(0, 1 - dt * 10);
      this.leftArm.rotation.set(-0.35, 0, 0.5);
      this.rightArm.rotation.set(-0.35, 0, -0.5);

      // Moderate angle positioning (leaves far post / top corner realistically open!)
      const distZ = Math.abs(ball.pos.z - lineZ);
      const angleRatio = Math.max(0.16, Math.min(0.52, 9.5 / Math.max(9, distZ)));
      const targetX = Math.max(-GOAL.HALF_WIDTH + 0.95, Math.min(GOAL.HALF_WIDTH - 0.95, ball.pos.x * angleRatio));
      const targetZ = distZ < 12 ? lineZ + outward * Math.min(1.5, (12 - distZ) * 0.14) : lineZ;

      const trackSpeed = 3.3 + gkSkill * 1.55;
      const dx = targetX - this.pos.x;
      this.pos.x += Math.sign(dx) * Math.min(Math.abs(dx), trackSpeed * dt);
      this.pos.z += (targetZ - this.pos.z) * Math.min(1, dt * 4.2);

      // Trajectory prediction WITH human reaction delay & curve/shot error!
      if (towardMyGoal && distZ < 22) {
        if (this.gkReactionTimer <= 0) {
          this.gkReactionTimer = 0.26 - gkSkill * 0.12; // 0.26s slow .. 0.14s elite
        } else {
          this.gkReactionTimer -= dt;
        }
        if (this.gkReactionTimer <= 0.001) {
          const vz = Math.abs(ball.vel.z);
          const tHit = distZ / Math.max(1, vz);
          if (tHit > 0 && tHit < 0.56) {
            const predX = ball.pos.x + ball.vel.x * tHit;
            const predY = Math.max(0.2, ball.pos.y + ball.vel.y * tHit - 0.5 * BALL.GRAVITY * tHit * tHit);
            if (Math.abs(predX) <= GOAL.HALF_WIDTH + 0.5 && predY <= GOAL.HEIGHT + 0.8) {
              const curveError = Math.min(0.8, Math.abs(ball.spin.y) * 0.1);
              const mistake = (Math.random() - 0.5) * ((1.25 - gkSkill * 0.65) + curveError);
              this.diveTargetX = Math.max(-GOAL.HALF_WIDTH + 0.45, Math.min(GOAL.HALF_WIDTH - 0.45, predX + mistake));
              this.diveTargetY = predY;
              const dGoal = this.diveTargetX - this.pos.x;
              if (Math.abs(dGoal) > 0.65) {
                this.diveDir = dGoal > 0 ? 1 : -1;
                this.diveTimer = 0.56;
              }
            }
          }
        }
      } else {
        this.gkReactionTimer = 0;
      }
    }

    this.group.position.copy(this.pos);
    this.group.rotation.y = Math.atan2(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);

    // Realistic save check: power rockets & top-corner curlers can fly past!
    const dx = ball.pos.x - this.pos.x;
    const dz = ball.pos.z - this.pos.z;
    const impactSpeed = ball.vel.length();
    const powerSlip = impactSpeed > 27.5 ? 0.16 : 0;
    const reachX = Math.max(0.42, (this.diveTimer > 0 ? 0.86 + gkSkill * 0.2 : 0.48 + gkSkill * 0.08) - powerSlip);
    const reachY = this.diveTimer > 0 ? 1.84 + gkSkill * 0.12 : 1.72 + gkSkill * 0.08;
    if (this.actionCooldown <= 0 && Math.abs(dx) <= reachX && Math.abs(dz) <= 0.62 && ball.pos.y <= reachY) {
      const myTeam = this.slot.team === 'home' ? ctx.homePlayers : ctx.awayPlayers;
      const openWide = myTeam
        .filter((p) => p.slot.role === 'DF' || p.slot.role === 'MF')
        .sort((a, b) => Math.abs(b.pos.x) - Math.abs(a.pos.x))[0];

      if (openWide && Math.random() < 0.75) {
        const px = openWide.pos.x - ball.pos.x;
        const pz = openWide.pos.z - ball.pos.z;
        const pd = Math.hypot(px, pz) || 1;
        ball.kick(px / pd, pz / pd, 21.5, 2.4, ball.pos, false, ctx.elapsedTotal, 0);
      } else {
        const clearX = (dx >= 0 ? 1 : -1) * (0.45 + Math.random() * 0.3);
        ball.kick(clearX, outward, 20.5, 4.2, ball.pos, false, ctx.elapsedTotal, 0);
      }
      this.actionCooldown = 0.72;
      this.gkReactionTimer = 0;
      return { kind: 'save', team: this.slot.team, speed: Math.max(16, impactSpeed) };
    }

    return null;
  }
}
