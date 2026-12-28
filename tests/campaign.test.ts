import { describe, expect, it, vi } from 'vitest';
import {
  CHAPTER_1_CONFIG,
  CHAPTER_1_LEVELS,
  allLevelsRegistry,
  campaignLevelRegistry,
  getNextCampaignLevel,
} from '../src/game/content/campaign.ts';
import {
  BASELINE_LEVEL_CONFIG,
  BASELINE_LEVEL_ID,
  validateLevelConfig,
  type LevelConfig,
} from '../src/game/content/levels.ts';
import { ParadoxSimulation } from '../src/game/engine.ts';
import {
  LEGACY_KEYS,
  UNIFIED_SAVE_KEY,
  createDefaultSaveData,
  loadUnifiedSave,
  writeUnifiedSave,
} from '../src/game/persistence/schema.ts';
import {
  getLatestUnlockedCampaignLevelId,
  isLevelUnlocked,
  loadCampaignSnapshot,
  recordCampaignAttempt,
  recordCampaignResult,
} from '../src/game/progression/campaign.ts';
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
    score: 1000,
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

describe('Chapter 1: Awakening campaign configuration', () => {
  it('registers 10 valid, ordered, unique campaign levels plus Classic mode', () => {
    expect(CHAPTER_1_LEVELS).toHaveLength(10);
    expect(CHAPTER_1_CONFIG.levelIds).toHaveLength(10);
    expect(allLevelsRegistry.has(BASELINE_LEVEL_ID)).toBe(true);
    expect(BASELINE_LEVEL_CONFIG.isCampaign).toBe(false);
    expect(BASELINE_LEVEL_CONFIG.timeline.totalTimelines).toBe(6);

    CHAPTER_1_LEVELS.forEach((lvl, i) => {
      expect(lvl.order).toBe(i + 1);
      expect(lvl.isCampaign).toBe(true);
      expect(campaignLevelRegistry.has(lvl.id)).toBe(true);
      const v = validateLevelConfig(lvl);
      expect(v.ok, `${lvl.id}: ${v.errors.join('; ')}`).toBe(true);
    });

    // Progressive difficulty: stage 1 is friendlier than stage 10
    expect(CHAPTER_1_LEVELS[0].timeline.totalTimelines).toBeLessThan(
      CHAPTER_1_LEVELS[9].timeline.totalTimelines
    );
    expect(CHAPTER_1_LEVELS[0].pools.abilities).toHaveLength(0);
    expect(CHAPTER_1_LEVELS[0].pools.anomalies).toHaveLength(0);
    expect(CHAPTER_1_LEVELS[9].pools.abilities.length).toBeGreaterThanOrEqual(8);
    expect(CHAPTER_1_LEVELS[9].pools.anomalies.length).toBeGreaterThanOrEqual(6);

    expect(getNextCampaignLevel('ch1-01')?.id).toBe('ch1-02');
    expect(getNextCampaignLevel('ch1-10')?.id).toBe('ch2-01');
    expect(getNextCampaignLevel('ch2-10')).toBeNull();
  });

  it('rejects unsafe config combinations (anomaliesStartAtTimeline, attackRadius, empty theme)', () => {
    const bad: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'unsafe-combo',
      player: { ...BASELINE_LEVEL_CONFIG.player, attackRadius: 4, radius: 16 },
      timeline: { ...BASELINE_LEVEL_CONFIG.timeline, totalTimelines: 2, anomaliesStartAtTimeline: 5 },
      arena: {
        ...BASELINE_LEVEL_CONFIG.arena,
        theme: { ...BASELINE_LEVEL_CONFIG.arena.theme, player: '   ' },
      },
    };
    const res = validateLevelConfig(bad);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => /attackRadius/.test(e))).toBe(true);
    expect(res.errors.some((e) => /anomaliesStartAtTimeline/.test(e))).toBe(true);
    expect(res.errors.some((e) => /theme/.test(e))).toBe(true);
  });
});

