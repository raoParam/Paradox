import { abilityRegistry } from '../abilities.ts';
import { anomalyRegistry } from '../anomalies.ts';
import {
  BASELINE_CHAPTER_CONFIG,
  BASELINE_LEVEL_CONFIG,
  type ChapterConfig,
  type LevelConfig,
} from './levels.ts';
import { createRegistry } from './registry.ts';
import type { AbilityId, AnomalyId } from '../types.ts';

export const CHAPTER_1_ID = 'awakening';

const ALL_ABILITIES: readonly AbilityId[] = abilityRegistry.ids();
const ALL_ANOMALIES: readonly AnomalyId[] = anomalyRegistry.ids();

function makeLevel(
  partial: {
    id: string;
    order: number;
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
    anomaliesStartAtTimeline?: number;
    abilities: readonly AbilityId[];
    anomalies: readonly AnomalyId[];
    theme: Partial<LevelConfig['arena']['theme']>;
  }
): LevelConfig {
  const b = BASELINE_LEVEL_CONFIG;
  return Object.freeze({
    id: partial.id,
    chapterId: CHAPTER_1_ID,
    order: partial.order,
    name: partial.name,
    subtitle: partial.subtitle,
    difficulty: partial.difficulty,
    isCampaign: true,
    player: {
      ...b.player,
      maxHp: partial.maxHp,
    },
    timeline: {
      ...b.timeline,
      totalTimelines: partial.totalTimelines,
      durationSec: partial.durationSec,
      shardsPerTimeline: partial.shardsPerTimeline,
      anomaliesStartAtTimeline: partial.anomaliesStartAtTimeline ?? 2,
    },
    arena: {
      width: partial.arenaWidth ?? b.arena.width,
      height: partial.arenaHeight ?? b.arena.height,
      margin: b.arena.margin,
      theme: {
        ...b.arena.theme,
        ...partial.theme,
      },
    },
    echo: {
      ...b.echo,
      contactDamage: partial.contactDamage,
      attackDamage: partial.attackDamage,
    },
    scoring: { ...b.scoring },
    pools: {
      abilities: partial.abilities,
      anomalies: partial.anomalies,
    },
  });
}

/**
 * Chapter 1: Awakening — 10 handcrafted progressive levels.
 * Gradually introduces timelines, shards, echoes, abilities, rectangular arenas, and anomalies
 * strictly through data-driven LevelConfig definitions.
 */
