import { abilityRegistry } from '../abilities.ts';
import { anomalyRegistry } from '../anomalies.ts';
import type { CursedAbilityId, FractureConfig } from './fracture.ts';
import { BASELINE_LEVEL_CONFIG, type ChapterConfig, type LevelConfig } from './levels.ts';
import type { AbilityId, AnomalyId } from '../types.ts';

export const CHAPTER_2_ID = 'reality-fracture';

const ALL_ABILITIES: readonly AbilityId[] = abilityRegistry.ids();
const ALL_ANOMALIES: readonly AnomalyId[] = anomalyRegistry.ids();
const ALL_CURSED: readonly CursedAbilityId[] = ['blood_surge', 'fragile_chronos', 'glass_mirror'];

function makeFractureLevel(partial: {
  id: string;
  order: number; // global display order 11..20
  name: string;
  subtitle: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  maxHp: number;
  totalTimelines: number;
  durationSec: number;
  shardsPerTimeline: number;
  contactDamage: number;
  attackDamage: number;
  arenaWidth?: number;
  arenaHeight?: number;
  abilities?: readonly AbilityId[];
  anomalies?: readonly AnomalyId[];
  theme: Partial<LevelConfig['arena']['theme']>;
  fracture: FractureConfig;
}): LevelConfig {
  const b = BASELINE_LEVEL_CONFIG;
  return Object.freeze({
    id: partial.id,
    chapterId: CHAPTER_2_ID,
    order: partial.order,
    name: partial.name,
    subtitle: partial.subtitle,
    difficulty: partial.difficulty,
    isCampaign: true,
    player: { ...b.player, maxHp: partial.maxHp },
    timeline: {
      ...b.timeline,
      totalTimelines: partial.totalTimelines,
      durationSec: partial.durationSec,
      shardsPerTimeline: partial.shardsPerTimeline,
      anomaliesStartAtTimeline: 2,
    },
    arena: {
      width: partial.arenaWidth ?? b.arena.width,
      height: partial.arenaHeight ?? b.arena.height,
      margin: b.arena.margin,
      theme: { ...b.arena.theme, ...partial.theme },
    },
    echo: {
      ...b.echo,
      contactDamage: partial.contactDamage,
      attackDamage: partial.attackDamage,
    },
    scoring: { ...b.scoring },
    pools: {
      abilities: partial.abilities ?? ALL_ABILITIES,
      anomalies: partial.anomalies ?? ALL_ANOMALIES,
    },
    fracture: partial.fracture,
  });
}

/**
 * Chapter 2: Reality Fracture — Levels 11 to 20.
 * Progressively introduces Ability Exhaustion, Reverse Timeline, Obstacles, Echo Fusion,
 * Anomaly Collision, Time Debt, Cursed Abilities, Last Chance, and the 3-phase Paradox Boss.
 */
