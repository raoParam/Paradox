import { loadUnifiedSave, updateUnifiedSave } from './persistence/schema.ts';

export type HudControlId = 'joystick' | 'attack' | 'dash' | 'ability';
export type HudOrientation = 'portrait' | 'landscape';

export interface HudControlConfig {
  x: number; // normalized 0..1 center X across full viewport
  y: number; // normalized 0..1 center Y across full viewport
  size: number; // scale multiplier 0.7..1.4
  opacity: number; // 0.35..1.0
}

export type HudLayoutProfile = Record<HudControlId, HudControlConfig>;

export interface HudLayouts {
  version: 1;
  portrait: HudLayoutProfile;
  landscape: HudLayoutProfile;
}

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface ResolvedControlRect {
  id: HudControlId;
  cx: number;
  cy: number;
  diameter: number;
  radius: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  opacity: number;
}

export interface ControlOverlapPair {
  a: HudControlId;
  b: HudControlId;
  distance: number;
  minSafeDistance: number;
}

export const HUD_LAYOUT_STORAGE_KEY = 'paradox.hud_layout.v1';
export const ROTATION_HINT_KEY = 'paradox.hints.v1';
export const HUD_CONTROL_IDS: readonly HudControlId[] = ['joystick', 'attack', 'dash', 'ability'];

export const HUD_SIZE_MIN = 0.7;
export const HUD_SIZE_MAX = 1.4;
export const HUD_OPACITY_MIN = 0.35;
export const HUD_OPACITY_MAX = 1.0;

