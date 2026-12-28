import {
  detectOrientation,
  readSafeInsets,
  resolveProfileRects,
  type HudControlId,
  type HudLayouts,
  type ResolvedControlRect,
} from '../game/hudLayout.ts';
import type { InputController } from '../game/input.ts';
import type { HudSnapshot } from '../game/types.ts';

export interface TouchControlsView {
  root: HTMLElement;
  updateCooldowns: (snapshot: HudSnapshot) => void;
  setVisible: (visible: boolean) => void;
  setLeftHanded: (leftHanded: boolean) => void;
  applyLayouts: (layouts: HudLayouts) => void;
  refreshLayout: () => void;
  resetPointers: () => void;
  destroy: () => void;
}

const RING_RADIUS = 46;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function buildCircularButton(
  kindClass: string,
  ariaLabel: string,
  label: string,
  keyHint: string
): {
  button: HTMLButtonElement;
  ring: SVGCircleElement;
  labelEl: HTMLElement;
  iconEl: HTMLElement;
} {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `action-btn ${kindClass}`;
  button.setAttribute('aria-label', ariaLabel);
  button.innerHTML = `
    <svg class="cd-ring-svg" viewBox="0 0 100 100" aria-hidden="true">
      <circle class="cd-ring-track" cx="50" cy="50" r="${RING_RADIUS}" />
      <circle class="cd-ring-progress" cx="50" cy="50" r="${RING_RADIUS}"
        stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}"
        stroke-dashoffset="0" />
    </svg>
    <span class="btn-icon" data-icon></span>
    <span class="btn-label" data-label>${label}</span>
    <span class="btn-key">${keyHint}</span>
  `;
  return {
    button,
    ring: button.querySelector<SVGCircleElement>('.cd-ring-progress')!,
    labelEl: button.querySelector<HTMLElement>('[data-label]')!,
    iconEl: button.querySelector<HTMLElement>('[data-icon]')!,
  };
}

function setRingProgress(circle: SVGCircleElement, cooldownRatio: number): void {
  const clamped = Math.max(0, Math.min(1, cooldownRatio));
  const readyFraction = 1 - clamped;
  const offset = RING_CIRCUMFERENCE * (1 - readyFraction);
  circle.style.strokeDashoffset = offset.toFixed(2);
}

function applyRectToElement(el: HTMLElement, rect: ResolvedControlRect, isButton: boolean): void {
  const d = Math.round(rect.diameter);
  el.style.left = `${rect.left.toFixed(1)}px`;
  el.style.top = `${rect.top.toFixed(1)}px`;
  el.style.width = `${d}px`;
  el.style.height = `${d}px`;
  el.style.opacity = rect.opacity.toFixed(2);
  if (isButton) {
    el.style.fontSize = `${Math.max(8, Math.round(d * 0.145))}px`;
  }
}

