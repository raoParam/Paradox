import { containsPoint, getArenaBoundsBox, type ArenaGeometry } from './arena.ts';
import type { Vec2 } from './types.ts';

export type ObstacleMotion =
  | {
      readonly type: 'linear';
      readonly toX: number;
      readonly toY: number;
      /** Full back-and-forth round-trip duration in fixed simulation ticks. */
      readonly periodTicks: number;
      /** Normalized starting phase in [0, 1). Default 0. */
      readonly phase?: number;
      /** Motion curve. Default 'sine'. */
      readonly easing?: 'sine' | 'linear';
    }
  | {
      readonly type: 'orbit';
      readonly centerX: number;
      readonly centerY: number;
      readonly orbitRadius: number;
      /** Full 2π revolution duration in fixed simulation ticks. */
      readonly periodTicks: number;
      /** Normalized starting phase in [0, 1). Default 0. */
      readonly phase?: number;
      /** 1 = CCW, -1 = CW. Default 1. */
      readonly direction?: 1 | -1;
    };

export interface ArenaObstacle {
  readonly id?: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly motion?: ObstacleMotion;
  readonly accent?: string;
}

export interface ResolvedObstacle {
  readonly id: string;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  readonly radius: number;
  readonly moving: boolean;
  readonly accent?: string;
}

/**
 * Pure, deterministic obstacle position evaluator as a function of fixed tick.
 * Zero mutable state or drift — identical (def, tick) always produces the exact
 * same world coordinate.
 */
export function sampleObstaclePosition(def: ArenaObstacle, tick: number): Vec2 {
  const m = def.motion;
  if (!m) {
    return { x: def.x, y: def.y };
  }
  const period = Math.max(1, m.periodTicks);
  const rawPhase = ((tick / period) + (m.phase ?? 0)) % 1;
  const u = rawPhase < 0 ? rawPhase + 1 : rawPhase;

  if (m.type === 'linear') {
    const t =
      m.easing === 'linear'
        ? u <= 0.5
          ? u * 2
          : (1 - u) * 2
        : 0.5 - 0.5 * Math.cos(u * Math.PI * 2);
    return {
      x: def.x + (m.toX - def.x) * t,
      y: def.y + (m.toY - def.y) * t,
    };
  }

  // 'orbit'
  const dir = m.direction === -1 ? -1 : 1;
  const angle = u * Math.PI * 2 * dir;
  return {
    x: m.centerX + Math.cos(angle) * m.orbitRadius,
    y: m.centerY + Math.sin(angle) * m.orbitRadius,
  };
}

/**
 * Resolves all obstacles for `tick` into a caller-provided reusable buffer to
 * avoid per-tick GC allocations.
 */
export function resolveObstaclesAtTick(
  defs: readonly ArenaObstacle[] | undefined,
  tick: number,
  out: ResolvedObstacle[]
): ResolvedObstacle[] {
  if (!defs || defs.length === 0) {
    out.length = 0;
    return out;
  }

  out.length = defs.length;
  const prevTick = Math.max(0, tick - 1);

  for (let i = 0; i < defs.length; i++) {
    const def = defs[i];
    const curr = sampleObstaclePosition(def, tick);
    const prev = def.motion ? sampleObstaclePosition(def, prevTick) : curr;
    const existing = out[i];
    if (existing && existing.id === (def.id ?? `obs-${i}`) && existing.radius === def.radius) {
      existing.prevX = prev.x;
      existing.prevY = prev.y;
      existing.x = curr.x;
      existing.y = curr.y;
    } else {
      out[i] = {
        id: def.id ?? `obs-${i}`,
        x: curr.x,
        y: curr.y,
        prevX: prev.x,
        prevY: prev.y,
        radius: def.radius,
        moving: Boolean(def.motion),
        accent: def.accent,
      };
    }
  }

  return out;
}

/**
 * Samples representative circles covering a moving (or static) obstacle's swept path.
 * Used by level validation and shard placement to avoid sealing paths or spawning inside tracks.
 */
export function sampleObstacleEnvelope(
  def: ArenaObstacle,
  samples = 8
): Vec2[] {
  if (!def.motion) return [{ x: def.x, y: def.y }];
  const n = Math.max(4, Math.floor(samples));
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    pts.push(sampleObstaclePosition(def, (def.motion.periodTicks * i) / n));
  }
  return pts;
}

/**
 * Verifies actual navigable reachability inside `geom` around static obstacles
 * via a fast bounded BFS flood-fill. Confirms that no target points are sealed
 * off from `spawn`, and that the majority of open arena space stays connected.
 */
