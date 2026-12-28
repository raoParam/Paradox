import {
  getAllCampaignLevelIds,
  getChapterLevels,
  getNextCampaignLevel,
  getTotalCampaignLevels,
} from '../content/campaign.ts';
import type { LevelConfig } from '../content/levels.ts';
import {
  createEmptyLevelRecord,
  loadUnifiedSave,
  tryUpdateUnifiedSave,
  type ChrononTransaction,
  type SaveDataV4,
} from '../persistence/schema.ts';
import type { GameStats } from '../types.ts';
import {
  ACHIEVEMENTS,
  CHAPTER_MILESTONES,
  REWARD_CONFIG,
  evaluateStarsForRun,
  getFirstClearReward,
} from './rewardsConfig.ts';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface RewardLineItem {
  readonly label: string;
  readonly amount: number;
  readonly category: ChrononTransaction['category'];
}

export interface AtomicRunRewardSummary {
  readonly runId: string;
  readonly duplicate: boolean;
  readonly persisted: boolean;
  readonly levelId: string;
  readonly victory: boolean;
  readonly starsEarned: number;
  readonly prevBestStars: number;
  readonly newStarsGained: number;
  readonly totalChrononsAwarded: number;
  readonly newBalance: number;
  readonly xpGained: number;
  readonly isNewBestScore: boolean;
  readonly unlockedNextLevelId: string | null;
  readonly unlockedAchievementIds: string[];
  readonly claimedMilestoneIds: string[];
  readonly lineItems: RewardLineItem[];
}

export interface DailyClaimResult {
  readonly claimed: boolean;
  readonly reason: 'claimed' | 'already_claimed' | 'clock_rollback' | 'persistence_failed';
  readonly dateKey: string;
  readonly streak: number;
  readonly baseChronons: number;
  readonly streakBonusChronons: number;
  readonly achievementChronons: number;
  readonly unlockedAchievementIds: string[];
  readonly totalChronons: number;
  readonly balance: number;
}

export function toLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function diffDaysBetweenKeys(prevKey: string, nextKey: string): number {
  const [py, pm, pd] = prevKey.split('-').map(Number);
  const [ny, nm, nd] = nextKey.split('-').map(Number);
  const prevUtc = Date.UTC(py, pm - 1, pd);
  const nextUtc = Date.UTC(ny, nm - 1, nd);
  return Math.round((nextUtc - prevUtc) / 86_400_000);
}

function assertPositiveInt(amount: number, label: string): number {
  if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount < 0) {
    throw new Error(`${label} must be a non-negative integer (got ${amount})`);
  }
  return amount;
}

function hasTxId(save: SaveDataV4, txId: string): boolean {
  return (
    save.progression.economy.processedTxIds.includes(txId) ||
    save.progression.economy.transactions.some((t) => t.id === txId)
  );
}

function applyCreditInPlace(
  save: SaveDataV4,
  amount: number,
  reason: string,
  category: ChrononTransaction['category'],
  txId: string,
  nowIso: string
): boolean {
  const safeAmt = assertPositiveInt(amount, 'Chronon credit');
  if (safeAmt === 0) return false;
  if (hasTxId(save, txId)) return false;

  const current = save.progression.wallet.chronons ?? 0;
  const next = Math.min(Number.MAX_SAFE_INTEGER, current + safeAmt);
  save.progression.wallet.chronons = next;
  save.progression.economy.processedTxIds.push(txId);
  save.progression.economy.transactions = [
    {
      id: txId,
      amount: safeAmt,
      balanceAfter: next,
      reason,
      category,
      createdAtIso: nowIso,
    },
    ...save.progression.economy.transactions,
  ].slice(0, 60);
  return true;
}

export function getChrononBalance(storage?: StorageLike | null): number {
  const save = loadUnifiedSave(storage);
  const val = save.progression.wallet.chronons ?? 0;
  return Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
}

export function getRecentTransactions(limit = 15, storage?: StorageLike | null): ChrononTransaction[] {
  return loadUnifiedSave(storage).progression.economy.transactions.slice(0, Math.max(0, limit));
}

export function creditChronons(
  amount: number,
  reason: string,
  category: ChrononTransaction['category'] = 'system',
  txId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  storage?: StorageLike | null
): number {
  const safeAmt = assertPositiveInt(amount, 'creditChronons amount');
  const nowIso = new Date().toISOString();
  const prevBalance = getChrononBalance(storage);
  const res = tryUpdateUnifiedSave((cur) => {
    applyCreditInPlace(cur, safeAmt, reason, category, txId, nowIso);
    return cur;
  }, storage);
  return res.ok ? (res.save.progression.wallet.chronons ?? 0) : prevBalance;
}