export const CHAPTER_2_LEVELS: readonly LevelConfig[] = Object.freeze([
  makeFractureLevel({
    id: 'ch2-01',
    order: 11,
    name: 'Borrowed Power',
    subtitle: 'Abilities expire after each timeline. Adapt.',
    difficulty: 3,
    maxHp: 100,
    totalTimelines: 4,
    durationSec: 13,
    shardsPerTimeline: 3,
    contactDamage: 14,
    attackDamage: 18,
    theme: { background: '#050810', floor: '#091020', wall: '#284a70', player: '#38bdf8', shard: '#fbbf24' },
    fracture: { abilityExhaustion: { enabled: true, cycleLength: 6 }, maxActiveEchoes: 6 },
  }),
  makeFractureLevel({
    id: 'ch2-02',
    order: 12,
    name: 'Inverted Wake',
    subtitle: 'Echoes now replay your history in reverse.',
    difficulty: 3,
    maxHp: 100,
    totalTimelines: 4,
    durationSec: 13,
    shardsPerTimeline: 3,
    contactDamage: 14,
    attackDamage: 18,
    theme: { background: '#070511', floor: '#100b24', wall: '#4338ca', player: '#818cf8', shard: '#fde047' },
    fracture: {
      reverseTimeline: { enabled: true, startAtTimeline: 2 },
      abilityExhaustion: { enabled: true, cycleLength: 6 },
    },
  }),
  makeFractureLevel({
    id: 'ch2-03',
    order: 13,
    name: 'Monolith Court',
    subtitle: 'Twin pillars split the arena sightlines.',
    difficulty: 4,
    maxHp: 100,
    totalTimelines: 4,
    durationSec: 14,
    shardsPerTimeline: 3,
    contactDamage: 15,
    attackDamage: 20,
    arenaWidth: 900,
    arenaHeight: 740,
    theme: { background: '#050a0a', floor: '#091414', wall: '#0f766e', player: '#2dd4bf', shard: '#fbbf24' },
    fracture: {
      obstacles: [
        { x: 280, y: 370, radius: 34 },
        { x: 620, y: 370, radius: 34 },
      ],
      reverseTimeline: { enabled: true, startAtTimeline: 3 },
    },
  }),
  makeFractureLevel({
    id: 'ch2-04',
    order: 14,
    name: 'Harmonic Breach',
    subtitle: 'Active echoes tether and fuse shockwaves.',
    difficulty: 4,
    maxHp: 100,
    totalTimelines: 5,
    durationSec: 13,
    shardsPerTimeline: 3,
    contactDamage: 15,
    attackDamage: 20,
    theme: { background: '#0c0409', floor: '#170912', wall: '#9f1239', player: '#fb7185', shard: '#facc15' },
    fracture: {
      echoFusion: { enabled: true, minClones: 2, intervalTicks: 240, telegraphTicks: 60 },
      obstacles: [
        { x: 260, y: 260, radius: 28 },
        { x: 600, y: 600, radius: 28 },
      ],
    },
  }),
  makeFractureLevel({
    id: 'ch2-05',
    order: 15,
    name: 'Dual Rift',
    subtitle: 'Two compatible anomalies collide at once.',
    difficulty: 4,
    maxHp: 100,
    totalTimelines: 5,
    durationSec: 14,
    shardsPerTimeline: 3,
    contactDamage: 16,
    attackDamage: 20,
    theme: { background: '#090412', floor: '#140926', wall: '#7e22ce', player: '#c084fc', shard: '#38bdf8' },
    fracture: {
      anomalyCollision: { enabled: true, maxSimultaneous: 2 },
      abilityExhaustion: { enabled: true, cycleLength: 6 },
    },
  }),
  makeFractureLevel({
    id: 'ch2-06',
    order: 16,
    name: 'Chrono Debt',
    subtitle: 'Spend HP to borrow precious extra seconds.',
    difficulty: 4,
    maxHp: 110,
    totalTimelines: 5,
    durationSec: 11,
    shardsPerTimeline: 4,
    contactDamage: 15,
    attackDamage: 20,
    theme: { background: '#0b0803', floor: '#171106', wall: '#b45309', player: '#fbbf24', shard: '#00f5a0' },
    fracture: {
      timeDebt: { enabled: true, hpCostPerBorrow: 15, bonusSec: 4, maxUses: 2 },
      anomalyCollision: { enabled: true, maxSimultaneous: 2 },
    },
  }),
  makeFractureLevel({
    id: 'ch2-07',
    order: 17,
    name: 'Cursed Bargain',
    subtitle: 'High power comes with dangerous drawbacks.',
    difficulty: 4,
    maxHp: 105,
    totalTimelines: 5,
    durationSec: 14,
    shardsPerTimeline: 3,
    contactDamage: 16,
    attackDamage: 22,
    theme: { background: '#0f0404', floor: '#1c0808', wall: '#991b1b', player: '#ef4444', shard: '#fbbf24' },
    fracture: {
      cursedPool: ALL_CURSED,
      abilityExhaustion: { enabled: true, cycleLength: 6 },
      echoFusion: { enabled: true, minClones: 2, intervalTicks: 260, telegraphTicks: 60 },
    },
  }),
  makeFractureLevel({
    id: 'ch2-08',
    order: 18,
    name: 'Final Breath',
    subtitle: 'One Last Chance when all else breaks.',
    difficulty: 5,
    maxHp: 95,
    totalTimelines: 5,
    durationSec: 14,
    shardsPerTimeline: 4,
    contactDamage: 16,
    attackDamage: 22,
    arenaWidth: 920,
    arenaHeight: 740,
    theme: { background: '#040a12', floor: '#081421', wall: '#0284c7', player: '#22d3ee', shard: '#facc15' },
    fracture: {
      lastChance: { enabled: true, survivalSec: 5, restoreHp: 35 },
      timeDebt: { enabled: true, hpCostPerBorrow: 15, bonusSec: 4, maxUses: 2 },
      reverseTimeline: { enabled: true, startAtTimeline: 3 },
      obstacles: [
        { x: 460, y: 210, radius: 28 },
        { x: 460, y: 530, radius: 28 },
      ],
    },
  }),
  makeFractureLevel({
    id: 'ch2-09',
    order: 19,
    name: 'Convergence',
    subtitle: 'Every fracture system active at once.',
    difficulty: 5,
    maxHp: 100,
    totalTimelines: 6,
    durationSec: 14,
    shardsPerTimeline: 4,
    contactDamage: 17,
    attackDamage: 22,
    theme: { background: '#08030e', floor: '#12071d', wall: '#6b21a8', player: '#e879f9', shard: '#38bdf8' },
    fracture: {
      abilityExhaustion: { enabled: true, cycleLength: 6 },
      reverseTimeline: { enabled: true, startAtTimeline: 4 },
      echoFusion: { enabled: true, minClones: 2, intervalTicks: 240, telegraphTicks: 60 },
      anomalyCollision: { enabled: true, maxSimultaneous: 2 },
      timeDebt: { enabled: true, hpCostPerBorrow: 15, bonusSec: 4, maxUses: 2 },
      lastChance: { enabled: true, survivalSec: 5, restoreHp: 35 },
      cursedPool: ALL_CURSED,
      maxActiveEchoes: 6,
    },
  }),
  makeFractureLevel({
    id: 'ch2-10',
    order: 20,
    name: 'The Paradox',
    subtitle: 'Shatter the 3-phase boss forged from your past.',
    difficulty: 5,
    maxHp: 120,
    totalTimelines: 3,
    durationSec: 18,
    shardsPerTimeline: 3,
    contactDamage: 16,
    attackDamage: 22,
    theme: { background: '#06030a', floor: '#0f0616', wall: '#be123c', player: '#00f5a0', shard: '#fbbf24' },
    fracture: {
      paradoxBoss: { enabled: true, baseHp: 300, phases: 3 },
      lastChance: { enabled: true, survivalSec: 5, restoreHp: 40 },
      timeDebt: { enabled: true, hpCostPerBorrow: 15, bonusSec: 5, maxUses: 2 },
      cursedPool: ALL_CURSED,
      echoFusion: { enabled: true, minClones: 2, intervalTicks: 280, telegraphTicks: 60 },
      maxActiveEchoes: 5,
    },
  }),
]);

export const CHAPTER_2_CONFIG: ChapterConfig = Object.freeze({
  id: CHAPTER_2_ID,
  name: 'Reality Fracture',
  description: 'Ten escalated anomalies introducing reverse echoes, fusion, cursed power, and the Paradox Boss.',
  order: 2,
  levelIds: CHAPTER_2_LEVELS.map((l) => l.id),
});
