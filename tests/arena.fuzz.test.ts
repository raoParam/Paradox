import { describe, expect, it } from 'vitest';
import {
  queryArenaBoundary,
  resolveArenaGeometry,
  type ArenaShape,
} from '../src/game/arena.ts';
import { createSeededRng, resolveArenaMovement } from '../src/game/collision.ts';

describe('Phase 7.1 — Randomized Property-Based Arena Fuzz Tests (40,000 cases)', () => {
  const SHAPES: ArenaShape[] = ['square', 'rect', 'circle', 'hex'];

  for (const shape of SHAPES) {
    it(`maintains strict containment and zero NaN/Infinity across 10,000 randomized moves (${shape})`, () => {
      const rng = createSeededRng(0x710000 + shape.charCodeAt(0));
      const iterations = 10_000;

      for (let i = 0; i < iterations; i++) {
        const inset = rng() * 90;
        const radius = 8 + rng() * 22;
        const geom = resolveArenaGeometry(
          {
            shape,
            width: shape === 'rect' ? 960 : 860,
            height: shape === 'rect' ? 620 : 860,
            margin: 24,
            radius: 360 + rng() * 60,
            hexOrientation: i % 2 === 0 ? 'pointy' : 'flat',
          },
          inset
        );

        const startX = geom.cx + (rng() * 2 - 1) * geom.halfW * 0.8;
        const startY = geom.cy + (rng() * 2 - 1) * geom.halfH * 0.8;
        const speed = 150 + rng() * (760 * 5); // up to 5x normal dash speed
        const angle = rng() * Math.PI * 2;
        const vx = Math.cos(angle) * speed;
        const vy = Math.sin(angle) * speed;
        const dt = 1 / 60;

        const res = resolveArenaMovement(startX, startY, vx * dt, vy * dt, vx, vy, radius, geom);

        expect(Number.isFinite(res.x)).toBe(true);
        expect(Number.isFinite(res.y)).toBe(true);
        expect(Number.isFinite(res.vx)).toBe(true);
        expect(Number.isFinite(res.vy)).toBe(true);

        const check = queryArenaBoundary(geom, res.x, res.y, radius);
        expect(check.signedDistance).toBeLessThanOrEqual(1e-3);
      }
    });
  }
});