export function spendChronons(
  amount: number,
  reason: string,
  txId = `spend-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  storage?: StorageLike | null
): { ok: boolean; balance: number; reason?: 'insufficient_funds' | 'persistence_failed' } {
  const safeAmt = assertPositiveInt(amount, 'spendChronons amount');
  const nowIso = new Date().toISOString();
  const prevBalance = getChrononBalance(storage);
  let canSpend = false;
  let duplicate = false;

  const res = tryUpdateUnifiedSave((cur) => {
    const bal = cur.progression.wallet.chronons ?? 0;
    if (safeAmt === 0) {
      canSpend = true;
      return cur;
    }
    if (hasTxId(cur, txId)) {
      canSpend = true;
      duplicate = true;
      return cur;
    }
    if (bal < safeAmt) {
      canSpend = false;
      return cur;
    }
    const nextBal = bal - safeAmt;
    cur.progression.wallet.chronons = nextBal;
    cur.progression.economy.processedTxIds.push(txId);
    cur.progression.economy.transactions = [
      {
        id: txId,
        amount: -safeAmt,
        balanceAfter: nextBal,
        reason,
        category: 'system' as const,
        createdAtIso: nowIso,
      },
      ...cur.progression.economy.transactions,
    ].slice(0, 60);
    canSpend = true;
    return cur;
  }, storage);

  if (!canSpend) {
    return { ok: false, balance: prevBalance, reason: 'insufficient_funds' };
  }
  if (!duplicate && !res.ok) {
    return { ok: false, balance: prevBalance, reason: 'persistence_failed' };
  }
  return { ok: true, balance: res.save.progression.wallet.chronons ?? 0 };
}

export function getDailyLoginStatus(now: Date = new Date(), storage?: StorageLike | null): {
  canClaim: boolean;
  clockRollback: boolean;
  streak: number;
  dateKey: string;
} {
  const today = toLocalDateKey(now);
  const d = loadUnifiedSave(storage).progression.dailyLogin;
  if (!d.lastClaimDateKey) {
    return { canClaim: true, clockRollback: false, streak: d.streak, dateKey: today };
  }
  const diff = diffDaysBetweenKeys(d.lastClaimDateKey, today);
  if (diff < 0) {
    return { canClaim: false, clockRollback: true, streak: d.streak, dateKey: today };
  }
  if (diff === 0) {
    return { canClaim: false, clockRollback: false, streak: d.streak, dateKey: today };
  }
  return { canClaim: true, clockRollback: false, streak: d.streak, dateKey: today };
}

export function claimDailyLoginReward(
  now: Date = new Date(),
  storage?: StorageLike | null
): DailyClaimResult {
  const today = toLocalDateKey(now);
  const nowIso = now.toISOString();
  const prevBalance = getChrononBalance(storage);
  const prevStreak = loadUnifiedSave(storage).progression.dailyLogin.streak;
  let result!: DailyClaimResult;

  const writeRes = tryUpdateUnifiedSave((cur) => {
    const dl = cur.progression.dailyLogin;
    if (dl.lastClaimDateKey) {
      const diff = diffDaysBetweenKeys(dl.lastClaimDateKey, today);
      if (diff < 0) {
        result = {
          claimed: false,
          reason: 'clock_rollback',
          dateKey: today,
          streak: dl.streak,
          baseChronons: 0,
          streakBonusChronons: 0,
          achievementChronons: 0,
          unlockedAchievementIds: [],
          totalChronons: 0,
          balance: cur.progression.wallet.chronons ?? 0,
        };
        return cur;
      }
      if (diff === 0) {
        result = {
          claimed: false,
          reason: 'already_claimed',
          dateKey: today,
          streak: dl.streak,
          baseChronons: 0,
          streakBonusChronons: 0,
          achievementChronons: 0,
          unlockedAchievementIds: [],
          totalChronons: 0,
          balance: cur.progression.wallet.chronons ?? 0,
        };
        return cur;
      }
      dl.streak = diff === 1 ? dl.streak + 1 : 1;
    } else {
      dl.streak = 1;
    }

    dl.lastClaimDateKey = today;
    dl.lastSeenDateKey = today;
    dl.totalClaims += 1;

    const base = REWARD_CONFIG.dailyLogin.dailyChronons;
    applyCreditInPlace(cur, base, `Daily Login (${today})`, 'daily_login', `daily-${today}`, nowIso);

    let bonus = 0;
    if (dl.streak > 0 && dl.streak % REWARD_CONFIG.dailyLogin.streakDaysRequired === 0) {
      bonus = REWARD_CONFIG.dailyLogin.streakBonusChronons;
      applyCreditInPlace(
        cur,
        bonus,
        `${dl.streak}-Day Login Streak`,
        'streak_bonus',
        `streak-${today}-${dl.streak}`,
        nowIso
      );
    }

    let achievementChronons = 0;
    const unlockedAchievementIds: string[] = [];
    for (const ach of ACHIEVEMENTS) {
      if (cur.progression.unlockedAchievementIds.includes(ach.id)) continue;
      if (
        ach.isMet({
          profile: cur.progression.profile,
          completedCampaignLevels: cur.progression.completedLevelIds.length,
          totalCampaignLevels: getTotalCampaignLevels(),
          threeStarLevels: Object.values(cur.progression.levelRecords).filter((r) => r.bestStars >= 3).length,
          classicVictories: cur.progression.classicRecord.victories,
          maxDailyStreak: dl.streak,
        })
      ) {
        cur.progression.unlockedAchievementIds.push(ach.id);
        if (applyCreditInPlace(cur, ach.rewardChronons, `Achievement: ${ach.name}`, 'achievement', `ach-${ach.id}`, nowIso)) {
          achievementChronons += ach.rewardChronons;
          unlockedAchievementIds.push(ach.id);
        }
      }
    }

    result = {
      claimed: true,
      reason: 'claimed',
      dateKey: today,
      streak: dl.streak,
      baseChronons: base,
      streakBonusChronons: bonus,
      achievementChronons,
      unlockedAchievementIds,
      totalChronons: base + bonus + achievementChronons,
      balance: cur.progression.wallet.chronons ?? 0,
    };
    return cur;
  }, storage);

  if (result.claimed && !writeRes.ok) {
    return {
      claimed: false,
      reason: 'persistence_failed',
      dateKey: today,
      streak: prevStreak,
      baseChronons: 0,
      streakBonusChronons: 0,
      achievementChronons: 0,
      unlockedAchievementIds: [],
      totalChronons: 0,
      balance: prevBalance,
    };
  }
  return result;
}

/**
 * Atomically updates player profile stats, level/Classic records, stars, unlocks,
 * chapter milestones, achievements, and Chronon rewards for a completed run.
 * Never reports awarded Chronons if persistence fails.
 */
export function applyRunCompletionAtomic(
  runId: string,
  level: LevelConfig,
  stats: GameStats,
  victory: boolean,
  storage?: StorageLike | null,
  now: Date = new Date()
): AtomicRunRewardSummary {
  const nowIso = now.toISOString();
  const prevBalance = getChrononBalance(storage);
  let summary!: AtomicRunRewardSummary;

  const writeRes = tryUpdateUnifiedSave((cur) => {
    if (cur.progression.economy.processedRunIds.includes(runId)) {
      summary = {
        runId,
        duplicate: true,
        persisted: true,
        levelId: level.id,
        victory,
        starsEarned: 0,
        prevBestStars: 0,
        newStarsGained: 0,
        totalChrononsAwarded: 0,
        newBalance: cur.progression.wallet.chronons ?? 0,
        xpGained: 0,
        isNewBestScore: false,
        unlockedNextLevelId: null,
        unlockedAchievementIds: [],
        claimedMilestoneIds: [],
        lineItems: [],
      };
      return cur;
    }

    cur.progression.economy.processedRunIds.push(runId);

    const lineItems: RewardLineItem[] = [];
    const unlockedAchievementIds: string[] = [];
    const claimedMilestoneIds: string[] = [];
    let totalAwarded = 0;

    const p = cur.progression.profile;
    p.runsPlayed += 1;
    if (victory) p.victories += 1;
    else p.defeats += 1;
    p.totalPlaytimeSec = Number((p.totalPlaytimeSec + Math.max(0, stats.totalTimeSec)).toFixed(1));
    p.totalShards += Math.max(0, stats.shardsCollectedTotal);
    p.totalStuns += Math.max(0, stats.clonesDisabled);
    p.totalNearMisses += Math.max(0, stats.nearMisses);
    p.maxCombo = Math.max(p.maxCombo, Math.max(0, stats.maxCombo));
    p.totalTimelinesCleared += Math.max(0, stats.timelinesSurvived);

    let starsEarned = 0;
    let prevBestStars = 0;
    let newStarsGained = 0;
    let isNewBestScore = false;
    let unlockedNextLevelId: string | null = null;

    if (level.isCampaign) {
      const prev = cur.progression.levelRecords[level.id] ?? createEmptyLevelRecord(nowIso);
      prevBestStars = prev.bestStars;
      starsEarned = evaluateStarsForRun(level, stats.hpRemaining, stats.maxCombo, victory);
      isNewBestScore = stats.score > prev.bestScore && stats.score > 0;
      const attemptCount = Math.max(1, prev.attempts);

      cur.progression.levelRecords[level.id] = {
        attempts: attemptCount,
        victories: prev.victories + (victory ? 1 : 0),
        bestScore: Math.max(prev.bestScore, stats.score),
        bestTimeSec:
          victory && (prev.bestTimeSec === null || stats.totalTimeSec < prev.bestTimeSec)
            ? Number(stats.totalTimeSec.toFixed(1))
            : prev.bestTimeSec,
        bestHp: victory ? Math.max(prev.bestHp, stats.hpRemaining) : prev.bestHp,
        bestStars: Math.max(prev.bestStars, starsEarned),
        completed: prev.completed || victory,
        lastPlayedIso: nowIso,
      };

      const unlocked = new Set<string>(cur.progression.unlockedLevelIds);
      const firstIds = getAllCampaignLevelIds();
      if (firstIds.length > 0) unlocked.add(firstIds[0]);
      const completed = new Set<string>(cur.progression.completedLevelIds);

      if (victory) {
        const firstClearId = `first-clear-${level.id}`;
        if (!cur.progression.economy.claimedRewardIds.includes(firstClearId)) {
          const fcAmt = getFirstClearReward(attemptCount);
          if (applyCreditInPlace(cur, fcAmt, `First Clear: ${level.name}`, 'first_clear', firstClearId, nowIso)) {
            cur.progression.economy.claimedRewardIds.push(firstClearId);
            lineItems.push({ label: `FIRST CLEAR (TRY #${attemptCount})`, amount: fcAmt, category: 'first_clear' });
            totalAwarded += fcAmt;
          }
        }

        if (starsEarned > prevBestStars) {
          newStarsGained = starsEarned - prevBestStars;
          for (let st = prevBestStars + 1; st <= starsEarned; st++) {
            const bonus = st === 2 ? REWARD_CONFIG.starUpgradeBonus[2] : st === 3 ? REWARD_CONFIG.starUpgradeBonus[3] : 0;
            const starRewardId = `star-${level.id}-${st}`;
            if (bonus > 0 && !cur.progression.economy.claimedRewardIds.includes(starRewardId)) {
              if (applyCreditInPlace(cur, bonus, `${level.name} · ${st}★ Bonus`, 'star_bonus', starRewardId, nowIso)) {
                cur.progression.economy.claimedRewardIds.push(starRewardId);
                lineItems.push({ label: `${st}★ UPGRADE BONUS`, amount: bonus, category: 'star_bonus' });
                totalAwarded += bonus;
              }
            }
          }
        }

        completed.add(level.id);
        const nextLvl = getNextCampaignLevel(level.id);
        if (nextLvl) {
          if (!unlocked.has(nextLvl.id)) unlockedNextLevelId = nextLvl.id;
          unlocked.add(nextLvl.id);
        }
      }

      cur.progression.unlockedLevelIds = Array.from(unlocked);
      cur.progression.completedLevelIds = Array.from(completed);
      cur.progression.selectedLevelId = level.id;
    } else if (level.chapterId === 'daily-challenge') {
      const prev = cur.progression.dailyRecords[level.id] ?? createEmptyLevelRecord(nowIso);
      isNewBestScore = stats.score > prev.bestScore && stats.score > 0;
      cur.progression.dailyRecords[level.id] = {
        attempts: prev.attempts + 1,
        victories: prev.victories + (victory ? 1 : 0),
        bestScore: Math.max(prev.bestScore, stats.score),
        bestTimeSec:
          victory && (prev.bestTimeSec === null || stats.totalTimeSec < prev.bestTimeSec)
            ? Number(stats.totalTimeSec.toFixed(1))
            : prev.bestTimeSec,
        bestHp: victory ? Math.max(prev.bestHp, stats.hpRemaining) : prev.bestHp,
        bestStars: 0,
        completed: prev.completed || victory,
        lastPlayedIso: nowIso,
      };
    } else if (level.chapterId === 'seasonal-events') {
      const prev = cur.progression.eventRecords[level.id] ?? createEmptyLevelRecord(nowIso);
      isNewBestScore = stats.score > prev.bestScore && stats.score > 0;
      cur.progression.eventRecords[level.id] = {
        attempts: prev.attempts + 1,
        victories: prev.victories + (victory ? 1 : 0),
        bestScore: Math.max(prev.bestScore, stats.score),
        bestTimeSec:
          victory && (prev.bestTimeSec === null || stats.totalTimeSec < prev.bestTimeSec)
            ? Number(stats.totalTimeSec.toFixed(1))
            : prev.bestTimeSec,
        bestHp: victory ? Math.max(prev.bestHp, stats.hpRemaining) : prev.bestHp,
        bestStars: 0,
        completed: prev.completed || victory,
        lastPlayedIso: nowIso,
      };
    } else {
      const prev = cur.progression.classicRecord;
      isNewBestScore = stats.score > prev.bestScore && stats.score > 0;
      cur.progression.classicRecord = {
        attempts: prev.attempts + 1,
        victories: prev.victories + (victory ? 1 : 0),
        bestScore: Math.max(prev.bestScore, stats.score),
        bestTimeSec:
          victory && (prev.bestTimeSec === null || stats.totalTimeSec < prev.bestTimeSec)
            ? Number(stats.totalTimeSec.toFixed(1))
            : prev.bestTimeSec,
        bestHp: victory ? Math.max(prev.bestHp, stats.hpRemaining) : prev.bestHp,
        bestStars: 0,
        completed: prev.completed || victory,
        lastPlayedIso: nowIso,
      };
    }

    for (const ms of CHAPTER_MILESTONES) {
      if (cur.progression.economy.claimedRewardIds.includes(ms.id)) continue;
      const chLevels = getChapterLevels(ms.chapterId);
      const clearedInCh = chLevels.filter((l) => cur.progression.completedLevelIds.includes(l.id)).length;
      const starsInCh = chLevels.reduce((acc, l) => acc + (cur.progression.levelRecords[l.id]?.bestStars ?? 0), 0);
      const met =
        (ms.kind === 'levels_cleared' && clearedInCh >= ms.threshold) ||
        (ms.kind === 'total_stars' && starsInCh >= ms.threshold);
      if (met) {
        cur.progression.economy.claimedRewardIds.push(ms.id);
        if (applyCreditInPlace(cur, ms.rewardChronons, `Milestone: ${ms.name}`, 'milestone', ms.id, nowIso)) {
          claimedMilestoneIds.push(ms.id);
          lineItems.push({ label: `MILESTONE · ${ms.name.toUpperCase()}`, amount: ms.rewardChronons, category: 'milestone' });
          totalAwarded += ms.rewardChronons;
        }
      }
    }

    const achCtx = {
      profile: p,
      completedCampaignLevels: cur.progression.completedLevelIds.length,
      totalCampaignLevels: getTotalCampaignLevels(),
      threeStarLevels: Object.values(cur.progression.levelRecords).filter((r) => r.bestStars >= 3).length,
      classicVictories: cur.progression.classicRecord.victories,
      maxDailyStreak: cur.progression.dailyLogin.streak,
    };
    for (const ach of ACHIEVEMENTS) {
      if (cur.progression.unlockedAchievementIds.includes(ach.id)) continue;
      if (ach.isMet(achCtx)) {
        cur.progression.unlockedAchievementIds.push(ach.id);
        if (applyCreditInPlace(cur, ach.rewardChronons, `Achievement: ${ach.name}`, 'achievement', `ach-${ach.id}`, nowIso)) {
          unlockedAchievementIds.push(ach.id);
          lineItems.push({ label: `ACHIEVEMENT · ${ach.name.toUpperCase()}`, amount: ach.rewardChronons, category: 'achievement' });
          totalAwarded += ach.rewardChronons;
        }
      }
    }

    const xpGained =
      stats.shardsCollectedTotal * REWARD_CONFIG.xp.perShard +
      stats.timelinesSurvived * REWARD_CONFIG.xp.perTimelineCleared +
      (victory ? REWARD_CONFIG.xp.perVictory : REWARD_CONFIG.xp.perDefeat) +
      newStarsGained * REWARD_CONFIG.xp.perNewStar;
    p.xp += Math.max(0, Math.floor(xpGained));

    summary = {
      runId,
      duplicate: false,
      persisted: true,
      levelId: level.id,
      victory,
      starsEarned,
      prevBestStars,
      newStarsGained,
      totalChrononsAwarded: totalAwarded,
      newBalance: cur.progression.wallet.chronons ?? 0,
      xpGained,
      isNewBestScore,
      unlockedNextLevelId,
      unlockedAchievementIds,
      claimedMilestoneIds,
      lineItems,
    };
    return cur;
  }, storage);

  if (!writeRes.ok && !summary.duplicate) {
    return {
      ...summary,
      persisted: false,
      totalChrononsAwarded: 0,
      newBalance: prevBalance,
      unlockedAchievementIds: [],
      claimedMilestoneIds: [],
      lineItems: [],
    };
  }
  return summary;
}