export function createTouchControls(
  input: InputController,
  onUnlockAudio: () => void,
  initialLayouts: HudLayouts
): TouchControlsView {
  const root = document.createElement('div');
  root.className = 'touch-controls hidden';
  root.setAttribute('aria-label', 'Touch Controls');

  const joyZone = document.createElement('div');
  joyZone.className = 'joystick-zone hud-abs';
  joyZone.innerHTML = `<div class="joystick-ring"></div><div class="joystick-knob"></div>`;
  const knob = joyZone.querySelector<HTMLElement>('.joystick-knob')!;

  // At most ONE additional active ability button alongside Dash & Pulse
  const abilityCtrl = buildCircularButton('ability hud-abs hidden', 'Active Ability', 'SKILL', 'E');
  const dashCtrl = buildCircularButton('dash hud-abs', 'Dash', 'DASH', 'SHIFT');
  const attackCtrl = buildCircularButton('attack hud-abs', 'Attack', 'PULSE', 'SPACE');

  root.append(joyZone, abilityCtrl.button, dashCtrl.button, attackCtrl.button);

  let currentLayouts = initialLayouts;
  let joyCenterX = 0;
  let joyCenterY = 0;
  let joyMaxRadius = 32;

  const updateJoystickMetrics = () => {
    const rect = joyZone.getBoundingClientRect();
    const knobRect = knob.getBoundingClientRect();
    const zoneSize = Math.min(rect.width, rect.height);
    const knobSize = Math.min(knobRect.width, knobRect.height);
    joyCenterX = rect.left + rect.width / 2;
    joyCenterY = rect.top + rect.height / 2;
    joyMaxRadius = zoneSize > 0 ? Math.max(14, (zoneSize - knobSize) * 0.5) : 32;
  };

  const applyResolvedLayout = () => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const orientation = detectOrientation(viewport.width, viewport.height);
    const safe = readSafeInsets();
    const profile = currentLayouts[orientation];
    const rects: Record<HudControlId, ResolvedControlRect> = resolveProfileRects(
      profile,
      viewport,
      safe,
      orientation
    );

    applyRectToElement(joyZone, rects.joystick, false);
    applyRectToElement(attackCtrl.button, rects.attack, true);
    applyRectToElement(dashCtrl.button, rects.dash, true);
    applyRectToElement(abilityCtrl.button, rects.ability, true);

    const knobDiameter = Math.max(24, Math.round(rects.joystick.diameter * 0.42));
    knob.style.width = `${knobDiameter}px`;
    knob.style.height = `${knobDiameter}px`;

    // Sync joystick center/radius directly from resolved pixel coordinates
    joyCenterX = rects.joystick.cx;
    joyCenterY = rects.joystick.cy;
    joyMaxRadius = Math.max(14, (rects.joystick.diameter - knobDiameter) * 0.5);
  };

  applyResolvedLayout();

  const applyJoystickVector = (pointerId: number, clientX: number, clientY: number) => {
    const dx = clientX - joyCenterX;
    const dy = clientY - joyCenterY;
    const dist = Math.hypot(dx, dy);
    const radius = joyMaxRadius > 0 ? joyMaxRadius : 32;
    const clamped = Math.min(radius, dist);
    const angle = Math.atan2(dy, dx);
    const tx = dist > 0.5 ? Math.cos(angle) * clamped : 0;
    const ty = dist > 0.5 ? Math.sin(angle) * clamped : 0;
    knob.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`;
    input.setJoystickPointer(pointerId, dx / radius, dy / radius);
  };

  const resetJoystick = () => {
    knob.style.transform = 'translate(0px, 0px)';
    input.setJoystickPointer(null, 0, 0);
  };

  const resetAllPointers = () => {
    resetJoystick();
    attackCtrl.button.classList.remove('pressed');
    dashCtrl.button.classList.remove('pressed');
    abilityCtrl.button.classList.remove('pressed');
    input.clearAll();
  };

  const onJoyDown = (e: PointerEvent) => {
    e.preventDefault();
    onUnlockAudio();
    if (input.getJoystickPointerId() !== null) return;
    updateJoystickMetrics();
    try { joyZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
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
    try { attackCtrl.button.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    attackCtrl.button.classList.add('pressed');
    input.pressAttackPointer(e.pointerId);
  };
  const onAttackUp = (e: PointerEvent) => {
    e.preventDefault();
    input.releaseAttackPointer(e.pointerId);
    if (!input.isAttackActive()) attackCtrl.button.classList.remove('pressed');
  };

  const onDashDown = (e: PointerEvent) => {
    e.preventDefault();
    onUnlockAudio();
    try { dashCtrl.button.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    dashCtrl.button.classList.add('pressed');
    input.pressDashPointer(e.pointerId);
  };
  const onDashUp = (e: PointerEvent) => {
    e.preventDefault();
    input.releaseDashPointer(e.pointerId);
    if (!input.isDashActive()) dashCtrl.button.classList.remove('pressed');
  };

  const onAbilityDown = (e: PointerEvent) => {
    e.preventDefault();
    onUnlockAudio();
    try { abilityCtrl.button.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    abilityCtrl.button.classList.add('pressed');
    input.pressAbilityPointer(e.pointerId);
  };
  const onAbilityUp = (e: PointerEvent) => {
    e.preventDefault();
    input.releaseAbilityPointer(e.pointerId);
    if (!input.isAbilityActive()) abilityCtrl.button.classList.remove('pressed');
  };

  joyZone.addEventListener('pointerdown', onJoyDown);
  joyZone.addEventListener('pointermove', onJoyMove);
  joyZone.addEventListener('pointerup', onJoyUp);
  joyZone.addEventListener('pointercancel', onJoyUp);

  attackCtrl.button.addEventListener('pointerdown', onAttackDown);
  attackCtrl.button.addEventListener('pointerup', onAttackUp);
  attackCtrl.button.addEventListener('pointercancel', onAttackUp);

  dashCtrl.button.addEventListener('pointerdown', onDashDown);
  dashCtrl.button.addEventListener('pointerup', onDashUp);
  dashCtrl.button.addEventListener('pointercancel', onDashUp);

  abilityCtrl.button.addEventListener('pointerdown', onAbilityDown);
  abilityCtrl.button.addEventListener('pointerup', onAbilityUp);
  abilityCtrl.button.addEventListener('pointercancel', onAbilityUp);

  let lastAbilityId: string | null = null;

  return {
    root,
    updateCooldowns(snapshot: HudSnapshot) {
      setRingProgress(attackCtrl.ring, snapshot.attackCooldownRatio);
      attackCtrl.button.classList.toggle('cooling', snapshot.attackCooldownRatio > 0.01);

      setRingProgress(dashCtrl.ring, snapshot.dashCooldownRatio);
      dashCtrl.button.classList.toggle('cooling', snapshot.dashCooldownRatio > 0.01);

      const hasActive = snapshot.activeAbilityId !== null;
      abilityCtrl.button.classList.toggle('hidden', !hasActive);
      if (hasActive) {
        if (snapshot.activeAbilityId !== lastAbilityId) {
          lastAbilityId = snapshot.activeAbilityId;
          abilityCtrl.iconEl.textContent = snapshot.activeAbilityIcon;
          const shortName = snapshot.activeAbilityName.split(' ')[0].toUpperCase();
          abilityCtrl.labelEl.textContent = shortName;
          abilityCtrl.button.style.setProperty('--ability-accent', snapshot.activeAbilityAccent);
          abilityCtrl.button.setAttribute('aria-label', snapshot.activeAbilityName);
        }
        setRingProgress(abilityCtrl.ring, snapshot.activeAbilityCooldownRatio);
        abilityCtrl.button.classList.toggle('cooling', snapshot.activeAbilityCooldownRatio > 0.01);
        abilityCtrl.button.classList.toggle('active-effect', snapshot.activeAbilityDurationRatio > 0);
      }
    },
    setVisible(visible: boolean) {
      root.classList.toggle('hidden', !visible);
      if (!visible) {
        resetAllPointers();
      } else {
        applyResolvedLayout();
      }
    },
    setLeftHanded(leftHanded: boolean) {
      root.classList.toggle('left-handed', leftHanded);
    },
    applyLayouts(layouts: HudLayouts) {
      currentLayouts = layouts;
      applyResolvedLayout();
    },
    refreshLayout: applyResolvedLayout,
    resetPointers: resetAllPointers,
    destroy() {
      joyZone.removeEventListener('pointerdown', onJoyDown);
      joyZone.removeEventListener('pointermove', onJoyMove);
      joyZone.removeEventListener('pointerup', onJoyUp);
      joyZone.removeEventListener('pointercancel', onJoyUp);
      attackCtrl.button.removeEventListener('pointerdown', onAttackDown);
      attackCtrl.button.removeEventListener('pointerup', onAttackUp);
      attackCtrl.button.removeEventListener('pointercancel', onAttackUp);
      dashCtrl.button.removeEventListener('pointerdown', onDashDown);
      dashCtrl.button.removeEventListener('pointerup', onDashUp);
      dashCtrl.button.removeEventListener('pointercancel', onDashUp);
      abilityCtrl.button.removeEventListener('pointerdown', onAbilityDown);
      abilityCtrl.button.removeEventListener('pointerup', onAbilityUp);
      abilityCtrl.button.removeEventListener('pointercancel', onAbilityUp);
    },
  };
}
