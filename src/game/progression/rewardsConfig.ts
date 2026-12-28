import { CHAPTER_1_ID } from '../content/campaign.ts';
import { CHAPTER_2_ID } from '../content/fractureCampaign.ts';
import type { LevelConfig } from '../content/levels.ts';
import type { PlayerProfileV3 } from '../persistence/schema.ts';

export interface StarThresholds {
  readonly twoStarHpRatio: number; // e.g., >= 0.60 remaining HP
  readonly threeStarHpRatio: number; // e.g., >= 0.85 remaining HP
  readonly threeStarMinCombo: number; // optional alternate path when HP is good
}

export interface ChapterMilestoneDef {
  readonly id: string;
  readonly chapterId: string;
  readonly name: string;
  readonly kind: 'levels_cleared' | 'total_stars';
  readonly threshold: number;
  readonly rewardChronons: number;
}

export interface AchievementConditionContext {
  readonly profile: PlayerProfileV3;
  readonly completedCampaignLevels: number;
  readonly totalCampaignLevels: number;
  readonly threeStarLevels: number;
  readonly classicVictories: number;
  readonly maxDailyStreak: number;
}

export interface AchievementRewardDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly rewardChronons: number;
  readonly isMet: (ctx: AchievementConditionContext) => boolean;
}

export interface RankTierDef {
  readonly index: number;
  readonly name: string;
  readonly minXp: number;
  readonly accent: string;
}

/**
 * Single centralized reward & progression configuration registry.
 * All Chronon (CR) payouts, star thresholds, milestones, achievements, and ranks live here.
 */
export const REWARD_CONFIG = Object.freeze({
  firstClearByAttempt: Object.freeze({
    1: 150,
    2: 120,
    3: 100,
    default: 80,
  }),
  starUpgradeBonus: Object.freeze({
    2: 40, // awarded only once when upgrading from 0/1 -> 2 stars
    3: 60, // awarded only once when upgrading from 0/1/2 -> 3 stars
  }),
  dailyLogin: Object.freeze({
    dailyChronons: 25,
    streakDaysRequired: 7,
    streakBonusChronons: 200,
  }),
  xp: Object.freeze({
    perShard: 10,
    perTimelineCleared: 25,
    perVictory: 120,
    perDefeat: 25,
    perNewStar: 40,
  }),
  defaultStarThresholds: Object.freeze<StarThresholds>({
    twoStarHpRatio: 0.6,
    threeStarHpRatio: 0.85,
    threeStarMinCombo: 3,
  }),
});

export function getFirstClearReward(attemptNumber: number): number {
  if (attemptNumber <= 1) return REWARD_CONFIG.firstClearByAttempt[1];
  if (attemptNumber === 2) return REWARD_CONFIG.firstClearByAttempt[2];
  if (attemptNumber === 3) return REWARD_CONFIG.firstClearByAttempt[3];
  return REWARD_CONFIG.firstClearByAttempt.default;
}

export function evaluateStarsForRun(
  level: LevelConfig,
  hpRemaining: number,
  maxCombo: number,
  victory: boolean
): number {
  if (!victory) return 0;
  const t = REWARD_CONFIG.defaultStarThresholds;
  const hpRatio = hpRemaining / Math.max(1, level.player.maxHp);
  if (hpRatio >= t.threeStarHpRatio && maxCombo >= Math.min(t.threeStarMinCombo, level.timeline.shardsPerTimeline)) {
    return 3;
  }
  if (hpRatio >= t.twoStarHpRatio) {
    return 2;
  }
  return 1;
}

export const RANK_TIERS: readonly RankTierDef[] = Object.freeze([
  { index: 1, name: 'INITIATE', minXp: 0, accent: '#94a3b8' },
  { index: 2, name: 'ECHO RUNNER', minXp: 250, accent: '#38bdf8' },
  { index: 3, name: 'RIFT WALKER', minXp: 700, accent: '#2dd4bf' },
  { index: 4, name: 'CHRONO BLADE', minXp: 1400, accent: '#00f5a0' },
  { index: 5, name: 'PARADOX MASTER', minXp: 2500, accent: '#fbbf24' },
  { index: 6, name: 'LOOP BREAKER', minXp: 4200, accent: '#c084fc' },
]);

