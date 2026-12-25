import type { InputState, SkillMoveId } from './types';

const SKILL_KEY_MAP: Record<string, SkillMoveId> = {
  Comma: 'roulette',
  Period: 'croqueta',
  Slash: 'elastico',
  Semicolon: 'ronaldo_chop',
  Quote: 'rainbow',
  KeyK: 'knock_on',
  KeyL: 'stepover',
};

/**
 * Unified input handler supporting:
 * - Keyboard: WASD / Arrows, Shift sprint, Space pass/shoot (tap vs hold), R reset ball
 * - Skill moves (non-WASD): Shift + , . / ; ' (also works directly with , . / ; ')
 * - Mouse Look: BOTH Pointer Lock (when engaged) AND direct click-and-drag fallback
 * - Touch Look: Direct finger drag anywhere on canvas (multi-touch safe via pointerId)
 * - Virtual controls hook for mobile thumbstick / shoot button / skill buttons
 */
export class InputManager {
  private readonly keys = new Set<string>();
  private readonly canvas: HTMLCanvasElement;
  private lookEnabled = false;
  private pointerLocked = false;

  // Drag-look tracking (mouse drag or touch drag)
  private activeLookPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pendingLookX = 0;
  private pendingLookY = 0;

  // Space / Shoot charging
  private keySpaceDown = false;
  private virtualShootDown = false;
  private prevChargeDown = false;
  private chargeDuration = 0;

  // Virtual touch controls
  private virtualMoveX = 0;
  private virtualMoveY = 0;
  private virtualSprint = false;
  private virtualCurve = 0;
  private latchedCurve = 0;
  private pendingResetBall = false;
  private pendingCallPass = false;
  private pendingLoftPass = false;
  private pendingSkill: SkillMoveId | null = null;

  private readonly isTouchDevice: boolean;
  private readonly onPauseToggle?: () => void;
  private readonly onFirstInteract?: () => void;

  // Sensitivities
  private readonly mouseLockSens = 0.0022;
  private readonly dragMouseSens = 0.0044;
  private readonly dragTouchSens = 0.0052;

  constructor(
    canvas: HTMLCanvasElement,
    callbacks?: { onPauseToggle?: () => void; onFirstInteract?: () => void }
  ) {
    this.canvas = canvas;
    this.onPauseToggle = callbacks?.onPauseToggle;
    this.onFirstInteract = callbacks?.onFirstInteract;
    this.isTouchDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);