export function checkNavigableReachability(
  geom: ArenaGeometry,
  obstacles: readonly { x: number; y: number; radius: number }[],
  spawn: Vec2,
  entityRadius: number,
  targetPoints: readonly Vec2[] = []
): { ok: boolean; reachableRatio: number; unreachableTargets: number } {
  const box = getArenaBoundsBox(geom, entityRadius);
  const spanX = box.maxX - box.minX;
  const spanY = box.maxY - box.minY;
  if (spanX <= 0 || spanY <= 0) {
    return { ok: false, reachableRatio: 0, unreachableTargets: targetPoints.length };
  }

  const cols = 20;
  const rows = 20;
  const stepX = spanX / (cols - 1);
  const stepY = spanY / (rows - 1);

  const open = new Uint8Array(cols * rows);
  const visited = new Uint8Array(cols * rows);
  let openCount = 0;

  const isClear = (x: number, y: number): boolean => {
    if (!containsPoint(geom, x, y, entityRadius)) return false;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      const dx = x - o.x;
      const dy = y - o.y;
      const minD = o.radius + entityRadius;
      if (dx * dx + dy * dy < minD * minD) return false;
    }
    return true;
  };

  const isSegmentClear = (ax: number, ay: number, bx: number, by: number): boolean => {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      const minD = o.radius + entityRadius;
      let t = 0;
      if (lenSq > 1e-6) {
        t = ((o.x - ax) * abx + (o.y - ay) * aby) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
      }
      const px = ax + abx * t;
      const py = ay + aby * t;
      const dx = o.x - px;
      const dy = o.y - py;
      if (dx * dx + dy * dy < minD * minD) return false;
    }
    return true;
  };

  for (let r = 0; r < rows; r++) {
    const y = box.minY + r * stepY;
    for (let c = 0; c < cols; c++) {
      const x = box.minX + c * stepX;
      if (isClear(x, y)) {
        open[r * cols + c] = 1;
        openCount++;
      }
    }
  }

  if (openCount === 0) {
    return { ok: false, reachableRatio: 0, unreachableTargets: targetPoints.length };
  }

  // Only snap to a grid node that has direct unobstructed line-of-sight
  // so targets/spawns can never bridge across a solid obstacle wall.
  const nearestVisibleOpenIndex = (tx: number, ty: number): number => {
    if (!isClear(tx, ty)) return -1;
    let bestIdx = -1;
    let bestDistSq = Infinity;
    for (let r = 0; r < rows; r++) {
      const y = box.minY + r * stepY;
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (!open[idx]) continue;
        const x = box.minX + c * stepX;
        const dSq = (x - tx) * (x - tx) + (y - ty) * (y - ty);
        if (dSq >= bestDistSq) continue;
        if (!isSegmentClear(tx, ty, x, y)) continue;
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
    return bestIdx;
  };

  const startIdx = nearestVisibleOpenIndex(spawn.x, spawn.y);
  if (startIdx < 0) {
    return { ok: false, reachableRatio: 0, unreachableTargets: targetPoints.length };
  }

  const queue = new Int32Array(cols * rows);
  let head = 0;
  let tail = 0;
  queue[tail++] = startIdx;
  visited[startIdx] = 1;

  while (head < tail) {
    const cur = queue[head++];
    const r = Math.floor(cur / cols);
    const c = cur % cols;
    const cx = box.minX + c * stepX;
    const cy = box.minY + r * stepY;

    // 4-connected neighbors with edge-segment collision check (prevents tunneling through thin walls)
    if (c > 0 && open[cur - 1] && !visited[cur - 1] && isSegmentClear(cx, cy, cx - stepX, cy)) {
      visited[cur - 1] = 1;
      queue[tail++] = cur - 1;
    }
    if (c + 1 < cols && open[cur + 1] && !visited[cur + 1] && isSegmentClear(cx, cy, cx + stepX, cy)) {
      visited[cur + 1] = 1;
      queue[tail++] = cur + 1;
    }
    if (r > 0 && open[cur - cols] && !visited[cur - cols] && isSegmentClear(cx, cy, cx, cy - stepY)) {
      visited[cur - cols] = 1;
      queue[tail++] = cur - cols;
    }
    if (r + 1 < rows && open[cur + cols] && !visited[cur + cols] && isSegmentClear(cx, cy, cx, cy + stepY)) {
      visited[cur + cols] = 1;
      queue[tail++] = cur + cols;
    }
  }

  const reachableRatio = tail / openCount;
  let unreachableTargets = 0;
  for (const tp of targetPoints) {
    const tIdx = nearestVisibleOpenIndex(tp.x, tp.y);
    if (tIdx < 0 || !visited[tIdx]) unreachableTargets++;
  }

  return {
    ok: unreachableTargets === 0 && reachableRatio >= 0.75,
    reachableRatio,
    unreachableTargets,
  };
}
