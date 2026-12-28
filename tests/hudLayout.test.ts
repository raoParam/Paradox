import { describe, expect, it } from 'vitest';
import {
  HUD_CONTROL_IDS,
  buildDefaultLayouts,
  buildDefaultProfile,
  clampNormalizedPosition,
  detectControlOverlaps,
  dismissRotationHint,
  isRotationHintDismissed,
  loadHudLayouts,
  mirrorProfileHorizontal,
  resolveProfileRects,
  saveHudLayouts,
} from '../src/game/hudLayout.ts';

function memStorage() {
  const map: Record<string, string> = {};
  return {
    map,
    getItem: (k: string) => (k in map ? map[k] : null),
    setItem: (k: string, v: string) => {
      map[k] = v;
    },
  };
}

describe('HUD layout profiles, narrow-screen overflow, clamping & overlap detection', () => {
  it('fits all 4 default controls cleanly inside 320x568 ultra-narrow portrait with zero overlap', () => {
    const profile = buildDefaultProfile('portrait', false);
    const rects = resolveProfileRects(profile, { width: 320, height: 568 }, { top: 0, right: 0, bottom: 0, left: 0 }, 'portrait');
    for (const id of HUD_CONTROL_IDS) {
      const r = rects[id];
      expect(r.left).toBeGreaterThanOrEqual(0);
      expect(r.right).toBeLessThanOrEqual(320);
      expect(r.top).toBeGreaterThanOrEqual(0);
      expect(r.bottom).toBeLessThanOrEqual(568);
      expect(Math.abs(r.right - r.left - (r.bottom - r.top))).toBeLessThan(0.01);
    }
    expect(detectControlOverlaps(rects)).toHaveLength(0);
  });

  it('fits all 4 default controls cleanly outside the arena on 667x375 and 844x390 landscape with zero overlap', () => {
    for (const vp of [{ width: 667, height: 375 }, { width: 844, height: 390 }]) {
      const profile = buildDefaultProfile('landscape', false);
      const rects = resolveProfileRects(profile, vp, { top: 0, right: 0, bottom: 0, left: 0 }, 'landscape');
      for (const id of HUD_CONTROL_IDS) {
        const r = rects[id];
        expect(r.left).toBeGreaterThanOrEqual(0);
        expect(r.right).toBeLessThanOrEqual(vp.width);
        expect(r.top).toBeGreaterThanOrEqual(0);
        expect(r.bottom).toBeLessThanOrEqual(vp.height);
      }
      expect(detectControlOverlaps(rects)).toHaveLength(0);
    }
  });

  it('clamps dragged controls inside safe-area bounds so they can never go off-screen', () => {
    const safe = { top: 44, right: 20, bottom: 34, left: 20 };
    const vp = { width: 390, height: 844 };
    const cfg = { x: 0.5, y: 0.5, size: 1.4, opacity: 1 };

    const clampedTL = clampNormalizedPosition('joystick', cfg, -500, -500, vp, safe, 'portrait');
    const rTL = resolveProfileRects(
      { ...buildDefaultProfile('portrait'), joystick: { ...cfg, ...clampedTL } },
      vp,
      safe,
      'portrait'
    ).joystick;
    expect(rTL.left).toBeGreaterThanOrEqual(safe.left);
    expect(rTL.top).toBeGreaterThanOrEqual(safe.top);

    const clampedBR = clampNormalizedPosition('attack', cfg, 9999, 9999, vp, safe, 'portrait');
    const rBR = resolveProfileRects(
      { ...buildDefaultProfile('portrait'), attack: { ...cfg, ...clampedBR } },
      vp,
      safe,
      'portrait'
    ).attack;
    expect(rBR.right).toBeLessThanOrEqual(vp.width - safe.right);
    expect(rBR.bottom).toBeLessThanOrEqual(vp.height - safe.bottom);
  });

  it('detects overlapping touch targets accurately', () => {
    const profile = buildDefaultProfile('portrait', false);
    profile.dash.x = profile.attack.x;
    profile.dash.y = profile.attack.y;
    const rects = resolveProfileRects(profile, { width: 390, height: 844 }, { top: 0, right: 0, bottom: 0, left: 0 }, 'portrait');
    const overlaps = detectControlOverlaps(rects);
    expect(overlaps.some((p) => (p.a === 'attack' && p.b === 'dash') || (p.a === 'dash' && p.b === 'attack'))).toBe(true);
  });

  it('mirrors profiles horizontally for Left-Handed mode and persists separate portrait/landscape profiles', () => {
    const storage = memStorage();
    const layouts = buildDefaultLayouts(false);
    layouts.portrait.joystick.size = 1.25;
    layouts.landscape.attack.opacity = 0.65;
    saveHudLayouts(layouts, storage);

    const loaded = loadHudLayouts(false, storage);
    expect(loaded.portrait.joystick.size).toBe(1.25);
    expect(loaded.landscape.attack.opacity).toBe(0.65);

    const mirrored = mirrorProfileHorizontal(loaded.portrait);
    expect(mirrored.joystick.x).toBeCloseTo(1 - loaded.portrait.joystick.x, 3);
    expect(mirrored.joystick.size).toBe(1.25);

    // Rotation hint dismissal persistence
    expect(isRotationHintDismissed(storage)).toBe(false);
    dismissRotationHint(storage);
    expect(isRotationHintDismissed(storage)).toBe(true);
  });

  it('falls back safely on corrupted localStorage JSON', () => {
    const storage = memStorage();
    storage.setItem('paradox.hud_layout.v1', '{broken-json');
    const loaded = loadHudLayouts(false, storage);
    expect(loaded.version).toBe(1);
    expect(loaded.portrait.joystick.size).toBe(1);
  });
});
