import { describe, expect, it } from 'vitest';
import { CHAPTER_1_LEVELS } from '../src/game/content/campaign.ts';
import { BASELINE_LEVEL_CONFIG } from '../src/game/content/levels.ts';
import {
  LEGACY_KEYS,
  SAVE_SCHEMA_VERSION,
  UNIFIED_SAVE_KEY,
  V2_SAVE_KEY,
  createDefaultSaveData,
  loadUnifiedSave,
  migrateSaveData,
  writeUnifiedSave,
} from '../src/game/persistence/schema.ts';
import { recordCampaignAttempt } from '../src/game/progression/campaign.ts';
import {
  applyRunCompletionAtomic,
  claimDailyLoginReward,
  creditChronons,
  getChrononBalance,
  getDailyLoginStatus,
  getRecentTransactions,
  spendChronons,
} from '../src/game/progression/economy.ts';
import {
  computeRank,
  formatPlaytime,
  loadClassicRecord,
  loadPlayerProfile,
  updatePlayerUsername,
} from '../src/game/progression/profile.ts';
import { getFirstClearReward } from '../src/game/progression/rewardsConfig.ts';
import type { GameStats } from '../src/game/types.ts';

function memStorage(initial: Record<string, string> = {}) {
  const map: Record<string, string> = { ...initial };
  return {
    map,
    getItem: (k: string) => (k in map ? map[k] : null),
    setItem: (k: string, v: string) => {
      map[k] = v;
    },
    removeItem: (k: string) => {
      delete map[k];
    },
  };
}

function makeStats(overrides: Partial<GameStats> = {}): GameStats {
  return {
    score: 1200,
    timelinesSurvived: 2,
    currentTimeline: 2,
    totalTimeSec: 20,
    shardsCollectedTotal: 4,
    shardsCollectedInTimeline: 2,
    clonesDisabled: 1,
    nearMisses: 1,
    maxCombo: 2,
    abilitiesUsed: 0,
    damageTaken: 10,
    dashesUsed: 2,
    attacksUsed: 3,
    hpRemaining: 110,
    endReason: 'survived',
    newHighScore: false,
    ...overrides,
  };
}

describe('Chronons (CR) economy & wallet integrity', () => {
  it('applies exact first-clear reward schedule (150 / 120 / 100 / 80)', () => {
    expect(getFirstClearReward(1)).toBe(150);
    expect(getFirstClearReward(2)).toBe(120);
    expect(getFirstClearReward(3)).toBe(100);
    expect(getFirstClearReward(4)).toBe(80);
    expect(getFirstClearReward(10)).toBe(80);
  });

  it('validates integer wallet transactions and rejects invalid/overdraft operations', () => {
    const storage = memStorage();
    expect(getChrononBalance(storage)).toBe(0);
    expect(() => creditChronons(-10, 'bad', 'system', 'tx-neg', storage)).toThrow();
    expect(() => creditChronons(12.5, 'bad', 'system', 'tx-float', storage)).toThrow();
    expect(() => creditChronons(Number.NaN, 'bad', 'system', 'tx-nan', storage)).toThrow();

    expect(creditChronons(100, 'Grant', 'system', 'tx-1', storage)).toBe(100);
    // Duplicate txId is idempotent
    expect(creditChronons(100, 'Grant dup', 'system', 'tx-1', storage)).toBe(100);

    const failSpend = spendChronons(150, 'Too much', 'sp-fail', storage);
    expect(failSpend.ok).toBe(false);
    expect(failSpend.balance).toBe(100);

    const okSpend = spendChronons(40, 'Valid spend', 'sp-ok', storage);
    expect(okSpend.ok).toBe(true);
    expect(okSpend.balance).toBe(60);
    expect(getRecentTransactions(5, storage)).toHaveLength(2);
  });

  it('grants incremental star bonuses, prevents replay farming, and is idempotent per runId', () => {
    const storage = memStorage();
    const lvl1 = CHAPTER_1_LEVELS[0];

    // Clear on 1st attempt with 1 star (low HP)
    recordCampaignAttempt(lvl1.id, storage);
    const r1 = applyRunCompletionAtomic(
      'run-1',
      lvl1,
      makeStats({ hpRemaining: 40, maxCombo: 1, score: 600 }),
      true,
      storage
    );
    expect(r1.duplicate).toBe(false);
    expect(r1.starsEarned).toBe(1);
    // 150 first clear + 50 ach-first-clear = 200 CR
    expect(r1.totalChrononsAwarded).toBe(200);
    expect(r1.newBalance).toBe(200);

    // Duplicate runId must grant 0 and not modify balance or stats
    const dup = applyRunCompletionAtomic('run-1', lvl1, makeStats(), true, storage);
    expect(dup.duplicate).toBe(true);
    expect(dup.totalChrononsAwarded).toBe(0);
    expect(getChrononBalance(storage)).toBe(200);

    // Replay at 1 star grants 0 CR (no farming!)
    recordCampaignAttempt(lvl1.id, storage);
    const replaySame = applyRunCompletionAtomic(
      'run-2',
      lvl1,
      makeStats({ hpRemaining: 40, maxCombo: 1, score: 500 }),
      true,
      storage
    );
    expect(replaySame.totalChrononsAwarded).toBe(0);

    // Replay upgrading 1★ -> 3★ grants +40 (2★) +60 (3★) +75 (ach-three-star) = 175 CR
    recordCampaignAttempt(lvl1.id, storage);
    const upgrade = applyRunCompletionAtomic(
      'run-3',
      lvl1,
      makeStats({ hpRemaining: 115, maxCombo: 3, score: 1500 }),
      true,
      storage
    );
    expect(upgrade.starsEarned).toBe(3);
    expect(upgrade.newStarsGained).toBe(2);
    expect(upgrade.totalChrononsAwarded).toBe(175);
    expect(upgrade.newBalance).toBe(375);
  });

  it('separates Classic records from campaign stage records', () => {
    const storage = memStorage();
    applyRunCompletionAtomic(
      'classic-1',
      BASELINE_LEVEL_CONFIG,
      makeStats({ score: 2500, timelinesSurvived: 6, totalTimeSec: 90, hpRemaining: 80 }),
      true,
      storage
    );
    const classic = loadClassicRecord(storage);
    expect(classic.victories).toBe(1);
    expect(classic.bestScore).toBe(2500);
    const save = loadUnifiedSave(storage);
    expect(save.progression.levelRecords[BASELINE_LEVEL_CONFIG.id]).toBeUndefined();
    expect(save.progression.unlockedAchievementIds).toContain('ach-classic-win');
  });
});

