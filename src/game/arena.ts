import { GAME_CONFIG, type Vec2 } from './types.ts';

export type ArenaShape = 'square' | 'rect' | 'circle' | 'hex';
export type HexOrientation = 'pointy' | 'flat';

export interface ArenaGeometryConfig {
  readonly shape?: ArenaShape;
  readonly width: number;
  readonly height: number;
  readonly margin: number;
  readonly radius?: number;
  readonly hexOrientation?: HexOrientation;
  readonly spawnHint?: Vec2;
  readonly displayLabel?: string;
}

export interface ArenaBoundsBox {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export interface ArenaHalfPlane {
  /** Outward unit normal (points from center toward exterior). */
  readonly nx: number;
  readonly ny: number;
  /** Distance from center to edge (apothem). */
  readonly dist: number;
}

export interface ArenaGeometry {
  readonly shape: ArenaShape;
  readonly width: number;
  readonly height: number;
  readonly margin: number;
  readonly extraInset: number;
  readonly cx: number;
  readonly cy: number;
  /** Half-width of effective playable area (before entity radius). */
  readonly halfW: number;
  /** Half-height of effective playable area (before entity radius). */
  readonly halfH: number;
  /** Effective outer radius (circle radius or hex circumradius) before entity radius. */
  readonly radius: number;
  /** Hex apothem (center to edge midpoint) before entity radius. */
  readonly apothem: number;
  readonly hexOrientation: HexOrientation;
  /** Precomputed 6 half-planes for hex arenas (empty for other shapes). */
  readonly hexPlanes: readonly ArenaHalfPlane[];
  /** Optional preferred spawn location in world coordinates. */
  readonly spawnHint?: Vec2;
  readonly displayLabel?: string;
}

export interface ArenaContact {
  /** True when entity is strictly inside or touching the safe boundary (signedDistance <= 0). */
  readonly inside: boolean;
  /** < 0 inside safe zone, 0 on boundary, > 0 outside safe zone. */
  readonly signedDistance: number;
  /** Nearest valid point on or inside the safe boundary. */
  readonly closest: Vec2;
  /** Unit inward normal pointing from boundary toward interior. */
  readonly normal: Vec2;
}

const SQRT3 = Math.sqrt(3);
const SQRT3_OVER_2 = SQRT3 * 0.5;
const MIN_EFFECTIVE_EXTENT = 1;

const HEX_NORMALS_POINTY: readonly { nx: number; ny: number }[] = Object.freeze(
  Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 3) * i;
    return Object.freeze({ nx: Math.cos(angle), ny: Math.sin(angle) });
  })
);

const HEX_NORMALS_FLAT: readonly { nx: number; ny: number }[] = Object.freeze(
  Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 3) * i + Math.PI / 6;
    return Object.freeze({ nx: Math.cos(angle), ny: Math.sin(angle) });
  })
);

export const DEFAULT_ARENA_CONFIG: ArenaGeometryConfig = Object.freeze({
  shape: 'rect',
  width: GAME_CONFIG.arenaWidth,
  height: GAME_CONFIG.arenaHeight,
  margin: GAME_CONFIG.arenaMargin,
});

function buildHexPlanes(orientation: HexOrientation, apothem: number): readonly ArenaHalfPlane[] {
  const dirs = orientation === 'flat' ? HEX_NORMALS_FLAT : HEX_NORMALS_POINTY;
  return dirs.map((d) => ({ nx: d.nx, ny: d.ny, dist: apothem }));
}

