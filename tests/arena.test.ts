import { describe, expect, it } from 'vitest';
import {
  containsPoint,
  getArenaVertices,
  getEffectivePlayArea,
  queryArenaBoundary,
  resolveArenaGeometry,
  type ArenaShape,
} from '../src/game/arena.ts';
import {
  clampToArena,
  generateReachableShardPositions,
  resolveArenaMovement,
} from '../src/game/collision.ts';
import {
  BASELINE_LEVEL_CONFIG,
  formatCampaignArenaLabel,
  validateLevelConfig,
  type LevelConfig,
} from '../src/game/content/levels.ts';
import { screenToWorld, worldToScreen, type ArenaFrame } from '../src/game/renderer.ts';
import { FractureRuntime } from '../src/game/fractureRuntime.ts';
import { NoValidSpawnError, resolveSafeSpawn } from '../src/game/spawn.ts';

describe('Phase 7.1 — Arena Geometry & Math Kernel', () => {
  const shapes: ArenaShape[] = ['square', 'rect', 'circle', 'hex'];

  it('computes accurate signed distances and unit inward normals for all shapes', () => {
    for (const shape of shapes) {
      const geom = resolveArenaGeometry({
        shape,
        width: shape === 'rect' ? 960 : 860,
        height: shape === 'rect' ? 640 : 860,
        margin: 28,
        radius: 400,
        hexOrientation: 'pointy',
      });

      const center = queryArenaBoundary(geom, geom.cx, geom.cy, 18);
      expect(center.inside).toBe(true);
      expect(center.signedDistance).toBeLessThan(0);
      expect(Math.hypot(center.normal.x, center.normal.y)).toBeCloseTo(1, 5);

      const farOut = queryArenaBoundary(geom, geom.cx + 2000, geom.cy + 1500, 18);
      expect(farOut.inside).toBe(false);
      expect(farOut.signedDistance).toBeGreaterThan(0);
      expect(Math.hypot(farOut.normal.x, farOut.normal.y)).toBeCloseTo(1, 5);

      // Clamped point must lie strictly inside or on boundary
      const checkClosest = queryArenaBoundary(geom, farOut.closest.x, farOut.closest.y, 18);
      expect(checkClosest.signedDistance).toBeLessThanOrEqual(1e-4);
    }
  });

  it('supports pointy (default) and flat hex orientations', () => {
    const pointy = resolveArenaGeometry({ shape: 'hex', width: 860, height: 860, margin: 20, radius: 400 });
    const flat = resolveArenaGeometry({
      shape: 'hex',
      width: 860,
      height: 860,
      margin: 20,
      radius: 400,
      hexOrientation: 'flat',
    });

    expect(pointy.hexOrientation).toBe('pointy');
    expect(flat.hexOrientation).toBe('flat');

    const pVerts = getArenaVertices(pointy);
    const fVerts = getArenaVertices(flat);
    expect(pVerts).toHaveLength(6);
    expect(fVerts).toHaveLength(6);
    // Pointy top vertex has x === cx; flat right vertex has y === cy
    expect(pVerts[0].x).toBeCloseTo(pointy.cx, 4);
    expect(fVerts[0].y).toBeCloseTo(flat.cy, 4);
  });

  it('computes analytical play area accurately', () => {
    const sq = resolveArenaGeometry({ shape: 'square', width: 860, height: 600, margin: 0 });
    expect(getEffectivePlayArea(sq)).toBeCloseTo(600 * 600, 2);

    const rect = resolveArenaGeometry({ shape: 'rect', width: 900, height: 500, margin: 0 });
    expect(getEffectivePlayArea(rect)).toBeCloseTo(900 * 500, 2);

    const circ = resolveArenaGeometry({ shape: 'circle', width: 800, height: 800, margin: 0, radius: 300 });
    expect(getEffectivePlayArea(circ)).toBeCloseTo(Math.PI * 300 * 300, 2);

    const hex = resolveArenaGeometry({ shape: 'hex', width: 800, height: 800, margin: 0, radius: 300 });
    expect(getEffectivePlayArea(hex)).toBeCloseTo((3 * Math.sqrt(3) * 0.5) * 300 * 300, 2);
  });

  it('preserves smooth tangential velocity when sliding along non-orthogonal walls', () => {
    const circle = resolveArenaGeometry({ shape: 'circle', width: 860, height: 860, margin: 20, radius: 360 });
    const r = 18;
    const startX = circle.cx + circle.radius - r;
    const startY = circle.cy;
    // Move diagonally into the right wall (vx pushes outward, vy slides upward)
    const res = resolveArenaMovement(startX, startY, 12, -20, 200, -300, r, circle);
    expect(res.collided).toBe(true);
    expect(Math.abs(res.vy)).toBeGreaterThan(285); // >= 95% tangential speed preserved
    expect(containsPoint(circle, res.x, res.y, r)).toBe(true);
  });

  it('prevents dash tunneling up to 5x normal dash speed', () => {
    const hex = resolveArenaGeometry({ shape: 'hex', width: 860, height: 860, margin: 20, radius: 380 });
    const res = resolveArenaMovement(hex.cx, hex.cy, 3800 * (1 / 60) * 10, 0, 3800, 0, 18, hex);
    expect(res.collided).toBe(true);
    const check = queryArenaBoundary(hex, res.x, res.y, 18);
    expect(check.signedDistance).toBeLessThanOrEqual(1e-4);
  });

  it('keeps legacy clampToArena consistent with resolveArenaGeometry', () => {
    const clamped = clampToArena(-100, 999, 18, 0, { shape: 'rect', width: 860, height: 860, margin: 28 });
    expect(clamped.x).toBeCloseTo(46, 4);
    expect(clamped.y).toBeCloseTo(814, 4);
  });

  it('round-trips screenToWorld and worldToScreen with < 1e-6 precision', () => {
    const frame: ArenaFrame = {
      originX: 184.5,
      originY: 62.25,
      drawSize: 580,
      drawW: 580,
      drawH: 420,
      scale: 0.725,
    };
    const wx = 432.1;
    const wy = 289.7;
    const s = worldToScreen(wx, wy, frame);
    const w2 = screenToWorld(s.x, s.y, frame);
    expect(w2.x).toBeCloseTo(wx, 6);
    expect(w2.y).toBeCloseTo(wy, 6);
  });

  it('formats campaign CH/EP labels with zero-padding', () => {
    expect(formatCampaignArenaLabel(1, 1)).toBe('CH 01 · EP 01');
    expect(formatCampaignArenaLabel(2, 10)).toBe('CH 02 · EP 10');
  });

  it('resolves safe spawn when center is blocked and throws NoValidSpawnError when infeasible', () => {
    const geom = resolveArenaGeometry({ shape: 'circle', width: 860, height: 860, margin: 28, radius: 380 });
    const obstacle = { x: geom.cx, y: geom.cy, radius: 120 };
    const safe = resolveSafeSpawn({
      geom,
      entityRadius: 18,
      obstacles: [obstacle],
      seed: 42,
    });
    expect(containsPoint(geom, safe.x, safe.y, 18)).toBe(true);
    expect(Math.hypot(safe.x - obstacle.x, safe.y - obstacle.y)).toBeGreaterThanOrEqual(120 + 18);

    // Huge obstacle blocks the entire arena -> MUST throw explicitly
    expect(() =>
      resolveSafeSpawn({
        geom,
        entityRadius: 18,
        obstacles: [{ x: geom.cx, y: geom.cy, radius: 1000 }],
      })
    ).toThrow(NoValidSpawnError);
  });

  it('validates generalized arena shapes and rejects invalid config', () => {
    const circleLvl: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'test-circle',
      arena: { ...BASELINE_LEVEL_CONFIG.arena, shape: 'circle', radius: 380 },
    };
    expect(validateLevelConfig(circleLvl).ok).toBe(true);

    const badHex: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'test-bad-hex',
      arena: {
        ...BASELINE_LEVEL_CONFIG.arena,
        shape: 'hex',
        hexOrientation: 'diagonal' as unknown as 'pointy',
      },
    };
    expect(validateLevelConfig(badHex).ok).toBe(false);
  });

  it('rejects obstacles outside circle/hex shape even if inside the rectangular box', () => {
    // Corner (60, 60) is inside the 860x860 rect minus margin=28,
    // but far outside the inscribed circle (radius=400, centered at 430,430).
    const badCircleObstacle: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'test-circle-oob-obstacle',
      arena: { ...BASELINE_LEVEL_CONFIG.arena, shape: 'circle', width: 860, height: 860, margin: 28, radius: 400 },
      fracture: {
        obstacles: [{ x: 60, y: 60, radius: 20 }],
      },
    };
    expect(validateLevelConfig(badCircleObstacle).ok).toBe(false);

    const badHexObstacle: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'test-hex-oob-obstacle',
      arena: { ...BASELINE_LEVEL_CONFIG.arena, shape: 'hex', width: 860, height: 860, margin: 28, radius: 400 },
      fracture: {
        obstacles: [{ x: 60, y: 60, radius: 20 }],
      },
    };
    expect(validateLevelConfig(badHexObstacle).ok).toBe(false);
  });

  it('checks obstacle spawn clearance against spawnHint when provided', () => {
    const blockedHint: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'test-blocked-hint',
      arena: { ...BASELINE_LEVEL_CONFIG.arena, shape: 'rect', spawnHint: { x: 250, y: 250 } },
      fracture: {
        obstacles: [{ x: 255, y: 250, radius: 25 }],
      },
    };
    expect(validateLevelConfig(blockedHint).ok).toBe(false);
  });

  it('resolves geometric center on an exact-fit arena when preferred spawn is blocked', () => {
    const tightGeom = resolveArenaGeometry({ shape: 'circle', width: 200, height: 200, margin: 20, radius: 40 });
    // effective radius = 20, entityRadius = 20 -> only (100, 100) is valid (spanX=0, spanY=0)
    const pt = resolveSafeSpawn({
      geom: tightGeom,
      entityRadius: 20,
      preferred: { x: 0, y: 0 },
    });
    expect(pt.x).toBeCloseTo(tightGeom.cx, 5);
    expect(pt.y).toBeCloseTo(tightGeom.cy, 5);
  });

  it('keeps fallback shards strictly inside shrunk non-rect arenas and avoids stacking', () => {
    const geom = resolveArenaGeometry({ shape: 'hex', width: 860, height: 860, margin: 28, radius: 390 }, 108);
    const spawn = { x: geom.cx + geom.apothem * 0.65, y: geom.cy };
    const positions = generateReachableShardPositions(5, 3, spawn, 777, {
      geometry: geom,
      bounds: { shape: 'hex', width: 860, height: 860, margin: 28, radius: 390 },
      extraInset: 108,
    });
    expect(positions).toHaveLength(5);
    for (const pos of positions) {
      expect(containsPoint(geom, pos.x, pos.y, 18)).toBe(true);
    }
    // Verify not all shards collapsed onto one identical point
    const unique = new Set(positions.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`));
    expect(unique.size).toBeGreaterThanOrEqual(4);
  });

  it('keeps obstacle resolution strictly inside arena containment at corners and under shrinking', () => {
    const fracture = new FractureRuntime();
    for (const shape of shapes) {
      const geom = resolveArenaGeometry(
        { shape, width: shape === 'rect' ? 960 : 860, height: shape === 'rect' ? 620 : 860, margin: 28, radius: 390 },
        100
      );
      const r = 18;
      // Place an obstacle very close to the outer right/top boundary of the shrunk arena
      const obs = { x: geom.cx + geom.halfW - r - 4, y: geom.cy, radius: 36 };
      // Position player between the obstacle and the wall (where un-clamped push would escape)
      const res = fracture.resolveObstacles(obs.x + obs.radius * 0.5, obs.y, r, [obs], geom);
      expect(containsPoint(geom, res.x, res.y, r - 1e-4)).toBe(true);

      // Exact center overlap (dist === 0) must stay inside arena containment too
      const resZero = fracture.resolveObstacles(obs.x, obs.y, r, [obs], geom);
      expect(containsPoint(geom, resZero.x, resZero.y, r - 1e-4)).toBe(true);
    }
  });

  it('finds a narrow valid spawn pocket via obstacle-tangent probes and stays deterministic', () => {
    const geom = resolveArenaGeometry({ shape: 'square', width: 240, height: 240, margin: 10 });
    // Two large obstacles almost fill the square, leaving a narrow tangent pocket near top/bottom
    const obstacles = [
      { x: 120 - 52, y: 120, radius: 60 },
      { x: 120 + 52, y: 120, radius: 60 },
    ];
    const a = resolveSafeSpawn({ geom, entityRadius: 12, obstacles, seed: 111 });
    const b = resolveSafeSpawn({ geom, entityRadius: 12, obstacles, seed: 999 });
    expect(containsPoint(geom, a.x, a.y, 12)).toBe(true);
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.y).toBeCloseTo(b.y, 6);
    for (const obs of obstacles) {
      expect(Math.hypot(a.x - obs.x, a.y - obs.y)).toBeGreaterThanOrEqual(obs.radius + 12 - 1e-4);
    }
  });
});
