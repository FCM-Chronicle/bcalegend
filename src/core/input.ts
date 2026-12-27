import type { InputState, SkillMoveId } from './types';

const SKILL_KEY_MAP: Record<string, SkillMoveId> = {
  // Ergonomic left-hand WASD cluster (primary)
  Digit1: 'roulette',
  Digit2: 'croqueta',
  Digit3: 'elastico',
  Digit4: 'ronaldo_chop',
  Digit5: 'rainbow',
  KeyZ: 'knock_on',
  KeyX: 'stepover',
  // Legacy right-hand aliases kept for compatibility
  Comma: 'roulette',
  Period: 'croqueta',
  Slash: 'elastico',
  Semicolon: 'ronaldo_chop',
  Quote: 'rainbow',
  KeyK: 'knock_on',
  KeyL: 'stepover',
};

/**
 * Unified input handler designed for ergonomic Left-hand WASD + Right-hand Mouse play:
 * - Left hand (home on WASD):
 *   - WASD move, Shift sprint, Space ground pass/shoot (backup)
 *   - Q / E curve left / right (finesse curl)
 *   - F call for pass, C loft pass/cross, R recall ball (training)
 *   - Z knock-on sprint (치달), X stepover (헛다리), 1-5 skill moves
 * - Right hand (mouse):
 *   - Pointer directly controls camera look (auto Pointer Lock + direct hover-look fallback)
 *   - Left Click (LMB) ground pass (tap) / power shoot (hold)
 *   - Right Click (RMB) loft pass / cross
 *   - Middle Click (MMB) call for pass
 * - Touch devices keep virtual joystick + drag-look untouched.
 */
export class InputManager {
  private readonly keys = new Set<string>();
  private readonly canvas: HTMLCanvasElement;
  private lookEnabled = false;
  private pointerLocked = false;
  private pointerLockFailed = false;

  // Touch drag-look & desktop unlocked hover-look tracking
  private activeTouchLookId: number | null = null;
  private lastTouchX = 0;
  private lastTouchY = 0;
  private lastTouchTime = 0;
  private hoverLastX: number | null = null;
  private hoverLastY: number | null = null;
  private pendingLookX = 0;
  private pendingLookY = 0;

  // Pass / Shoot charging (Space OR LMB OR Touch Shoot)
  private keySpaceDown = false;
  private mouseShootDown = false;
  private virtualShootDown = false;
  private prevChargeDown = false;
  private chargeDuration = 0;

  // Loft pass / Cross charging (C OR RMB OR Touch Loft)
  private keyLoftDown = false;
  private mouseLoftDown = false;
  private virtualLoftDown = false;
  private prevLoftDown = false;
  private loftChargeDuration = 0;
  private pendingTackle = false;

  // Virtual touch controls
  private virtualMoveX = 0;
  private virtualMoveY = 0;
  private virtualSprint = false;
  private virtualCurve = 0;
  private latchedCurve = 0;
  private pendingResetBall = false;
  private pendingCallPass = false;
  private pendingTriggerRun = false;
  private pendingLoftPass = false;
  private pendingSkill: SkillMoveId | null = null;

  private readonly isTouchDevice: boolean;
  private readonly onPauseToggle?: () => void;
  private readonly onFirstInteract?: () => void;

  // Base sensitivities scaled by user preference
  private sensitivityMult = 1.0;
  private readonly baseMouseLockSens = 0.0022;
  private readonly baseHoverMouseSens = 0.0038;
  private readonly dragTouchSens = 0.0058;

  constructor(
    canvas: HTMLCanvasElement,
    callbacks?: { onPauseToggle?: () => void; onFirstInteract?: () => void },
    initialSensitivity = 1.0
  ) {
    this.canvas = canvas;
    this.onPauseToggle = callbacks?.onPauseToggle;
    this.onFirstInteract = callbacks?.onFirstInteract;
    this.sensitivityMult = Math.max(0.4, Math.min(2.2, initialSensitivity));
    this.isTouchDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);