export function resolveArenaGeometry(
  config: ArenaGeometryConfig,
  extraInset = 0
): ArenaGeometry {
  const shape: ArenaShape = config.shape ?? 'rect';
  const hexOrientation: HexOrientation = config.hexOrientation ?? 'pointy';
  const safeInset = Math.max(0, Number.isFinite(extraInset) ? extraInset : 0);
  const cx = config.width * 0.5;
  const cy = config.height * 0.5;
  const totalPad = config.margin + safeInset;

  if (shape === 'square') {
    const side = Math.min(config.width, config.height);
    const half = Math.max(MIN_EFFECTIVE_EXTENT, side * 0.5 - totalPad);
    return {
      shape,
      width: config.width,
      height: config.height,
      margin: config.margin,
      extraInset: safeInset,
      cx,
      cy,
      halfW: half,
      halfH: half,
      radius: half * Math.SQRT2,
      apothem: half,
      hexOrientation,
      hexPlanes: [],
      spawnHint: config.spawnHint,
      displayLabel: config.displayLabel,
    };
  }

  if (shape === 'circle') {
    const baseR =
      config.radius !== undefined && Number.isFinite(config.radius)
        ? config.radius
        : Math.min(config.width, config.height) * 0.5;
    const effR = Math.max(MIN_EFFECTIVE_EXTENT, baseR - totalPad);
    return {
      shape,
      width: config.width,
      height: config.height,
      margin: config.margin,
      extraInset: safeInset,
      cx,
      cy,
      halfW: effR,
      halfH: effR,
      radius: effR,
      apothem: effR,
      hexOrientation,
      hexPlanes: [],
      spawnHint: config.spawnHint,
      displayLabel: config.displayLabel,
    };
  }

  if (shape === 'hex') {
    const baseR =
      config.radius !== undefined && Number.isFinite(config.radius)
        ? config.radius
        : Math.min(config.width, config.height) * 0.5;
    const baseApothem = baseR * SQRT3_OVER_2;
    const effApothem = Math.max(MIN_EFFECTIVE_EXTENT, baseApothem - totalPad);
    const effR = effApothem / SQRT3_OVER_2;
    return {
      shape,
      width: config.width,
      height: config.height,
      margin: config.margin,
      extraInset: safeInset,
      cx,
      cy,
      halfW: hexOrientation === 'flat' ? effR : effApothem,
      halfH: hexOrientation === 'flat' ? effApothem : effR,
      radius: effR,
      apothem: effApothem,
      hexOrientation,
      hexPlanes: buildHexPlanes(hexOrientation, effApothem),
      spawnHint: config.spawnHint,
      displayLabel: config.displayLabel,
    };
  }

  // Default: 'rect'
  const halfW = Math.max(MIN_EFFECTIVE_EXTENT, config.width * 0.5 - totalPad);
  const halfH = Math.max(MIN_EFFECTIVE_EXTENT, config.height * 0.5 - totalPad);
  return {
    shape: 'rect',
    width: config.width,
    height: config.height,
    margin: config.margin,
    extraInset: safeInset,
    cx,
    cy,
    halfW,
    halfH,
    radius: Math.hypot(halfW, halfH),
    apothem: Math.min(halfW, halfH),
    hexOrientation,
    hexPlanes: [],
    spawnHint: config.spawnHint,
    displayLabel: config.displayLabel,
  };
}

/** Returns polygon vertices in world coordinates (CCW order) for 'square' | 'rect' | 'hex'. */
export function getArenaVertices(geom: ArenaGeometry): Vec2[] {
  if (geom.shape === 'circle') return [];
  if (geom.shape === 'hex') {
    const startAngle = geom.hexOrientation === 'flat' ? 0 : -Math.PI / 2;
    const verts: Vec2[] = [];
    for (let i = 0; i < 6; i++) {
      const a = startAngle + (Math.PI / 3) * i;
      verts.push({
        x: geom.cx + Math.cos(a) * geom.radius,
        y: geom.cy + Math.sin(a) * geom.radius,
      });
    }
    return verts;
  }
  // 'square' or 'rect'
  return [
    { x: geom.cx - geom.halfW, y: geom.cy - geom.halfH },
    { x: geom.cx + geom.halfW, y: geom.cy - geom.halfH },
    { x: geom.cx + geom.halfW, y: geom.cy + geom.halfH },
    { x: geom.cx - geom.halfW, y: geom.cy + geom.halfH },
  ];
}

export function getEffectivePlayArea(geom: ArenaGeometry): number {
  switch (geom.shape) {
    case 'circle':
      return Math.PI * geom.radius * geom.radius;
    case 'hex':
      return (3 * SQRT3 * 0.5) * geom.radius * geom.radius;
    case 'square':
    case 'rect':
      return (geom.halfW * 2) * (geom.halfH * 2);
  }
}

export function getArenaBoundsBox(geom: ArenaGeometry, entityRadius = 0): ArenaBoundsBox {
  const r = Math.max(0, entityRadius);
  const hw = Math.max(0, geom.halfW - r);
  const hh = Math.max(0, geom.halfH - r);
  return {
    minX: geom.cx - hw,
    maxX: geom.cx + hw,
    minY: geom.cy - hh,
    maxY: geom.cy + hh,
  };
}

/**
 * Exact signed-distance query against the arena boundary shrunk by entityRadius.
 * Returns nearest safe interior/boundary point and unit inward normal.
 */
