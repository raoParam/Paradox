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

export interface ArenaBounds {
  width: number;
  height: number;
  margin: number;
}

const DEFAULT_ARENA_BOUNDS: ArenaBounds = {
  width: GAME_CONFIG.arenaWidth,
  height: GAME_CONFIG.arenaHeight,
  margin: GAME_CONFIG.arenaMargin,
};

export function clampToArena(
  x: number,
  y: number,
  radius: number,
  extraInset = 0,
  bounds: ArenaBounds = DEFAULT_ARENA_BOUNDS
): Vec2 {
  const inset = bounds.margin + Math.max(0, extraInset) + radius;
  const minX = Math.min(inset, bounds.width / 2);
  const maxX = Math.max(minX, bounds.width - inset);
  const minY = Math.min(inset, bounds.height / 2);
  const maxY = Math.max(minY, bounds.height - inset);
  return {
    x: clamp(x, minX, maxX),
    y: clamp(y, minY, maxY),
  };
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
  const isClearOfObstacles = (x: number, y: number, pad = 26): boolean => {
    for (const obs of obstacles) {
      if (distance(x, y, obs.x, obs.y) < obs.radius + pad) return false;
    }
    return true;
  };
  const rng = createSeededRng((seed ^ (timeline * 2654435761)) >>> 0);
  const extraInset = Math.max(0, options.extraInset ?? 0);
  const avoidCenterRadius = Math.max(0, options.avoidCenterRadius ?? 0);
  const rawPad = bounds.margin + extraInset + Math.min(64, Math.min(bounds.width, bounds.height) * 0.08);
  const padX = Math.min(rawPad, Math.max(bounds.margin, bounds.width * 0.35));
  const padY = Math.min(rawPad, Math.max(bounds.margin, bounds.height * 0.35));
  const maxX = Math.max(padX + 1, bounds.width - padX);
  const maxY = Math.max(padY + 1, bounds.height - padY);
  const span = Math.min(maxX - padX, maxY - padY);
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
    for (let attempt = 0; attempt < 100; attempt++) {
      const candidate: Vec2 = {
        x: padX + rng() * Math.max(10, maxX - padX),
        y: padY + rng() * Math.max(10, maxY - padY),
      };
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
      let fallback: Vec2 = {
        x: clamp(spawn.x + Math.cos(baseAngle + (i * Math.PI * 2) / Math.max(1, count)) * ringRadius, padX, maxX),
        y: clamp(spawn.y + Math.sin(baseAngle + (i * Math.PI * 2) / Math.max(1, count)) * ringRadius, padY, maxY),
      };
      for (let step = 0; step < 24; step++) {
        const angle = baseAngle + (i * Math.PI * 2) / Math.max(1, count) + step * (Math.PI / 12);
        const raw = {
          x: clamp(spawn.x + Math.cos(angle) * ringRadius, padX, maxX),
          y: clamp(spawn.y + Math.sin(angle) * ringRadius, padY, maxY),
        };
        if (isClearOfObstacles(raw.x, raw.y)) {
          fallback = raw;
          break;
        }
      }
      positions.push(fallback);
    }
  }

  return positions;
}
