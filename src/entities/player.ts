import * as THREE from 'three';
import { PLAYER } from '../core/constants';
import type { InputState } from '../core/types';

/**
 * First-person soccer player controller:
 * - Smooth camera yaw/pitch look (supports mouse lock, mouse drag, and touch drag deltas)
 * - Acceleration/deceleration WASD movement relative to facing direction
 * - Sprint stamina, rhythmic head bob, FOV kick on sprint & shot
 * - Diegetic 3D football boots visible at the bottom edge when looking down or kicking
 */
export class PlayerController {
  readonly pos = new THREE.Vector3(0, 0, 6);
  readonly vel = new THREE.Vector3(0, 0, 0);
  yaw = 0; // 0 = facing -Z directly at the goal
  pitch = -0.14; // slightly tilted downward so ball & goal are both in frame on spawn
  stamina = 1.0;
  isSprinting = false;

  // Juice / feedback state
  private bobTime = 0;
  private fovPunch = 0;
  private cameraRecoilPitch = 0;
  private kickAnim = 0; // 0..1 swing forward
  private chargeWindup = 0; // 0..1 right boot pulls back while charging Space
  private currentFov = PLAYER.BASE_FOV;

  // Visible first-person boots attached to yaw-aligned anchor
  private readonly bodyGroup = new THREE.Group();
  private readonly leftBoot: THREE.Group;
  private readonly rightBoot: THREE.Group;
  private readonly bootAccentMats: THREE.MeshStandardMaterial[] = [];
  private preferredFoot: 'right' | 'left' = 'right';
  private readonly forwardVec = new THREE.Vector3();
  private readonly rightVec = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.leftBoot = this.createBoot(0x1e252c, 0xff5a1f);
    this.rightBoot = this.createBoot(0x1e252c, 0xff5a1f);
    this.leftBoot.position.set(-0.22, 0.14, -0.35);
    this.rightBoot.position.set(0.22, 0.14, -0.35);
    this.bodyGroup.add(this.leftBoot, this.rightBoot);
    scene.add(this.bodyGroup);
  }

  setBootColor(hex: number): void {
    for (const mat of this.bootAccentMats) {
      mat.color.setHex(hex);
    }
  }

  setPreferredFoot(foot: 'right' | 'left'): void {
    this.preferredFoot = foot;
  }

  private createBoot(primary: number, accent: number): THREE.Group {
    const grp = new THREE.Group();
    const upperMat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.45 });
    const accentMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.35 });
    this.bootAccentMats.push(accentMat);
    const sockMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f2, roughness: 0.85 });

    // Lower shin/sock
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.062, 0.36, 12), sockMat);
    sock.position.set(0, 0.22, 0.06);
    sock.castShadow = true;
    grp.add(sock);

    // Boot body
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.09, 0.29), upperMat);
    shoe.position.set(0, 0.045, -0.04);
    shoe.castShadow = true;
    grp.add(shoe);

    // Bright forefoot strike zone stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.032, 0.14), accentMat);
    stripe.position.set(0, 0.06, -0.08);
    grp.add(stripe);

    return grp;
  }

  reset(x: number, z: number, yaw = 0, pitch = -0.15): void {
    this.pos.set(x, 0, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = pitch;
    this.stamina = 1.0;
    this.isSprinting = false;
    this.kickAnim = 0;
    this.chargeWindup = 0;
    this.fovPunch = 0;
    this.cameraRecoilPitch = 0;
    this.speedBoostTimer = 0;
    this.shakeTimer = 0;
  }

  triggerKickAnim(power: number): void {
    this.kickAnim = 1.0;
    this.fovPunch = Math.max(this.fovPunch, PLAYER.KICK_FOV_PUNCH * (0.5 + 0.5 * power));
    this.cameraRecoilPitch = Math.max(this.cameraRecoilPitch, 0.022 * (0.4 + power));
  }

  setChargeWindup(ratio: number): void {
    this.chargeWindup = Math.max(0, Math.min(1, ratio));
  }

  getForward(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  getRight(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  private skillAnimTimer = 0;
  private skillAnimDuration = 0.42;
  private speedBoostTimer = 0;
  private speedBoostDuration = 1.65;
  private shakeTimer = 0;

  triggerDispossessShake(intensity = 1.0): void {
    this.shakeTimer = Math.max(this.shakeTimer, 0.28 * intensity);
    this.fovPunch = Math.min(this.fovPunch, -3.5 * intensity);
    this.cameraRecoilPitch = Math.max(this.cameraRecoilPitch, 0.032 * intensity);
  }

  triggerSkillAnim(duration: number): void {
    this.skillAnimDuration = Math.max(0.2, duration);
    this.skillAnimTimer = this.skillAnimDuration;
    this.fovPunch = Math.max(this.fovPunch, 2.8);
  }

  /** Grants real temporary free-steering sprint boost (used by 치달 / knock-on sprint!) */
  triggerSpeedBoost(duration = 1.65): void {
    this.speedBoostDuration = duration;
    this.speedBoostTimer = duration;
    this.fovPunch = Math.max(this.fovPunch, 5.5);
  }

  getSpeedBoostRatio(): number {
    if (this.speedBoostTimer <= 0) return 0;
    return Math.min(1, this.speedBoostTimer / this.speedBoostDuration);
  }

  update(
    dt: number,
    input: InputState,
    camera: THREE.PerspectiveCamera,
    speedStat: number,
    hasBall: boolean,
    allowMove: boolean,
    skillOffset?: { yaw: number; pitch: number; roll: number; height: number; fovBoost: number }
  ): void {
    if (this.speedBoostTimer > 0) {
      this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    }

    // 1. Always process head look deltas when active (drag right -> yaw decreases -> look right)
    this.yaw -= input.lookDeltaX;
    this.pitch -= input.lookDeltaY;
    this.pitch = Math.max(PLAYER.MIN_PITCH, Math.min(PLAYER.MAX_PITCH, this.pitch));

    // 2. Movement physics (suppressed when a skill move is driving player choreography)
    // Strong tangible stat curve: 60 = 1.0x, 80 = 1.20x, 95 = 1.35x!
    const statBonus = Math.max(0.88, 1 + ((speedStat - 60) / 100) * 1.0);
    const staminaDrainScale = Math.max(0.55, 1 - ((speedStat - 60) / 100) * 1.1);
    const moving = Math.hypot(input.forward, input.right) > 0.05;
    const boosting = this.speedBoostTimer > 0;

    if (allowMove && moving && (input.sprint || boosting) && (this.stamina > 0.06 || boosting)) {
      this.isSprinting = true;
      if (!boosting) {
        this.stamina = Math.max(0, this.stamina - PLAYER.STAMINA_DRAIN_PER_SEC * staminaDrainScale * dt);
      }
    } else if (allowMove) {
      this.isSprinting = false;
      const regenRate = moving ? PLAYER.STAMINA_REGEN_PER_SEC * 0.55 : PLAYER.STAMINA_REGEN_PER_SEC;
      this.stamina = Math.min(1, this.stamina + regenRate * dt);
    }

    this.getForward(this.forwardVec);
    this.getRight(this.rightVec);

    if (allowMove) {
      const baseSpeed = this.isSprinting ? PLAYER.SPRINT_SPEED : PLAYER.WALK_SPEED;
      const boostFactor = boosting ? 1.42 : 1.0;
      const targetSpeed =
        baseSpeed * statBonus * boostFactor * (hasBall && !boosting ? PLAYER.DRIBBLE_SPEED_FACTOR : 1.0);
      const wishX = this.forwardVec.x * input.forward + this.rightVec.x * input.right;
      const wishZ = this.forwardVec.z * input.forward + this.rightVec.z * input.right;
      const wishLen = Math.hypot(wishX, wishZ);
      const tvx = wishLen > 0 ? (wishX / wishLen) * targetSpeed : 0;
      const tvz = wishLen > 0 ? (wishZ / wishLen) * targetSpeed : 0;

      const rate = wishLen > 0 ? (boosting ? PLAYER.ACCEL * 1.4 : PLAYER.ACCEL) : PLAYER.DECEL;
      const alpha = Math.min(1, rate * dt);
      this.vel.x += (tvx - this.vel.x) * alpha;
      this.vel.z += (tvz - this.vel.z) * alpha;

      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;
    }

    // 3. Camera head bob, skill offset, & FOV punch
    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (allowMove && hSpeed > 0.4) {
      this.bobTime += dt * (4.8 + hSpeed * 0.92);
    }
    const bobAmp = allowMove ? Math.min(1, hSpeed / 6.0) * (this.isSprinting ? 0.048 : 0.028) : 0;
    const bobY = Math.sin(this.bobTime * 2) * bobAmp;
    const bobX = Math.cos(this.bobTime) * bobAmp * 0.55;

    if (this.fovPunch > 0) {
      this.fovPunch = Math.max(0, this.fovPunch - dt * 11);
    } else if (this.fovPunch < 0) {
      this.fovPunch = Math.min(0, this.fovPunch + dt * 11);
    }
    this.cameraRecoilPitch = Math.max(0, this.cameraRecoilPitch - dt * 0.14);

    let shakeX = 0;
    let shakeRoll = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const decay = Math.min(1, this.shakeTimer / 0.24);
      const osc = Math.sin(this.shakeTimer * 68);
      shakeX = osc * 0.08 * decay;
      shakeRoll = osc * 0.042 * decay;
    }

    const sYaw = skillOffset?.yaw ?? 0;
    const sPitch = skillOffset?.pitch ?? 0;
    const sRoll = skillOffset?.roll ?? 0;
    const sHeight = skillOffset?.height ?? 0;
    const sFov = skillOffset?.fovBoost ?? 0;

    const targetFov =
      (this.isSprinting ? PLAYER.SPRINT_FOV : PLAYER.BASE_FOV) + this.fovPunch + sFov;
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 10);
    if (Math.abs(camera.fov - this.currentFov) > 0.02) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }

    camera.position.set(
      this.pos.x + this.rightVec.x * (bobX + shakeX),
      PLAYER.EYE_HEIGHT + bobY + sHeight,
      this.pos.z + this.rightVec.z * (bobX + shakeX)
    );
    camera.rotation.set(this.pitch + this.cameraRecoilPitch + sPitch, this.yaw + sYaw, sRoll + shakeRoll);

    // 4. Sync visible 3D boots with stride, skill choreography, charge windup & kick swing
    this.bodyGroup.position.set(this.pos.x, 0, this.pos.z);
    this.bodyGroup.rotation.y = this.yaw + sYaw;

    if (this.skillAnimTimer > 0) {
      this.skillAnimTimer = Math.max(0, this.skillAnimTimer - dt);
      const st = 1 - this.skillAnimTimer / this.skillAnimDuration;
      const flutter = Math.sin(st * Math.PI * 3);
      const lift = Math.sin(st * Math.PI);
      this.leftBoot.position.set(-0.22 - flutter * 0.08, 0.06 + lift * 0.12, -0.34 - flutter * 0.24);
      this.leftBoot.rotation.x = flutter * 0.7;
      this.rightBoot.position.set(0.22 + flutter * 0.08, 0.06 + lift * 0.14, -0.34 + flutter * 0.24);
      this.rightBoot.rotation.x = -flutter * 0.7;
      return;
    }

    const stride = Math.sin(this.bobTime) * Math.min(0.24, hSpeed * 0.032);
    const kickBoot = this.preferredFoot === 'left' ? this.leftBoot : this.rightBoot;
    const plantBoot = this.preferredFoot === 'left' ? this.rightBoot : this.leftBoot;
    const kickSideX = this.preferredFoot === 'left' ? -1 : 1;

    plantBoot.position.set(
      -0.22 * kickSideX,
      0.015 + Math.max(0, -stride * 0.18),
      -0.32 + stride
    );
    plantBoot.rotation.x = stride * 0.9;

    if (this.kickAnim > 0) {
      this.kickAnim = Math.max(0, this.kickAnim - dt * 4.4);
      const swing = Math.sin(this.kickAnim * Math.PI);
      kickBoot.position.set(0.18 * kickSideX, 0.06 + swing * 0.24, -0.38 - swing * 0.52);
      kickBoot.rotation.x = -swing * 0.85;
    } else if (this.chargeWindup > 0.02) {
      kickBoot.position.set(
        0.24 * kickSideX,
        0.04 + this.chargeWindup * 0.18,
        -0.28 + this.chargeWindup * 0.34
      );
      kickBoot.rotation.x = this.chargeWindup * 0.72;
    } else {
      kickBoot.position.set(
        0.22 * kickSideX,
        0.015 + Math.max(0, stride * 0.18),
        -0.32 - stride
      );
      kickBoot.rotation.x = -stride * 0.9;
    }
  }
}