export const CHAPTER_1_LEVELS: readonly LevelConfig[] = Object.freeze([
  makeLevel({
    id: 'ch1-01',
    order: 1,
    name: 'First Echo',
    subtitle: 'Learn the loop. Outrun your shadow.',
    difficulty: 1,
    maxHp: 120,
    totalTimelines: 2,
    durationSec: 10,
    shardsPerTimeline: 2,
    contactDamage: 8,
    attackDamage: 12,
    abilities: [],
    anomalies: [],
    theme: {
      background: '#05080b',
      floor: '#081016',
      wall: '#1e3a4c',
      player: '#00f5a0',
      shard: '#fbbf24',
      clonePalette: ['#ff4d6d', '#ff758f'],
    },
  }),
  makeLevel({
    id: 'ch1-02',
    order: 2,
    name: 'Mirror Step',
    subtitle: 'Phase through echoes. Bend distance.',
    difficulty: 1,
    maxHp: 110,
    totalTimelines: 3,
    durationSec: 10,
    shardsPerTimeline: 2,
    contactDamage: 10,
    attackDamage: 14,
    abilities: ['ghost_mode', 'teleport'],
    anomalies: [],
    theme: {
      background: '#05070c',
      floor: '#090e18',
      wall: '#243b55',
      player: '#2dd4bf',
      shard: '#facc15',
      clonePalette: ['#fb7185', '#f43f5e', '#e11d48'],
    },
  }),
  makeLevel({
    id: 'ch1-03',
    order: 3,
    name: 'Pulse Discipline',
    subtitle: 'Three shards. Turn attacks back.',
    difficulty: 2,
    maxHp: 110,
    totalTimelines: 3,
    durationSec: 12,
    shardsPerTimeline: 3,
    contactDamage: 10,
    attackDamage: 16,
    abilities: ['ghost_mode', 'teleport', 'reflect'],
    anomalies: [],
    theme: {
      background: '#06070a',
      floor: '#0b0e15',
      wall: '#2c3e50',
      player: '#34d399',
      shard: '#fbbf24',
      clonePalette: ['#ff3b6b', '#ff6b35', '#f43f5e'],
    },
  }),
  makeLevel({
    id: 'ch1-04',
    order: 4,
    name: 'Gravity Well',
    subtitle: 'First anomaly: fight the center pull.',
    difficulty: 2,
    maxHp: 100,
    totalTimelines: 3,
    durationSec: 12,
    shardsPerTimeline: 3,
    contactDamage: 12,
    attackDamage: 16,
    anomaliesStartAtTimeline: 2,
    abilities: ['ghost_mode', 'teleport', 'reflect', 'magnetic_field'],
    anomalies: ['black_hole'],
    theme: {
      background: '#07050d',
      floor: '#0d0919',
      wall: '#3b2b5c',
      player: '#00f5a0',
      shard: '#fbbf24',
      clonePalette: ['#f43f5e', '#c084fc', '#fb7185'],
    },
  }),
  makeLevel({
    id: 'ch1-05',
    order: 5,
    name: 'Slipstream',
    subtitle: 'Wide frost floor. Watch your momentum.',
    difficulty: 3,
    maxHp: 100,
    totalTimelines: 4,
    durationSec: 12,
    shardsPerTimeline: 3,
    contactDamage: 12,
    attackDamage: 18,
    arenaWidth: 880,
    arenaHeight: 720,
    abilities: ['ghost_mode', 'teleport', 'reflect', 'magnetic_field', 'laser_beam'],
    anomalies: ['black_hole', 'frozen_ground'],
    theme: {
      background: '#040911',
      floor: '#071220',
      wall: '#1d4d6b',
      player: '#38bdf8',
      shard: '#fde047',
      clonePalette: ['#ff4d6d', '#fb923c', '#f43f5e', '#c084fc'],
    },
  }),
  makeLevel({
    id: 'ch1-06',
    order: 6,
    name: 'Blind Corridor',
    subtitle: 'Low visibility and sudden portals.',
    difficulty: 3,
    maxHp: 100,
    totalTimelines: 4,
    durationSec: 13,
    shardsPerTimeline: 3,
    contactDamage: 14,
    attackDamage: 18,
    arenaWidth: 920,
    arenaHeight: 680,
    abilities: ['ghost_mode', 'teleport', 'reflect', 'magnetic_field', 'laser_beam', 'time_bomb'],
    anomalies: ['darkness', 'glitch_portals'],
    theme: {
      background: '#040407',
      floor: '#090911',
      wall: '#2e294e',
      player: '#00f5a0',
      shard: '#f59e0b',
      clonePalette: ['#ff2e55', '#e879f9', '#fb7185', '#ff6b35'],
    },
  }),
  makeLevel({
    id: 'ch1-07',
    order: 7,
    name: 'Closing Walls',
    subtitle: 'Falling impacts in a shrinking cage.',
    difficulty: 3,
    maxHp: 95,
    totalTimelines: 4,
    durationSec: 14,
    shardsPerTimeline: 3,
    contactDamage: 14,
    attackDamage: 20,
    abilities: ['ghost_mode', 'teleport', 'reflect', 'magnetic_field', 'laser_beam', 'time_bomb', 'time_freeze'],
    anomalies: ['shrinking_arena', 'meteor_shower'],
    theme: {
      background: '#0b0506',
      floor: '#14090b',
      wall: '#4d2129',
      player: '#10b981',
      shard: '#fbbf24',
      clonePalette: ['#ff2e55', '#f97316', '#ef4444', '#fb7185'],
    },
  }),
  makeLevel({
    id: 'ch1-08',
    order: 8,
    name: 'Chrono Shift',
    subtitle: 'Full arsenal unlocked. Rewind danger.',
    difficulty: 4,
    maxHp: 95,
    totalTimelines: 5,
    durationSec: 14,
    shardsPerTimeline: 3,
    contactDamage: 15,
    attackDamage: 20,
    abilities: ALL_ABILITIES,
    anomalies: ['black_hole', 'darkness', 'glitch_portals', 'frozen_ground'],
    theme: {
      background: '#05070e',
      floor: '#0a0f1d',
      wall: '#2b3a67',
      player: '#22d3ee',
      shard: '#fbbf24',
      clonePalette: ['#ff2e55', '#ff6b35', '#e879f9', '#fb7185', '#f43f5e'],
    },
  }),
  makeLevel({
    id: 'ch1-09',
    order: 9,
    name: 'Overload',
    subtitle: 'Four shards. Every anomaly online.',
    difficulty: 5,
    maxHp: 90,
    totalTimelines: 5,
    durationSec: 15,
    shardsPerTimeline: 4,
    contactDamage: 16,
    attackDamage: 22,
    abilities: ALL_ABILITIES,
    anomalies: ALL_ANOMALIES,
    theme: {
      background: '#09040a',
      floor: '#120814',
      wall: '#4a1d4f',
      player: '#00f5a0',
      shard: '#facc15',
      clonePalette: ['#ff2e55', '#ff6b35', '#e879f9', '#f43f5e', '#fb7185'],
    },
  }),
  makeLevel({
    id: 'ch1-10',
    order: 10,
    name: 'Awakening',
    subtitle: 'Final trial. Master six timelines.',
    difficulty: 5,
    maxHp: 100,
    totalTimelines: 6,
    durationSec: 15,
    shardsPerTimeline: 4,
    contactDamage: 16,
    attackDamage: 22,
    abilities: ALL_ABILITIES,
    anomalies: ALL_ANOMALIES,
    theme: {
      background: '#04060b',
      floor: '#080d17',
      wall: '#264653',
      player: '#00f5a0',
      shard: '#fbbf24',
      clonePalette: ['#ff2e55', '#ff6b35', '#f43f5e', '#e879f9', '#fb7185'],
    },
  }),
]);

