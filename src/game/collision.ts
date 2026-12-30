import {
  containsPoint,
  getArenaBoundsBox,
  queryArenaBoundary,
  resolveArenaGeometry,
  type ArenaGeometry,
  type ArenaGeometryConfig,
} from './arena.ts';
import type { ResolvedObstacle } from './obstacles.ts';
import { GAME_CONFIG, type Vec2 } from './types.ts';

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function distanceSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function circlesOverlap(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number
): boolean {
  const rSum = ar + br;
  return distanceSq(ax, ay, bx, by) <= rSum * rSum;
}

export interface ArenaBounds extends ArenaGeometryConfig {
  width: number;
  height: number;
  margin: number;
}

const DEFAULT_ARENA_BOUNDS: ArenaBounds = {
  shape: 'rect',
  width: GAME_CONFIG.arenaWidth,
  height: GAME_CONFIG.arenaHeight,
  margin: GAME_CONFIG.arenaMargin,
};

export interface ArenaMovementResult {
  x: number;
  y: number;
  vx: number;
  vy: number;
  collided: boolean;
  obstacleCollided: boolean;
  normal: Vec2;
}

/**
 * Radius-aware movement resolver with sub-stepped anti-tunneling, smooth
 * tangential wall/pillar sliding, moving-obstacle interpolation, and a hard
 * final arena containment guarantee across square, rect, circle, and hex arenas.
 */
export function resolveArenaMovement(
  startX: number,
  startY: number,
  dx: number,
  dy: number,
  vx: number,
  vy: number,
  radius: number,
  geom: ArenaGeometry,
  obstacles?: readonly ResolvedObstacle[]
): ArenaMovementResult {
  const hasObs = Boolean(obstacles && obstacles.length > 0);
  let minObsR = radius;
  let maxObsMove = 0;
  if (hasObs && obstacles) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (o.radius < minObsR) minObsR = o.radius;
      if (o.moving) {
        const od = Math.hypot(o.x - o.prevX, o.y - o.prevY);
        if (od > maxObsMove) maxObsMove = od;
      }
    }
  }

  const moveDist = Math.hypot(dx, dy) + maxObsMove;
  const maxStep = Math.max(4, Math.min(radius, minObsR) * 0.5);
  const steps = moveDist > maxStep ? Math.min(24, Math.ceil(moveDist / maxStep)) : 1;
  const stepX = dx / steps;
  const stepY = dy / steps;

  let curX = startX;
  let curY = startY;
  let curVx = vx;
  let curVy = vy;
  let collided = false;
  let obstacleCollided = false;
  let lastNx = 0;
  let lastNy = -1;

  for (let s = 0; s < steps; s++) {
    curX += stepX;
    curY += stepY;

    const t = (s + 1) / steps;

    // Resolve solid static & moving obstacles before clamping to outer arena wall
    if (hasObs && obstacles) {
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        const ox = obs.moving ? obs.prevX + (obs.x - obs.prevX) * t : obs.x;
        const oy = obs.moving ? obs.prevY + (obs.y - obs.prevY) * t : obs.y;
        const odx = curX - ox;
        const ody = curY - oy;
        const minDist = radius + obs.radius;
        const dist = Math.hypot(odx, ody);
        if (dist < minDist) {
          collided = true;
          obstacleCollided = true;
          let nx: number;
          let ny: number;
          if (dist <= 1e-6) {
            // Zero-distance overlap: push toward arena center to avoid driving into walls
            const toCx = geom.cx - ox;
            const toCy = geom.cy - oy;
            const toCLen = Math.hypot(toCx, toCy);
            if (toCLen > 1e-6) {
              nx = toCx / toCLen;
              ny = toCy / toCLen;
            } else {
              nx = 1;
              ny = 0;
            }
            curX = ox + nx * minDist;
            curY = oy + ny * minDist;
          } else {
            nx = odx / dist;
            ny = ody / dist;
            const push = minDist - dist;
            curX += nx * push;
            curY += ny * push;
          }
          lastNx = nx;
          lastNy = ny;
          const vDotN = curVx * nx + curVy * ny;
          if (vDotN < 0) {
            curVx -= nx * vDotN;
            curVy -= ny * vDotN;
          }
        }
      }
    }

    const contact = queryArenaBoundary(geom, curX, curY, radius);
    if (!contact.inside) {
      collided = true;
      curX = contact.closest.x;
      curY = contact.closest.y;
      lastNx = contact.normal.x;
      lastNy = contact.normal.y;

      // Remove only the outward normal component so tangential velocity slides smoothly
      const vDotN = curVx * lastNx + curVy * lastNy;
      if (vDotN < 0) {
        curVx -= lastNx * vDotN;
        curVy -= lastNy * vDotN;
      }
    }
  }

  // Final pinch-safe projection pass: resolve residual obstacle overlap then hard-clamp to arena
  if (hasObs && obstacles) {
    for (let pass = 0; pass < 2; pass++) {
      let moved = false;
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        const odx = curX - obs.x;
        const ody = curY - obs.y;
        const minDist = radius + obs.radius;
        const dist = Math.hypot(odx, ody);
        if (dist < minDist) {
          moved = true;
          collided = true;
          obstacleCollided = true;
          if (dist <= 1e-6) {
            const toCx = geom.cx - obs.x;
            const toCy = geom.cy - obs.y;
            const toCLen = Math.hypot(toCx, toCy);
            const nx = toCLen > 1e-6 ? toCx / toCLen : 1;
            const ny = toCLen > 1e-6 ? toCy / toCLen : 0;
            curX = obs.x + nx * minDist;
            curY = obs.y + ny * minDist;
          } else {
            const nx = odx / dist;
            const ny = ody / dist;
            curX += nx * (minDist - dist);
            curY += ny * (minDist - dist);
          }
        }
      }
      const c = queryArenaBoundary(geom, curX, curY, radius);
      if (!c.inside) {
        collided = true;
        curX = c.closest.x;
        curY = c.closest.y;
        lastNx = c.normal.x;
        lastNy = c.normal.y;
      }
      if (!moved) break;
    }
  }

  // Final hard safety guarantee: entity can NEVER leave active arena containment
  const finalCheck = queryArenaBoundary(geom, curX, curY, radius);
  if (!finalCheck.inside) {
    collided = true;
    curX = finalCheck.closest.x;
    curY = finalCheck.closest.y;
    lastNx = finalCheck.normal.x;
    lastNy = finalCheck.normal.y;
    const vDotN = curVx * lastNx + curVy * lastNy;
    if (vDotN < 0) {
      curVx -= lastNx * vDotN;
      curVy -= lastNy * vDotN;
    }
  }

  return {
    x: curX,
    y: curY,
    vx: curVx,
    vy: curVy,
    collided,
    obstacleCollided,
    normal: { x: lastNx, y: lastNy },
  };
}

