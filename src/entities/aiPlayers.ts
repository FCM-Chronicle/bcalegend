import * as THREE from 'three';
import { BALL, GOAL } from '../core/constants';
import type { DefenderSpawn } from '../core/types';
import type { SoccerBall } from '../entities/ball';
import type { PlayerController } from '../entities/player';
import {
  createBackPrintMaterial,
  generateAppearance,
  getJerseyFabricMaterial,
  pickExpression,
  SHARED_PLAYER_GEO,
} from './matchPlayer';
import { assembleR15Rig, getHairMaterial, getSkinMaterial } from './playerModel';

interface HumanoidRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
}

function buildHumanoid(options: {
  jerseyColor: number;
  shortsColor: number;
  sockColor: number;
  bootColor: number;
  gloveColor?: number;
  seed?: string;
  shirtNumber?: number;
}): HumanoidRig {
  const isGk = Boolean(options.gloveColor);
  const appearance = generateAppearance(options.seed ?? (isGk ? 'train_gk' : 'train_def'), isGk ? 'GK' : 'DF', 'kleague1');
  const skinMat = getSkinMaterial(appearance.skinColor);
  const jerseyMat = getJerseyFabricMaterial(options.jerseyColor);
  const shortsMat = new THREE.MeshStandardMaterial({ color: options.shortsColor, roughness: 0.82 });
  const sockMat = new THREE.MeshStandardMaterial({ color: options.sockColor, roughness: 0.82 });
  const bootMat = new THREE.MeshStandardMaterial({ color: options.bootColor, roughness: 0.34 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.86 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.72 });
  const hairMat = getHairMaterial(appearance.hairColor);
  const gloveMat = options.gloveColor
    ? new THREE.MeshStandardMaterial({ color: options.gloveColor, roughness: 0.48 })
    : skinMat;

  const root = new THREE.Group();
  const body = new THREE.Group();
  const upperBody = new THREE.Group();
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();
  const leftShin = new THREE.Group();
  const rightShin = new THREE.Group();
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  const leftFore = new THREE.Group();
  const rightFore = new THREE.Group();
  body.scale.set(appearance.widthScale, appearance.heightScale, appearance.widthScale);
  root.add(body);

  // Soft ground shadow disc
  const shadow = new THREE.Mesh(
    SHARED_PLAYER_GEO.shadow,
    new THREE.MeshBasicMaterial({
      color: 0x0b1f0d,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  const accentMat = new THREE.MeshStandardMaterial({
    color: options.bootColor === 0xf4f7f2 ? 0x1e293b : 0xf4f7f2,
    roughness: 0.4,
  });

  assembleR15Rig({
    jerseyMat,
    shortsMat,
    sockMat,
    skinMat,
    hairMat,
    bootMat,
    accentMat,
    trimMat,
    soleMat,
    gloveMat: isGk ? gloveMat : undefined,
    backPrintMat: createBackPrintMaterial(options.jerseyColor, isGk ? 'KEEPER' : 'DEFENDER', options.shirtNumber ?? (isGk ? 1 : 4)),
    hairStyle: appearance.hairStyle,
    expression: pickExpression(options.seed ?? (isGk ? 'train_gk' : 'train_def')),
    hairHex: appearance.hairColor,
    hasBeard: appearance.hasBeard,
    isGk,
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
  });

  return { root, body, leftLeg, rightLeg, leftArm, rightArm };
}

/**
 * Active AI Goalkeeper:
 * - Tracks ball laterally along goal line & steps out slightly for close 1v1s
 * - Predicts fast shots heading toward goal with realistic human reaction delay & reach
 * - Performs dramatic side diving saves & physically deflects the ball away!
 */
export class GoalkeeperAI {
  readonly group = new THREE.Group();
  private readonly rig: HumanoidRig;

  active = false;
  level: 'normal' | 'pro' = 'normal';
  readonly pos = new THREE.Vector3(0, 0, GOAL.LINE_Z + 0.52);

  private diveState: 'ready' | 'diving' | 'recover' = 'ready';
  private diveDir: -1 | 0 | 1 = 0;
  private diveTimer = 0;
  private reactionTimer = 0;
  private targetX = 0;
  private targetY = 0;
  private saveCooldown = 0;
  private strideTime = 0;

  constructor() {
    this.rig = buildHumanoid({
      jerseyColor: 0xc4ff2c, // iconic neon-lime GK kit
      shortsColor: 0x162229,
      sockColor: 0xc4ff2c,
      bootColor: 0x181c20,
      gloveColor: 0xff5a1f,
    });
    this.group.add(this.rig.root);
    this.group.visible = false;
  }

  configure(enabled: boolean, level: 'normal' | 'pro' = 'normal'): void {
    this.active = enabled;
    this.level = level;
    this.group.visible = enabled;
    this.reset();
  }

  reset(): void {
    this.pos.set(0, 0, GOAL.LINE_Z + 0.55);
    this.diveState = 'ready';
    this.diveDir = 0;
    this.diveTimer = 0;
    this.reactionTimer = 0;
    this.saveCooldown = 0;
    this.targetX = 0;
    this.targetY = 0;
    this.rig.root.position.copy(this.pos);
    this.rig.body.position.set(0, 0, 0);
    this.rig.body.rotation.set(0, 0, 0);
    this.rig.leftArm.rotation.set(-0.25, 0, -0.45);
    this.rig.rightArm.rotation.set(-0.25, 0, 0.45);
    this.rig.leftLeg.rotation.set(0, 0, 0);
    this.rig.rightLeg.rotation.set(0, 0, 0);
  }

  /** Returns true if keeper successfully touched/deflected a shot */
  update(
    dt: number,
    ball: SoccerBall,
    player: PlayerController
  ): { saved: boolean; speed: number } {
    if (!this.active) return { saved: false, speed: 0 };

    if (this.saveCooldown > 0) {
      this.saveCooldown = Math.max(0, this.saveCooldown - dt);
    }

    const isPro = this.level === 'pro';
    const trackSpeed = isPro ? 5.8 : 5.0;
    const maxDiveReachX = isPro ? 2.05 : 1.82;

    // 1. Detect incoming shot heading toward the goal opening (up to 40m away!)
    const incomingShot =
      this.diveState === 'ready' &&
      ball.vel.z < -7.2 &&
      ball.pos.z > GOAL.LINE_Z + 0.4 &&
      ball.pos.z < GOAL.LINE_Z + 40;

    let preTrackX: number | null = null;
    if (incomingShot) {
      const distZ = ball.pos.z - (GOAL.LINE_Z + 0.55);
      const vz = Math.max(1, -ball.vel.z);
      const timeToGoal = distZ / vz;
      // Sharper curve read (48%) so only truly well-placed, fast curlers beat the keeper!
      const spinShiftX = ball.spin.y * 0.014 * Math.min(1.5, timeToGoal * timeToGoal) * vz * 0.48;
      const rawPredX = ball.pos.x + ball.vel.x * timeToGoal - spinShiftX;
      const predY = Math.max(
        0.2,
        ball.pos.y + ball.vel.y * timeToGoal - 0.5 * BALL.GRAVITY * timeToGoal * timeToGoal
      );

      // Faster keeper reaction (0.10s pro / 0.15s normal)
      const reactDelay = isPro ? 0.10 : 0.15;
      if (this.reactionTimer < reactDelay) {
        this.reactionTimer += dt;
      }

      const reacted = this.reactionTimer >= reactDelay;
      if (reacted && timeToGoal > 0 && timeToGoal < 2.2 && Math.abs(rawPredX) <= GOAL.HALF_WIDTH + 2.0) {
        preTrackX = Math.max(
          -GOAL.HALF_WIDTH + 0.48,
          Math.min(GOAL.HALF_WIDTH - 0.48, rawPredX)
        );
      }

      if (reacted && timeToGoal > 0 && timeToGoal < 0.88 && Math.abs(rawPredX) <= GOAL.HALF_WIDTH + 0.6 && predY <= GOAL.HEIGHT + 0.82) {
        const curvePenalty = Math.min(0.45, Math.abs(ball.spin.y) * 0.055);
        const mistake = (Math.random() - 0.5) * ((isPro ? 0.30 : 0.48) + curvePenalty);
        this.targetX = Math.max(
          -GOAL.HALF_WIDTH + 0.42,
          Math.min(GOAL.HALF_WIDTH - 0.42, rawPredX + mistake)
        );
        this.targetY = predY;
        const dx = this.targetX - this.pos.x;
        if (Math.abs(dx) > 0.42) {
          this.diveDir = dx > 0 ? 1 : -1;
          this.diveState = 'diving';
          this.diveTimer = 0.54;
        }
      }
    } else if (this.diveState === 'ready') {
      this.reactionTimer = 0;
    }

    // 2. Movement / Dive animation state machine (TRUE angle-bisector + near-post cover!)
    if (this.diveState === 'ready') {
      const bx = ball.pos.x;
      const bz = ball.pos.z;
      const distGoal = Math.hypot(bx, bz - GOAL.LINE_Z);
      const lDx = -GOAL.HALF_WIDTH - bx;
      const lDz = GOAL.LINE_Z - bz;
      const rDx = GOAL.HALF_WIDTH - bx;
      const rDz = GOAL.LINE_Z - bz;
      const lLen = Math.hypot(lDx, lDz) || 1;
      const rLen = Math.hypot(rDx, rDz) || 1;
      const bisX = -(lDx / lLen + rDx / rLen);
      const bisZ = -(lDz / lLen + rDz / rLen);
      const bisLen = Math.hypot(bisX, bisZ) || 1;

      const distPlayer = Math.hypot(player.pos.x, Math.max(0, player.pos.z - GOAL.LINE_Z));
      const outDist =
        distPlayer < 16
          ? Math.min(3.6, Math.max(0.85, 3.8 - distPlayer * 0.2))
          : 0.75;
      let idleTargetX = (bisX / bisLen) * outDist * 1.1;
      if (Math.abs(bx) > 4.5 && distGoal < 22) {
        const nearPostX = Math.sign(bx) * (GOAL.HALF_WIDTH - 0.58);
        const wideBias = Math.min(0.6, (Math.abs(bx) - 4.5) / 14);
        idleTargetX = idleTargetX * (1 - wideBias * 0.55) + nearPostX * (wideBias * 0.55);
      }
      idleTargetX = Math.max(-GOAL.HALF_WIDTH + 0.5, Math.min(GOAL.HALF_WIDTH - 0.5, idleTargetX));

      const goalTargetX = preTrackX !== null ? preTrackX : idleTargetX;
      const moveSpeed = preTrackX !== null ? (isPro ? 7.0 : 6.0) : trackSpeed;
      const dx = goalTargetX - this.pos.x;
      const move = Math.sign(dx) * Math.min(Math.abs(dx), moveSpeed * dt);
      this.pos.x += move;

      const desiredZ = GOAL.LINE_Z + outDist;
      this.pos.z += (desiredZ - this.pos.z) * Math.min(1, dt * 3.5);

      const distToBall = Math.hypot(bx - this.pos.x, bz - this.pos.z);
      const is1v1Spread = distGoal < 12.0 && distToBall < 3.8;
      if (is1v1Spread) {
        // 1v1 Star Block stance!
        this.rig.body.position.set(0, -0.12, 0);
        this.rig.body.rotation.set(0, 0, 0);
        this.rig.leftLeg.rotation.set(-0.18, 0, -0.44);
        this.rig.rightLeg.rotation.set(-0.18, 0, 0.44);
        this.rig.leftArm.rotation.set(-0.18, 0, -1.52);
        this.rig.rightArm.rotation.set(-0.18, 0, 1.52);
      } else {
        if (Math.abs(move) > 0.01) {
          this.strideTime += dt * 10;
        }
        const shuffle = Math.sin(this.strideTime) * Math.min(0.28, Math.abs(move) * 14);
        this.rig.body.position.set(0, Math.abs(shuffle) * 0.08, 0);
        this.rig.body.rotation.set(0, 0, 0);
        this.rig.leftLeg.rotation.x = shuffle;
        this.rig.rightLeg.rotation.x = -shuffle;
        this.rig.leftArm.rotation.set(-0.38, 0, -0.58);
        this.rig.rightArm.rotation.set(-0.38, 0, 0.58);
      }
    } else if (this.diveState === 'diving') {
      this.diveTimer -= dt;
      const dx = this.targetX - this.pos.x;
      const step = Math.sign(dx) * Math.min(Math.abs(dx), (isPro ? 7.6 : 6.6) * dt);
      this.pos.x = Math.max(
        -GOAL.HALF_WIDTH + 0.35,
        Math.min(GOAL.HALF_WIDTH - 0.35, this.pos.x + step)
      );

      const p = 1 - Math.max(0, this.diveTimer) / 0.54;
      const arc = Math.sin(p * Math.PI);
      const isRight = this.diveDir > 0;
      const isLow = this.targetY < 0.72;
      const isHigh = this.targetY > 1.55;
      const tilt = isLow
        ? -this.diveDir * Math.min(1.48, p * 3.0)
        : isHigh
          ? -this.diveDir * arc * 1.08
          : -this.diveDir * arc * 1.38;
      this.rig.body.rotation.z = tilt;
      this.rig.body.position.y = isLow
        ? 0.22 + arc * 0.14
        : isHigh
          ? arc * 0.68
          : 0.16 + arc * 0.36;
      this.rig.leftArm.rotation.set(-0.2, 0, isRight ? -1.3 : -2.85);
      this.rig.rightArm.rotation.set(-0.2, 0, isRight ? 2.85 : 1.3);
      this.rig.leftLeg.rotation.set(0.1 * arc, 0, isRight ? -0.18 : -0.35);
      this.rig.rightLeg.rotation.set(0.1 * arc, 0, isRight ? 0.35 : 0.18);

      if (this.diveTimer <= 0) {
        this.diveState = 'recover';
        this.diveTimer = 0.34;
      }
    } else {
      // Recover back to standing
      this.diveTimer -= dt;
      this.rig.body.rotation.z *= Math.max(0, 1 - dt * 8);
      this.rig.body.position.y *= Math.max(0, 1 - dt * 8);
      this.rig.leftArm.rotation.set(-0.25, 0, -0.45);
      this.rig.rightArm.rotation.set(-0.25, 0, 0.45);
      if (this.diveTimer <= 0) {
        this.diveState = 'ready';
        this.diveDir = 0;
        this.reactionTimer = 0;
      }
    }

    // Face the ball slightly
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = Math.atan2(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z) * 0.35;

    // 3. Ball save collision check (stronger glove reach; top-corner rockets still beat him!)
    if (this.saveCooldown <= 0 && ball.vel.z < -0.12) {
      const impactSpeed = ball.vel.length();
      // Only blistering top-speed rockets (>31 m/s) shrink glove reach slightly
      const powerSlip = impactSpeed > 31 ? 0.08 : 0;
      const reachX = Math.max(0.62, (this.diveState === 'diving' ? maxDiveReachX * 0.78 : 0.76) - powerSlip);
      const reachY = this.diveState === 'diving' ? 2.28 : 1.98;
      const dx = ball.pos.x - this.pos.x;
      const dz = ball.pos.z - this.pos.z;
      if (
        Math.abs(dx) <= reachX + BALL.RADIUS &&
        Math.abs(dz) <= 0.7 + BALL.RADIUS &&
        ball.pos.y <= reachY + BALL.RADIUS
      ) {
        const baseDirX = dx !== 0 ? Math.sign(dx) : Math.random() < 0.5 ? 1 : -1;
        const roll = Math.random();
        // Mix impact-side parry, central short spill, and opposite-side deflection
        const outDirX =
          roll < 0.25
            ? (Math.random() - 0.5) * 0.9
            : roll < 0.52
              ? -baseDirX * (0.4 + Math.random() * 0.75)
              : baseDirX * (0.35 + Math.random() * 0.85);
        ball.pos.z = this.pos.z + 0.52;
        ball.vel.x = outDirX * Math.max(4.5, impactSpeed * (0.28 + Math.random() * 0.24));
        ball.vel.z = Math.max(4.0, impactSpeed * (0.28 + Math.random() * 0.26));
        ball.vel.y = Math.max(1.8, Math.min(6.2, Math.abs(ball.vel.y) * 0.45 + 1.4 + Math.random() * 2.4));
        ball.spin.y *= 0.2 + Math.random() * 0.3;
        this.saveCooldown = 0.5;
        return { saved: true, speed: impactSpeed };
      }
    }

    return { saved: false, speed: 0 };
  }
}

/**
 * Active AI Defender:
 * - Bold crimson opponent kit with subtle ground threat ring
 * - Positions between attacker & goal, jockeys laterally, then lunges when close
 * - Gets fooled/stunned cleanly when you execute a skill move nearby!
 * - Can be chipped over with Rainbow Flick (') or blown past with 치달 (K)!
 */
export class DefenderAI {
  readonly group = new THREE.Group();
  private readonly rig: HumanoidRig;
  private readonly threatRing: THREE.Mesh;
  private readonly stunStars: THREE.Mesh;

  readonly spawn: DefenderSpawn;
  readonly pos = new THREE.Vector3();
  private stunnedTimer = 0;
  private tackleCooldown = 0;
  private strideTime = 0;
  private beatAwarded = false;

  constructor(spawn: DefenderSpawn) {
    this.spawn = spawn;
    this.rig = buildHumanoid({
      jerseyColor: 0xd63031,
      shortsColor: 0x1e272e,
      sockColor: 0xd63031,
      bootColor: 0xf4f7f2,
      seed: `def_${spawn.x}_${spawn.z}`,
      shirtNumber: 4 + (Math.abs(Math.round(spawn.x + spawn.z)) % 15),
    });
    this.group.add(this.rig.root);

    // Subtle ground threat ring so 1st-person spacing is immediately readable
    this.threatRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.0, 28),
      new THREE.MeshBasicMaterial({
        color: 0xff4757,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.threatRing.rotation.x = -Math.PI / 2;
    this.threatRing.position.y = 0.025;
    this.group.add(this.threatRing);

    // Gold stun ring above head when fooled by a skill move!
    this.stunStars = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.035, 8, 20),
      new THREE.MeshBasicMaterial({ color: 0xffe042 })
    );
    this.stunStars.rotation.x = Math.PI / 2;
    this.stunStars.position.y = 2.02;
    this.stunStars.visible = false;
    this.group.add(this.stunStars);

    this.reset();
  }

  get isStunned(): boolean {
    return this.stunnedTimer > 0;
  }

  reset(): void {
    this.pos.set(this.spawn.x, 0, this.spawn.z);
    this.stunnedTimer = 0;
    this.tackleCooldown = 0;
    this.beatAwarded = false;
    this.stunStars.visible = false;
    this.rig.root.position.copy(this.pos);
    this.threatRing.position.set(this.pos.x, 0.025, this.pos.z);
    this.rig.body.rotation.set(0, 0, 0);
  }

  /** Called when the player triggers a skill move nearby — fools the defender! */
  notifySkillMove(playerX: number, playerZ: number): boolean {
    const dist = Math.hypot(playerX - this.pos.x, playerZ - this.pos.z);
    if (dist <= 5.4 && this.stunnedTimer <= 0) {
      this.stunnedTimer = 1.05;
      this.tackleCooldown = 1.15;
      return true;
    }
    return false;
  }

  update(
    dt: number,
    elapsed: number,
    player: PlayerController,
    ball: SoccerBall
  ): { tackled: boolean; beatCleanly: boolean } {
    if (this.tackleCooldown > 0) {
      this.tackleCooldown = Math.max(0, this.tackleCooldown - dt);
    }

    let tackled = false;
    let beatCleanly = false;

    if (this.stunnedTimer > 0) {
      this.stunnedTimer = Math.max(0, this.stunnedTimer - dt);
      this.stunStars.visible = true;
      this.stunStars.position.set(this.pos.x, 2.02 + Math.sin(elapsed * 8) * 0.05, this.pos.z);
      this.stunStars.rotation.z = elapsed * 6;
      this.rig.body.rotation.z = Math.sin(elapsed * 16) * 0.14;
      (this.threatRing.material as THREE.MeshBasicMaterial).color.setHex(0xffe042);
      (this.threatRing.material as THREE.MeshBasicMaterial).opacity = 0.55;
    } else {
      this.stunStars.visible = false;
      this.rig.body.rotation.z *= Math.max(0, 1 - dt * 10);
      (this.threatRing.material as THREE.MeshBasicMaterial).color.setHex(0xff4757);
      (this.threatRing.material as THREE.MeshBasicMaterial).opacity = 0.36;

      // Smart goal-side jockeying between ball/player and center of goal
      const distToBall = Math.hypot(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);
      let targetX: number;
      let targetZ: number;

      if (player.pos.z > this.pos.z + 0.5) {
        // Attacker still in front: defend goal-side line
        targetX = Math.max(-6.5, Math.min(6.5, ball.pos.x * 0.85));
        targetZ = Math.min(this.spawn.z + 2.2, Math.max(GOAL.LINE_Z + 3.2, ball.pos.z - 2.3));
        if (distToBall < 4.2 && ball.pos.y < 1.1) {
          // Close down!
          targetX = ball.pos.x;
          targetZ = ball.pos.z;
        }
      } else {
        // Attacker got behind defender: sprint chase!
        targetX = ball.pos.x;
        targetZ = ball.pos.z - 0.5;
      }

      const dx = targetX - this.pos.x;
      const dz = targetZ - this.pos.z;
      const d = Math.hypot(dx, dz);
      const speed = this.spawn.speed * (player.pos.z > this.pos.z ? 0.92 : 0.85);
      if (d > 0.1) {
        const step = Math.min(d, speed * dt);
        this.pos.x += (dx / d) * step;
        this.pos.z += (dz / d) * step;
        this.strideTime += dt * (4 + step / Math.max(0.001, dt) * 1.9);
      }

      // Check tackle contact (ignored if ball is flicked HIGH overhead like Rainbow Flick!)
      const newDist = Math.hypot(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);
      if (this.tackleCooldown <= 0 && newDist < 0.72 && ball.pos.y < 1.2) {
        const pushX = ball.pos.x - this.pos.x;
        const pushZ = ball.pos.z - this.pos.z;
        const pl = Math.hypot(pushX, pushZ) || 1;
        // Knock ball away sideways-back so player gets challenged without soft-locking
        ball.vel.set((pushX / pl) * 8.2 + (Math.random() - 0.5) * 2.5, 1.35, Math.max(4.5, (pushZ / pl) * 7.2));
        ball.kickCooldown = 0.45;
        this.tackleCooldown = 1.25;
        tackled = true;
      }

      // Natural defensive stride or low jockey ready stance when holding position!
      const moveFactor = d > 0.12 ? Math.min(1, speed / 5.5) : 0;
      const s = Math.sin(this.strideTime);
      const damp = Math.min(1, dt * 10);
      if (moveFactor > 0.05) {
        const legAmp = 0.34 + 0.36 * moveFactor;
        const fwdBias = -0.06 - 0.16 * moveFactor;
        this.rig.leftLeg.rotation.x = fwdBias - s * legAmp;
        this.rig.rightLeg.rotation.x = fwdBias + s * legAmp;
        this.rig.leftArm.rotation.set(s * legAmp * 0.62, 0, -0.16);
        this.rig.rightArm.rotation.set(-s * legAmp * 0.62, 0, 0.16);
        this.rig.body.rotation.x += (0.04 + 0.12 * moveFactor - this.rig.body.rotation.x) * damp;
        this.rig.body.rotation.y = -s * 0.06 * moveFactor;
        this.rig.body.position.y = Math.abs(Math.cos(this.strideTime)) * 0.04 * moveFactor;
      } else {
        this.rig.leftLeg.rotation.x += (-0.08 - this.rig.leftLeg.rotation.x) * damp;
        this.rig.rightLeg.rotation.x += (0.08 - this.rig.rightLeg.rotation.x) * damp;
        this.rig.leftArm.rotation.set(-0.22, 0, -0.34);
        this.rig.rightArm.rotation.set(-0.22, 0, 0.34);
        this.rig.body.rotation.x += (0.14 - this.rig.body.rotation.x) * damp;
        this.rig.body.rotation.y *= Math.max(0, 1 - damp);
        this.rig.body.position.y += (-0.03 - this.rig.body.position.y) * damp;
      }
    }

    // Award clean beat bonus if attacker slips behind defender!
    if (!this.beatAwarded && player.pos.z < this.pos.z - 1.35 && ball.pos.z < this.pos.z - 0.8) {
      this.beatAwarded = true;
      beatCleanly = true;
    }

    // Sync visuals
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = Math.atan2(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z);
    this.threatRing.position.set(this.pos.x, 0.025, this.pos.z);

    return { tackled, beatCleanly };
  }
}
