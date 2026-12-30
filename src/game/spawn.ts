import { containsPoint, getArenaBoundsBox, type ArenaGeometry } from './arena.ts';
import { createSeededRng, distance } from './collision.ts';
import type { SolidCircleCollider } from './contracts.ts';
import type { Vec2 } from './types.ts';

export class NoValidSpawnError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NoValidSpawnError';
  }
}

export interface SpawnQuery {
  readonly geom: ArenaGeometry;
  readonly entityRadius: number;
  readonly preferred?: Vec2;
  readonly obstacles?: readonly SolidCircleCollider[];
  readonly avoidPoints?: readonly SolidCircleCollider[];
  readonly obstaclePadding?: number;
  readonly rng?: () => number;
  readonly seed?: number;
}

function isSpawnCandidateValid(
  x: number,
  y: number,
  query: SpawnQuery
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (!containsPoint(query.geom, x, y, query.entityRadius)) return false;

  const pad = Math.max(0, query.obstaclePadding ?? 0);
  if (query.obstacles) {
    for (let i = 0; i < query.obstacles.length; i++) {
      const obs = query.obstacles[i];
      if (distance(x, y, obs.x, obs.y) < obs.radius + query.entityRadius + pad) {
        return false;
      }
    }
  }
  if (query.avoidPoints) {
    for (let i = 0; i < query.avoidPoints.length; i++) {
      const av = query.avoidPoints[i];
      if (distance(x, y, av.x, av.y) < av.radius + query.entityRadius) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Centralized safe spawn resolver.
 * Never assumes the arena center is valid. Every fallback tier verifies ALL
 * constraints (arena containment, obstacles, avoidPoints). If no valid
 * position exists anywhere inside the arena, throws NoValidSpawnError explicitly.
 */
export function resolveSafeSpawn(query: SpawnQuery): Vec2 {
  const { geom, entityRadius } = query;
  const origin: Vec2 = query.preferred ?? geom.spawnHint ?? { x: geom.cx, y: geom.cy };

  // 1. Preferred point (or spawnHint / geometric center)
  if (isSpawnCandidateValid(origin.x, origin.y, query)) {
    return { x: origin.x, y: origin.y };
  }
  if (
    (Math.abs(origin.x - geom.cx) > 1e-6 || Math.abs(origin.y - geom.cy) > 1e-6) &&
    isSpawnCandidateValid(geom.cx, geom.cy, query)
  ) {
    return { x: geom.cx, y: geom.cy };
  }

  // 2. Deterministic spiral ring search around preferred origin
  const box = getArenaBoundsBox(geom, entityRadius);
  const maxDim = Math.max(box.maxX - box.minX, box.maxY - box.minY);
  const stepR = Math.max(12, entityRadius * 1.25);
  const maxRings = Math.min(24, Math.ceil(maxDim / stepR));

  for (let ring = 1; ring <= maxRings; ring++) {
    const r = ring * stepR;
    const samples = Math.min(32, 8 + ring * 4);
    for (let i = 0; i < samples; i++) {
      const angle = (i * Math.PI * 2) / samples;
      const cx = origin.x + Math.cos(angle) * r;
      const cy = origin.y + Math.sin(angle) * r;
      if (isSpawnCandidateValid(cx, cy, query)) {
        return { x: cx, y: cy };
      }
    }
  }

  // 3. Bounded deterministic obstacle-tangent probes (finds narrow valid pockets near walls/gaps)
  const pad = Math.max(0, query.obstaclePadding ?? 0);
  if (query.obstacles && query.obstacles.length > 0) {
    const maxObstacles = Math.min(query.obstacles.length, 64);
    for (let i = 0; i < maxObstacles; i++) {
      const obs = query.obstacles[i];
      const probeDist = obs.radius + entityRadius + pad + 0.05;
      for (let d = 0; d < 8; d++) {
        const angle = (d * Math.PI) / 4;
        const px = obs.x + Math.cos(angle) * probeDist;
        const py = obs.y + Math.sin(angle) * probeDist;
        if (isSpawnCandidateValid(px, py, query)) {
          return { x: px, y: py };
        }
      }
    }
  }

  // 4. Bounded multi-resolution deterministic grid sweep + seeded fallback strictly inside box
  const spanX = Math.max(0, box.maxX - box.minX);
  const spanY = Math.max(0, box.maxY - box.minY);
  if (spanX > 0 && spanY > 0) {
    // Stage A: coarse 12x12 grid
    const coarseSteps = 12;
    for (let gy = 0; gy <= coarseSteps; gy++) {
      const py = box.minY + (spanY * gy) / coarseSteps;
      for (let gx = 0; gx <= coarseSteps; gx++) {
        const px = box.minX + (spanX * gx) / coarseSteps;
        if (isSpawnCandidateValid(px, py, query)) {
          return { x: px, y: py };
        }
      }
    }

    // Stage B: finer 24x24 grid skipping indices already tested in Stage A
    const fineSteps = 24;
    for (let gy = 0; gy <= fineSteps; gy++) {
      const py = box.minY + (spanY * gy) / fineSteps;
      for (let gx = 0; gx <= fineSteps; gx++) {
        if (gx % 2 === 0 && gy % 2 === 0) continue;
        const px = box.minX + (spanX * gx) / fineSteps;
        if (isSpawnCandidateValid(px, py, query)) {
          return { x: px, y: py };
        }
      }
    }

    // Stage C: bounded seeded random sampling for irregular pockets
    const rng = query.rng ?? createSeededRng(query.seed ?? 0x51a7f31);
    for (let attempt = 0; attempt < 160; attempt++) {
      const rx = box.minX + rng() * spanX;
      const ry = box.minY + rng() * spanY;
      if (isSpawnCandidateValid(rx, ry, query)) {
        return { x: rx, y: ry };
      }
    }
  }

  throw new NoValidSpawnError(
    `No valid spawn position found inside ${geom.shape} arena (radius=${entityRadius}, obstacles=${query.obstacles?.length ?? 0})`
  );
}