export const CHAPTER_1_CONFIG: ChapterConfig = Object.freeze({
  id: CHAPTER_1_ID,
  name: 'Awakening',
  description: 'Ten progressive trials introducing every echo, ability, and anomaly.',
  order: 1,
  levelIds: CHAPTER_1_LEVELS.map((l) => l.id),
});

import { CHAPTER_2_CONFIG, CHAPTER_2_LEVELS } from './fractureCampaign.ts';

export const campaignChapters: readonly ChapterConfig[] = Object.freeze(
  [CHAPTER_1_CONFIG, CHAPTER_2_CONFIG].sort((a, b) => a.order - b.order)
);

export const ALL_CHAPTERS: readonly ChapterConfig[] = Object.freeze(
  [...campaignChapters, BASELINE_CHAPTER_CONFIG].sort((a, b) => a.order - b.order)
);

/**
 * Single consolidated registry holding Classic mode and every registered campaign level.
 * Future chapters simply register their LevelConfig entries here.
 */
export const allLevelsRegistry = createRegistry<string, LevelConfig>('all-levels', [
  BASELINE_LEVEL_CONFIG,
  ...CHAPTER_1_LEVELS,
  ...CHAPTER_2_LEVELS,
]);

/** Kept as an alias for callers needing direct access to campaign levels. */
export const campaignLevelRegistry = allLevelsRegistry;

export function getLevelById(id: string): LevelConfig {
  return allLevelsRegistry.tryGet(id) ?? BASELINE_LEVEL_CONFIG;
}

export function getChapterLevels(chapterId: string): LevelConfig[] {
  const chapter = ALL_CHAPTERS.find((c) => c.id === chapterId);
  if (!chapter) return [];
  return chapter.levelIds
    .map((id) => allLevelsRegistry.tryGet(id))
    .filter((l): l is LevelConfig => Boolean(l));
}

export function getAllCampaignLevelIds(): string[] {
  const out: string[] = [];
  for (const ch of campaignChapters) {
    for (const id of ch.levelIds) out.push(id);
  }
  return out;
}

export function getTotalCampaignLevels(): number {
  return getAllCampaignLevelIds().length;
}

export function getDefaultUnlockedLevelIds(): string[] {
  const ordered = getAllCampaignLevelIds();
  return ordered.length > 0 ? [ordered[0]] : [];
}

/**
 * Generalized sequential progression across any number of chapters.
 * Clearing the last level of Chapter N seamlessly unlocks the first level of Chapter N+1.
 */
export function getNextCampaignLevel(levelId: string): LevelConfig | null {
  const ordered = getAllCampaignLevelIds();
  const idx = ordered.indexOf(levelId);
  if (idx >= 0 && idx + 1 < ordered.length) {
    return allLevelsRegistry.tryGet(ordered[idx + 1]) ?? null;
  }
  return null;
}

export function getChapterForLevel(levelId: string): ChapterConfig | null {
  return ALL_CHAPTERS.find((c) => c.levelIds.includes(levelId)) ?? null;
}