export const CHAPTER_MILESTONES: readonly ChapterMilestoneDef[] = Object.freeze([
  {
    id: 'ms-ch1-half',
    chapterId: CHAPTER_1_ID,
    name: 'Halfway Awakening',
    kind: 'levels_cleared',
    threshold: 5,
    rewardChronons: 100,
  },
  {
    id: 'ms-ch1-clear',
    chapterId: CHAPTER_1_ID,
    name: 'Chapter 1 Cleared',
    kind: 'levels_cleared',
    threshold: 10,
    rewardChronons: 250,
  },
  {
    id: 'ms-ch1-stars-20',
    chapterId: CHAPTER_1_ID,
    name: '20 Awakening Stars',
    kind: 'total_stars',
    threshold: 20,
    rewardChronons: 150,
  },
  {
    id: 'ms-ch1-stars-30',
    chapterId: CHAPTER_1_ID,
    name: 'Perfect Awakening (30★)',
    kind: 'total_stars',
    threshold: 30,
    rewardChronons: 400,
  },
  {
    id: 'ms-ch2-half',
    chapterId: CHAPTER_2_ID,
    name: 'Fracture Veteran',
    kind: 'levels_cleared',
    threshold: 5,
    rewardChronons: 200,
  },
  {
    id: 'ms-ch2-clear',
    chapterId: CHAPTER_2_ID,
    name: 'Reality Restored',
    kind: 'levels_cleared',
    threshold: 10,
    rewardChronons: 450,
  },
]);

export const ACHIEVEMENTS: readonly AchievementRewardDef[] = Object.freeze([
  {
    id: 'ach-first-clear',
    name: 'First Fracture',
    description: 'Complete your first campaign level.',
    rewardChronons: 50,
    isMet: (ctx) => ctx.completedCampaignLevels >= 1,
  },
  {
    id: 'ach-three-star',
    name: 'Clean Loop',
    description: 'Earn 3 stars on any campaign level.',
    rewardChronons: 75,
    isMet: (ctx) => ctx.threeStarLevels >= 1,
  },
  {
    id: 'ach-classic-win',
    name: 'Classic Victor',
    description: 'Survive all 6 timelines in Classic mode.',
    rewardChronons: 150,
    isMet: (ctx) => ctx.classicVictories >= 1,
  },
  {
    id: 'ach-shards-50',
    name: 'Shard Hunter',
    description: 'Collect 50 lifetime energy shards.',
    rewardChronons: 60,
    isMet: (ctx) => ctx.profile.totalShards >= 50,
  },
  {
    id: 'ach-stuns-20',
    name: 'Echo Breaker',
    description: 'Disable 20 past-self echoes.',
    rewardChronons: 60,
    isMet: (ctx) => ctx.profile.totalStuns >= 20,
  },
  {
    id: 'ach-near-miss-15',
    name: 'Razor Edge',
    description: 'Score 15 lifetime near-misses.',
    rewardChronons: 60,
    isMet: (ctx) => ctx.profile.totalNearMisses >= 15,
  },
  {
    id: 'ach-streak-7',
    name: 'Timeless Devotion',
    description: 'Claim daily login rewards 7 days in a row.',
    rewardChronons: 100,
    isMet: (ctx) => ctx.maxDailyStreak >= 7,
  },
  {
    id: 'ach-chapter-1',
    name: 'Awakened',
    description: 'Complete every stage in Chapter 1.',
    rewardChronons: 200,
    isMet: (ctx) => ctx.totalCampaignLevels > 0 && ctx.completedCampaignLevels >= ctx.totalCampaignLevels,
  },
]);
