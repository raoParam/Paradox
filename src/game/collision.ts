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

export function clampToArena(x: number, y: number, radius: number): Vec2 {
  const minX = GAME_CONFIG.arenaMargin + radius;
  const maxX = GAME_CONFIG.arenaWidth - GAME_CONFIG.arenaMargin - radius;
  const minY = GAME_CONFIG.arenaMargin + radius;
  const maxY = GAME_CONFIG.arenaHeight - GAME_CONFIG.arenaMargin - radius;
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
  // Solid expanding disk feel up to current wave radius (generous and fair in fast combat)
  return circlesOverlap(waveX, waveY, waveRadius, targetX, targetY, targetRadius);
}

/** Deterministic PRNG (Mulberry32) so shard layouts are varied per run and reproducible in tests. */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateReachableShardPositions(
  count: number,
  timeline: number,
  spawn: Vec2,
  seed: number
): Vec2[] {
  const rng = createSeededRng((seed ^ (timeline * 2654435761)) >>> 0);
  const pad = GAME_CONFIG.arenaMargin + 86;
  const maxX = GAME_CONFIG.arenaWidth - pad;
  const maxY = GAME_CONFIG.arenaHeight - pad;
  const minDistFromSpawn = 165;
  const minDistBetweenShards = 200;

  const positions: Vec2[] = [];
  const baseAngle = rng() * Math.PI * 2;
  const ringRadius = 250;

  // Attempt balanced random positions first
  for (let i = 0; i < count; i++) {
    let placed = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      const candidate: Vec2 = {
        x: pad + rng() * (maxX - pad),
        y: pad + rng() * (maxY - pad),
      };
      if (distance(candidate.x, candidate.y, spawn.x, spawn.y) < minDistFromSpawn) continue;
      if (positions.some((p) => distance(candidate.x, candidate.y, p.x, p.y) < minDistBetweenShards)) {
        continue;
      }
      positions.push(candidate);
      placed = true;
      break;
    }

    // Guaranteed well-spaced fallback along a rotated ring
    if (!placed) {
      const angle = baseAngle + (i * Math.PI * 2) / count;
      const fx = clamp(spawn.x + Math.cos(angle) * ringRadius, pad, maxX);
      const fy = clamp(spawn.y + Math.sin(angle) * ringRadius, pad, maxY);
      positions.push({ x: fx, y: fy });
    }
  }

  return positions;
}
