import { createRegistry } from './registry.ts';
import { BASELINE_LEVEL_CONFIG, type LevelConfig } from './levels.ts';
import type { AnomalyId } from '../types.ts';

export interface EventMilestoneDef {
  readonly id: string;
  readonly name: string;
  readonly targetRuns: number;
  readonly rewardChronons: number;
  readonly cosmeticRewardId?: string;
}

export interface SeasonalEventDef {
  readonly id: string;
  readonly name: string;
  readonly template: 'winter' | 'christmas' | 'diwali' | 'halloween';
  readonly tagline: string;
  readonly startsAtIso: string;
  readonly endsAtIso: string;
  readonly accent: string;
  readonly exclusiveCosmeticId: string;
  readonly featuredAnomalyId: AnomalyId;
  readonly levelConfig: LevelConfig;
  readonly milestones: readonly EventMilestoneDef[];
}

function makeEventLevel(
  id: string,
  name: string,
  subtitle: string,
  anomaly: AnomalyId,
  theme: LevelConfig['arena']['theme']
): LevelConfig {
  const b = BASELINE_LEVEL_CONFIG;
  return Object.freeze({
    ...b,
    id,
    chapterId: 'seasonal-events',
    name,
    subtitle,
    difficulty: 3,
    isCampaign: false,
    timeline: {
      ...b.timeline,
      totalTimelines: 4,
      durationSec: 12,
      shardsPerTimeline: 3,
      anomaliesStartAtTimeline: 1,
    },
    arena: {
      ...b.arena,
      theme,
    },
    pools: {
      abilities: b.pools.abilities,
      anomalies: [anomaly],
    },
  });
}

export const SEASONAL_EVENTS: readonly SeasonalEventDef[] = Object.freeze([
  {
    id: 'event-winter-festival',
    name: 'Winter Festival',
    template: 'winter',
    tagline: 'Glide across glacial glass. Earn Frost Vapor & exclusive Chronons.',
    startsAtIso: '2026-12-01T00:00:00Z',
    endsAtIso: '2027-01-31T23:59:59Z',
    accent: '#7dd3fc',
    exclusiveCosmeticId: 'theme-winter',
    featuredAnomalyId: 'frozen_ground',
    levelConfig: makeEventLevel(
      'ev-winter-frost',
      'Winter Festival',
      'Glacial floor. Four crisp timelines.',
      'frozen_ground',
      {
        background: '#040a12',
        floor: '#081421',
        wall: '#2b5f84',
        player: '#7dd3fc',
        shard: '#e0f2fe',
        clonePalette: ['#f43f5e', '#38bdf8', '#fb7185', '#a855f7'],
      }
    ),
    milestones: [
      { id: 'ev-winter-m1', name: 'First Skate', targetRuns: 1, rewardChronons: 75 },
      { id: 'ev-winter-m2', name: 'Winter Champion', targetRuns: 3, rewardChronons: 150, cosmeticRewardId: 'trail-frost' },
    ],
  },
  {
    id: 'event-christmas-eve',
    name: 'Christmas Eve',
    template: 'christmas',
    tagline: 'Starlight shards and crimson echoes under evergreen walls.',
    startsAtIso: '2026-12-20T00:00:00Z',
    endsAtIso: '2026-12-30T23:59:59Z',
    accent: '#ef4444',
    exclusiveCosmeticId: 'theme-christmas',
    featuredAnomalyId: 'meteor_shower',
    levelConfig: makeEventLevel(
      'ev-christmas-run',
      'Christmas Run',
      'Falling starlight across evergreen grids.',
      'meteor_shower',
      {
        background: '#060c08',
        floor: '#0a160f',
        wall: '#991b1b',
        player: '#22c55e',
        shard: '#facc15',
        clonePalette: ['#ef4444', '#fbbf24', '#f43f5e', '#fb923c'],
      }
    ),
    milestones: [
      { id: 'ev-xmas-m1', name: 'Holiday Spark', targetRuns: 1, rewardChronons: 100 },
    ],
  },
  {
    id: 'event-diwali-lights',
    name: 'Diwali Festival',
    template: 'diwali',
    tagline: 'Marigold sparks, portal rifts, and warm indigo arenas.',
    startsAtIso: '2026-10-25T00:00:00Z',
    endsAtIso: '2026-11-15T23:59:59Z',
    accent: '#f59e0b',
    exclusiveCosmeticId: 'theme-diwali',
    featuredAnomalyId: 'glitch_portals',
    levelConfig: makeEventLevel(
      'ev-diwali-run',
      'Festival of Lights',
      'Teleport across glowing lantern rifts.',
      'glitch_portals',
      {
        background: '#0b0610',
        floor: '#140b1d',
        wall: '#b45309',
        player: '#fbbf24',
        shard: '#fb7185',
        clonePalette: ['#fb923c', '#f472b6', '#fbbf24', '#e879f9'],
      }
    ),
    milestones: [
      { id: 'ev-diwali-m1', name: 'Diya Keeper', targetRuns: 1, rewardChronons: 120, cosmeticRewardId: 'dash-spark' },
    ],
  },
  {
    id: 'event-halloween-void',
    name: 'Halloween Eclipse',
    template: 'halloween',
    tagline: 'Survive total darkness and haunting past-self echoes.',
    startsAtIso: '2027-10-24T00:00:00Z',
    endsAtIso: '2027-11-04T23:59:59Z',
    accent: '#a855f7',
    exclusiveCosmeticId: 'theme-cosmic-void',
    featuredAnomalyId: 'darkness',
    levelConfig: makeEventLevel(
      'ev-halloween-run',
      'Shadow Eclipse',
      'Zero lights. Track every amber shard.',
      'darkness',
      {
        background: '#05020a',
        floor: '#0b0514',
        wall: '#6b21a8',
        player: '#f97316',
        shard: '#fde047',
        clonePalette: ['#a855f7', '#f97316', '#ef4444', '#c084fc'],
      }
    ),
    milestones: [
      { id: 'ev-hall-m1', name: 'Night Walker', targetRuns: 1, rewardChronons: 120 },
    ],
  },
]);

export const seasonalEventRegistry = createRegistry<string, SeasonalEventDef>(
  'seasonal-events',
  SEASONAL_EVENTS
);

export function getActiveSeasonalEvents(now: Date = new Date()): SeasonalEventDef[] {
  const ts = now.getTime();
  return SEASONAL_EVENTS.filter((ev) => {
    const start = Date.parse(ev.startsAtIso);
    const end = Date.parse(ev.endsAtIso);
    return Number.isFinite(start) && Number.isFinite(end) && ts >= start && ts <= end;
  });
}

export function getSeasonalEventTemplates(): readonly SeasonalEventDef[] {
  return SEASONAL_EVENTS;
}
