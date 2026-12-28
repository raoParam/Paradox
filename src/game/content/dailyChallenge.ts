import { createSeededRng } from '../collision.ts';
import { anomalyRegistry } from '../anomalies.ts';
import { BASELINE_LEVEL_CONFIG, validateLevelConfig, type LevelConfig } from './levels.ts';
import { loadUnifiedSave, tryUpdateUnifiedSave } from '../persistence/schema.ts';
import { toLocalDateKey } from '../progression/economy.ts';
import type { AnomalyId } from '../types.ts';

export interface DailyChallengeDef {
  readonly dateKey: string;
  readonly seed: number;
  readonly title: string;
  readonly objectiveText: string;
  readonly difficulty: 2 | 3 | 4 | 5;
  readonly modifierLabel: string;
  readonly rewardChronons: number;
  readonly rewardXp: number;
  readonly levelConfig: LevelConfig;
}

const TITLES = [
  'Echo Gauntlet',
  'Fracture Sprint',
  'Neon Drift',
  'Pulse Trial',
  'Temporal Surge',
  'Rift Marathon',
  'Shard Blitz',
] as const;

function hashDateKey(dateKey: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Generates a deterministic, validated Daily Challenge configuration from a local date key.
 * Every player on the same calendar date gets the exact same challenge.
 */
export function generateDailyChallenge(date: Date = new Date()): DailyChallengeDef {
  const dateKey = toLocalDateKey(date);
  const seed = hashDateKey(dateKey);
  const rng = createSeededRng(seed);
  const allAnomalies = anomalyRegistry.ids();

  const totalTimelines = 3 + Math.floor(rng() * 3); // 3..5
  const durationSec = 11 + Math.floor(rng() * 4); // 11..14
  const shardsPerTimeline = 2 + Math.floor(rng() * 3); // 2..4
  const anomaly: AnomalyId = allAnomalies[Math.floor(rng() * allAnomalies.length)];
  const title = TITLES[Math.floor(rng() * TITLES.length)];
  const difficulty = Math.min(5, Math.max(2, totalTimelines)) as 2 | 3 | 4 | 5;
  const rewardChronons = 80 + difficulty * 20;
  const rewardXp = 100 + difficulty * 25;

  const b = BASELINE_LEVEL_CONFIG;
  const levelConfig: LevelConfig = {
    ...b,
    id: `daily-${dateKey}`,
    chapterId: 'daily-challenge',
    name: `${title}`,
    subtitle: `${totalTimelines}T · ${shardsPerTimeline} shards · ${anomaly.replace('_', ' ').toUpperCase()}`,
    difficulty,
    isCampaign: false,
    player: {
      ...b.player,
      maxHp: Math.max(85, 110 - difficulty * 5),
    },
    timeline: {
      ...b.timeline,
      totalTimelines,
      durationSec,
      shardsPerTimeline,
      anomaliesStartAtTimeline: 1,
    },
    pools: {
      abilities: b.pools.abilities,
      anomalies: [anomaly],
    },
  };

  const valid = validateLevelConfig(levelConfig);
  if (!valid.ok) {
    return {
      dateKey,
      seed,
      title: 'Daily Classic',
      objectiveText: `Clear ${b.timeline.totalTimelines} timelines.`,
      difficulty: 3,
      modifierLabel: 'STANDARD',
      rewardChronons: 100,
      rewardXp: 120,
      levelConfig: { ...b, id: `daily-${dateKey}` },
    };
  }

  return {
    dateKey,
    seed,
    title,
    objectiveText: `Clear ${totalTimelines} timelines (${shardsPerTimeline} shards each) under ${anomaly.replace('_', ' ').toUpperCase()}.`,
    difficulty,
    modifierLabel: anomaly.replace('_', ' ').toUpperCase(),
    rewardChronons,
    rewardXp,
    levelConfig,
  };
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isDailyChallengeClaimed(
  dateKey: string = toLocalDateKey(),
  storage?: StorageLike | null
): boolean {
  const save = loadUnifiedSave(storage);
  return save.progression.economy.claimedRewardIds.includes(`daily-challenge-${dateKey}`);
}

/**
 * Awards Daily Challenge Chronons + XP once per calendar date using durable processedTxIds.
 * Refuses duplicate claims and handles clock rollback safely.
 */
export function claimDailyChallengeReward(
  challenge: DailyChallengeDef,
  storage?: StorageLike | null,
  now: Date = new Date()
): { claimed: boolean; reason: 'claimed' | 'already_claimed' | 'persistence_failed'; balance: number } {
  const claimId = `daily-challenge-${challenge.dateKey}`;
  const prevBal = loadUnifiedSave(storage).progression.wallet.chronons ?? 0;
  let alreadyClaimed = false;

  const res = tryUpdateUnifiedSave((cur) => {
    if (
      cur.progression.economy.claimedRewardIds.includes(claimId) ||
      cur.progression.economy.processedTxIds.includes(claimId)
    ) {
      alreadyClaimed = true;
      return cur;
    }
    const nextBal = (cur.progression.wallet.chronons ?? 0) + challenge.rewardChronons;
    cur.progression.wallet.chronons = nextBal;
    cur.progression.profile.xp += challenge.rewardXp;
    cur.progression.economy.claimedRewardIds.push(claimId);
    cur.progression.economy.processedTxIds.push(claimId);
    cur.progression.economy.transactions = [
      {
        id: claimId,
        amount: challenge.rewardChronons,
        balanceAfter: nextBal,
        reason: `Daily Challenge (${challenge.dateKey})`,
        category: 'milestone' as const,
        createdAtIso: now.toISOString(),
      },
      ...cur.progression.economy.transactions,
    ].slice(0, 60);
    return cur;
  }, storage);

  if (alreadyClaimed) return { claimed: false, reason: 'already_claimed', balance: prevBal };
  if (!res.ok) return { claimed: false, reason: 'persistence_failed', balance: prevBal };
  return { claimed: true, reason: 'claimed', balance: res.save.progression.wallet.chronons ?? 0 };
}
