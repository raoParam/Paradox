import { describe, expect, it } from 'vitest';
import { resolveArenaGeometry, type ArenaShape } from '../src/game/arena.ts';
import { clamp, resolveArenaMovement } from '../src/game/collision.ts';

function legacyRectClamp(x: number, y: number, r: number, w: number, h: number, m: number) {
  const inset = m + r;
  return {
    x: clamp(x, inset, w - inset),
    y: clamp(y, inset, h - inset),
  };
}

describe('Phase 7.1 — Comparative Physics Performance Benchmark', () => {
  it('benchmarks resolveArenaMovement across all 4 shapes against legacy AABB clamp', () => {
    const ticks = 10_000;
    const dt = 1 / 60;
    const w = 860;
    const h = 860;
    const m = 28;
    const r = 18;

    // Baseline legacy AABB clamp
    const t0Base = performance.now();
    let bx = w * 0.5;
    let by = h * 0.5;
    for (let i = 0; i < ticks; i++) {
      const p = legacyRectClamp(bx + Math.cos(i) * 8, by + Math.sin(i) * 8, r, w, h, m);
      bx = p.x;
      by = p.y;
    }
    const baseMsPerTick = (performance.now() - t0Base) / ticks;

    const results: Record<string, number> = { legacy_aabb: baseMsPerTick };
    for (const shape of ['square', 'rect', 'circle', 'hex'] as ArenaShape[]) {
      const geom = resolveArenaGeometry({ shape, width: w, height: h, margin: m, radius: 390 });
      const t0 = performance.now();
      let x = geom.cx;
      let y = geom.cy;
      let vx = 320;
      let vy = -260;
      for (let i = 0; i < ticks; i++) {
        const res = resolveArenaMovement(x, y, vx * dt, vy * dt, vx, vy, r, geom);
        x = res.x;
        y = res.y;
        vx = Math.cos(i * 0.13) * 420;
        vy = Math.sin(i * 0.17) * 420;
      }
      const msPerTick = (performance.now() - t0) / ticks;
      results[shape] = msPerTick;
      // Overhead relative to legacy AABB stays far below 0.05ms/tick (budget for 60 TPS is 16.67ms)
      expect(msPerTick - baseMsPerTick).toBeLessThan(0.05);
    }
    // Emit benchmark evidence in test output
    console.info(
      '[Phase 7.1 Benchmark ms/tick]',
      Object.entries(results)
        .map(([k, v]) => `${k}=${v.toFixed(6)}ms`)
        .join(' | ')
    );
  });
});
