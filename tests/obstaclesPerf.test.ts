import { describe, expect, it } from 'vitest';
import { resolveArenaGeometry, type ArenaShape } from '../src/game/arena.ts';
import { resolveArenaMovement } from '../src/game/collision.ts';
import { resolveObstaclesAtTick, type ArenaObstacle, type ResolvedObstacle } from '../src/game/obstacles.ts';

describe('Phase 7.2 — Obstacle Physics Performance Benchmark', () => {
  it('benchmarks 6 active obstacles (3 static + 3 moving) across all 4 shapes vs zero-obstacle baseline', () => {
    const ticks = 10_000;
    const dt = 1 / 60;
    const r = 18;
    const defs: ArenaObstacle[] = [
      { id: 's1', x: 260, y: 260, radius: 24 },
      { id: 's2', x: 600, y: 260, radius: 24 },
      { id: 's3', x: 430, y: 600, radius: 24 },
      {
        id: 'm1',
        x: 240,
        y: 430,
        radius: 20,
        motion: { type: 'linear', toX: 620, toY: 430, periodTicks: 180 },
      },
      {
        id: 'm2',
        x: 570,
        y: 430,
        radius: 20,
        motion: { type: 'orbit', centerX: 430, centerY: 430, orbitRadius: 140, periodTicks: 240 },
      },
      {
        id: 'm3',
        x: 290,
        y: 430,
        radius: 20,
        motion: { type: 'orbit', centerX: 430, centerY: 430, orbitRadius: 140, periodTicks: 240, phase: 0.5 },
      },
    ];
    const buf: ResolvedObstacle[] = [];
    const results: Record<string, number> = {};

    for (const shape of ['square', 'rect', 'circle', 'hex'] as ArenaShape[]) {
      const geom = resolveArenaGeometry({ shape, width: 860, height: 860, margin: 28, radius: 390 });

      const tBase = performance.now();
      let bx = geom.cx;
      let by = geom.cy;
      for (let i = 0; i < ticks; i++) {
        const res = resolveArenaMovement(bx, by, Math.cos(i) * 7, Math.sin(i) * 7, 320, -240, r, geom);
        bx = res.x;
        by = res.y;
      }
      const baseMs = (performance.now() - tBase) / ticks;

      const tObs = performance.now();
      let x = geom.cx;
      let y = geom.cy;
      for (let i = 0; i < ticks; i++) {
        resolveObstaclesAtTick(defs, i % 600, buf);
        const res = resolveArenaMovement(x, y, Math.cos(i) * 7, Math.sin(i) * 7, 320, -240, r, geom, buf);
        x = res.x;
        y = res.y;
      }
      const obsMs = (performance.now() - tObs) / ticks;
      results[shape] = obsMs;
      expect(obsMs - baseMs).toBeLessThan(0.05);
    }

    console.info(
      '[Phase 7.2 Obstacle Benchmark ms/tick]',
      Object.entries(results)
        .map(([k, v]) => `${k}=${v.toFixed(6)}ms`)
        .join(' | ')
    );
  });
});
