import { createRegistry } from './registry.ts';
import type { AnomalyId } from '../types.ts';

export type CursedAbilityId = 'blood_surge' | 'fragile_chronos' | 'glass_mirror';

export interface CursedAbilityDef {
  readonly id: CursedAbilityId;
  readonly name: string;
  readonly kind: 'active' | 'passive';
  readonly accent: string;
  readonly effectText: string;
  readonly drawbackText: string;
  readonly cooldownTicks: number;
  readonly hpCost?: number;
  readonly maxHpPenaltyRatio?: number;
  readonly incomingDamageMult?: number;
  readonly scoreMultBonus?: number;
}

export const CURSED_ABILITIES: readonly CursedAbilityDef[] = Object.freeze([
  {
    id: 'blood_surge',
    name: 'BLOOD SURGE',
    kind: 'active',
    accent: '#ef4444',
    effectText: 'Massive shockwave & overdrive burst.',
    drawbackText: 'Costs 14 HP per cast.',
    cooldownTicks: 300,
    hpCost: 14,
  },
  {
    id: 'fragile_chronos',
    name: 'FRAGILE CHRONOS',
    kind: 'active',
    accent: '#a855f7',
    effectText: 'Freezes all echoes & boss for 4s.',
    drawbackText: '+50% incoming damage for 6s.',
    cooldownTicks: 420,
    incomingDamageMult: 1.5,
  },
  {
    id: 'glass_mirror',
    name: 'GLASS MIRROR',
    kind: 'passive',
    accent: '#f59e0b',
    effectText: '+25% score multiplier.',
    drawbackText: '-15% Max HP when equipped.',
    cooldownTicks: 0,
    maxHpPenaltyRatio: 0.15,
    scoreMultBonus: 0.25,
  },
]);

export const cursedAbilityRegistry = createRegistry<CursedAbilityId, CursedAbilityDef>(
  'cursed-abilities',
  CURSED_ABILITIES
);

import type { ArenaObstacle, ObstacleMotion } from '../obstacles.ts';
export type { ArenaObstacle, ObstacleMotion };

export interface AbilityExhaustionConfig {
  readonly enabled: boolean;
  readonly cycleLength: number; // default 6
}

export interface ReverseTimelineConfig {
  readonly enabled: boolean;
  readonly startAtTimeline: number;
}

export interface EchoFusionConfig {
  readonly enabled: boolean;
  readonly minClones: number;
  readonly intervalTicks: number;
  readonly telegraphTicks: number;
}

export interface AnomalyCollisionConfig {
  readonly enabled: boolean;
  readonly maxSimultaneous: number;
}

export interface TimeDebtConfig {
  readonly enabled: boolean;
  readonly hpCostPerBorrow: number;
  readonly bonusSec: number;
  readonly maxUses: number;
}

export interface LastChanceConfig {
  readonly enabled: boolean;
  readonly survivalSec: number;
  readonly restoreHp: number;
}

export interface ParadoxBossConfig {
  readonly enabled: boolean;
  readonly baseHp: number;
  readonly phases: number; // typically 3
}

export interface FractureConfig {
  readonly abilityExhaustion?: AbilityExhaustionConfig;
  readonly reverseTimeline?: ReverseTimelineConfig;
  readonly echoFusion?: EchoFusionConfig;
  readonly anomalyCollision?: AnomalyCollisionConfig;
  readonly timeDebt?: TimeDebtConfig;
  readonly lastChance?: LastChanceConfig;
  readonly cursedPool?: readonly CursedAbilityId[];
  readonly obstacles?: readonly ArenaObstacle[];
  readonly paradoxBoss?: ParadoxBossConfig;
  readonly maxActiveEchoes?: number;
}

export interface FractureMechanicMeta {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly accent: string;
}

export const FRACTURE_MECHANICS: readonly FractureMechanicMeta[] = Object.freeze([
  {
    id: 'ability_exhaustion',
    name: 'ABILITY EXHAUSTION',
    description: 'Drafted abilities expire after their timeline and cannot repeat within a 6-timeline cycle.',
    accent: '#38bdf8',
  },
  {
    id: 'reverse_timeline',
    name: 'REVERSE TIMELINE',
    description: 'Past echoes replay your recorded path and attacks strictly in reverse.',
    accent: '#818cf8',
  },
  {
    id: 'echo_fusion',
    name: 'ECHO FUSION',
    description: 'Two active echoes tether and telegraph a combined shockwave at their midpoint.',
    accent: '#f43f5e',
  },
  {
    id: 'anomaly_collision',
    name: 'ANOMALY COLLISION',
    description: 'Compatible timeline hazards occur simultaneously in composable pairs.',
    accent: '#c084fc',
  },
  {
    id: 'time_debt',
    name: 'TIME DEBT',
    description: 'Exchange HP for emergency extra seconds with strict per-run limits.',
    accent: '#f59e0b',
  },
  {
    id: 'cursed_abilities',
    name: 'CURSED ABILITIES',
    description: 'High-power abilities carrying meaningful HP or vulnerability drawbacks.',
    accent: '#ef4444',
  },
  {
    id: 'last_chance',
    name: 'LAST CHANCE',
    description: 'Once per run, lethal failure opens a brief emergency survival window.',
    accent: '#22d3ee',
  },
  {
    id: 'paradox_boss',
    name: 'PARADOX BOSS',
    description: 'Three-phase boss assembled from your historical recordings.',
    accent: '#fb7185',
  },
]);

/**
 * Compatibility matrix for Anomaly Collision.
 * Pairs that visually or mechanically conflict (e.g., darkness + meteor telegraphs hidden)
 * are disallowed for fairness.
 */
const INCOMPATIBLE_ANOMALY_PAIRS: readonly (readonly [AnomalyId, AnomalyId])[] = [
  ['darkness', 'meteor_shower'],
  ['darkness', 'shrinking_arena'],
  ['shrinking_arena', 'black_hole'],
];

export function areAnomaliesCompatible(a: AnomalyId, b: AnomalyId): boolean {
  if (a === b) return false;
  for (const [x, y] of INCOMPATIBLE_ANOMALY_PAIRS) {
    if ((a === x && b === y) || (a === y && b === x)) return false;
  }
  return true;
}

export function getFractureMechanicLabels(fracture?: FractureConfig): string[] {
  if (!fracture) return [];
  const labels: string[] = [];
  if (fracture.abilityExhaustion?.enabled) labels.push('EXHAUSTION');
  if (fracture.reverseTimeline?.enabled) labels.push('REVERSE');
  if (fracture.echoFusion?.enabled) labels.push('FUSION');
  if (fracture.anomalyCollision?.enabled) labels.push('DUAL ANOMALY');
  if (fracture.timeDebt?.enabled) labels.push('TIME DEBT');
  if (fracture.cursedPool && fracture.cursedPool.length > 0) labels.push('CURSED');
  if (fracture.lastChance?.enabled) labels.push('LAST CHANCE');
  if (fracture.paradoxBoss?.enabled) labels.push('BOSS');
  if (fracture.obstacles && fracture.obstacles.length > 0) labels.push('OBSTACLES');
  return labels;
}