    this.bindEvents();
  }

  setLookEnabled(enabled: boolean): void {
    this.lookEnabled = enabled;
    if (!enabled) {
      this.activeLookPointerId = null;
      this.pendingLookX = 0;
      this.pendingLookY = 0;
      this.keySpaceDown = false;
      this.virtualShootDown = false;
      this.virtualCurve = 0;
      this.latchedCurve = 0;
      this.chargeDuration = 0;
      this.prevChargeDown = false;
      this.pendingSkill = null;
      this.pendingCallPass = false;
      this.pendingLoftPass = false;
      if (document.pointerLockElement === this.canvas) {
        try {
          document.exitPointerLock();
        } catch {
          // ignore
        }
      }
    }
  }

  requestPointerLock(): void {
    if (this.isTouchDevice) return;
    if (document.pointerLockElement === this.canvas) return;
    try {
      const maybePromise = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          // Fallback to click-drag look silently
        });
      }
    } catch {
      // Fallback to click-drag look silently
    }
  }

  setVirtualMove(x: number, y: number): void {
    this.virtualMoveX = Math.max(-1, Math.min(1, x));
    this.virtualMoveY = Math.max(-1, Math.min(1, y));
  }

  setVirtualShoot(pressed: boolean): void {
    this.virtualShootDown = pressed;
    if (!pressed) {
      // Keep virtualCurve for this release tick; cleared after sample consumes chargeJustReleased
    }
  }

  setVirtualCurve(dir: number): void {
    this.virtualCurve = Math.max(-1, Math.min(1, dir));
  }

  setVirtualSprint(pressed: boolean): void {
    this.virtualSprint = pressed;
  }

  triggerResetBall(): void {
    this.pendingResetBall = true;
  }

  triggerCallPass(): void {
    this.pendingCallPass = true;
  }

  triggerLoftPass(): void {
    this.pendingLoftPass = true;
  }

  triggerSkill(id: SkillMoveId): void {
    this.pendingSkill = id;
  }

  private isTypingElement(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('pointerlockerror', this.handlePointerLockError);

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('dblclick', this.handleDoubleClick);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.isTypingElement(e.target)) return;
    this.onFirstInteract?.();

    const code = e.code;
    const skillId = SKILL_KEY_MAP[code];

    if (
      this.lookEnabled &&
      (code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        skillId !== undefined)
    ) {
      e.preventDefault();
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (!e.repeat) {
        this.onPauseToggle?.();
      }
      return;
    }

    this.keys.add(code);

    if (code === 'Space' && !e.repeat && this.lookEnabled) {
      this.keySpaceDown = true;
    }

    if (code === 'KeyR' && !e.repeat && this.lookEnabled) {
      this.pendingResetBall = true;
    }

    if (code === 'KeyF' && !e.repeat && this.lookEnabled) {
      this.pendingCallPass = true;
    }

    if ((code === 'KeyC' || code === 'KeyX') && !e.repeat && this.lookEnabled) {
      this.pendingLoftPass = true;
    }

    if (skillId && !e.repeat && this.lookEnabled) {
      this.pendingSkill = skillId;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'Space') {
      this.keySpaceDown = false;
    }
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.keySpaceDown = false;
    this.virtualShootDown = false;
    this.activeLookPointerId = null;
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
  };

  private handlePointerLockError = (): void => {
    this.pointerLocked = false;
  };

  private handleDoubleClick = (): void => {
    // Double-click desktop canvas engages true FPS pointer lock
    if (this.lookEnabled && !this.isTouchDevice) {
      this.requestPointerLock();
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (!this.lookEnabled) return;
    this.onFirstInteract?.();

    // Start drag look (works seamlessly for both mouse drag and touch drag)
    if (this.activeLookPointerId === null && (e.pointerType !== 'mouse' || e.button === 0 || e.button === 2)) {
      this.activeLookPointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.lookEnabled) return;

    // 1. Pointer Lock mode (standard mouse look)
    if (this.pointerLocked) {
      this.pendingLookX += e.movementX * this.mouseLockSens;
      this.pendingLookY += e.movementY * this.mouseLockSens;
      return;
    }

    // 2. Direct click-drag or touch-drag mode
    if (this.activeLookPointerId === e.pointerId) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      const sens = e.pointerType === 'touch' ? this.dragTouchSens : this.dragMouseSens;
      this.pendingLookX += dx * sens;
      this.pendingLookY += dy * sens;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.activeLookPointerId === e.pointerId) {
      this.activeLookPointerId = null;
    }
  };

  sample(dt: number): InputState {
    let forward = this.virtualMoveY;
    let right = this.virtualMoveX;

    if (this.keys.has('KeyW')) forward += 1;
    if (this.keys.has('KeyS')) forward -= 1;
    if (this.keys.has('KeyD')) right += 1;
    if (this.keys.has('KeyA')) right -= 1;

    // Arrow keys rotate camera view smoothly (WASD handles movement)
    if (this.lookEnabled) {
      const arrowYawSpeed = 2.35; // rad/s
      const arrowPitchSpeed = 1.6;
      if (this.keys.has('ArrowLeft')) this.pendingLookX -= arrowYawSpeed * dt;
      if (this.keys.has('ArrowRight')) this.pendingLookX += arrowYawSpeed * dt;
      if (this.keys.has('ArrowUp')) this.pendingLookY -= arrowPitchSpeed * dt;
      if (this.keys.has('ArrowDown')) this.pendingLookY += arrowPitchSpeed * dt;
    }

    // Normalize diagonal movement
    const mag = Math.hypot(forward, right);
    if (mag > 1) {
      forward /= mag;
      right /= mag;
    }

    const sprint =
      this.virtualSprint || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    // Dedicated curl controls: Q = left curl (-1), E = right curl (+1), or mobile shoot-swipe!
    // Latch curve direction if pressed at ANY moment during charge so finesse shots feel effortless.
    let liveCurve = this.virtualCurve;
    if (this.keys.has('KeyQ')) liveCurve = -1;
    if (this.keys.has('KeyE')) liveCurve = 1;

    const chargePressed = this.keySpaceDown || this.virtualShootDown;
    const chargeJustPressed = chargePressed && !this.prevChargeDown;
    const chargeJustReleased = !chargePressed && this.prevChargeDown;

    if (chargePressed) {
      this.chargeDuration += dt;
      if (liveCurve !== 0) {
        this.latchedCurve = liveCurve;
      }
    }
    const curveDir = liveCurve !== 0 ? liveCurve : chargeJustReleased ? this.latchedCurve : 0;
    const releasedDuration = chargeJustReleased ? this.chargeDuration : 0;
    if (!chargePressed) {
      this.chargeDuration = 0;
    }
    this.prevChargeDown = chargePressed;

    const state: InputState = {
      forward,
      right,
      sprint,
      curveDir,
      lookDeltaX: this.pendingLookX,
      lookDeltaY: this.pendingLookY,
      chargePressed,
      chargeJustPressed,
      chargeJustReleased,
      chargeDuration: chargeJustReleased ? releasedDuration : this.chargeDuration,
      resetBallPressed: this.pendingResetBall,
      callPassPressed: this.pendingCallPass,
      loftPassPressed: this.pendingLoftPass,
      skillRequested: this.pendingSkill,
      pointerLocked: this.pointerLocked,
      isTouchDevice: this.isTouchDevice,
    };

    this.pendingLookX = 0;
    this.pendingLookY = 0;
    this.pendingResetBall = false;
    this.pendingCallPass = false;
    this.pendingLoftPass = false;
    this.pendingSkill = null;
    if (chargeJustReleased) {
      this.virtualCurve = 0;
      this.latchedCurve = 0;
    }

    return state;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('pointerlockerror', this.handlePointerLockError);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('dblclick', this.handleDoubleClick);
  }
}