export function clampToArena(
  x: number,
  y: number,
  radius: number,
  extraInset = 0,
  bounds: ArenaBounds = DEFAULT_ARENA_BOUNDS
): Vec2 {
  const geom = resolveArenaGeometry(bounds, extraInset);
  const contact = queryArenaBoundary(geom, x, y, radius);
  return { x: contact.closest.x, y: contact.closest.y };
}

export function normalizeVector(x: number, y: number): Vec2 {
  const len = Math.hypot(x, y);
  if (len <= 1e-6) return { x: 0, y: 0 };
  if (len > 1) return { x: x / len, y: y / len };
  return { x, y };
}

export function ringHitsCircle(
  waveX: number,
  waveY: number,
  waveRadius: number,
  targetX: number,
  targetY: number,
  targetRadius: number
): boolean {
  return circlesOverlap(waveX, waveY, waveRadius, targetX, targetY, targetRadius);
}

/**
 * Shortest distance from point (px, py) to segment (ax, ay)-(bx, by).
 * Used for exact piercing Laser Beam collision detection.
 */
export function pointToSegmentDistance(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-6) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

export function beamHitsCircle(
  beamX: number,
  beamY: number,
  angle: number,
  range: number,
  width: number,
  targetX: number,
  targetY: number,
  targetRadius: number
): boolean {
  const endX = beamX + Math.cos(angle) * range;
  const endY = beamY + Math.sin(angle) * range;
  const dist = pointToSegmentDistance(targetX, targetY, beamX, beamY, endX, endY);
  return dist <= width * 0.5 + targetRadius;
}

/** Deterministic PRNG (Mulberry32) so layouts are varied per run and reproducible in tests. */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ShardPlacementOptions {
  extraInset?: number;
  avoidCenterRadius?: number;
  bounds?: ArenaBounds;
  geometry?: ArenaGeometry;
  obstacles?: readonly { x: number; y: number; radius: number }[];
}

