import * as THREE from 'three';
import { PLAYER } from '../core/constants';
import type { InputState, SkillMoveId, VolleyStyle } from '../core/types';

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
  maxStamina = 1.0;
  isSprinting = false;
  isShielding = false;
  exhausted = false;
  private volleyAnimTimer = 0;
  private volleyAnimDur = 0.52;
  private volleyStyle: VolleyStyle = 'volley';
  private shieldBrace = 0;

  // Juice / feedback state
  private bobTime = 0;
  private fovPunch = 0;
  private cameraRecoilPitch = 0;
  private kickAnim = 0; // 0..1 progress remaining (counts down from 1 to 0)
  private kickPower = 0.6;
  private kickStartWindup = 0;
  private dribbleTapSide: 1 | -1 = 1;
  /** Slightly longer replay timer for dribble touches so slow-mo replay clearly shows each foot poke */
  private replayDribbleTapTimer = 0;
  private readonly replayDribbleTapDur = 0.28;
  /** Separate longer 3rd-person replay kick timer (0.64s) so slow-mo replays always show the full shot swing! */
  private replayKickTimer = 0;
  private readonly replayKickDur = 0.64;
  private chargeWindup = 0; // 0..1 right boot pulls back while charging Space
  private currentFov = PLAYER.BASE_FOV;
  private sprintCrouch = 0; // smooth 0..1 lowered stance when sprinting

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

  setBootsVisible(visible: boolean): void {
    this.bodyGroup.visible = visible;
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
    this.maxStamina = 1.0;
    this.isSprinting = false;
    this.isShielding = false;
    this.shieldBrace = 0;
    this.volleyAnimTimer = 0;
    this.exhausted = false;
    this.kickAnim = 0;
    this.replayDribbleTapTimer = 0;
    this.replayKickTimer = 0;
    this.chargeWindup = 0;
    this.fovPunch = 0;
    this.cameraRecoilPitch = 0;
    this.speedBoostTimer = 0;
    this.shakeTimer = 0;
    this.tackleAnimTimer = 0;
    this.skillAnimTimer = 0;
    this.activeSkillAnimId = null;
    this.currentFov = PLAYER.BASE_FOV;
    this.sprintCrouch = 0;
    this.bobTime = 0;
  }

  triggerKickAnim(power: number): void {
    this.kickAnim = 1.0;
    this.kickPower = Math.max(0.45, Math.min(1.0, power));
    this.kickStartWindup = this.chargeWindup;
    this.replayDribbleTapTimer = 0;
    // Never let a trailing skill animation mask an explicit shot/pass swing in replay!
    this.skillAnimTimer = 0;
    this.activeSkillAnimId = null;
    this.replayKickTimer = this.replayKickDur;
    this.fovPunch = Math.max(this.fovPunch, PLAYER.KICK_FOV_PUNCH * (0.55 + 0.55 * power));
    this.cameraRecoilPitch = Math.max(this.cameraRecoilPitch, 0.032 * (0.45 + power));
  }

  /** Records alternating dribble foot touch for slow-mo replay without shaking 1st-person camera */
  triggerDribbleTap(side: 1 | -1, _isSprinting: boolean): void {
    if (this.kickAnim > 0.15 || this.skillAnimTimer > 0) return;
    this.replayDribbleTapTimer = this.replayDribbleTapDur;
    this.dribbleTapSide = side;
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
  private activeSkillAnimId: SkillMoveId | null = null;
  private activeSkillSide: 1 | -1 = 1;
  private speedBoostTimer = 0;
  private speedBoostDuration = 1.65;
  private shakeTimer = 0;
  private tackleAnimTimer = 0;

  triggerTackleAnim(): void {
    this.tackleAnimTimer = 0.36;
    this.fovPunch = Math.max(this.fovPunch, 3.8);
    this.cameraRecoilPitch = Math.max(this.cameraRecoilPitch, 0.025);
  }

  triggerDispossessShake(intensity = 1.0): void {
    this.shakeTimer = Math.max(this.shakeTimer, 0.28 * intensity);
    this.fovPunch = Math.min(this.fovPunch, -3.5 * intensity);
    this.cameraRecoilPitch = Math.max(this.cameraRecoilPitch, 0.032 * intensity);
  }

  triggerSkillAnim(duration: number, id?: SkillMoveId, side: 1 | -1 = 1): void {
    this.skillAnimDuration = Math.max(0.2, duration);
    this.skillAnimTimer = this.skillAnimDuration;
    this.activeSkillAnimId = id ?? null;
    this.activeSkillSide = side;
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

  triggerVolleyAnim(style: VolleyStyle, perfect: boolean): void {
    this.volleyStyle = style;
    this.volleyAnimDur = style === 'scissor' ? 0.68 : style === 'header' ? 0.48 : 0.54;
    this.volleyAnimTimer = this.volleyAnimDur;
    this.replayKickTimer = 0;
    this.skillAnimTimer = 0;
    this.activeSkillAnimId = null;
    this.fovPunch = Math.max(this.fovPunch, perfect ? 8.5 : 5.2);
    this.cameraRecoilPitch = Math.max(this.cameraRecoilPitch, style === 'scissor' ? 0.11 : 0.055);
  }

  /** Reports active skill, kick, volley, dribble touch, or tackle progress for faithful 3D Slow-Mo Replay playback! */
  getReplayActionState(): {
    action: 'none' | 'kick' | 'tackle' | 'dribble_tap' | VolleyStyle | SkillMoveId;
    progress: number;
    side: 1 | -1;
  } {
    if (this.volleyAnimTimer > 0) {
      return {
        action: this.volleyStyle,
        progress: Math.max(0, Math.min(1, 1 - this.volleyAnimTimer / this.volleyAnimDur)),
        side: this.preferredFoot === 'left' ? -1 : 1,
      };
    }
    if (this.replayKickTimer > 0) {
      return {
        action: 'kick',
        progress: Math.max(0, Math.min(1, 1 - this.replayKickTimer / this.replayKickDur)),
        side: this.preferredFoot === 'left' ? -1 : 1,
      };
    }
    if (this.skillAnimTimer > 0 && this.activeSkillAnimId) {
      return {
        action: this.activeSkillAnimId,
        progress: Math.max(0, Math.min(1, 1 - this.skillAnimTimer / this.skillAnimDuration)),
        side: this.activeSkillSide,
      };
    }
    if (this.tackleAnimTimer > 0) {
      return {
        action: 'tackle',
        progress: Math.max(0, Math.min(1, 1 - this.tackleAnimTimer / 0.36)),
        side: this.preferredFoot === 'left' ? -1 : 1,
      };
    }
    if (this.replayDribbleTapTimer > 0) {
      return {
        action: 'dribble_tap',
        progress: Math.max(0, Math.min(1, 1 - this.replayDribbleTapTimer / this.replayDribbleTapDur)),
        side: this.dribbleTapSide,
      };
    }
    return { action: 'none', progress: 0, side: this.preferredFoot === 'left' ? -1 : 1 };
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
    if (this.replayKickTimer > 0) {
      this.replayKickTimer = Math.max(0, this.replayKickTimer - dt);
    }
    if (this.replayDribbleTapTimer > 0) {
      this.replayDribbleTapTimer = Math.max(0, this.replayDribbleTapTimer - dt);
    }
    if (this.volleyAnimTimer > 0) {
      this.volleyAnimTimer = Math.max(0, this.volleyAnimTimer - dt);
    }
    this.isShielding = allowMove && input.shield && !this.exhausted;
    this.shieldBrace += ((this.isShielding ? 1 : 0) - this.shieldBrace) * Math.min(1, dt * 10);

    // 1. Always process head look deltas when active (drag right -> yaw decreases -> look right)
    this.yaw -= input.lookDeltaX;
    this.pitch -= input.lookDeltaY;
    this.pitch = Math.max(PLAYER.MIN_PITCH, Math.min(PLAYER.MAX_PITCH, this.pitch));

    // 2. Movement physics (suppressed when a skill move is driving player choreography)
    // Strong tangible stat curve: 60 = 1.0x, 80 = 1.20x, 95 = 1.35x!
    const statBonus = Math.max(0.88, 1 + ((speedStat - 60) / 100) * 1.0);
    const staminaDrainScale = Math.max(0.62, 1 - ((speedStat - 60) / 100) * 0.9);
    const moving = Math.hypot(input.forward, input.right) > 0.05;
    const boosting = this.speedBoostTimer > 0 && !this.exhausted;

    // Track exhaustion lock: once depleted, player must recover to 22% before sprinting again!
    if (this.stamina <= 0.01) {
      this.exhausted = true;
    } else if (this.exhausted && this.stamina >= PLAYER.EXHAUST_RECOVER_THRESHOLD) {
      this.exhausted = false;
    }

    if (allowMove && moving && ((input.sprint && !this.isShielding && !this.exhausted) || boosting)) {
      this.isSprinting = true;
      const drain = boosting ? PLAYER.STAMINA_DRAIN_PER_SEC * 0.45 : PLAYER.STAMINA_DRAIN_PER_SEC;
      this.stamina = Math.max(0, this.stamina - drain * staminaDrainScale * dt);
      if (this.stamina <= 0.01) {
        this.exhausted = true;
        this.speedBoostTimer = 0;
      }
    } else if (allowMove) {
      this.isSprinting = false;
      const regenRate = moving
        ? PLAYER.STAMINA_REGEN_PER_SEC * PLAYER.STAMINA_REGEN_MOVING_FACTOR
        : PLAYER.STAMINA_REGEN_PER_SEC;
      this.stamina = Math.min(this.maxStamina, this.stamina + regenRate * dt);
    }

    // Meaningful fatigue penalty when low on stamina
    const fatigueFactor =
      this.stamina < 0.28
        ? 0.74 + (this.stamina / 0.28) * 0.26
        : 1.0;

    this.getForward(this.forwardVec);
    this.getRight(this.rightVec);

    if (allowMove) {
      const baseSpeed = this.isSprinting ? PLAYER.SPRINT_SPEED : PLAYER.WALK_SPEED;
      const boostFactor = boosting ? 1.06 : 1.0;
      const targetSpeed =
        baseSpeed * statBonus * boostFactor * fatigueFactor * (this.isShielding ? 0.56 : 1.0) * (hasBall && !boosting ? PLAYER.DRIBBLE_SPEED_FACTOR : 1.0);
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

    // 3. Steady athletic sprint crouch (plus alive ready stance when waiting during highlight intro!)
    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (allowMove && hSpeed > 0.35) {
      this.bobTime += dt * (5.2 + hSpeed * 0.98);
    } else if (!allowMove) {
      this.bobTime += dt * 3.1;
    }
    const speedRatio = allowMove ? Math.min(1, hSpeed / 6.4) : 0;
    const sprintTarget = allowMove && this.isSprinting && hSpeed > 1.5 ? 1 : 0;
    this.sprintCrouch += (sprintTarget - this.sprintCrouch) * Math.min(1, dt * 8.5);
    const readyStance = allowMove ? 0 : 1;
    const crouchY = -this.sprintCrouch * 0.14 - readyStance * 0.055;
    const bobAmp = speedRatio * (this.isSprinting ? 0.036 : 0.022);
    const bobY = allowMove
      ? Math.sin(this.bobTime * 2) * bobAmp
      : Math.sin(this.bobTime * 1.6) * 0.014;
    const bobX = allowMove
      ? Math.cos(this.bobTime) * bobAmp * 0.35
      : Math.sin(this.bobTime * 0.85) * 0.022;
    const runRoll = allowMove
      ? (Math.cos(this.bobTime) * 0.004 * speedRatio) - input.right * 0.012 * speedRatio
      : Math.sin(this.bobTime * 0.85) * 0.008;
    const runPitchTilt = -this.sprintCrouch * 0.018 - readyStance * 0.012;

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

    let tackleDip = 0;
    let tackleRoll = 0;
    if (this.tackleAnimTimer > 0) {
      this.tackleAnimTimer = Math.max(0, this.tackleAnimTimer - dt);
      const tp = 1 - this.tackleAnimTimer / 0.36;
      const arc = Math.sin(tp * Math.PI);
      tackleDip = -arc * 0.42;
      tackleRoll = -arc * 0.09;
    }

    let volleyLift = 0;
    let volleyRoll = 0;
    let volleyPitch = 0;
    if (this.volleyAnimTimer > 0) {
      const vp = 1 - this.volleyAnimTimer / this.volleyAnimDur;
      const arc = Math.sin(vp * Math.PI);
      if (this.volleyStyle === 'scissor') {
        // Sideways scissor kick facing goal: dramatic lateral lean & snap forward (not overhead!)
        volleyLift = arc * 0.18;
        volleyRoll = (this.preferredFoot === 'left' ? -1 : 1) * arc * 0.42;
        volleyPitch = arc * 0.04;
      } else if (this.volleyStyle === 'header') {
        volleyLift = arc * 0.16;
        volleyPitch = -arc * 0.12;
      } else {
        volleyLift = arc * 0.09;
        volleyRoll = (this.preferredFoot === 'left' ? 1 : -1) * arc * 0.22;
        volleyPitch = arc * 0.06;
      }
    }

    const sYaw = skillOffset?.yaw ?? 0;
    const sPitch = (skillOffset?.pitch ?? 0) + volleyPitch;
    const sRoll = (skillOffset?.roll ?? 0) + tackleRoll + volleyRoll;
    const sHeight = (skillOffset?.height ?? 0) + tackleDip + volleyLift - this.shieldBrace * 0.16;
    const sFov = skillOffset?.fovBoost ?? 0;

    const possFovDelta = hasBall && !this.isSprinting ? PLAYER.POSSESSION_FOV_DELTA : 0;
    const targetFov =
      (this.isSprinting ? PLAYER.SPRINT_FOV : PLAYER.BASE_FOV) + this.fovPunch + sFov + possFovDelta;
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 9);
    if (Math.abs(camera.fov - this.currentFov) > 0.02) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }

    camera.position.set(
      this.pos.x + this.rightVec.x * (bobX + shakeX),
      PLAYER.EYE_HEIGHT + crouchY + bobY + sHeight,
      this.pos.z + this.rightVec.z * (bobX + shakeX)
    );
    camera.rotation.set(this.pitch + this.cameraRecoilPitch + sPitch + runPitchTilt, this.yaw + sYaw, sRoll + shakeRoll + runRoll);

    // 4. Sync visible 3D boots with stride, volley/scissor/header, skill choreography, charge windup & kick swing
    this.bodyGroup.position.set(this.pos.x, 0, this.pos.z);
    this.bodyGroup.rotation.y = this.yaw + sYaw;

    if (this.volleyAnimTimer > 0) {
      const vp = 1 - this.volleyAnimTimer / this.volleyAnimDur;
      const isLeft = this.preferredFoot === 'left';
      const domBoot = isLeft ? this.leftBoot : this.rightBoot;
      const offBoot = isLeft ? this.rightBoot : this.leftBoot;
      const sgn = isLeft ? -1 : 1;
      const whip = Math.sin(vp * Math.PI);
      const smooth = (x: number) => {
        const c = Math.max(0, Math.min(1, x));
        return c * c * (3 - 2 * c);
      };

      if (this.volleyStyle === 'scissor') {
        // Sideways scissor kick facing goal: sweeping lateral whip across hip height!
        const wind = smooth(vp / 0.3);
        const snap = vp > 0.28 ? smooth((vp - 0.28) / 0.32) : 0;
        const follow = vp > 0.6 ? smooth((vp - 0.6) / 0.4) : 0;
        const kickLift = (0.22 * wind + 0.36 * snap) * (1 - follow * 0.7);
        const offLift = (0.3 * wind * (1 - snap * 0.6)) * (1 - follow);
        domBoot.position.set(sgn * (0.32 + wind * 0.26 - snap * 0.68), 0.22 + kickLift, -0.32 + wind * 0.14 - snap * 0.64);
        domBoot.rotation.set(-0.98 * snap + 0.3 * wind, sgn * (-0.52 * wind + 0.88 * snap), sgn * 0.68 * whip);
        offBoot.position.set(-sgn * (0.2 + offLift * 0.12), 0.14 + offLift * 0.26, -0.28 + snap * 0.12);
        offBoot.rotation.set(-0.42 * offLift + 0.28 * snap, sgn * 0.14 * whip, -sgn * 0.26 * whip);
      } else if (this.volleyStyle === 'header') {
        // Towering leap with knees tucked beneath as you snap your forehead through the ball!
        const jump = whip;
        this.leftBoot.position.set(-0.2, 0.14 + jump * 0.22, -0.26 + jump * 0.14);
        this.rightBoot.position.set(0.2, 0.14 + jump * 0.22, -0.26 + jump * 0.14);
        this.leftBoot.rotation.set(0.38 * jump, 0, -0.06);
        this.rightBoot.rotation.set(0.38 * jump, 0, 0.06);
      } else {
        // Whipped side-volley sweep across the ball at hip height!
        const wind = vp < 0.32 ? smooth(vp / 0.32) : 1 - smooth((vp - 0.32) / 0.22);
        const strike = vp >= 0.28 ? Math.sin(Math.min(1, (vp - 0.28) / 0.72) * Math.PI) : 0;
        domBoot.position.set(sgn * (0.26 + wind * 0.34 - strike * 0.68), 0.26 + strike * 0.28, -0.32 + wind * 0.18 - strike * 0.62);
        domBoot.rotation.set(-0.92 * strike + 0.38 * wind, sgn * (-0.52 * wind + 0.85 * strike), sgn * (0.48 * whip));
        offBoot.position.set(-sgn * 0.24, 0.04 + strike * 0.06, -0.28);
        offBoot.rotation.set(-0.1 * strike, 0, 0);
      }
    } else if (this.skillAnimTimer > 0) {
      this.skillAnimTimer = Math.max(0, this.skillAnimTimer - dt);
      const st = 1 - this.skillAnimTimer / this.skillAnimDuration;
      const s = this.activeSkillSide; // +1 right, -1 left
      const domBoot = s > 0 ? this.rightBoot : this.leftBoot;
      const offBoot = s > 0 ? this.leftBoot : this.rightBoot;
      const domX = s > 0 ? 1 : -1;

      this.leftBoot.rotation.set(0, 0, 0);
      this.rightBoot.rotation.set(0, 0, 0);

      switch (this.activeSkillAnimId) {
        case 'roulette': {
          // Maradona 360°: drag sole back with first foot, pivot & push ball forward with second foot!
          if (st < 0.52) {
            const p = st / 0.52;
            const drag = Math.sin(p * Math.PI * 0.5);
            domBoot.position.set(domX * (0.2 - drag * 0.08), 0.12 + Math.sin(p * Math.PI) * 0.08, -0.58 + drag * 0.44);
            domBoot.rotation.set(0.45 * Math.sin(p * Math.PI), 0, 0);
            offBoot.position.set(-domX * 0.24, 0.02, -0.32 - drag * 0.14);
            offBoot.rotation.set(-0.18, domX * 0.22 * p, 0);
          } else {
            const p = (st - 0.52) / 0.48;
            const push = Math.sin(p * Math.PI);
            domBoot.position.set(domX * 0.22, 0.02, -0.22 + (1 - p) * 0.08);
            domBoot.rotation.set(0.15 * (1 - p), 0, 0);
            offBoot.position.set(-domX * (0.18 - push * 0.14), 0.08 + push * 0.14, -0.22 - push * 0.58);
            offBoot.rotation.set(-0.55 * push, -domX * 0.35 * push, 0);
          }
          break;
        }
        case 'croqueta': {
          // La Croqueta: inside foot slides ball across laterally -> opposite foot knocks forward!
          if (st < 0.48) {
            const p = st / 0.48;
            const sweep = Math.sin(p * Math.PI);
            offBoot.position.set(-domX * (0.24 - sweep * 0.36), 0.05 + sweep * 0.1, -0.44 - sweep * 0.14);
            offBoot.rotation.set(-0.22 * sweep, domX * 0.72 * sweep, -domX * 0.22 * sweep);
            domBoot.position.set(domX * (0.24 + sweep * 0.08), 0.02, -0.28);
            domBoot.rotation.set(0.1, 0, 0);
          } else {
            const p = (st - 0.48) / 0.52;
            const punch = Math.sin(p * Math.PI);
            domBoot.position.set(domX * (0.16 - punch * 0.16), 0.06 + punch * 0.12, -0.34 - punch * 0.48);
            domBoot.rotation.set(-0.5 * punch, -domX * 0.48 * punch, domX * 0.16 * punch);
            offBoot.position.set(-domX * 0.22, 0.02, -0.3 + p * 0.04);
          }
          break;
        }
        case 'elastico': {
          // Flip-Flap: fake OUT with outside laces, then snap sharply IN with inside arch!
          if (st < 0.44) {
            const p = st / 0.44;
            const out = Math.sin(p * Math.PI * 0.5);
            domBoot.position.set(domX * (0.18 + out * 0.28), 0.07 + Math.sin(p * Math.PI) * 0.09, -0.42 - out * 0.14);
            domBoot.rotation.set(-0.24 * out, -domX * 0.55 * out, domX * 0.25 * out);
            offBoot.position.set(-domX * 0.24, 0.02, -0.3);
          } else {
            const p = (st - 0.44) / 0.56;
            const whip = Math.sin(p * Math.PI * 0.5);
            domBoot.position.set(domX * (0.46 - whip * 0.62), 0.09 + Math.sin(p * Math.PI) * 0.1, -0.52 - Math.sin(p * Math.PI) * 0.26);
            domBoot.rotation.set(-0.42 * whip, domX * 0.85 * whip, -domX * 0.28 * whip);
            offBoot.position.set(-domX * 0.28, 0.02, -0.26);
          }
          break;
        }
        case 'ronaldo_chop': {
          // Ronaldo Chop: mid-air hop, chopping heel sweeps BEHIND the standing leg!
          const hop = Math.sin(st * Math.PI);
          offBoot.position.set(-domX * 0.18, 0.05 + hop * 0.24, -0.46 - hop * 0.08);
          offBoot.rotation.set(-0.2 * hop, 0, 0);
          domBoot.position.set(domX * (0.28 - hop * 0.54), 0.08 + hop * 0.26, -0.24 + hop * 0.12);
          domBoot.rotation.set(0.32 * hop, domX * 0.92 * hop, -domX * 0.35 * hop);
          break;
        }
        case 'rainbow': {
          // Rainbow Flick: clamp heels together pulling ball back, then soaring heel kick UP & OVER!
          if (st < 0.28) {
            const p = st / 0.28;
            this.leftBoot.position.set(-0.2 + p * 0.1, 0.03 + p * 0.06, -0.32 + p * 0.18);
            this.rightBoot.position.set(0.2 - p * 0.1, 0.03 + p * 0.06, -0.32 + p * 0.18);
            this.leftBoot.rotation.set(0.35 * p, 0.2 * p, 0);
            this.rightBoot.rotation.set(0.35 * p, -0.2 * p, 0);
          } else {
            const p = (st - 0.28) / 0.72;
            const flick = Math.sin(p * Math.PI);
            domBoot.position.set(domX * 0.12, 0.08 + flick * 0.44, -0.18 - flick * 0.58);
            domBoot.rotation.set(-1.1 * flick, 0, 0);
            offBoot.position.set(-domX * 0.2, 0.03 + flick * 0.14, -0.38 - flick * 0.1);
            offBoot.rotation.set(-0.2 * flick, 0, 0);
          }
          break;
        }
        case 'stepover': {
          // Scissors / Stepover: rapid circular sweeps over the ball (L then R), then explosive cut!
          if (st < 0.62) {
            const p = st / 0.62;
            const a1 = Math.min(1, p * 2) * Math.PI;
            const a2 = Math.max(0, p * 2 - 1) * Math.PI;
            const lArcX = Math.sin(a1) * 0.26;
            const lArcY = Math.sin(a1) * 0.2;
            const lArcZ = -Math.sin(a1) * 0.34;
            const rArcX = Math.sin(a2) * 0.26;
            const rArcY = Math.sin(a2) * 0.2;
            const rArcZ = -Math.sin(a2) * 0.34;
            offBoot.position.set(-domX * (0.14 + lArcX), 0.04 + lArcY, -0.32 + lArcZ);
            offBoot.rotation.set(-0.4 * Math.sin(a1), -domX * 0.45 * Math.sin(a1), 0);
            domBoot.position.set(domX * (0.14 + rArcX), 0.04 + rArcY, -0.32 + rArcZ);
            domBoot.rotation.set(-0.4 * Math.sin(a2), domX * 0.45 * Math.sin(a2), 0);
          } else {
            const p = (st - 0.62) / 0.38;
            const burst = Math.sin(p * Math.PI);
            domBoot.position.set(domX * (0.2 + burst * 0.24), 0.06 + burst * 0.1, -0.34 - burst * 0.52);
            domBoot.rotation.set(-0.55 * burst, -domX * 0.5 * burst, domX * 0.2 * burst);
            offBoot.position.set(-domX * 0.22, 0.02, -0.3);
          }
          break;
        }
        default: {
          // Crisp knock-on punch forward
          const swing = Math.sin(st * Math.PI);
          domBoot.position.set(domX * 0.2, 0.06 + swing * 0.2, -0.34 - swing * 0.55);
          domBoot.rotation.set(-0.75 * swing, 0, 0);
          offBoot.position.set(-domX * 0.22, 0.02, -0.3);
          break;
        }
      }

      if (this.skillAnimTimer === 0) {
        this.activeSkillAnimId = null;
        this.leftBoot.rotation.set(0, 0, 0);
        this.rightBoot.rotation.set(0, 0, 0);
      }
      return;
    }

    // Keep yaw/roll clean outside skill animations
    this.leftBoot.rotation.y = 0;
    this.leftBoot.rotation.z = 0;
    this.rightBoot.rotation.y = 0;
    this.rightBoot.rotation.z = 0;

    const stride = Math.sin(this.bobTime) * Math.min(0.42, hSpeed * 0.054);
    const kickBoot = this.preferredFoot === 'left' ? this.leftBoot : this.rightBoot;
    const plantBoot = this.preferredFoot === 'left' ? this.rightBoot : this.leftBoot;
    const kickSideX = this.preferredFoot === 'left' ? -1 : 1;

    plantBoot.position.set(
      -0.22 * kickSideX,
      0.015 + Math.max(0, -stride * 0.34),
      -0.30 + stride
    );
    plantBoot.rotation.x = stride * 1.18;

    if (this.kickAnim > 0) {
      this.kickAnim = Math.max(0, this.kickAnim - dt * 2.25); // ~0.44s punchy full swing!
      const p = 1 - this.kickAnim;
      const amp = 0.78 + this.kickPower * 0.36;
      const smooth = (t: number) => {
        const c = Math.max(0, Math.min(1, t));
        return c * c * (3 - 2 * c);
      };

      // 3-phase full-arc kick: big wind-up back -> explosive whip forward -> high follow-through settle!
      let bz = -0.32;
      let by = 0.04;
      let brx = 0;
      const windupBack = Math.max(0.75 * amp, this.kickStartWindup);
      if (p < 0.28) {
        const e = smooth(p / 0.28);
        const cur = this.kickStartWindup + (windupBack - this.kickStartWindup) * e;
        bz = -0.24 + cur * 0.68;
        by = 0.05 + cur * 0.42;
        brx = cur * 1.24;
      } else if (p < 0.56) {
        const e = smooth((p - 0.28) / 0.28);
        const startZ = -0.24 + windupBack * 0.68;
        const startY = 0.05 + windupBack * 0.42;
        const startRx = windupBack * 1.24;
        const endZ = -0.38 - 0.78 * amp;
        const endY = 0.08 + 0.46 * amp;
        const endRx = -1.32 * amp;
        bz = startZ + (endZ - startZ) * e;
        by = startY + (endY - startY) * e + Math.sin(e * Math.PI) * 0.06;
        brx = startRx + (endRx - startRx) * e;
      } else {
        const e = smooth((p - 0.56) / 0.44);
        bz = (-0.38 - 0.78 * amp) * (1 - e) + -0.32 * e;
        by = (0.08 + 0.46 * amp) * (1 - e) + 0.02 * e;
        brx = -1.32 * amp * (1 - e);
      }

      kickBoot.position.set(0.18 * kickSideX, by, bz);
      kickBoot.rotation.x = brx;
      // Ground/brace plant boot firmly during the swing
      plantBoot.position.set(-0.26 * kickSideX, 0.015, -0.26);
      plantBoot.rotation.x = 0.08;
    } else if (this.chargeWindup > 0.02) {
      kickBoot.position.set(
        0.26 * kickSideX,
        0.05 + this.chargeWindup * 0.40,
        -0.22 + this.chargeWindup * 0.62
      );
      kickBoot.rotation.x = this.chargeWindup * 1.26;
    } else if (!allowMove && hSpeed < 0.25) {
      // Athletic staggered ready stance while anticipating a highlight cross or pass!
      const shift = Math.sin(this.bobTime * 1.15);
      const bounce = Math.abs(Math.sin(this.bobTime * 1.9));
      kickBoot.position.set(0.24 * kickSideX, 0.015 + Math.max(0, shift) * 0.045 + bounce * 0.015, -0.22);
      kickBoot.rotation.x = 0.14 + Math.max(0, shift) * 0.12;
      plantBoot.position.set(-0.24 * kickSideX, 0.015 + Math.max(0, -shift) * 0.045 + bounce * 0.015, -0.4);
      plantBoot.rotation.x = -0.12 - Math.max(0, -shift) * 0.1;
    } else {
      kickBoot.position.set(
        0.22 * kickSideX,
        0.015 + Math.max(0, stride * 0.34),
        -0.30 - stride
      );
      kickBoot.rotation.x = -stride * 1.18;
    }
  }
}
