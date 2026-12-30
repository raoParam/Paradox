import { describe, expect, it } from 'vitest';
import { queryArenaBoundary, resolveArenaGeometry, type ArenaShape } from '../src/game/arena.ts';
import { createSeededRng, resolveArenaMovement } from '../src/game/collision.ts';
import { resolveObstaclesAtTick, type ArenaObstacle, type ResolvedObstacle } from '../src/game/obstacles.ts';

describe('Phase 7.2 — Randomized Obstacle + Shrinking Arena Fuzz Tests (20,000 cases)', () => {
  const SHAPES: ArenaShape[] = ['square', 'rect', 'circle', 'hex'];

  for (const shape of SHAPES) {
    it(`maintains strict containment and zero NaN/Infinity with static+moving obstacles (${shape})`, () => {
      const rng = createSeededRng(0x720000 + shape.charCodeAt(0));
      const defs: ArenaObstacle[] = [
        { id: 's1', x: 300, y: 300, radius: 26 },
        { id: 's2', x: 560, y: 300, radius: 26 },
        {
          id: 'm1',
          x: 280,
          y: 430,
          radius: 22,
          motion: { type: 'linear', toX: 580, toY: 430, periodTicks: 180 },
        },
        {
          id: 'm2',
          x: 570,
          y: 430,
          radius: 20,
          motion: { type: 'orbit', centerX: 430, centerY: 430, orbitRadius: 140, periodTicks: 240 },
        },
      ];
      const resolvedBuf: ResolvedObstacle[] = [];

      for (let i = 0; i < 5_000; i++) {
        const inset = rng() * 80;
        const radius = 12 + rng() * 14;
        const geom = resolveArenaGeometry(
          {
            shape,
            width: shape === 'rect' ? 960 : 860,
            height: shape === 'rect' ? 620 : 860,
            margin: 24,
            radius: 380,
            hexOrientation: i % 2 === 0 ? 'pointy' : 'flat',
          },
          inset
        );

        resolveObstaclesAtTick(defs, i % 600, resolvedBuf);

        const startX = geom.cx + (rng() * 2 - 1) * geom.halfW * 0.85;
        const startY = geom.cy + (rng() * 2 - 1) * geom.halfH * 0.85;
        const speed = 150 + rng() * (760 * 5);
        const angle = rng() * Math.PI * 2;
        const vx = Math.cos(angle) * speed;
        const vy = Math.sin(angle) * speed;
        const dt = 1 / 60;

        const res = resolveArenaMovement(
          startX,
          startY,
          vx * dt,
          vy * dt,
          vx,
          vy,
          radius,
          geom,
          resolvedBuf
        );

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
