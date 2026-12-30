import { describe, expect, it } from 'vitest';
import { resolveArenaGeometry } from '../src/game/arena.ts';
import { BASELINE_LEVEL_CONFIG, validateLevelConfig, type LevelConfig } from '../src/game/content/levels.ts';
import { CHAPTER_2_LEVELS } from '../src/game/content/fractureCampaign.ts';
import {
  checkNavigableReachability,
  resolveObstaclesAtTick,
  sampleObstaclePosition,
  type ArenaObstacle,
  type ResolvedObstacle,
} from '../src/game/obstacles.ts';

describe('Phase 7.2 — Obstacle Motion & Validation', () => {
  it('evaluates linear and orbit motion deterministically from tick', () => {
    const lin: ArenaObstacle = {
      id: 'lin-1',
      x: 100,
      y: 200,
      radius: 20,
      motion: { type: 'linear', toX: 300, toY: 200, periodTicks: 100, easing: 'sine' },
    };
    expect(sampleObstaclePosition(lin, 0).x).toBeCloseTo(100, 5);
    expect(sampleObstaclePosition(lin, 50).x).toBeCloseTo(300, 5);
    expect(sampleObstaclePosition(lin, 100).x).toBeCloseTo(100, 5);

    const orb: ArenaObstacle = {
      id: 'orb-1',
      x: 300,
      y: 200,
      radius: 20,
      motion: { type: 'orbit', centerX: 200, centerY: 200, orbitRadius: 100, periodTicks: 120 },
    };
    expect(sampleObstaclePosition(orb, 0).x).toBeCloseTo(300, 5);
    expect(sampleObstaclePosition(orb, 30).y).toBeCloseTo(300, 5);
    expect(sampleObstaclePosition(orb, 60).x).toBeCloseTo(100, 5);
    expect(sampleObstaclePosition(orb, 120).x).toBeCloseTo(300, 5);
  });

  it('reuses resolved obstacle buffer across ticks without shrinking or leaking', () => {
    const defs: ArenaObstacle[] = [{ id: 'p1', x: 100, y: 100, radius: 22 }];
    const buf: ResolvedObstacle[] = [];
    resolveObstaclesAtTick(defs, 0, buf);
    const ref0 = buf[0];
    resolveObstaclesAtTick(defs, 5, buf);
    expect(buf[0]).toBe(ref0);
  });

  it('keeps all shipped fractureCampaign.ts obstacle levels valid', () => {
    for (const lvl of CHAPTER_2_LEVELS) {
      expect(validateLevelConfig(lvl).ok).toBe(true);
    }
  });

  it('rejects narrow impassable static obstacle gaps and out-of-bounds moving paths', () => {
    const narrowGap: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'narrow-gap-test',
      fracture: {
        obstacles: [
          { x: 260, y: 260, radius: 30 },
          { x: 340, y: 260, radius: 30 }, // gap = 20px < 2*18 + 12 = 48px
        ],
      },
    };
    expect(validateLevelConfig(narrowGap).ok).toBe(false);

    const oobMoving: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'oob-moving-test',
      arena: { ...BASELINE_LEVEL_CONFIG.arena, shape: 'circle', radius: 360 },
      fracture: {
        obstacles: [
          {
            x: 430,
            y: 430,
            radius: 25,
            motion: { type: 'orbit', centerX: 430, centerY: 430, orbitRadius: 350, periodTicks: 180 },
          },
        ],
      },
    };
    expect(validateLevelConfig(oobMoving).ok).toBe(false);
  });

  it('detects sealed-off arena pockets via BFS reachability check', () => {
    const geom = resolveArenaGeometry({ shape: 'square', width: 500, height: 500, margin: 20 });
    // Build a horizontal wall of pillars sealing the top half from the bottom half
    const wall = Array.from({ length: 7 }, (_, i) => ({
      x: 55 + i * 65,
      y: 250,
      radius: 34,
    }));
    const res = checkNavigableReachability(geom, wall, { x: 250, y: 380 }, 18);
    expect(res.ok).toBe(false);
    expect(res.reachableRatio).toBeLessThan(0.75);
  });

  it('rejects targets snapped across solid walls or sitting inside obstacles', () => {
    const geom = resolveArenaGeometry({ shape: 'square', width: 500, height: 500, margin: 20 });
    const blocker = [{ x: 250, y: 250, radius: 55 }];
    // Target inside blocker must be reported unreachable (never snapped out across wall)
    const insideTarget = checkNavigableReachability(
      geom,
      blocker,
      { x: 100, y: 100 },
      18,
      [{ x: 250, y: 250 }]
    );
    expect(insideTarget.ok).toBe(false);
    expect(insideTarget.unreachableTargets).toBe(1);

    // Spawn inside blocker must fail reachability explicitly
    const blockedSpawn = checkNavigableReachability(geom, blocker, { x: 250, y: 250 }, 18);
    expect(blockedSpawn.ok).toBe(false);
  });

  it('blocks BFS edge traversal when a thin obstacle lies strictly between adjacent grid nodes', () => {
    const geom = resolveArenaGeometry({ shape: 'square', width: 500, height: 500, margin: 20 });
    // Vertical row of closely spaced small pillars between left and right halves
    const thinWall = Array.from({ length: 19 }, (_, i) => ({
      x: 250,
      y: 44 + i * 23,
      radius: 10,
    }));
    const res = checkNavigableReachability(
      geom,
      thinWall,
      { x: 120, y: 250 },
      18,
      [{ x: 380, y: 250 }]
    );
    expect(res.ok).toBe(false);
    expect(res.unreachableTargets).toBe(1);
  });
});