    this.bindEvents();
  }

  setMouseSensitivity(mult: number): void {
    this.sensitivityMult = Math.max(0.4, Math.min(2.2, mult));
  }

  getMouseSensitivity(): number {
    return this.sensitivityMult;
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  setLookEnabled(enabled: boolean): void {
    this.lookEnabled = enabled;
    if (!enabled) {
      this.activeTouchLookId = null;
      this.hoverLastX = null;
      this.hoverLastY = null;
      this.pendingLookX = 0;
      this.pendingLookY = 0;
      this.keySpaceDown = false;
      this.mouseShootDown = false;
      this.virtualShootDown = false;
      this.keyLoftDown = false;
      this.mouseLoftDown = false;
      this.virtualLoftDown = false;
      this.virtualCurve = 0;
      this.latchedCurve = 0;
      this.chargeDuration = 0;
      this.prevChargeDown = false;
      this.loftChargeDuration = 0;
      this.prevLoftDown = false;
      this.pendingSkill = null;
      this.pendingCallPass = false;
      this.pendingTriggerRun = false;
      this.pendingLoftPass = false;
      this.pendingTackle = false;
      if (document.pointerLockElement === this.canvas) {
        try {
          document.exitPointerLock();
        } catch {
          // ignore
        }
      }
    } else {
      if (document.activeElement instanceof HTMLElement && !this.isTypingElement(document.activeElement)) {
        document.activeElement.blur();
      }
      this.hoverLastX = null;
      this.hoverLastY = null;
    }
  }

  requestPointerLock(): void {
    if (this.isTouchDevice) return;
    if (document.pointerLockElement === this.canvas) return;
    if (typeof this.canvas.requestPointerLock !== 'function') {
      this.pointerLockFailed = true;
      return;
    }
    try {
      const maybePromise = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          this.pointerLockFailed = true;
        });
      }
    } catch {
      this.pointerLockFailed = true;
    }
  }

  setVirtualMove(x: number, y: number): void {
    this.virtualMoveX = Math.max(-1, Math.min(1, x));
    this.virtualMoveY = Math.max(-1, Math.min(1, y));
  }

  setVirtualShoot(pressed: boolean): void {
    this.virtualShootDown = pressed;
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

  triggerRun(): void {
    this.pendingTriggerRun = true;
  }

  triggerLoftPass(): void {
    this.pendingLoftPass = true;
  }

  setVirtualLoft(pressed: boolean): void {
    this.virtualLoftDown = pressed;
  }

  promoteVirtualShootToLoft(): void {
    if (this.virtualShootDown) {
      this.virtualShootDown = false;
      this.prevChargeDown = false;
      this.loftChargeDuration = this.chargeDuration;
      this.chargeDuration = 0;
      this.virtualLoftDown = true;
      this.prevLoftDown = true;
    }
  }

  cancelVirtualShoot(): void {
    this.virtualShootDown = false;
    this.prevChargeDown = false;
    this.chargeDuration = 0;
    this.virtualCurve = 0;
    this.latchedCurve = 0;
  }

  triggerTackle(): void {
    this.pendingTackle = true;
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
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('pointerlockerror', this.handlePointerLockError);

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    this.canvas.addEventListener('pointerenter', this.handlePointerEnter);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('keyup', this.handleKeyUp, { passive: false });
  }

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleMouseDown = (e: MouseEvent): void => {
    // Prevent browser auto-scroll icon on Middle Mouse Button click during play
    if (this.lookEnabled && e.button === 1) {
      e.preventDefault();
    }
  };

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

    if (code === 'KeyF' && !e.repeat && this.lookEnabled) {
      this.pendingCallPass = true;
    }

    if (code === 'KeyT' && !e.repeat && this.lookEnabled) {
      this.pendingTriggerRun = true;
    }

    if (code === 'KeyC' && !e.repeat && this.lookEnabled) {
      this.keyLoftDown = true;
    }

    if (code === 'KeyV' && !e.repeat && this.lookEnabled) {
      this.pendingTackle = true;
    }

    if (skillId && !e.repeat && this.lookEnabled) {
      this.pendingSkill = skillId;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'Space' && this.lookEnabled && !this.isTypingElement(e.target)) {
      e.preventDefault();
      this.keySpaceDown = false;
    } else if (e.code === 'Space') {
      this.keySpaceDown = false;
    }
    if (e.code === 'KeyC') {
      this.keyLoftDown = false;
    }
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.keySpaceDown = false;
    this.mouseShootDown = false;
    this.virtualShootDown = false;
    this.keyLoftDown = false;
    this.mouseLoftDown = false;
    this.virtualLoftDown = false;
    this.activeTouchLookId = null;
    this.hoverLastX = null;
    this.hoverLastY = null;
    this.latchedCurve = 0;
    this.virtualCurve = 0;
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    this.hoverLastX = null;
    this.hoverLastY = null;
    if (this.pointerLocked) {
      this.pointerLockFailed = false;
    } else {
      // Avoid sticky mouse button charges if user exited pointer lock mid-hold
      this.mouseShootDown = false;
      this.mouseLoftDown = false;
      this.latchedCurve = 0;
    }
  };

  private handlePointerLockError = (): void => {
    this.pointerLocked = false;
    this.pointerLockFailed = true;
  };

  private handlePointerEnter = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') {
      this.hoverLastX = e.clientX;
      this.hoverLastY = e.clientY;
    }
  };

  private handlePointerLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') {
      this.hoverLastX = null;
      this.hoverLastY = null;
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (!this.lookEnabled) return;
    this.onFirstInteract?.();

    // Touch devices keep direct finger drag-look
    if (e.pointerType === 'touch') {
      if (this.activeTouchLookId === null) {
        this.activeTouchLookId = e.pointerId;
        this.lastTouchX = e.clientX;
        this.lastTouchY = e.clientY;
        this.lastTouchTime = performance.now();
      }
      return;
    }

    // Desktop mouse: first click engages true FPS Pointer Lock without firing an accidental kick
    if (!this.isTouchDevice && !this.pointerLocked && !this.pointerLockFailed) {
      this.requestPointerLock();
      this.hoverLastX = e.clientX;
      this.hoverLastY = e.clientY;
      return;
    }

    // Locked (or lock-unavailable fallback): Right hand mouse directly triggers kicks, pass call, & tackle!
    if (e.button === 0) {
      this.mouseShootDown = true;
    } else if (e.button === 2) {
      this.mouseLoftDown = true;
    } else if (e.button === 1) {
      e.preventDefault();
      this.pendingCallPass = true;
    } else if (e.button === 3 || e.button === 4) {
      e.preventDefault();
      this.pendingTackle = true;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.lookEnabled) return;

    // 1. Pointer Lock mode: true 1:1 mouse-pointer camera view
    if (this.pointerLocked) {
      this.pendingLookX += e.movementX * this.baseMouseLockSens * this.sensitivityMult;
      this.pendingLookY += e.movementY * this.baseMouseLockSens * this.sensitivityMult;
      return;
    }

    // 2. Touch drag look with velocity-based flick acceleration & sensitivity scaling
    if (e.pointerType === 'touch') {
      if (this.activeTouchLookId === e.pointerId) {
        const dx = e.clientX - this.lastTouchX;
        const dy = e.clientY - this.lastTouchY;
        const now = performance.now();
        const elapsedMs = Math.max(4, Math.min(80, now - this.lastTouchTime));
        this.lastTouchX = e.clientX;
        this.lastTouchY = e.clientY;
        this.lastTouchTime = now;

        const speedPxPerMs = Math.hypot(dx, dy) / elapsedMs;
        const yawBoost = 1 + Math.min(1.0, Math.max(0, speedPxPerMs - 0.35) * 0.55);
        const pitchBoost = 1 + (yawBoost - 1) * 0.45;
        const sens = this.dragTouchSens * this.sensitivityMult;

        this.pendingLookX += dx * sens * yawBoost;
        this.pendingLookY += dy * sens * pitchBoost;
      }
      return;
    }

    // 3. Direct mouse-pointer look fallback (no button hold needed!) when cursor is on the canvas
    if (e.target !== this.canvas) {
      this.hoverLastX = null;
      this.hoverLastY = null;
      return;
    }

    if (this.hoverLastX === null || this.hoverLastY === null) {
      this.hoverLastX = e.clientX;
      this.hoverLastY = e.clientY;
      return;
    }

    const dx = e.clientX - this.hoverLastX;
    const dy = e.clientY - this.hoverLastY;
    this.hoverLastX = e.clientX;
    this.hoverLastY = e.clientY;

    // Clamp single-frame jumps (e.g. cursor re-entry)
    const clampedDx = Math.max(-80, Math.min(80, dx));
    const clampedDy = Math.max(-80, Math.min(80, dy));
    this.pendingLookX += clampedDx * this.baseHoverMouseSens * this.sensitivityMult;
    this.pendingLookY += clampedDy * this.baseHoverMouseSens * this.sensitivityMult;
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      if (this.activeTouchLookId === e.pointerId) {
        this.activeTouchLookId = null;
      }
      return;
    }
    if (e.button === 0) {
      this.mouseShootDown = false;
    } else if (e.button === 2) {
      this.mouseLoftDown = false;
    }
  };

  sample(dt: number): InputState {
    let forward = this.virtualMoveY;
    let right = this.virtualMoveX;

    if (this.keys.has('KeyW')) forward += 1;
    if (this.keys.has('KeyS')) forward -= 1;
    if (this.keys.has('KeyD')) right += 1;
    if (this.keys.has('KeyA')) right -= 1;

    // Optional keyboard arrow look fallback
    if (this.lookEnabled) {
      const arrowYawSpeed = 2.35;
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

    // Curve controls right beside WASD: Q = left curl (-1), E = right curl (+1)
    let liveCurve = this.virtualCurve;
    if (this.keys.has('KeyQ')) liveCurve = -1;
    if (this.keys.has('KeyE')) liveCurve = 1;
    const shieldHeld = this.keys.has('KeyG') || this.keys.has('KeyB');

    const chargePressed = this.keySpaceDown || this.mouseShootDown || this.virtualShootDown;
    const chargeJustPressed = chargePressed && !this.prevChargeDown;
    const chargeJustReleased = !chargePressed && this.prevChargeDown;

    if (chargePressed) {
      this.chargeDuration += dt;
      if (liveCurve !== 0) {
        this.latchedCurve = liveCurve;
      }
    }
    const releasedDuration = chargeJustReleased ? this.chargeDuration : 0;
    if (!chargePressed) {
      this.chargeDuration = 0;
    }
    this.prevChargeDown = chargePressed;

    const loftPressed = this.keyLoftDown || this.mouseLoftDown || this.virtualLoftDown;
    const loftJustReleased = !loftPressed && this.prevLoftDown;
    if (loftPressed) {
      this.loftChargeDuration += dt;
      if (liveCurve !== 0) {
        this.latchedCurve = liveCurve;
      }
    }
    const releasedLoftDuration = loftJustReleased ? this.loftChargeDuration : 0;
    if (!loftPressed) {
      this.loftChargeDuration = 0;
    }
    this.prevLoftDown = loftPressed;

    const curveDir =
      liveCurve !== 0 ? liveCurve : chargeJustReleased || loftJustReleased ? this.latchedCurve : 0;

    const state: InputState = {
      forward,
      right,
      sprint,
      shield: shieldHeld,
      curveDir,
      lookDeltaX: this.pendingLookX,
      lookDeltaY: this.pendingLookY,
      chargePressed,
      chargeJustPressed,
      chargeJustReleased,
      chargeDuration: chargeJustReleased ? releasedDuration : this.chargeDuration,
      resetBallPressed: this.pendingResetBall,
      callPassPressed: this.pendingCallPass,
      triggerRunPressed: this.pendingTriggerRun,
      loftPassPressed: this.pendingLoftPass,
      loftCharging: loftPressed,
      loftJustReleased,
      loftDuration: loftJustReleased ? releasedLoftDuration : this.loftChargeDuration,
      tacklePressed: this.pendingTackle,
      skillRequested: this.pendingSkill,
      pointerLocked: this.pointerLocked,
      isTouchDevice: this.isTouchDevice,
    };

    this.pendingLookX = 0;
    this.pendingLookY = 0;
    this.pendingResetBall = false;
    this.pendingCallPass = false;
    this.pendingTriggerRun = false;
    this.pendingLoftPass = false;
    this.pendingTackle = false;
    this.pendingSkill = null;
    if (chargeJustReleased || loftJustReleased) {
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
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    this.canvas.removeEventListener('pointerenter', this.handlePointerEnter);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }
}
