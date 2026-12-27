import type { InputController } from '../game/input.ts';
import type { HudSnapshot } from '../game/types.ts';

export interface TouchControlsView {
  root: HTMLElement;
  updateCooldowns: (snapshot: HudSnapshot) => void;
  setVisible: (visible: boolean) => void;
  setLeftHanded: (leftHanded: boolean) => void;
  destroy: () => void;
}

export function createTouchControls(input: InputController, onUnlockAudio: () => void): TouchControlsView {
  const root = document.createElement('div');
  root.className = 'touch-controls hidden';
  root.setAttribute('aria-label', 'Touch Controls');

  const joyZone = document.createElement('div');
  joyZone.className = 'joystick-zone';
  joyZone.innerHTML = `<div class="joystick-ring"></div><div class="joystick-knob"></div>`;
  const knob = joyZone.querySelector<HTMLElement>('.joystick-knob')!;

  const actionPad = document.createElement('div');
  actionPad.className = 'action-pad';

  const dashBtn = document.createElement('button');
  dashBtn.type = 'button';
  dashBtn.className = 'action-btn dash';
  dashBtn.setAttribute('aria-label', 'Dash');
  dashBtn.innerHTML = `<div class="btn-cd"></div><span class="btn-label">DASH</span><span class="btn-key">SHIFT</span>`;
  const dashCd = dashBtn.querySelector<HTMLElement>('.btn-cd')!;

  const attackBtn = document.createElement('button');
  attackBtn.type = 'button';
  attackBtn.className = 'action-btn attack';
  attackBtn.setAttribute('aria-label', 'Attack');
  attackBtn.innerHTML = `<div class="btn-cd"></div><span class="btn-label">PULSE</span><span class="btn-key">SPACE</span>`;
  const attackCd = attackBtn.querySelector<HTMLElement>('.btn-cd')!;

  actionPad.append(dashBtn, attackBtn);
  root.append(joyZone, actionPad);

  const MAX_RADIUS = 42;
  let joyCenterX = 0;
  let joyCenterY = 0;

  const updateJoystickCenter = () => {
    const rect = joyZone.getBoundingClientRect();
    joyCenterX = rect.left + rect.width / 2;
    joyCenterY = rect.top + rect.height / 2;
  };

  const applyJoystickVector = (pointerId: number, clientX: number, clientY: number) => {
    const dx = clientX - joyCenterX;
    const dy = clientY - joyCenterY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(MAX_RADIUS, dist);
    const angle = Math.atan2(dy, dx);
    const tx = dist > 0.5 ? Math.cos(angle) * clamped : 0;
    const ty = dist > 0.5 ? Math.sin(angle) * clamped : 0;
    knob.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`;
    input.setJoystickPointer(pointerId, dx / MAX_RADIUS, dy / MAX_RADIUS);
  };

  const resetJoystick = () => {
    knob.style.transform = 'translate(0px, 0px)';
    input.setJoystickPointer(null, 0, 0);
  };

  const onJoyDown = (e: PointerEvent) => {
    e.preventDefault();
    onUnlockAudio();
    if (input.getJoystickPointerId() !== null) return;
    updateJoystickCenter();
    try {
      joyZone.setPointerCapture(e.pointerId);
    } catch {
      // synthetic events may not support pointer capture
    }
    applyJoystickVector(e.pointerId, e.clientX, e.clientY);
  };

  const onJoyMove = (e: PointerEvent) => {
    if (input.getJoystickPointerId() !== e.pointerId) return;
    e.preventDefault();
    applyJoystickVector(e.pointerId, e.clientX, e.clientY);
  };

  const onJoyUp = (e: PointerEvent) => {
    if (input.getJoystickPointerId() !== e.pointerId) return;
    e.preventDefault();
    resetJoystick();
  };

  const onAttackDown = (e: PointerEvent) => {
    e.preventDefault();
    onUnlockAudio();
    try {
      attackBtn.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    attackBtn.classList.add('pressed');
    input.pressAttackPointer(e.pointerId);
  };

  const onAttackUp = (e: PointerEvent) => {
    e.preventDefault();
    input.releaseAttackPointer(e.pointerId);
    if (!input.isAttackActive()) attackBtn.classList.remove('pressed');
  };

  const onDashDown = (e: PointerEvent) => {
    e.preventDefault();
    onUnlockAudio();
    try {
      dashBtn.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dashBtn.classList.add('pressed');
    input.pressDashPointer(e.pointerId);
  };

  const onDashUp = (e: PointerEvent) => {
    e.preventDefault();
    input.releaseDashPointer(e.pointerId);
    if (!input.isDashActive()) dashBtn.classList.remove('pressed');
  };

  joyZone.addEventListener('pointerdown', onJoyDown);
  joyZone.addEventListener('pointermove', onJoyMove);
  joyZone.addEventListener('pointerup', onJoyUp);
  joyZone.addEventListener('pointercancel', onJoyUp);

  attackBtn.addEventListener('pointerdown', onAttackDown);
  attackBtn.addEventListener('pointerup', onAttackUp);
  attackBtn.addEventListener('pointercancel', onAttackUp);

  dashBtn.addEventListener('pointerdown', onDashDown);
  dashBtn.addEventListener('pointerup', onDashUp);
  dashBtn.addEventListener('pointercancel', onDashUp);

  return {
    root,
    updateCooldowns(snapshot: HudSnapshot) {
      attackCd.style.height = `${Math.round(snapshot.attackCooldownRatio * 100)}%`;
      dashCd.style.height = `${Math.round(snapshot.dashCooldownRatio * 100)}%`;
    },
    setVisible(visible: boolean) {
      root.classList.toggle('hidden', !visible);
      if (!visible) {
        resetJoystick();
        attackBtn.classList.remove('pressed');
        dashBtn.classList.remove('pressed');
      }
    },
    setLeftHanded(leftHanded: boolean) {
      root.classList.toggle('left-handed', leftHanded);
    },
    destroy() {
      joyZone.removeEventListener('pointerdown', onJoyDown);
      joyZone.removeEventListener('pointermove', onJoyMove);
      joyZone.removeEventListener('pointerup', onJoyUp);
      joyZone.removeEventListener('pointercancel', onJoyUp);
      attackBtn.removeEventListener('pointerdown', onAttackDown);
      attackBtn.removeEventListener('pointerup', onAttackUp);
      attackBtn.removeEventListener('pointercancel', onAttackUp);
      dashBtn.removeEventListener('pointerdown', onDashDown);
      dashBtn.removeEventListener('pointerup', onDashUp);
      dashBtn.removeEventListener('pointercancel', onDashUp);
    },
  };
}