export function generateReachableShardPositions(
  count: number,
  timeline: number,
  spawn: Vec2,
  seed: number,
  options: ShardPlacementOptions = {}
): Vec2[] {
  const bounds = options.bounds ?? DEFAULT_ARENA_BOUNDS;
  const obstacles = options.obstacles ?? [];
  const extraInset = Math.max(0, options.extraInset ?? 0);
  const geom = options.geometry ?? resolveArenaGeometry(bounds, extraInset);
  const avoidCenterRadius = Math.max(0, options.avoidCenterRadius ?? 0);
  const rawPad = Math.min(64, Math.min(bounds.width, bounds.height) * 0.08);
  const shardMargin = Math.min(rawPad, Math.max(18, Math.min(geom.halfW, geom.halfH) * 0.35));
  const box = getArenaBoundsBox(geom, shardMargin);
  const spanX = Math.max(1, box.maxX - box.minX);
  const spanY = Math.max(1, box.maxY - box.minY);
  const span = Math.min(spanX, spanY);

  const isInsideArena = (x: number, y: number, pad = shardMargin): boolean =>
    containsPoint(geom, x, y, pad);

  const isClearOfObstacles = (x: number, y: number, pad = 26): boolean => {
    for (const obs of obstacles) {
      if (distance(x, y, obs.x, obs.y) < obs.radius + pad) return false;
    }
    return true;
  };

  const rng = createSeededRng((seed ^ (timeline * 2654435761)) >>> 0);
  const minDistFromSpawn = Math.min(Math.max(145, avoidCenterRadius), Math.max(40, span * 0.35));
  const minDistBetweenShards = Math.min(
    Math.max(145, Math.min(200, span * 0.36)),
    Math.max(40, span * 0.45)
  );

  const positions: Vec2[] = [];
  const baseAngle = rng() * Math.PI * 2;
  const safeHalf = Math.max(48, span * 0.44);
  const ringRadius = clamp(Math.max(minDistFromSpawn + 12, safeHalf * 0.78), minDistFromSpawn, safeHalf);

  for (let i = 0; i < count; i++) {
    let placed = false;
    for (let attempt = 0; attempt < 120; attempt++) {
      const candidate: Vec2 = {
        x: box.minX + rng() * spanX,
        y: box.minY + rng() * spanY,
      };
      if (!isInsideArena(candidate.x, candidate.y)) continue;
      if (distance(candidate.x, candidate.y, spawn.x, spawn.y) < minDistFromSpawn) continue;
      if (!isClearOfObstacles(candidate.x, candidate.y)) continue;
      if (positions.some((p) => distance(candidate.x, candidate.y, p.x, p.y) < minDistBetweenShards)) {
        continue;
      }
      positions.push(candidate);
      placed = true;
      break;
    }

    if (!placed) {
      let foundFallback: Vec2 | null = null;
      // Pass 1: strict full shardMargin, obstacle clearance, and spacing from placed shards
      for (let step = 0; step < 36; step++) {
        const angle = baseAngle + (i * Math.PI * 2) / Math.max(1, count) + step * (Math.PI / 18);
        const raw = queryArenaBoundary(
          geom,
          spawn.x + Math.cos(angle) * ringRadius,
          spawn.y + Math.sin(angle) * ringRadius,
          shardMargin
        ).closest;
        if (
          isInsideArena(raw.x, raw.y, shardMargin) &&
          isClearOfObstacles(raw.x, raw.y) &&
          positions.every((p) => distance(raw.x, raw.y, p.x, p.y) >= minDistBetweenShards * 0.5)
        ) {
          foundFallback = raw;
          break;
        }
      }
      // Pass 2: if spacing cannot be met in a very tight arena, keep containment & obstacles strict
      if (!foundFallback) {
        for (let step = 0; step < 36; step++) {
          const angle = baseAngle + (i * Math.PI * 2) / Math.max(1, count) + step * (Math.PI / 18);
          const raw = queryArenaBoundary(
            geom,
            spawn.x + Math.cos(angle) * ringRadius,
            spawn.y + Math.sin(angle) * ringRadius,
            shardMargin
          ).closest;
          if (isInsideArena(raw.x, raw.y, shardMargin * 0.75) && isClearOfObstacles(raw.x, raw.y)) {
            foundFallback = raw;
            break;
          }
        }
      }
      if (!foundFallback) {
        throw new Error(
          `Unable to place shard ${i + 1}/${count} inside ${geom.shape} arena without violating constraints`
        );
      }
      positions.push(foundFallback);
    }
  }

  return positions;
}