export function queryArenaBoundary(
  geom: ArenaGeometry,
  x: number,
  y: number,
  entityRadius = 0
): ArenaContact {
  const r = Math.max(0, entityRadius);
  const dx = x - geom.cx;
  const dy = y - geom.cy;

  if (geom.shape === 'circle') {
    const effR = Math.max(0, geom.radius - r);
    const dist = Math.hypot(dx, dy);
    const sd = dist - effR;
    if (dist <= 1e-6) {
      return {
        inside: sd <= 0,
        signedDistance: sd,
        closest: { x: geom.cx, y: geom.cy },
        normal: { x: 0, y: -1 },
      };
    }
    const inv = 1 / dist;
    const nx = -dx * inv; // inward
    const ny = -dy * inv;
    const closest =
      sd <= 0
        ? { x, y }
        : { x: geom.cx + dx * inv * effR, y: geom.cy + dy * inv * effR };
    return {
      inside: sd <= 0,
      signedDistance: sd,
      closest,
      normal: { x: nx, y: ny },
    };
  }

  if (geom.shape === 'hex') {
    const effApothem = Math.max(0, geom.apothem - r);
    if (effApothem <= 1e-6) {
      const dist = Math.hypot(dx, dy);
      const inv = dist > 1e-6 ? 1 / dist : 0;
      return {
        inside: dist <= 1e-6,
        signedDistance: dist,
        closest: { x: geom.cx, y: geom.cy },
        normal: dist > 1e-6 ? { x: -dx * inv, y: -dy * inv } : { x: 0, y: -1 },
      };
    }

    // Build shrunk hex vertices for exact edge-segment closest-point projection at corners.
    const effR = effApothem / SQRT3_OVER_2;
    const planes = geom.hexPlanes;
    let maxPlaneDist = -Infinity;
    let bestNx = 0;
    let bestNy = -1;

    for (let i = 0; i < planes.length; i++) {
      const p = planes[i];
      const pd = dx * p.nx + dy * p.ny - effApothem;
      if (pd > maxPlaneDist) {
        maxPlaneDist = pd;
        bestNx = -p.nx; // inward
        bestNy = -p.ny;
      }
    }

    if (maxPlaneDist <= 0) {
      return {
        inside: true,
        signedDistance: maxPlaneDist,
        closest: { x, y },
        normal: { x: bestNx, y: bestNy },
      };
    }

    // Outside at least one plane: find exact closest point on the shrunk hexagon boundary
    const startAngle = geom.hexOrientation === 'flat' ? 0 : -Math.PI / 2;
    let minDistSq = Infinity;
    let cxBest = geom.cx;
    let cyBest = geom.cy;

    let ax = geom.cx + Math.cos(startAngle) * effR;
    let ay = geom.cy + Math.sin(startAngle) * effR;
    for (let i = 1; i <= 6; i++) {
      const a = startAngle + (Math.PI / 3) * (i % 6);
      const bx = geom.cx + Math.cos(a) * effR;
      const by = geom.cy + Math.sin(a) * effR;
      const abx = bx - ax;
      const aby = by - ay;
      const lenSq = abx * abx + aby * aby;
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * abx + (y - ay) * aby) / lenSq)) : 0;
      const px = ax + abx * t;
      const py = ay + aby * t;
      const ex = x - px;
      const ey = y - py;
      const dSq = ex * ex + ey * ey;
      if (dSq < minDistSq) {
        minDistSq = dSq;
        cxBest = px;
        cyBest = py;
      }
      ax = bx;
      ay = by;
    }

    const outDist = Math.sqrt(minDistSq);
    if (outDist > 1e-6) {
      const inv = 1 / outDist;
      return {
        inside: false,
        signedDistance: outDist,
        closest: { x: cxBest, y: cyBest },
        normal: { x: (cxBest - x) * inv, y: (cyBest - y) * inv },
      };
    }
    return {
      inside: false,
      signedDistance: maxPlaneDist,
      closest: { x: cxBest, y: cyBest },
      normal: { x: bestNx, y: bestNy },
    };
  }

  // 'square' or 'rect' exact box SDF
  const hw = Math.max(0, geom.halfW - r);
  const hh = Math.max(0, geom.halfH - r);
  const qx = Math.abs(dx) - hw;
  const qy = Math.abs(dy) - hh;

  if (qx <= 0 && qy <= 0) {
    // Strictly inside (or on edge)
    const sd = Math.max(qx, qy);
    let nx = 0;
    let ny = -1;
    if (qx >= qy) {
      nx = dx >= 0 ? -1 : 1;
      ny = 0;
    } else {
      nx = 0;
      ny = dy >= 0 ? -1 : 1;
    }
    return {
      inside: true,
      signedDistance: sd,
      closest: { x, y },
      normal: { x: nx, y: ny },
    };
  }

  // Outside safe rectangle
  const clampedX = Math.max(geom.cx - hw, Math.min(geom.cx + hw, x));
  const clampedY = Math.max(geom.cy - hh, Math.min(geom.cy + hh, y));
  const ex = x - clampedX;
  const ey = y - clampedY;
  const outDist = Math.hypot(ex, ey);
  if (outDist > 1e-6) {
    const inv = 1 / outDist;
    return {
      inside: false,
      signedDistance: outDist,
      closest: { x: clampedX, y: clampedY },
      normal: { x: -ex * inv, y: -ey * inv },
    };
  }

  return {
    inside: false,
    signedDistance: Math.max(qx, qy),
    closest: { x: clampedX, y: clampedY },
    normal: qx >= qy ? { x: dx >= 0 ? -1 : 1, y: 0 } : { x: 0, y: dy >= 0 ? -1 : 1 },
  };
}

export function containsPoint(
  geom: ArenaGeometry,
  x: number,
  y: number,
  entityRadius = 0
): boolean {
  return queryArenaBoundary(geom, x, y, entityRadius).inside;
}
