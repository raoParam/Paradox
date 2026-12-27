import { normalizeVector } from './collision.ts';
import type { PlayerInput } from './types.ts';

/**
 * Unified keyboard + simultaneous multitouch input state.
 * Action triggers are latched until consumed by a fixed simulation tick so no tap is ever dropped.
 */
export class InputController {
  private keys = new Set<string>();
  private touchMoveX = 0;
  private touchMoveY = 0;
  private attackQueued = false;
  private dashQueued = false;
  private attackHeldTouch = false;
  private dashHeldTouch = false;

  // Independent pointer IDs enable simultaneous joystick + attack + dash multitouch
  private joystickPointerId: number | null = null;
  private attackPointerIds = new Set<number>();
  private dashPointerIds = new Set<number>();

  private onPauseToggle?: () => void;

  public setPauseCallback(cb: () => void): void {
    this.onPauseToggle = cb;
  }

  public readonly handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (code === 'Escape' || code === 'KeyP') {
      this.onPauseToggle?.();
      return;
    }

    this.keys.add(code);
    if (code === 'Space' || code === 'KeyJ' || code === 'KeyF') {
      this.attackQueued = true;
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyK') {
      this.dashQueued = true;
    }
  };

  public readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  public readonly handleBlur = (): void => {
    this.clearAll();
  };

  public setJoystickPointer(pointerId: number | null, dx: number, dy: number): void {
    this.joystickPointerId = pointerId;
    if (pointerId === null) {
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      return;
    }
    const n = normalizeVector(dx, dy);
    this.touchMoveX = n.x;
    this.touchMoveY = n.y;
  }

  public getJoystickPointerId(): number | null {
    return this.joystickPointerId;
  }

  public pressAttackPointer(pointerId: number): void {
    this.attackPointerIds.add(pointerId);
    this.attackHeldTouch = true;
    this.attackQueued = true;
  }

  public releaseAttackPointer(pointerId: number): void {
    this.attackPointerIds.delete(pointerId);
    this.attackHeldTouch = this.attackPointerIds.size > 0;
  }

  public pressDashPointer(pointerId: number): void {
    this.dashPointerIds.add(pointerId);
    this.dashHeldTouch = true;
    this.dashQueued = true;
  }

  public releaseDashPointer(pointerId: number): void {
    this.dashPointerIds.delete(pointerId);
    this.dashHeldTouch = this.dashPointerIds.size > 0;
  }

  public triggerAttack(): void {
    this.attackQueued = true;
  }

  public triggerDash(): void {
    this.dashQueued = true;
  }

  public isAttackActive(): boolean {
    return this.attackHeldTouch || this.keys.has('Space');
  }

  public isDashActive(): boolean {
    return this.dashHeldTouch || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  public consumeInput(): PlayerInput {
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;

    // Combine touch joystick and keyboard cleanly (touch takes priority when moved)
    let moveX = kx;
    let moveY = ky;
    if (Math.hypot(this.touchMoveX, this.touchMoveY) > 0.05) {
      moveX = this.touchMoveX;
      moveY = this.touchMoveY;
    }

    const norm = normalizeVector(moveX, moveY);
    const attackPressed = this.attackQueued;
    const dashPressed = this.dashQueued;
    this.attackQueued = false;
    this.dashQueued = false;

    return {
      moveX: norm.x,
      moveY: norm.y,
      attackPressed,
      dashPressed,
    };
  }

  public clearAll(): void {
    this.keys.clear();
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.attackQueued = false;
    this.dashQueued = false;
    this.attackHeldTouch = false;
    this.dashHeldTouch = false;
    this.joystickPointerId = null;
    this.attackPointerIds.clear();
    this.dashPointerIds.clear();
  }

  public attachWindowListeners(): () => void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    return () => {
      window.removeEventListener('keydown', this.handleKeyDown);
      window.removeEventListener('keyup', this.handleKeyUp);
      window.removeEventListener('blur', this.handleBlur);
    };
  }
}