describe('remaining foundation fixes (zero-cooldown, shard hook ordering, OTA rollback)', () => {
  it('produces finite cooldown ratios (0) when cooldown ticks are configured to 0', () => {
    const zeroCd: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'zero-cd',
      player: {
        ...BASELINE_LEVEL_CONFIG.player,
        dashCooldownTicks: 0,
        attackCooldownTicks: 0,
      },
    };
    expect(validateLevelConfig(zeroCd).ok).toBe(true);
    const sim = new ParadoxSimulation(undefined, { levelConfig: zeroCd });
    sim.startNewRun(99);
    sim.step({ moveX: 1, moveY: 0, attackPressed: true, dashPressed: true });
    const snap = sim.getHudSnapshot();
    expect(Number.isFinite(snap.attackCooldownRatio)).toBe(true);
    expect(Number.isFinite(snap.dashCooldownRatio)).toBe(true);
    expect(snap.attackCooldownRatio).toBe(0);
    expect(snap.dashCooldownRatio).toBe(0);
  });

  it('emits onShardCollected AFTER updating totalShards and combo counters', () => {
    const onShardCollected = vi.fn();
    const sim = new ParadoxSimulation(undefined, {
      levelConfig: CHAPTER_1_LEVELS[0],
      progressionHooks: { onShardCollected },
    });
    sim.startNewRun(77);
    let guard = 0;
    while ((sim.transitionTicksRemaining > 0 || sim.getCountdownValue() > 0) && guard < 300) {
      sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
      guard++;
    }
    const shard = sim.shards[0];
    sim.player.x = shard.x;
    sim.player.y = shard.y;
    sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });

    expect(onShardCollected).toHaveBeenCalledTimes(1);
    expect(onShardCollected).toHaveBeenCalledWith({
      levelId: 'ch1-01',
      timeline: 1,
      combo: 1,
      totalShards: 1,
    });
  });

  it('reconciles legacy v1 high scores added during an OTA rollback without losing v2 scores', () => {
    const storage = memStorage();
    const v2 = createDefaultSaveData('2026-12-28T00:00:00Z');
    v2.highScores = [
      {
        id: 'v2-score',
        score: 2200,
        timelinesSurvived: 6,
        totalTimeSec: 90,
        shardsCollected: 18,
        clonesDisabled: 4,
        victory: true,
        dateIso: '2026-12-28T00:00:00Z',
        levelId: 'core-loop-v1',
        levelName: 'Classic',
        totalTimelines: 6,
      },
    ];
    writeUnifiedSave(v2, storage);

    // Simulate older rolled-back bundle writing a new entry into legacy v1 key
    storage.setItem(
      LEGACY_KEYS.highScores,
      JSON.stringify([
        {
          id: 'rollback-score',
          score: 3100,
          timelinesSurvived: 6,
          totalTimeSec: 88,
          shardsCollected: 18,
          clonesDisabled: 7,
          victory: true,
          dateIso: '2026-12-28T01:00:00Z',
        },
      ])
    );

    const reconciled = loadUnifiedSave(storage);
    expect(storage.getItem(UNIFIED_SAVE_KEY)).not.toBeNull();
    expect(reconciled.highScores.map((e) => e.id)).toEqual(['rollback-score', 'v2-score']);
  });
});

describe('campaign unlock progression and persistence', () => {
  it('unlocks only ch1-01 initially, tracks attempts, and unlocks next level on victory', () => {
    const storage = memStorage();
    expect(isLevelUnlocked('ch1-01', storage)).toBe(true);
    expect(isLevelUnlocked('ch1-02', storage)).toBe(false);
    expect(getLatestUnlockedCampaignLevelId(storage)).toBe('ch1-01');

    const att = recordCampaignAttempt('ch1-01', storage);
    expect(att.attempts).toBe(1);

    // Defeat must not unlock stage 2
    const loss = recordCampaignResult('ch1-01', makeStats({ score: 400 }), false, storage);
    expect(loss.unlockedNextLevelId).toBeNull();
    expect(isLevelUnlocked('ch1-02', storage)).toBe(false);
    expect(loss.record.bestScore).toBe(400);

    // Victory completes stage 1 and unlocks stage 2
    recordCampaignAttempt('ch1-01', storage);
    const win = recordCampaignResult('ch1-01', makeStats({ score: 1500, totalTimeSec: 19.4, hpRemaining: 112 }), true, storage);
    expect(win.isNewBest).toBe(true);
    expect(win.unlockedNextLevelId).toBe('ch1-02');
    expect(isLevelUnlocked('ch1-02', storage)).toBe(true);
    expect(getLatestUnlockedCampaignLevelId(storage)).toBe('ch1-02');

    // Replay stage 1 preserves best score & completed status
    const replay = recordCampaignResult('ch1-01', makeStats({ score: 900, totalTimeSec: 20 }), true, storage);
    expect(replay.record.completed).toBe(true);
    expect(replay.record.bestScore).toBe(1500);
    expect(replay.record.bestTimeSec).toBe(19.4);
    expect(replay.record.victories).toBe(2);

    const snap = loadCampaignSnapshot(storage);
    expect(snap.completedLevelIds).toContain('ch1-01');
    expect(snap.unlockedLevelIds).toContain('ch1-02');
  });
});
