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
  private abilityQueued = false;
  private attackHeldTouch = false;
  private dashHeldTouch = false;
  private abilityHeldTouch = false;

  // Independent pointer IDs enable simultaneous joystick + pulse + dash + ability multitouch
  private joystickPointerId: number | null = null;
  private attackPointerIds = new Set<number>();
  private dashPointerIds = new Set<number>();
  private abilityPointerIds = new Set<number>();

  private onPauseToggle?: () => void;
  private onCardShortcut?: (index: number) => void;

  public setPauseCallback(cb: () => void): void {
    this.onPauseToggle = cb;
  }

  public setCardShortcutCallback(cb: (index: number) => void): void {
    this.onCardShortcut = cb;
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

    if (code === 'Digit1') this.onCardShortcut?.(0);
    if (code === 'Digit2') this.onCardShortcut?.(1);
    if (code === 'Digit3') this.onCardShortcut?.(2);

    this.keys.add(code);
    if (code === 'Space' || code === 'KeyJ' || code === 'KeyF') {
      this.attackQueued = true;
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyK') {
      this.dashQueued = true;
    }
    if (code === 'KeyE' || code === 'KeyQ' || code === 'KeyL') {
      this.abilityQueued = true;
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

  public pressAbilityPointer(pointerId: number): void {
    this.abilityPointerIds.add(pointerId);
    this.abilityHeldTouch = true;
    this.abilityQueued = true;
  }

  public releaseAbilityPointer(pointerId: number): void {
    this.abilityPointerIds.delete(pointerId);
    this.abilityHeldTouch = this.abilityPointerIds.size > 0;
  }

  public isAttackActive(): boolean {
    return this.attackHeldTouch || this.keys.has('Space');
  }

  public isDashActive(): boolean {
    return this.dashHeldTouch || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  public isAbilityActive(): boolean {
    return this.abilityHeldTouch || this.keys.has('KeyE') || this.keys.has('KeyQ');
  }

  public consumeInput(): PlayerInput {
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;

    let moveX = kx;
    let moveY = ky;
    if (Math.hypot(this.touchMoveX, this.touchMoveY) > 0.05) {
      moveX = this.touchMoveX;
      moveY = this.touchMoveY;
    }

    const norm = normalizeVector(moveX, moveY);
    const attackPressed = this.attackQueued;
    const dashPressed = this.dashQueued;
    const abilityPressed = this.abilityQueued;
    this.attackQueued = false;
    this.dashQueued = false;
    this.abilityQueued = false;

    return {
      moveX: norm.x,
      moveY: norm.y,
      attackPressed,
      dashPressed,
      abilityPressed,
    };
  }

  public clearAll(): void {
    this.keys.clear();
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.attackQueued = false;
    this.dashQueued = false;
    this.abilityQueued = false;
    this.attackHeldTouch = false;
    this.dashHeldTouch = false;
    this.abilityHeldTouch = false;
    this.joystickPointerId = null;
    this.attackPointerIds.clear();
    this.dashPointerIds.clear();
    this.abilityPointerIds.clear();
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
