import * as THREE from 'three';
import { BALL } from '../core/constants';
import type { SkillMoveId } from '../core/types';
import type { SoccerBall } from '../entities/ball';
import type { PlayerController } from '../entities/player';

export interface SkillMoveMeta {
  id: SkillMoveId;
  keyLabel: string;
  code: string;
  name: string;
  shortName: string;
  duration: number;
  cooldown: number;
  staminaCost: number;
  styleXp: number;
}

export const SKILL_MOVES: SkillMoveMeta[] = [
  {
    id: 'roulette',
    keyLabel: ',',
    code: 'Comma',
    name: '룰렛 (Roulette)',
    shortName: '룰렛',
    duration: 0.48,
    cooldown: 0.3,
    staminaCost: 0.13,
    styleXp: 15,
  },
  {
    id: 'croqueta',
    keyLabel: '.',
    code: 'Period',
    name: '라 크로케타 (La Croqueta)',
    shortName: '라 크로케타',
    duration: 0.38,
    cooldown: 0.24,
    staminaCost: 0.1,
    styleXp: 12,
  },
  {
    id: 'elastico',
    keyLabel: '/',
    code: 'Slash',
    name: '플립플랩 (Elastico)',
    shortName: '플립플랩',
    duration: 0.44,
    cooldown: 0.28,
    staminaCost: 0.12,
    styleXp: 16,
  },
  {
    id: 'ronaldo_chop',
    keyLabel: ';',
    code: 'Semicolon',
    name: '호날두 촙 (Ronaldo Chop)',
    shortName: '호날두 촙',
    duration: 0.42,
    cooldown: 0.28,
    staminaCost: 0.12,
    styleXp: 16,
  },
  {
    id: 'rainbow',
    keyLabel: "'",
    code: 'Quote',
    name: '레인보우 플릭 (Rainbow Flick)',
    shortName: '레인보우',
    duration: 0.54,
    cooldown: 0.45,
    staminaCost: 0.16,
    styleXp: 20,
  },
  {
    id: 'knock_on',
    keyLabel: 'K',
    code: 'KeyK',
    name: '치달 (Knock-on Sprint)',
    shortName: '치달',
    duration: 0.4,
    cooldown: 0.35,
    staminaCost: 0.14,
    styleXp: 14,
  },
  {
    id: 'stepover',
    keyLabel: 'L',
    code: 'KeyL',
    name: '헛다리 (Stepover)',
    shortName: '헛다리',
    duration: 0.46,
    cooldown: 0.25,
    staminaCost: 0.11,
    styleXp: 15,
  },
];

export function getSkillMeta(id: SkillMoveId): SkillMoveMeta {
  return SKILL_MOVES.find((s) => s.id === id) ?? SKILL_MOVES[0];
}

export interface CameraSkillOffset {
  yaw: number;
  pitch: number;
  roll: number;
  height: number;
  fovBoost: number;
}

/**
 * First-person skill move executor with realistic ball arcs, player lunge motion,
 * camera spin/roll/hop offsets, and diegetic boot animations.
 */
export class SkillMoveSystem {
  private activeMeta: SkillMoveMeta | null = null;
  private elapsed = 0;
  private cooldownTimer = 0;
  private side: 1 | -1 = 1; // alternates automatically or follows A/D strafe input
  private sprintBoost = false;
  private rainbowLaunched = false;
  private prevSide: 1 | -1 = -1;

  private readonly startPlayerPos = new THREE.Vector3();
  private readonly startBallOffset = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly prevBallPos = new THREE.Vector3();

  private cameraOffset: CameraSkillOffset = {
    yaw: 0,
    pitch: 0,
    roll: 0,
    height: 0,
    fovBoost: 0,
  };

  get isActive(): boolean {
    return this.activeMeta !== null;
  }

  get activeId(): SkillMoveId | null {
    return this.activeMeta?.id ?? null;
  }

