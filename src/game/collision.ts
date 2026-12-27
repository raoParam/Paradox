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

export function clampToArena(x: number, y: number, radius: number, extraInset = 0): Vec2 {
  const inset = GAME_CONFIG.arenaMargin + Math.max(0, extraInset) + radius;
  const minX = inset;
  const maxX = GAME_CONFIG.arenaWidth - inset;
  const minY = inset;
  const maxY = GAME_CONFIG.arenaHeight - inset;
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
}

export function generateReachableShardPositions(
  count: number,
  timeline: number,
  spawn: Vec2,
  seed: number,
  options: ShardPlacementOptions = {}
): Vec2[] {
  const rng = createSeededRng((seed ^ (timeline * 2654435761)) >>> 0);
  const extraInset = Math.max(0, options.extraInset ?? 0);
  const avoidCenterRadius = Math.max(0, options.avoidCenterRadius ?? 0);
  const pad = GAME_CONFIG.arenaMargin + extraInset + 64;
  const maxX = GAME_CONFIG.arenaWidth - pad;
  const maxY = GAME_CONFIG.arenaHeight - pad;
  const minDistFromSpawn = Math.max(145, avoidCenterRadius);
  const minDistBetweenShards = Math.max(145, Math.min(200, (maxX - pad) * 0.36));

  const positions: Vec2[] = [];
  const baseAngle = rng() * Math.PI * 2;
  const safeHalf = Math.max(120, (maxX - pad) * 0.44);
  const ringRadius = clamp(Math.max(minDistFromSpawn + 12, safeHalf * 0.78), minDistFromSpawn, safeHalf);

  for (let i = 0; i < count; i++) {
    let placed = false;
    for (let attempt = 0; attempt < 80; attempt++) {
      const candidate: Vec2 = {
        x: pad + rng() * Math.max(10, maxX - pad),
        y: pad + rng() * Math.max(10, maxY - pad),
      };
      if (distance(candidate.x, candidate.y, spawn.x, spawn.y) < minDistFromSpawn) continue;
      if (positions.some((p) => distance(candidate.x, candidate.y, p.x, p.y) < minDistBetweenShards)) {
        continue;
      }
      positions.push(candidate);
      placed = true;
      break;
    }

    if (!placed) {
      const angle = baseAngle + (i * Math.PI * 2) / count;
      positions.push({
        x: clamp(spawn.x + Math.cos(angle) * ringRadius, pad, maxX),
        y: clamp(spawn.y + Math.sin(angle) * ringRadius, pad, maxY),
      });
    }
  }

  return positions;
}
