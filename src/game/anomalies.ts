import { createRegistry } from './content/registry.ts';
import type { AnomalyAnnouncement, AnomalyId } from './types.ts';

export interface AnomalyDefinition extends AnomalyAnnouncement {
  // Tuning parameters kept alongside definition for easy future balancing
  blackHolePullRadius?: number;
  blackHolePullSpeed?: number;
  blackHoleAvoidCenterRadius?: number;
  darknessRadius?: number;
  shrinkMaxInset?: number;
  iceAccelFactor?: number;
  iceDrag?: number;
  meteorIntervalTicks?: number;
  meteorWarnTicks?: number;
  meteorRadius?: number;
  meteorDamage?: number;
  portalRadius?: number;
  portalCooldownTicks?: number;
}

export const ANOMALY_REGISTRY: Readonly<Record<AnomalyId, AnomalyDefinition>> = {
  black_hole: {
    id: 'black_hole',
    name: 'BLACK HOLE',
    description: 'Central gravity well pulls you inward — dash to break free.',
    accent: '#a855f7',
    icon: '◉',
    blackHolePullRadius: 290,
    blackHolePullSpeed: 118,
    blackHoleAvoidCenterRadius: 145,
  },
  darkness: {
    id: 'darkness',
    name: 'DARKNESS',
    description: 'Arena lights offline. Shards pulse faintly beyond your beam.',
    accent: '#94a3b8',
    icon: '◐',
    darknessRadius: 235,
  },
  shrinking_arena: {
    id: 'shrinking_arena',
    name: 'SHRINKING ARENA',
    description: 'Containment walls close inward. All shards sit in the safe zone.',
    accent: '#f97316',
    icon: '▣',
    shrinkMaxInset: 108,
  },
  frozen_ground: {
    id: 'frozen_ground',
    name: 'FROZEN GROUND',
    description: 'Low-friction surface — momentum carries your movement.',
    accent: '#38bdf8',
    icon: '◇',
    iceAccelFactor: 0.14,
    iceDrag: 0.935,
  },
  meteor_shower: {
    id: 'meteor_shower',
    name: 'METEOR SHOWER',
    description: 'Dodge telegraphed orbital strikes across the arena.',
    accent: '#fb7185',
    icon: '☄',
    meteorIntervalTicks: 82,
    meteorWarnTicks: 68,
    meteorRadius: 56,
    meteorDamage: 18,
  },
  glitch_portals: {
    id: 'glitch_portals',
    name: 'GLITCH PORTALS',
    description: 'Paired rift gates instantly warp you across the arena.',
    accent: '#22d3ee',
    icon: '⧖',
    portalRadius: 28,
    portalCooldownTicks: 54,
  },
};

export const anomalyRegistry = createRegistry<AnomalyId, AnomalyDefinition>(
  'anomalies',
  Object.values(ANOMALY_REGISTRY)
);

export const ALL_ANOMALY_IDS: readonly AnomalyId[] = anomalyRegistry.ids();

export function getAnomalyDefinition(id: AnomalyId): AnomalyDefinition {
  return anomalyRegistry.get(id);
}

export function pickAnomalyForLevel(
  rng: () => number,
  previousId: AnomalyId | null,
  allowedPool: readonly AnomalyId[]
): AnomalyDefinition | null {
  if (allowedPool.length === 0) return null;
  const filtered = allowedPool.filter((id) => id !== previousId);
  const candidates = filtered.length > 0 ? filtered : allowedPool;
  const idx = Math.floor(rng() * candidates.length);
  return anomalyRegistry.get(candidates[Math.min(idx, candidates.length - 1)]);
}

export function pickRandomAnomaly(
  rng: () => number,
  previousId: AnomalyId | null,
  allowedPool?: readonly AnomalyId[]
): AnomalyDefinition {
  const source = allowedPool && allowedPool.length > 0 ? allowedPool : ALL_ANOMALY_IDS;
  const filtered = source.filter((id) => id !== previousId);
  const candidates = filtered.length > 0 ? filtered : source;
  const idx = Math.floor(rng() * candidates.length);
  return anomalyRegistry.get(candidates[Math.min(idx, candidates.length - 1)]);
}