  get activeName(): string | null {
    return this.activeMeta?.name ?? null;
  }

  get cooldownRatio(): number {
    if (!this.activeMeta && this.cooldownTimer <= 0) return 0;
    return Math.min(1, Math.max(0, this.cooldownTimer / 0.45));
  }

  reset(): void {
    this.activeMeta = null;
    this.elapsed = 0;
    this.cooldownTimer = 0;
    this.rainbowLaunched = false;
    this.clearCameraOffset();
  }

  private clearCameraOffset(): void {
    this.cameraOffset.yaw = 0;
    this.cameraOffset.pitch = 0;
    this.cameraOffset.roll = 0;
    this.cameraOffset.height = 0;
    this.cameraOffset.fovBoost = 0;
  }

  getCameraOffset(): CameraSkillOffset {
    return this.cameraOffset;
  }

  /**
   * Attempts to trigger a skill move. Returns meta if triggered, or null if cooling/out-of-range/no stamina.
   */
  tryTrigger(
    id: SkillMoveId,
    player: PlayerController,
    ball: SoccerBall,
    strafeRight: number,
    sprinting: boolean
  ): { ok: true; meta: SkillMoveMeta } | { ok: false; reason: string } {
    if (this.activeMeta) return { ok: false, reason: '' };
    if (this.cooldownTimer > 0) return { ok: false, reason: '' };

    const dist = Math.hypot(ball.pos.x - player.pos.x, ball.pos.z - player.pos.z);
    if (dist > BALL.KICK_RADIUS + 0.35 || ball.pos.y > 1.0) {
      return { ok: false, reason: '공 가까이에서 개인기를 쓰세요 (R: 공 가져오기)' };
    }

    const meta = getSkillMeta(id);
    if (player.stamina < meta.staminaCost * 0.65) {
      return { ok: false, reason: '스태미나가 부족합니다' };
    }

    // Determine lateral cut direction (respects A/D strafe, else alternates!)
    if (Math.abs(strafeRight) > 0.25) {
      this.side = strafeRight > 0 ? 1 : -1;
    } else {
      this.side = this.prevSide === 1 ? -1 : 1;
    }
    this.prevSide = this.side;

    this.elapsed = 0;
    this.sprintBoost = sprinting;
    this.rainbowLaunched = false;
    this.startPlayerPos.copy(player.pos);
    this.fwd.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    this.right.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
    this.startBallOffset.set(
      ball.pos.x - player.pos.x,
      ball.pos.y,
      ball.pos.z - player.pos.z
    );
    this.prevBallPos.copy(ball.pos);

    player.stamina = Math.max(0, player.stamina - meta.staminaCost);

    // 치달 (Knock-on Sprint) is instant: punch ball forward and immediately give free-steering speed boost!
    if (id === 'knock_on') {
      const speed = sprinting ? 14.2 : 12.2;
      const diag = Math.abs(strafeRight) > 0.2 ? strafeRight * 0.22 : 0;
      const dx = this.fwd.x + this.right.x * diag;
      const dz = this.fwd.z + this.right.z * diag;
      const dl = Math.hypot(dx, dz) || 1;
      ball.vel.set((dx / dl) * speed, 0.45, (dz / dl) * speed);
      ball.spin.set((dz / dl) * 9, 0, -(dx / dl) * 9);
      ball.kickCooldown = 0.28;
      player.triggerSpeedBoost(sprinting ? 1.85 : 1.55);
      player.triggerKickAnim(0.45);
      this.cooldownTimer = meta.cooldown;
      return { ok: true, meta };
    }

    this.activeMeta = meta;
    ball.kickCooldown = 0.08;
    return { ok: true, meta };
  }

