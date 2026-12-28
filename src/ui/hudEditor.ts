import {
  HUD_CONTROL_IDS,
  HUD_OPACITY_MAX,
  HUD_OPACITY_MIN,
  HUD_SIZE_MAX,
  HUD_SIZE_MIN,
  buildDefaultProfile,
  clampNormalizedPosition,
  cloneLayouts,
  detectControlOverlaps,
  detectOrientation,
  mirrorProfileHorizontal,
  readSafeInsets,
  resolveProfileRects,
  type HudControlId,
  type HudLayouts,
  type HudOrientation,
  type ResolvedControlRect,
} from '../game/hudLayout.ts';
import type { ArenaRenderer } from '../game/renderer.ts';
import { UI_ICONS } from './icons.ts';

export interface HudEditorCallbacks {
  getLayouts: () => HudLayouts;
  getLeftHanded: () => boolean;
  onSave: (next: HudLayouts) => void;
  onClose: () => void;
  onHaptic?: () => void;
}

export interface HudEditorView {
  root: HTMLElement;
  isOpen: () => boolean;
  open: () => void;
  close: () => void;
  handleResize: () => void;
}

const CONTROL_LABELS: Record<HudControlId, string> = {
  joystick: 'JOY',
  attack: 'PULSE',
  dash: 'DASH',
  ability: 'SKILL',
};

const CONTROL_FULL_LABELS: Record<HudControlId, string> = {
  joystick: 'Joystick',
  attack: 'Pulse',
  dash: 'Dash',
  ability: 'Ability',
};

