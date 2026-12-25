import * as THREE from 'three';
import { BALL, GOAL } from '../core/constants';
import type { DefenderSpawn } from '../core/types';
import type { SoccerBall } from '../entities/ball';
import type { PlayerController } from '../entities/player';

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
  skinColor?: number;
  hairColor?: number;
}): HumanoidRig {
  const skinMat = new THREE.MeshStandardMaterial({
    color: options.skinColor ?? 0xe2b494,
    roughness: 0.72,
  });
  const jerseyMat = new THREE.MeshStandardMaterial({
    color: options.jerseyColor,
    roughness: 0.55,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: options.shortsColor,
    roughness: 0.7,
  });
  const sockMat = new THREE.MeshStandardMaterial({
    color: options.sockColor,
    roughness: 0.75,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: options.bootColor,
    roughness: 0.4,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: options.hairColor ?? 0x1b1d22,
    roughness: 0.85,
  });
  const gloveMat = options.gloveColor
    ? new THREE.MeshStandardMaterial({ color: options.gloveColor, roughness: 0.45 })
    : skinMat;

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Soft ground shadow disc
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 20),
    new THREE.MeshBasicMaterial({
      color: 0x0b1f0d,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  // Torso (jersey)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.26), jerseyMat);
  torso.position.y = 1.18;
  torso.castShadow = true;
  body.add(torso);

  // Pelvis / Shorts
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.25), shortsMat);
  pelvis.position.y = 0.82;
  pelvis.castShadow = true;
  body.add(pelvis);

  // Head & Hair
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 14), skinMat);
  head.position.y = 1.68;
  head.castShadow = true;
  body.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.172, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.position.set(0, 1.71, -0.01);
  body.add(hair);

  // Legs
  const makeLeg = (offsetX: number) => {
    const leg = new THREE.Group();
    leg.position.set(offsetX, 0.78, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.075, 0.36, 10), shortsMat);
    thigh.position.y = -0.18;
    thigh.castShadow = true;
    leg.add(thigh);

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.38, 10), sockMat);
    calf.position.y = -0.52;
    calf.castShadow = true;
    leg.add(calf);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.24), bootMat);
    boot.position.set(0, -0.73, 0.06);
    boot.castShadow = true;
    leg.add(boot);

    return leg;
  };

  const leftLeg = makeLeg(-0.13);
  const rightLeg = makeLeg(0.13);
  body.add(leftLeg, rightLeg);

  // Arms
  const makeArm = (offsetX: number) => {
    const arm = new THREE.Group();
    arm.position.set(offsetX, 1.44, 0);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.056, 0.34, 10), jerseyMat);
    upper.position.y = -0.16;
    upper.castShadow = true;
    arm.add(upper);

    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.28, 10), skinMat);
    fore.position.y = -0.44;
    arm.add(fore);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(options.gloveColor ? 0.082 : 0.055, 10, 10), gloveMat);
    hand.position.y = -0.6;
    arm.add(hand);

    return arm;
  };

  const leftArm = makeArm(-0.3);
  const rightArm = makeArm(0.3);
  body.add(leftArm, rightArm);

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
    this.rig.leftArm.rotation.set(-0.2, 0, 0.3);
    this.rig.rightArm.rotation.set(-0.2, 0, -0.3);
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
    const trackSpeed = isPro ? 3.8 : 2.9;
    const maxDiveReachX = isPro ? 1.55 : 1.32;

    // 1. Detect incoming shot heading toward the goal opening (with realistic human reaction delay!)
    const incomingShot =
      this.diveState === 'ready' &&
      ball.vel.z < -8.0 &&
      ball.pos.z > GOAL.LINE_Z + 0.4 &&
      ball.pos.z < GOAL.LINE_Z + 22;

    if (incomingShot) {
      if (this.reactionTimer <= 0) {
        this.reactionTimer = isPro ? 0.16 : 0.24;
      } else {
        this.reactionTimer -= dt;
      }

      if (this.reactionTimer <= 0.001) {
        const distZ = ball.pos.z - (GOAL.LINE_Z + 0.55);
        const timeToGoal = distZ / Math.max(1, -ball.vel.z);
        if (timeToGoal > 0 && timeToGoal < (isPro ? 0.56 : 0.48)) {
          // Heavily curved shots fool the keeper's linear prediction — rewards 감아차기!
          const predX = ball.pos.x + ball.vel.x * timeToGoal;
          const predY = Math.max(
            0.2,
            ball.pos.y + ball.vel.y * timeToGoal - 0.5 * BALL.GRAVITY * timeToGoal * timeToGoal
          );
          if (Math.abs(predX) <= GOAL.HALF_WIDTH + 0.5 && predY <= GOAL.HEIGHT + 0.8) {
            const curvePenalty = Math.min(0.65, Math.abs(ball.spin.y) * 0.08);
            const mistake = (Math.random() - 0.5) * ((isPro ? 0.95 : 1.45) + curvePenalty);
            this.targetX = Math.max(
              -GOAL.HALF_WIDTH + 0.45,
              Math.min(GOAL.HALF_WIDTH - 0.45, predX + mistake)
            );
            this.targetY = predY;
            const dx = this.targetX - this.pos.x;
            if (Math.abs(dx) > 0.65) {
              this.diveDir = dx > 0 ? 1 : -1;
              this.diveState = 'diving';
              this.diveTimer = 0.56;
            }
          }
        }
      }
    } else if (this.diveState === 'ready') {
      this.reactionTimer = 0;
    }

    // 2. Movement / Dive animation state machine
    if (this.diveState === 'ready') {
      const goalTargetX = Math.max(
        -GOAL.HALF_WIDTH + 0.9,
        Math.min(GOAL.HALF_WIDTH - 0.9, ball.pos.x * 0.48)
      );
      const dx = goalTargetX - this.pos.x;
      const move = Math.sign(dx) * Math.min(Math.abs(dx), trackSpeed * dt);
      this.pos.x += move;

      // Step out gently if attacker approaches 1v1 inside the box
      const distPlayer = Math.max(0, player.pos.z - GOAL.LINE_Z);
      const desiredZ =
        distPlayer < 8.5
          ? GOAL.LINE_Z + 0.55 + Math.min(1.2, (8.5 - distPlayer) * 0.18)
          : GOAL.LINE_Z + 0.55;
      this.pos.z += (desiredZ - this.pos.z) * Math.min(1, dt * 3.0);

      if (Math.abs(move) > 0.01) {
        this.strideTime += dt * 10;
      }
      const shuffle = Math.sin(this.strideTime) * Math.min(0.28, Math.abs(move) * 14);
      this.rig.body.position.set(0, Math.abs(shuffle) * 0.08, 0);
      this.rig.body.rotation.set(0, 0, 0);
      this.rig.leftLeg.rotation.x = shuffle;
      this.rig.rightLeg.rotation.x = -shuffle;
      // Keeper ready stance arms raised outward
      this.rig.leftArm.rotation.set(-0.35, 0, 0.52);
      this.rig.rightArm.rotation.set(-0.35, 0, -0.52);
    } else if (this.diveState === 'diving') {
      this.diveTimer -= dt;
      const dx = this.targetX - this.pos.x;
      const step = Math.sign(dx) * Math.min(Math.abs(dx), (isPro ? 5.6 : 4.5) * dt);
      this.pos.x = Math.max(
        -GOAL.HALF_WIDTH + 0.35,
        Math.min(GOAL.HALF_WIDTH - 0.35, this.pos.x + step)
      );

      const p = 1 - Math.max(0, this.diveTimer) / 0.56;
      const arc = Math.sin(p * Math.PI);
      const tilt = -this.diveDir * Math.min(1.18, p * 2.2);
      this.rig.body.rotation.z = tilt;
      this.rig.body.position.y = arc * Math.min(0.5, Math.max(0.14, this.targetY * 0.24));
      this.rig.leftArm.rotation.set(-0.1, 0, 2.35);
      this.rig.rightArm.rotation.set(-0.1, 0, -2.35);
      this.rig.leftLeg.rotation.x = -0.2;
      this.rig.rightLeg.rotation.x = 0.25;

      if (this.diveTimer <= 0) {
        this.diveState = 'recover';
        this.diveTimer = 0.48;
      }
    } else {
      // Recover back to standing
      this.diveTimer -= dt;
      this.rig.body.rotation.z *= Math.max(0, 1 - dt * 8);
      this.rig.body.position.y *= Math.max(0, 1 - dt * 8);
      this.rig.leftArm.rotation.set(-0.25, 0, 0.45);
      this.rig.rightArm.rotation.set(-0.25, 0, -0.45);
      if (this.diveTimer <= 0) {
        this.diveState = 'ready';
        this.diveDir = 0;
        this.reactionTimer = 0;
      }
    }

    // Face the ball slightly
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = Math.atan2(ball.pos.x - this.pos.x, ball.pos.z - this.pos.z) * 0.35;

    // 3. Ball save collision check (top corners & blasting power shots can beat him!)
    if (this.saveCooldown <= 0 && ball.vel.z < -0.5) {
      const impactSpeed = ball.vel.length();
      // Rocket shots (>29 m/s) shrink effective keeper glove control slightly
      const powerSlip = impactSpeed > 28 ? 0.14 : 0;
      const reachX = Math.max(0.45, (this.diveState === 'diving' ? maxDiveReachX * 0.62 : 0.48) - powerSlip);
      const reachY = this.diveState === 'diving' ? 1.82 : 1.72;
      const dx = ball.pos.x - this.pos.x;
      const dz = ball.pos.z - this.pos.z;
      if (
        Math.abs(dx) <= reachX + BALL.RADIUS &&
        Math.abs(dz) <= 0.42 + BALL.RADIUS &&
        ball.pos.y <= reachY + BALL.RADIUS
      ) {
        const outDirX = dx >= 0 ? 1 : -1;
        ball.pos.z = this.pos.z + 0.52;
        ball.vel.x = outDirX * Math.max(5.5, impactSpeed * 0.38);
        ball.vel.z = Math.max(5.5, impactSpeed * 0.42);
        ball.vel.y = Math.max(2.2, Math.min(5.5, Math.abs(ball.vel.y) * 0.55 + 1.8));
        ball.spin.y *= 0.25;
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
      hairColor: 0x2b211a,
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

      // Animate legs & arms
      const swing = Math.sin(this.strideTime) * 0.45;
      this.rig.leftLeg.rotation.x = swing;
      this.rig.rightLeg.rotation.x = -swing;
      this.rig.leftArm.rotation.x = -swing * 0.65;
      this.rig.rightArm.rotation.x = swing * 0.65;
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