export function detectOrientation(width: number, height: number): HudOrientation {
  return width >= height ? 'landscape' : 'portrait';
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function mirrorProfileHorizontal(profile: HudLayoutProfile): HudLayoutProfile {
  return {
    joystick: { ...profile.joystick, x: Number((1 - profile.joystick.x).toFixed(4)) },
    attack: { ...profile.attack, x: Number((1 - profile.attack.x).toFixed(4)) },
    dash: { ...profile.dash, x: Number((1 - profile.dash.x).toFixed(4)) },
    ability: { ...profile.ability, x: Number((1 - profile.ability.x).toFixed(4)) },
  };
}

export function cloneProfile(profile: HudLayoutProfile): HudLayoutProfile {
  return {
    joystick: { ...profile.joystick },
    attack: { ...profile.attack },
    dash: { ...profile.dash },
    ability: { ...profile.ability },
  };
}

export function cloneLayouts(layouts: HudLayouts): HudLayouts {
  return {
    version: 1,
    portrait: cloneProfile(layouts.portrait),
    landscape: cloneProfile(layouts.landscape),
  };
}

/**
 * Safe, ergonomic default profiles that prevent overflow on 320px portrait screens
 * and flank the central square arena cleanly in landscape.
 */
export function buildDefaultProfile(
  orientation: HudOrientation,
  leftHanded = false
): HudLayoutProfile {
  const base: HudLayoutProfile =
    orientation === 'portrait'
      ? {
          joystick: { x: 0.2, y: 0.87, size: 1, opacity: 1 },
          attack: { x: 0.85, y: 0.88, size: 1, opacity: 1 },
          dash: { x: 0.65, y: 0.89, size: 1, opacity: 1 },
          ability: { x: 0.85, y: 0.76, size: 1, opacity: 1 },
        }
      : {
          joystick: { x: 0.11, y: 0.56, size: 1, opacity: 1 },
          attack: { x: 0.91, y: 0.62, size: 1, opacity: 1 },
          dash: { x: 0.81, y: 0.63, size: 1, opacity: 1 },
          ability: { x: 0.9, y: 0.39, size: 1, opacity: 1 },
        };

  return leftHanded ? mirrorProfileHorizontal(base) : base;
}

export function buildDefaultLayouts(leftHanded = false): HudLayouts {
  return {
    version: 1,
    portrait: buildDefaultProfile('portrait', leftHanded),
    landscape: buildDefaultProfile('landscape', leftHanded),
  };
}

export function getBaseControlDiameter(
  id: HudControlId,
  viewport: ViewportSize,
  orientation: HudOrientation
): number {
  const w = Math.max(240, viewport.width);
  const h = Math.max(240, viewport.height);
  if (orientation === 'portrait') {
    const unit = clamp(w * 0.25, 84, 122);
    switch (id) {
      case 'joystick': return unit;
      case 'attack': return clamp(unit * 0.68, 60, 80);
      case 'dash': return clamp(unit * 0.56, 50, 66);
      case 'ability': return clamp(unit * 0.54, 48, 64);
    }
  }
  const sideUnit = clamp(Math.min(w * 0.145, h * 0.31), 84, 120);
  switch (id) {
    case 'joystick': return sideUnit;
    case 'attack': return clamp(sideUnit * 0.66, 56, 76);
    case 'dash': return clamp(sideUnit * 0.54, 48, 64);
    case 'ability': return clamp(sideUnit * 0.52, 46, 60);
  }
}

export function sanitizeControlConfig(
  raw: unknown,
  fallback: HudControlConfig
): HudControlConfig {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const obj = raw as Partial<HudControlConfig>;
  return {
    x:
      typeof obj.x === 'number' && Number.isFinite(obj.x)
        ? clamp(obj.x, 0, 1)
        : fallback.x,
    y:
      typeof obj.y === 'number' && Number.isFinite(obj.y)
        ? clamp(obj.y, 0, 1)
        : fallback.y,
    size:
      typeof obj.size === 'number' && Number.isFinite(obj.size)
        ? clamp(obj.size, HUD_SIZE_MIN, HUD_SIZE_MAX)
        : fallback.size,
    opacity:
      typeof obj.opacity === 'number' && Number.isFinite(obj.opacity)
        ? clamp(obj.opacity, HUD_OPACITY_MIN, HUD_OPACITY_MAX)
        : fallback.opacity,
  };
}

function sanitizeProfile(raw: unknown, fallback: HudLayoutProfile): HudLayoutProfile {
  if (!raw || typeof raw !== 'object') return cloneProfile(fallback);
  const obj = raw as Partial<Record<HudControlId, unknown>>;
  return {
    joystick: sanitizeControlConfig(obj.joystick, fallback.joystick),
    attack: sanitizeControlConfig(obj.attack, fallback.attack),
    dash: sanitizeControlConfig(obj.dash, fallback.dash),
    ability: sanitizeControlConfig(obj.ability, fallback.ability),
  };
}

/**
 * Resolves a normalized control config into exact circular screen coordinates
 * clamped strictly within viewport + safe-area insets so controls never clip off-screen.
 */
export function resolveControlPixelRect(
  id: HudControlId,
  cfg: HudControlConfig,
  viewport: ViewportSize,
  safe: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 },
  orientation: HudOrientation = detectOrientation(viewport.width, viewport.height)
): ResolvedControlRect {
  const baseDiameter = getBaseControlDiameter(id, viewport, orientation);
  // Keep maximum diameter bounded on tiny screens so a 140% scale still fits safely inside viewport
  const maxFit = Math.max(40, Math.min(viewport.width - safe.left - safe.right, viewport.height - safe.top - safe.bottom) - 12);
  const diameter = clamp(baseDiameter * clamp(cfg.size, HUD_SIZE_MIN, HUD_SIZE_MAX), 38, maxFit);
  const radius = diameter / 2;

  const minX = safe.left + radius + 6;
  const maxX = Math.max(minX, viewport.width - safe.right - radius - 6);
  const minY = safe.top + radius + 6;
  const maxY = Math.max(minY, viewport.height - safe.bottom - radius - 6);

  const cx = clamp(cfg.x * viewport.width, minX, maxX);
  const cy = clamp(cfg.y * viewport.height, minY, maxY);

  return {
    id,
    cx,
    cy,
    diameter,
    radius,
    left: cx - radius,
    top: cy - radius,
    right: cx + radius,
    bottom: cy + radius,
    opacity: clamp(cfg.opacity, HUD_OPACITY_MIN, HUD_OPACITY_MAX),
  };
}