export function createHudEditor(
  renderer: ArenaRenderer,
  callbacks: HudEditorCallbacks
): HudEditorView {
  const root = document.createElement('div');
  root.className = 'hud-editor hidden';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Customize Touch Controls');

  root.innerHTML = `
    <div class="editor-arena-preview" data-arena-preview aria-hidden="true">
      <div class="preview-corner tl"></div>
      <div class="preview-corner tr"></div>
      <div class="preview-corner bl"></div>
      <div class="preview-corner br"></div>
      <div class="preview-grid"></div>
      <div class="preview-shard s1"></div>
      <div class="preview-shard s2"></div>
      <div class="preview-shard s3"></div>
      <div class="preview-ship"></div>
      <div class="preview-echo"></div>
      <span class="preview-caption">ARENA PREVIEW</span>
    </div>

    <div class="editor-stage" data-stage>
      <div class="editor-ctrl joystick-zone hud-abs" data-ctrl="joystick">
        <div class="joystick-ring"></div>
        <div class="joystick-knob" data-knob></div>
        <span class="editor-tag">JOY</span>
      </div>
      <button class="editor-ctrl action-btn attack hud-abs" type="button" data-ctrl="attack">
        <svg class="cd-ring-svg" viewBox="0 0 100 100" aria-hidden="true">
          <circle class="cd-ring-track" cx="50" cy="50" r="46" />
          <circle class="cd-ring-progress" cx="50" cy="50" r="46" />
        </svg>
        <span class="btn-label">PULSE</span>
      </button>
      <button class="editor-ctrl action-btn dash hud-abs" type="button" data-ctrl="dash">
        <svg class="cd-ring-svg" viewBox="0 0 100 100" aria-hidden="true">
          <circle class="cd-ring-track" cx="50" cy="50" r="46" />
          <circle class="cd-ring-progress" cx="50" cy="50" r="46" />
        </svg>
        <span class="btn-label">DASH</span>
      </button>
      <button class="editor-ctrl action-btn ability hud-abs" type="button" data-ctrl="ability">
        <svg class="cd-ring-svg" viewBox="0 0 100 100" aria-hidden="true">
          <circle class="cd-ring-track" cx="50" cy="50" r="46" />
          <circle class="cd-ring-progress" cx="50" cy="50" r="46" />
        </svg>
        <span class="btn-label">SKILL</span>
      </button>
    </div>

    <div class="editor-topbar">
      <div class="editor-status">
        <span class="editor-orient" data-orient-badge>PORTRAIT</span>
        <span class="editor-overlap-badge" data-overlap-badge>READY</span>
      </div>
      <div class="editor-top-actions">
        <button class="editor-pill-btn" type="button" data-action="mirror" title="Mirror left/right">MIRROR</button>
        <button class="editor-pill-btn" type="button" data-action="test" data-test-btn>TEST</button>
      </div>
    </div>

    <div class="editor-panel" data-panel>
      <div class="editor-select-row" data-select-row>
        <button class="editor-chip active" type="button" data-select="joystick">JOY</button>
        <button class="editor-chip" type="button" data-select="attack">PULSE</button>
        <button class="editor-chip" type="button" data-select="dash">DASH</button>
        <button class="editor-chip" type="button" data-select="ability">SKILL</button>
      </div>

      <div class="editor-sliders">
        <label class="editor-slider-row">
          <span>SIZE <strong data-size-val>100%</strong></span>
          <input type="range" data-size-slider min="${Math.round(HUD_SIZE_MIN * 100)}" max="${Math.round(HUD_SIZE_MAX * 100)}" step="5" value="100" />
        </label>
        <label class="editor-slider-row">
          <span>OPACITY <strong data-opacity-val>100%</strong></span>
          <input type="range" data-opacity-slider min="${Math.round(HUD_OPACITY_MIN * 100)}" max="${Math.round(HUD_OPACITY_MAX * 100)}" step="5" value="100" />
        </label>
      </div>

      <div class="editor-footer-actions">
        <button class="editor-btn subtle" type="button" data-action="reset">RESET</button>
        <button class="editor-btn" type="button" data-action="cancel">CANCEL</button>
        <button class="editor-btn primary" type="button" data-action="save">${UI_ICONS.play(11)}<span>SAVE</span></button>
      </div>
    </div>
  `;

  const arenaPreview = root.querySelector<HTMLElement>('[data-arena-preview]')!;
  const orientBadge = root.querySelector<HTMLElement>('[data-orient-badge]')!;
  const overlapBadge = root.querySelector<HTMLElement>('[data-overlap-badge]')!;
  const testBtn = root.querySelector<HTMLButtonElement>('[data-test-btn]')!;
  const sizeSlider = root.querySelector<HTMLInputElement>('[data-size-slider]')!;
  const opacitySlider = root.querySelector<HTMLInputElement>('[data-opacity-slider]')!;
  const sizeVal = root.querySelector<HTMLElement>('[data-size-val]')!;
  const opacityVal = root.querySelector<HTMLElement>('[data-opacity-val]')!;
  const selectButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-select]'));
  const panelEl = root.querySelector<HTMLElement>('[data-panel]')!;
  const knobEl = root.querySelector<HTMLElement>('[data-knob]')!;

  const ctrlEls: Record<HudControlId, HTMLElement> = {
    joystick: root.querySelector<HTMLElement>('[data-ctrl="joystick"]')!,
    attack: root.querySelector<HTMLElement>('[data-ctrl="attack"]')!,
    dash: root.querySelector<HTMLElement>('[data-ctrl="dash"]')!,
    ability: root.querySelector<HTMLElement>('[data-ctrl="ability"]')!,
  };

  let openState = false;
  let testMode = false;
  let selected: HudControlId = 'joystick';
  let draft: HudLayouts = cloneLayouts(callbacks.getLayouts());
  let currentOrientation: HudOrientation = detectOrientation(window.innerWidth, window.innerHeight);

  // Active drag state (edit mode)
  let dragId: HudControlId | null = null;
  let dragPointerId: number | null = null;
  let dragOffsetX = 0;
  let dragOffsetY = 0;

  // Active multitouch test state (test mode)
  let testJoyPointerId: number | null = null;
  let testJoyRect: ResolvedControlRect | null = null;
  let lastRects: Record<HudControlId, ResolvedControlRect> | null = null;

  const syncSliders = () => {
    const cfg = draft[currentOrientation][selected];
    const sizePct = Math.round(cfg.size * 100);
    const opPct = Math.round(cfg.opacity * 100);
    sizeSlider.value = String(sizePct);
    opacitySlider.value = String(opPct);
    sizeVal.textContent = `${sizePct}%`;
    opacityVal.textContent = `${opPct}%`;
    for (const btn of selectButtons) {
      btn.classList.toggle('active', btn.dataset.select === selected);
    }
  };

  const positionArenaPreview = () => {
    renderer.resize(false);
    const frame = renderer.computeArenaFrame(false);
    arenaPreview.style.left = `${frame.originX.toFixed(1)}px`;
    arenaPreview.style.top = `${frame.originY.toFixed(1)}px`;
    arenaPreview.style.width = `${frame.drawSize.toFixed(1)}px`;
    arenaPreview.style.height = `${frame.drawSize.toFixed(1)}px`;
  };

  const renderControls = () => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    currentOrientation = detectOrientation(viewport.width, viewport.height);
    const safe = readSafeInsets();
    const profile = draft[currentOrientation];
    const rects = resolveProfileRects(profile, viewport, safe, currentOrientation);
    lastRects = rects;
    testJoyRect = rects.joystick;

    orientBadge.textContent = `${currentOrientation.toUpperCase()} PROFILE`;

    const overlaps = detectControlOverlaps(rects, HUD_CONTROL_IDS);
    const overlappingIds = new Set<HudControlId>();
    for (const pair of overlaps) {
      overlappingIds.add(pair.a);
      overlappingIds.add(pair.b);
    }

    if (overlaps.length > 0) {
      const first = overlaps[0];
      overlapBadge.textContent = `OVERLAP: ${CONTROL_LABELS[first.a]} / ${CONTROL_LABELS[first.b]}`;
      overlapBadge.className = 'editor-overlap-badge warn';
    } else if (testMode) {
      overlapBadge.textContent = 'LIVE MULTITOUCH TEST';
      overlapBadge.className = 'editor-overlap-badge ok';
    } else {
      overlapBadge.textContent = `NO OVERLAP · DRAG TO MOVE`;
      overlapBadge.className = 'editor-overlap-badge ok';
    }

    for (const id of HUD_CONTROL_IDS) {
      const el = ctrlEls[id];
      const r = rects[id];
      const d = Math.round(r.diameter);
      el.style.left = `${r.left.toFixed(1)}px`;
      el.style.top = `${r.top.toFixed(1)}px`;
      el.style.width = `${d}px`;
      el.style.height = `${d}px`;
      el.style.opacity = r.opacity.toFixed(2);
      if (id !== 'joystick') {
        el.style.fontSize = `${Math.max(8, Math.round(d * 0.145))}px`;
      }
      el.classList.toggle('selected', !testMode && id === selected);
      el.classList.toggle('overlap-warn', overlappingIds.has(id));
      el.setAttribute('aria-label', `${CONTROL_FULL_LABELS[id]} control`);
    }

    const knobDiameter = Math.max(24, Math.round(rects.joystick.diameter * 0.42));
    knobEl.style.width = `${knobDiameter}px`;
    knobEl.style.height = `${knobDiameter}px`;

    // Place compact inspector panel cleanly opposite the selected control in portrait so it never blocks dragging
    if (currentOrientation === 'portrait') {
      const selY = rects[selected].cy / Math.max(1, viewport.height);
      panelEl.classList.toggle('dock-top', selY > 0.56);
    } else {
      panelEl.classList.remove('dock-top');
    }

    syncSliders();
    positionArenaPreview();
  };

  const resetTestState = () => {
    testJoyPointerId = null;
    knobEl.style.transform = 'translate(0px, 0px)';
    for (const id of HUD_CONTROL_IDS) {
      ctrlEls[id].classList.remove('pressed');
    }
  };

  const setTestMode = (next: boolean) => {
    testMode = next;
    dragId = null;
    dragPointerId = null;
    resetTestState();
    root.classList.toggle('testing', testMode);
    testBtn.textContent = testMode ? 'EDIT' : 'TEST';
    testBtn.classList.toggle('active', testMode);
    renderControls();
  };

  const handleCtrlDown = (id: HudControlId, e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (testMode) {
      try { ctrlEls[id].setPointerCapture(e.pointerId); } catch { /* ignore */ }
      callbacks.onHaptic?.();
      if (id === 'joystick') {
        if (testJoyPointerId !== null) return;
        testJoyPointerId = e.pointerId;
        updateTestKnob(e.clientX, e.clientY);
      } else {
        ctrlEls[id].classList.add('pressed');
      }
      return;
    }

    if (dragPointerId !== null) return;
    selected = id;
    dragId = id;
    dragPointerId = e.pointerId;
    const rect = lastRects?.[id];
    dragOffsetX = rect ? e.clientX - rect.cx : 0;
    dragOffsetY = rect ? e.clientY - rect.cy : 0;
    try { ctrlEls[id].setPointerCapture(e.pointerId); } catch { /* ignore */ }
    ctrlEls[id].classList.add('dragging');
    renderControls();
  };

  const updateTestKnob = (clientX: number, clientY: number) => {
    const rect = testJoyRect;
    if (!rect) return;
    const knobRect = knobEl.getBoundingClientRect();
    const maxR = Math.max(14, (rect.diameter - Math.min(knobRect.width, knobRect.height)) * 0.5);
    const dx = clientX - rect.cx;
    const dy = clientY - rect.cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const angle = Math.atan2(dy, dx);
    const tx = dist > 0.5 ? Math.cos(angle) * clamped : 0;
    const ty = dist > 0.5 ? Math.sin(angle) * clamped : 0;
    knobEl.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`;
  };

  const handleCtrlMove = (id: HudControlId, e: PointerEvent) => {
    if (testMode) {
      if (id === 'joystick' && testJoyPointerId === e.pointerId) {
        e.preventDefault();
        updateTestKnob(e.clientX, e.clientY);
      }
      return;
    }

    if (dragId !== id || dragPointerId !== e.pointerId) return;
    e.preventDefault();
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const safe = readSafeInsets();
    const nextPos = clampNormalizedPosition(
      id,
      draft[currentOrientation][id],
      e.clientX - dragOffsetX,
      e.clientY - dragOffsetY,
      viewport,
      safe,
      currentOrientation
    );
    draft[currentOrientation][id].x = nextPos.x;
    draft[currentOrientation][id].y = nextPos.y;
    renderControls();
  };

  const handleCtrlUp = (id: HudControlId, e: PointerEvent) => {
    if (testMode) {
      if (id === 'joystick' && testJoyPointerId === e.pointerId) {
        testJoyPointerId = null;
        knobEl.style.transform = 'translate(0px, 0px)';
      } else {
        ctrlEls[id].classList.remove('pressed');
      }
      return;
    }
    if (dragId === id && dragPointerId === e.pointerId) {
      ctrlEls[id].classList.remove('dragging');
      dragId = null;
      dragPointerId = null;
    }
  };

  for (const id of HUD_CONTROL_IDS) {
    const el = ctrlEls[id];
    el.addEventListener('pointerdown', (e) => handleCtrlDown(id, e));
    el.addEventListener('pointermove', (e) => handleCtrlMove(id, e));
    el.addEventListener('pointerup', (e) => handleCtrlUp(id, e));
    el.addEventListener('pointercancel', (e) => handleCtrlUp(id, e));
  }

  for (const btn of selectButtons) {
    btn.addEventListener('click', () => {
      const id = btn.dataset.select as HudControlId;
      if (!id) return;
      selected = id;
      renderControls();
    });
  }

  sizeSlider.addEventListener('input', () => {
    const pct = Number(sizeSlider.value);
    draft[currentOrientation][selected].size = pct / 100;
    sizeVal.textContent = `${pct}%`;
    renderControls();
  });

  opacitySlider.addEventListener('input', () => {
    const pct = Number(opacitySlider.value);
    draft[currentOrientation][selected].opacity = pct / 100;
    opacityVal.textContent = `${pct}%`;
    renderControls();
  });

  root.querySelector('[data-action="mirror"]')?.addEventListener('click', () => {
    draft[currentOrientation] = mirrorProfileHorizontal(draft[currentOrientation]);
    callbacks.onHaptic?.();
    renderControls();
  });

  testBtn.addEventListener('click', () => {
    setTestMode(!testMode);
  });

  root.querySelector('[data-action="reset"]')?.addEventListener('click', () => {
    draft[currentOrientation] = buildDefaultProfile(currentOrientation, callbacks.getLeftHanded());
    callbacks.onHaptic?.();
    renderControls();
  });

  const close = () => {
    openState = false;
    testMode = false;
    dragId = null;
    dragPointerId = null;
    resetTestState();
    root.classList.add('hidden');
    root.classList.remove('testing');
    testBtn.textContent = 'TEST';
    testBtn.classList.remove('active');
    callbacks.onClose();
  };

  root.querySelector('[data-action="cancel"]')?.addEventListener('click', close);

  root.querySelector('[data-action="save"]')?.addEventListener('click', () => {
    callbacks.onSave(cloneLayouts(draft));
    callbacks.onHaptic?.();
    close();
  });

  return {
    root,
    isOpen: () => openState,
    open() {
      openState = true;
      testMode = false;
      draft = cloneLayouts(callbacks.getLayouts());
      selected = 'joystick';
      root.classList.remove('hidden', 'testing');
      testBtn.textContent = 'TEST';
      testBtn.classList.remove('active');
      renderControls();
    },
    close,
    handleResize() {
      if (!openState) return;
      dragId = null;
      dragPointerId = null;
      resetTestState();
      renderControls();
    },
  };
}