describe('daily login rewards, 7-day streak & clock rollback safety', () => {
  it('awards 25 CR/day, blocks duplicates, resets missed streaks, awards +200 CR on day 7, and rejects clock rollback', () => {
    const storage = memStorage();
    for (let day = 1; day <= 6; day++) {
      const d = new Date(2026, 11, day, 12, 0, 0);
      const res = claimDailyLoginReward(d, storage);
      expect(res.claimed).toBe(true);
      expect(res.streak).toBe(day);
      expect(res.totalChronons).toBe(25);
    }

    // Duplicate same day blocked
    const dup = claimDailyLoginReward(new Date(2026, 11, 6, 18, 0, 0), storage);
    expect(dup.claimed).toBe(false);
    expect(dup.reason).toBe('already_claimed');

    // Clock rollback blocked gracefully
    const rollback = claimDailyLoginReward(new Date(2026, 11, 4, 12, 0, 0), storage);
    expect(rollback.claimed).toBe(false);
    expect(rollback.reason).toBe('clock_rollback');
    expect(getDailyLoginStatus(new Date(2026, 11, 4, 12, 0, 0), storage).clockRollback).toBe(true);

    // Day 7 grants 25 daily + 200 streak + 100 ach-streak-7 = 325 CR
    const day7 = claimDailyLoginReward(new Date(2026, 11, 7, 12, 0, 0), storage);
    expect(day7.claimed).toBe(true);
    expect(day7.streak).toBe(7);
    expect(day7.streakBonusChronons).toBe(200);
    expect(day7.achievementChronons).toBe(100);
    expect(day7.totalChronons).toBe(325);

    // Skip 2 days -> streak resets to 1
    const resetDay = claimDailyLoginReward(new Date(2026, 11, 10, 12, 0, 0), storage);
    expect(resetDay.claimed).toBe(true);
    expect(resetDay.streak).toBe(1);
  });
});

describe('SaveDataV3 migrations, cleared-score protection & player profile', () => {
  it('migrates v2 saves to v3, dual-writes v2 mirror, and never resurrects cleared high scores', () => {
    const storage = memStorage({
      [V2_SAVE_KEY]: JSON.stringify({
        schemaVersion: 2,
        updatedAtIso: '2026-12-27T00:00:00Z',
        highScores: [],
        progression: {
          selectedLevelId: 'ch1-01',
          unlockedLevelIds: ['ch1-01', 'ch1-02'],
          completedLevelIds: ['ch1-01'],
          levelRecords: {
            'ch1-01': { attempts: 1, victories: 1, bestScore: 1000, bestTimeSec: 20, bestHp: 100, completed: true, lastPlayedIso: '' },
          },
          wallet: { chronons: 50 },
        },
      }),
    });
    const migrated = loadUnifiedSave(storage);
    expect(migrated.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.progression.wallet.chronons).toBe(50);
    expect(migrated.progression.levelRecords['ch1-01'].bestStars).toBe(1);

    // Simulate intentionally cleared scores at 2026-12-28T05:00:00Z while stale v1 key still holds old entry
    const v3 = createDefaultSaveData('2026-12-28T05:00:00Z');
    v3.clearedHighScoresAtIso = '2026-12-28T05:00:00Z';
    v3.highScores = [];
    writeUnifiedSave(v3, storage);
    expect(storage.getItem(UNIFIED_SAVE_KEY)).not.toBeNull();
    expect(storage.getItem(V2_SAVE_KEY)).not.toBeNull();

    storage.setItem(
      LEGACY_KEYS.highScores,
      JSON.stringify([
        {
          id: 'old-cleared',
          score: 9999,
          timelinesSurvived: 6,
          totalTimeSec: 90,
          shardsCollected: 18,
          clonesDisabled: 5,
          victory: true,
          dateIso: '2026-12-28T04:00:00Z',
        },
      ])
    );

    const reloaded = loadUnifiedSave(storage);
    expect(reloaded.highScores).toEqual([]);
  });

  it('recovers safely from unknown future schema versions', () => {
    const recovered = migrateSaveData({ schemaVersion: 999, junk: true });
    expect(recovered.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(recovered.progression.wallet.chronons).toBe(0);
  });

  it('sanitizes player username, computes ranks, and formats playtime', () => {
    const storage = memStorage();
    expect(updatePlayerUsername('  Nova_99!!  ', storage)).toBe('Nova_99');
    expect(loadPlayerProfile(storage).username).toBe('Nova_99');
    expect(computeRank(0).current.name).toBe('INITIATE');
    expect(computeRank(800).current.name).toBe('RIFT WALKER');
    expect(computeRank(9999).next).toBeNull();
    expect(formatPlaytime(125)).toBe('2m 5s');
    expect(formatPlaytime(3665)).toBe('1h 1m');
  });
});