  /**
   * Advances active skill move choreography.
   * Returns true while overriding ball physics cleanly (except Rainbow Flick once launched!).
   */
  update(dt: number, player: PlayerController, ball: SoccerBall): boolean {
    if (this.cooldownTimer > 0) {
      this.cooldownTimer = Math.max(0, this.cooldownTimer - dt);
    }

    if (!this.activeMeta) {
      // Smoothly damp any lingering camera offset back to zero
      this.cameraOffset.yaw *= Math.max(0, 1 - dt * 16);
      this.cameraOffset.pitch *= Math.max(0, 1 - dt * 16);
      this.cameraOffset.roll *= Math.max(0, 1 - dt * 14);
      this.cameraOffset.height *= Math.max(0, 1 - dt * 14);
      this.cameraOffset.fovBoost *= Math.max(0, 1 - dt * 10);
      return false;
    }

    this.elapsed += dt;
    const t = Math.min(1, this.elapsed / this.activeMeta.duration);
    const easeOut = 1 - Math.pow(1 - t, 2.4);
    const easeInOut = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const burst = this.sprintBoost ? 1.18 : 1.0;
    const s = this.side;

    // Remember previous position to derive velocity for realistic ball roll & momentum
    this.prevBallPos.copy(ball.pos);
    let overrideBall = true;

    let pFwd = 0;
    let pRight = 0;
    let bFwd = 1.55;
    let bRight = 0;
    let bY = BALL.RADIUS;

    switch (this.activeMeta.id) {
      case 'roulette': {
        // Maradona 360° Roulette: full smooth spin + close drag around the body + forward burst
        pFwd = easeOut * 3.1 * burst;
        pRight = Math.sin(t * Math.PI) * 0.42 * s;

        // Ball orbits cleanly from front -> opposite side -> back foot -> burst ahead
        const orbit = easeInOut * Math.PI * 2;
        const radius = 0.62 + easeOut * 1.1;
        bFwd = pFwd + Math.cos(orbit) * (0.65 + t * 0.9);
        bRight = pRight - Math.sin(orbit) * radius * s * (1 - t * 0.72);
        bY = BALL.RADIUS + Math.sin(t * Math.PI) * 0.08;

        this.cameraOffset.yaw = easeInOut * Math.PI * 2 * s;
        this.cameraOffset.roll = Math.sin(t * Math.PI) * 0.08 * s;
        this.cameraOffset.pitch = Math.sin(t * Math.PI) * -0.05;
        this.cameraOffset.height = Math.sin(t * Math.PI) * 0.04;
        this.cameraOffset.fovBoost = Math.sin(t * Math.PI) * 4.5;
        break;
      }

      case 'croqueta': {
        // La Croqueta: snappy sideways double-touch across body, dodging cones cleanly!
        const lateralSnap = Math.sin(Math.min(1, t * 1.2) * (Math.PI / 2));
        pFwd = easeOut * 2.55 * burst;
        pRight = lateralSnap * 1.45 * s;

        // Ball whips across sideways first, then bursts straight ahead
        const ballLat = t < 0.48
          ? (t / 0.48) * 1.48 * s
          : (1.48 + (t - 0.48) * 0.1) * s;
        bFwd = pFwd + 1.42 + t * 0.35;
        bRight = ballLat;
        bY = BALL.RADIUS + Math.sin(t * Math.PI * 2) * 0.045;

        this.cameraOffset.yaw = Math.sin(t * Math.PI) * -0.1 * s;
        this.cameraOffset.roll = Math.sin(t * Math.PI) * -0.11 * s;
        this.cameraOffset.height = Math.sin(t * Math.PI) * 0.05;
        this.cameraOffset.fovBoost = Math.sin(t * Math.PI) * 3.8;
        break;
      }

      case 'elastico': {
        // Flip-Flap (Elastico): fast fake OUT to one side, then lightning whip IN opposite side!
        const fakeOut = t < 0.44
          ? Math.sin((t / 0.44) * (Math.PI / 2))
          : Math.cos(((t - 0.44) / 0.56) * Math.PI);
        const snapIn = t < 0.44
          ? 0
          : Math.pow((t - 0.44) / 0.56, 0.72);

        pFwd = easeOut * 3.05 * burst;
        pRight = (fakeOut * 0.42 - snapIn * 1.22) * s;

        bFwd = pFwd + 1.52 + t * 0.35;
        bRight = (fakeOut * 1.18 - snapIn * 1.55) * s;
        bY = BALL.RADIUS + Math.sin(Math.min(1, t * 2) * Math.PI) * 0.06;

        this.cameraOffset.yaw = (snapIn * 0.16 - fakeOut * 0.09) * s;
        this.cameraOffset.roll = (snapIn * 0.12 - fakeOut * 0.1) * s;
        this.cameraOffset.fovBoost = Math.sin(t * Math.PI) * 5.2;
        break;
      }

      case 'ronaldo_chop': {
        // Ronaldo Chop: mid-stride hop, crisp 50° diagonal heel cut behind standing leg!
        const hop = Math.sin(t * Math.PI);
        const cutCurve = Math.pow(t, 0.85);
        pFwd = easeOut * 2.15 * burst;
        pRight = cutCurve * 1.75 * s;

        // Sharp instant lateral chop right as player jumps
        bFwd = pFwd + (1.28 + cutCurve * 0.42);
        bRight = (0.15 + Math.pow(t, 0.62) * 1.95) * s;
        bY = BALL.RADIUS + hop * 0.12;

        this.cameraOffset.height = hop * 0.22;
        this.cameraOffset.roll = hop * -0.14 * s;
        this.cameraOffset.yaw = cutCurve * -0.22 * s; // glances toward diagonal cut exit
        this.cameraOffset.fovBoost = hop * 4.2;
        break;
      }

      case 'rainbow': {
        // Rainbow Flick: dip & heel flick launching ball HIGH over front cones in a soaring arc!
        const arc = Math.sin(t * Math.PI);
        pFwd = easeOut * 3.15 * burst;
        pRight = 0;

        this.cameraOffset.pitch = t < 0.28
          ? -(t / 0.28) * 0.09
          : -0.09 + ((t - 0.28) / 0.72) * 0.22 * Math.sin(t * Math.PI);
        this.cameraOffset.height = arc * 0.14;
        this.cameraOffset.fovBoost = arc * 5.5;

        // Launch real parabolic ball trajectory at t = 0.22 so physics takes over cleanly over cones!
        if (!this.rainbowLaunched && t >= 0.22) {
          this.rainbowLaunched = true;
          const speed = this.sprintBoost ? 10.6 : 9.1;
          ball.vel.set(this.fwd.x * speed, 7.6, this.fwd.z * speed);
          ball.spin.set(this.fwd.z * -14, 0, this.fwd.x * 14); // authentic backspin
          ball.kickCooldown = 0.34;
        }

        if (!this.rainbowLaunched) {
          // Pull ball slightly back right between heels before flick!
          bFwd = pFwd + (1.35 - (t / 0.22) * 0.95);
          bRight = 0;
          bY = BALL.RADIUS + (t / 0.22) * 0.28;
        } else {
          overrideBall = false;
        }
        break;
      }

      case 'knock_on': {
        // 치달 (Knock-on Sprint): punches the ball far ahead & launches player in blazing sprint!
        pFwd = Math.pow(t, 0.85) * 4.4 * burst;
        pRight = Math.sin(t * Math.PI) * 0.25 * s;

        this.cameraOffset.fovBoost = Math.sin(t * Math.PI) * 8.5;
        this.cameraOffset.pitch = Math.sin(t * Math.PI) * -0.04;
        this.cameraOffset.height = Math.sin(t * Math.PI * 2) * 0.045;

        // Immediately launch ball straight ahead fast along the turf/diagonal!
        if (!this.rainbowLaunched && t >= 0.08) {
          this.rainbowLaunched = true;
          const speed = this.sprintBoost ? 14.5 : 12.6;
          const diagRight = 0.08 * s;
          ball.vel.set(
            (this.fwd.x + this.right.x * diagRight) * speed,
            0.35,
            (this.fwd.z + this.right.z * diagRight) * speed
          );
          ball.spin.set(this.fwd.z * 8, 0, -this.fwd.x * 8);
          ball.kickCooldown = 0.28;
        }

        if (!this.rainbowLaunched) {
          bFwd = pFwd + 1.45;
          bRight = 0;
          bY = BALL.RADIUS;
        } else {
          overrideBall = false;
        }
        break;
      }

      case 'stepover': {
        // 헛다리 (Stepover / Scissors): rapid left-right body sway over stationary/rolling ball, then sharp explosive exit!
        const swayPhase = t < 0.62 ? t / 0.62 : 1;
        const exitPhase = t < 0.62 ? 0 : (t - 0.62) / 0.38;
        const feintSway = Math.sin(swayPhase * Math.PI * 2) * 0.55 * s;

        pFwd = (t * 1.15 + Math.pow(exitPhase, 0.8) * 2.25) * burst;
        pRight = feintSway * (1 - exitPhase * 0.4) + Math.pow(exitPhase, 0.85) * 1.18 * s;

        // Ball rolls gently during scissor weave, then bursts diagonally out!
        bFwd = pFwd + 1.48 + exitPhase * 0.38;
        bRight = Math.pow(exitPhase, 0.85) * 1.18 * s;
        bY = BALL.RADIUS + Math.sin(exitPhase * Math.PI) * 0.05;

        this.cameraOffset.roll = feintSway * -0.15 + Math.sin(exitPhase * Math.PI) * 0.08 * s;
        this.cameraOffset.yaw = Math.sin(swayPhase * Math.PI * 2) * 0.09 * s;
        this.cameraOffset.height = Math.abs(Math.sin(swayPhase * Math.PI * 2)) * 0.05;
        this.cameraOffset.fovBoost = exitPhase * 5.2;
        break;
      }
    }

    // Apply player lunge motion
    player.pos.set(
      this.startPlayerPos.x + this.fwd.x * pFwd + this.right.x * pRight,
      0,
      this.startPlayerPos.z + this.fwd.z * pFwd + this.right.z * pRight
    );
    player.vel.set(
      this.fwd.x * (pFwd / Math.max(0.05, this.elapsed)) * 0.65,
      0,
      this.fwd.z * (pFwd / Math.max(0.05, this.elapsed)) * 0.65
    );

    if (overrideBall) {
      ball.pos.set(
        this.startPlayerPos.x + this.fwd.x * bFwd + this.right.x * bRight,
        bY,
        this.startPlayerPos.z + this.fwd.z * bFwd + this.right.z * bRight
      );
      if (dt > 0.0001) {
        ball.vel.set(
          (ball.pos.x - this.prevBallPos.x) / dt,
          (ball.pos.y - this.prevBallPos.y) / dt,
          (ball.pos.z - this.prevBallPos.z) / dt
        );
      }
    }

    // Finish skill move cleanly with gentle forward roll momentum
    if (t >= 1) {
      const finishedMeta = this.activeMeta;
      // For non-ball-launch ground skills, cap exit velocity so ball stays nicely dribbleable right ahead
      if (finishedMeta.id !== 'rainbow' && finishedMeta.id !== 'knock_on') {
        const exitSpeed = this.sprintBoost ? 6.8 : 5.1;
        ball.vel.set(
          this.fwd.x * exitSpeed + this.right.x * this.side * 0.6,
          0,
          this.fwd.z * exitSpeed + this.right.z * this.side * 0.6
        );
      }
      // Bake Ronaldo chop subtle glance angle? Keep manual yaw intact so player keeps full aim control!
      this.cooldownTimer = finishedMeta.cooldown;
      this.activeMeta = null;
      this.clearCameraOffset();
    }

    return overrideBall;
  }
}