export function resolveProfileRects(
  profile: HudLayoutProfile,
  viewport: ViewportSize,
  safe: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 },
  orientation: HudOrientation = detectOrientation(viewport.width, viewport.height)
): Record<HudControlId, ResolvedControlRect> {
  return {
    joystick: resolveControlPixelRect('joystick', profile.joystick, viewport, safe, orientation),
    attack: resolveControlPixelRect('attack', profile.attack, viewport, safe, orientation),
    dash: resolveControlPixelRect('dash', profile.dash, viewport, safe, orientation),
    ability: resolveControlPixelRect('ability', profile.ability, viewport, safe, orientation),
  };
}

export function clampNormalizedPosition(
  id: HudControlId,
  cfg: HudControlConfig,
  clientX: number,
  clientY: number,
  viewport: ViewportSize,
  safe: SafeInsets,
  orientation: HudOrientation = detectOrientation(viewport.width, viewport.height)
): { x: number; y: number } {
  const probe = resolveControlPixelRect(
    id,
    { ...cfg, x: clientX / Math.max(1, viewport.width), y: clientY / Math.max(1, viewport.height) },
    viewport,
    safe,
    orientation
  );
  return {
    x: Number(clamp(probe.cx / Math.max(1, viewport.width), 0, 1).toFixed(4)),
    y: Number(clamp(probe.cy / Math.max(1, viewport.height), 0, 1).toFixed(4)),
  };
}

export function detectControlOverlaps(
  rects: Record<HudControlId, ResolvedControlRect>,
  ids: readonly HudControlId[] = HUD_CONTROL_IDS
): ControlOverlapPair[] {
  const pairs: ControlOverlapPair[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = rects[ids[i]];
      const b = rects[ids[j]];
      const dist = Math.hypot(a.cx - b.cx, a.cy - b.cy);
      const minSafeDistance = (a.radius + b.radius) * 0.96;
      if (dist < minSafeDistance) {
        pairs.push({ a: a.id, b: b.id, distance: dist, minSafeDistance });
      }
    }
  }
  return pairs;
}

export function readSafeInsets(): SafeInsets {
  if (typeof document === 'undefined' || !document.body) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
  document.body.appendChild(probe);
  const cs = window.getComputedStyle(probe);
  const insets: SafeInsets = {
    top: Number.parseFloat(cs.paddingTop) || 0,
    right: Number.parseFloat(cs.paddingRight) || 0,
    bottom: Number.parseFloat(cs.paddingBottom) || 0,
    left: Number.parseFloat(cs.paddingLeft) || 0,
  };
  probe.remove();
  return insets;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getStorage(custom?: StorageLike | null): StorageLike | null {
  if (custom !== undefined) return custom;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadHudLayouts(leftHandedDefault = false, storage?: StorageLike | null): HudLayouts {
  const defaults = buildDefaultLayouts(leftHandedDefault);
  const s = getStorage(storage);
  if (!s) return defaults;
  try {
    const unified = loadUnifiedSave(s);
    return {
      version: 1,
      portrait: sanitizeProfile(unified.hudLayouts.portrait, defaults.portrait),
      landscape: sanitizeProfile(unified.hudLayouts.landscape, defaults.landscape),
    };
  } catch {
    return defaults;
  }
}

export function saveHudLayouts(layouts: HudLayouts, storage?: StorageLike | null): void {
  const s = getStorage(storage);
  if (!s) return;
  try {
    const copy = cloneLayouts(layouts);
    // Dual-write legacy v1 key so OTA rollbacks remain compatible.
    s.setItem(HUD_LAYOUT_STORAGE_KEY, JSON.stringify(copy));
    updateUnifiedSave((cur) => ({ ...cur, hudLayouts: copy }), s);
  } catch {
    // ignore storage quota errors
  }
}

export function isRotationHintDismissed(storage?: StorageLike | null): boolean {
  const s = getStorage(storage);
  if (!s) return false;
  try {
    return Boolean(loadUnifiedSave(s).hints.rotationDismissed);
  } catch {
    return false;
  }
}

export function dismissRotationHint(storage?: StorageLike | null): void {
  const s = getStorage(storage);
  if (!s) return;
  try {
    const raw = s.getItem(ROTATION_HINT_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    parsed.rotationDismissed = true;
    s.setItem(ROTATION_HINT_KEY, JSON.stringify(parsed));
    updateUnifiedSave((cur) => ({ ...cur, hints: { ...cur.hints, rotationDismissed: true } }), s);
  } catch {
    // ignore
  }
}
