import type { ArenaGeometry } from './arena.ts';
import type { Vec2 } from './types.ts';

/**
 * Lightweight circular solid collider interface shared by spawn safety
 * and future obstacle phases (zero premature physics implementation).
 */
export interface SolidCircleCollider {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

/** Optional dynamic geometry provider hook for future moving/morphing arenas. */
export type ArenaGeometryResolver = (tick: number, extraInset: number) => ArenaGeometry;

/** Optional additive environmental force-field hook for future hazards. */
export type ForceFieldProvider = (pos: Vec2, entityRadius: number, tick: number) => Vec2;

/** Optional future moving-shard velocity/containment update hook. */
export type ShardMotionHook = (pos: Vec2, dt: number, geom: ArenaGeometry) => Vec2;

/** Echo capacity policy hook for scalable echo management. */
export interface EchoBudgetPolicy {
  readonly maxActiveEchoes: number;
  readonly cullOutOfBounds: boolean;
}
