import { describe, expect, it, vi } from 'vitest';
import { ParadoxSimulation } from '../src/game/engine.ts';
import { BASELINE_LEVEL_CONFIG, validateLevelConfig, type LevelConfig } from '../src/game/content/levels.ts';
import { getLevelById } from '../src/game/content/campaign.ts';
import { OtaManager, type OtaDriver, type OtaManifest, VERIFIED_RELEASES_PREFIX } from '../src/game/ota.ts';
import {
  recordSeasonalEventCompletion,
  getSeasonalEventProgress,
  SEASONAL_EVENTS,
} from '../src/game/content/events.ts';
import {
  generateDailyChallenge,
  claimDailyChallengeReward,
} from '../src/game/content/dailyChallenge.ts';
import { applyRunCompletionAtomic } from '../src/game/progression/economy.ts';
import { loadUnifiedSave, migrateSaveData, SAVE_SCHEMA_VERSION } from '../src/game/persistence/schema.ts';
import type { GameStats } from '../src/game/types.ts';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

function makeStats(overrides: Partial<GameStats> = {}): GameStats {
  return {
    score: 1200,
    timelinesSurvived: 3,
    currentTimeline: 3,
    totalTimeSec: 36,
    shardsCollectedTotal: 9,
    shardsCollectedInTimeline: 3,
    clonesDisabled: 2,
    nearMisses: 1,
    maxCombo: 3,
    abilitiesUsed: 1,
    damageTaken: 10,
    dashesUsed: 4,
    attacksUsed: 5,
    hpRemaining: 90,
    endReason: 'survived',
    newHighScore: false,
    ...overrides,
  };
}

function makeMockOtaDriver(versionCode = '1'): OtaDriver {
  return {
    ready: vi.fn(async () => ({ currentBundleId: null, previousBundleId: null, rollback: false })),
    getVersionCode: vi.fn(async () => versionCode),
    getVersionName: vi.fn(async () => '1.0.0'),
    getCurrentBundle: vi.fn(async () => null),
    getNextBundle: vi.fn(async () => null),
    getDownloadedBundles: vi.fn(async () => []),
    getBlockedBundles: vi.fn(async () => []),
    downloadBundle: vi.fn(async () => {}),
    setNextBundle: vi.fn(async () => {}),
    deleteBundle: vi.fn(async () => {}),
  };
}

function makeValidManifest(overrides: Partial<OtaManifest> = {}): OtaManifest {
  return {
    schemaVersion: 1,
    bundleId: 'ota-2026-12-28-01',
    version: '1.1.0',
    channel: 'production',
    minNativeVersionCode: 1,
    maxNativeVersionCode: null,
    url: 'https://paraadox.vercel.app/ota/bundles/ota-2026-12-28-01.zip',
    sha256: 'a'.repeat(64),
    signature: 'A'.repeat(340) + '==',
    releasedAt: '2026-12-28T00:00:00Z',
    sizeBytes: 245760,
    notes: 'Stabilization update',
    ...overrides,
  };
}

describe('Final Stabilization — P0 & P1 Acceptance', () => {
  it('OTA discovery emits update_available without downloading until approved, and honors Later', async () => {
    const driver = makeMockOtaDriver('1');
    const storage = createMemoryStorage();
    const manifest = makeValidManifest();
    const statuses: string[] = [];

    const mgr = new OtaManager({
      isNative: true,
      driver,
      storage,
      getCurrentScreen: () => 'menu',
      manifestUrl: 'https://paraadox.vercel.app/ota/manifest.json',
      allowedOrigin: 'https://paraadox.vercel.app',
      channel: 'production',
      fetchFn: vi.fn(async () => new Response(JSON.stringify(manifest), { status: 200 })),
      onStatusChange: (s) => statuses.push(s.kind),
    });

    const discovered = await mgr.checkForUpdate({ manual: false });
    expect(discovered.kind).toBe('update_available');
    expect(discovered.availableUpdate?.bundleId).toBe(manifest.bundleId);
    expect(driver.downloadBundle).not.toHaveBeenCalled();
    expect(driver.setNextBundle).not.toHaveBeenCalled();

    // User chooses Later -> dismissed without downloading
    mgr.dismissAvailableUpdate(manifest.bundleId);
    expect(mgr.getDismissedBundleId()).toBe(manifest.bundleId);
    expect(driver.downloadBundle).not.toHaveBeenCalled();

    // User explicitly approves -> downloads and stages cleanly
    const staged = await mgr.approveAndDownloadUpdate();
    expect(staged.kind).toBe('ready_on_restart');
    expect(driver.downloadBundle).toHaveBeenCalledTimes(1);
    expect(driver.setNextBundle).toHaveBeenCalledWith(manifest.bundleId);
    expect(statuses).toContain('update_available');
    expect(statuses).toContain('ready_on_restart');
  });

  it('OTA incompatible native version provides verified GitHub Releases URL without downloading', async () => {
    const driver = makeMockOtaDriver('1');
    const manifest = makeValidManifest({ minNativeVersionCode: 5 });
    const mgr = new OtaManager({
      isNative: true,
      driver,
      storage: createMemoryStorage(),
      getCurrentScreen: () => 'menu',
      manifestUrl: 'https://paraadox.vercel.app/ota/manifest.json',
      allowedOrigin: 'https://paraadox.vercel.app',
      channel: 'production',
      fetchFn: vi.fn(async () => new Response(JSON.stringify(manifest), { status: 200 })),
    });

    const snap = await mgr.checkForUpdate({ manual: true });
    expect(snap.kind).toBe('incompatible');
    expect(snap.nativeUpdateUrl).toBe(VERIFIED_RELEASES_PREFIX);
    expect(driver.downloadBundle).not.toHaveBeenCalled();
  });

  it('Cursed ability drafting, equipping, cooldown, and exhaustion work in simulation', () => {
    const lvl = getLevelById('ch2-06');
    const cursedLvl: LevelConfig = {
      ...lvl,
      timeline: { ...lvl.timeline, totalTimelines: 3, durationSec: 5, shardsPerTimeline: 1 },
      fracture: {
        ...lvl.fracture,
        abilityExhaustion: { enabled: true, cycleLength: 6 },
        cursedPool: ['blood_surge', 'fragile_chronos', 'glass_mirror'],
      },
    };
    const sim = new ParadoxSimulation(undefined, { levelConfig: cursedLvl });
    sim.startNewRun(42);
    sim.transitionTicksRemaining = 0;
    sim.countdownTicksRemaining = 0;

    // Collect shard and expire timeline to enter ability_choice
    sim.shardsCollectedInTimeline = 1;
    (sim as unknown as { completeTimeline: () => void }).completeTimeline();
    expect(sim.screen).toBe('ability_choice');
    expect(sim.cursedChoices.length).toBeGreaterThanOrEqual(2);

    const ok = sim.selectCursedAbilityChoice('blood_surge');
    expect(ok).toBe(true);
    expect(sim.screen).toBe('playing');
    expect(sim.fracture.equippedCursed).toBe('blood_surge');

    sim.transitionTicksRemaining = 0;
    sim.countdownTicksRemaining = 0;
    const castOk = sim.triggerCursedAbility();
    expect(castOk).toBe(true);
    expect(sim.cursedCooldownTicks).toBeGreaterThan(0);
    // Immediate recast blocked by cooldown
    expect(sim.triggerCursedAbility()).toBe(false);

    // Exhaustion clears equipped cursed ability on next timeline clear
    sim.shardsCollectedInTimeline = 1;
    (sim as unknown as { completeTimeline: () => void }).completeTimeline();
    expect(sim.fracture.equippedCursed).toBeNull();
  });

  it('Boss requires BOTH shards AND boss defeat for victory, with single bounded overtime', () => {
    const bossLvl = getLevelById('ch2-10');
    const sim = new ParadoxSimulation(undefined, { levelConfig: bossLvl });
    sim.startNewRun(99);
    sim.timeline = bossLvl.timeline.totalTimelines;
    sim.fracture.spawnBossIfNeeded(bossLvl.fracture, 430, 430);
    sim.shardsCollectedInTimeline = 0;

    // Defeat boss BEFORE collecting shards -> must NOT trigger victory
    sim.applyBossDamage(99999);
    expect(sim.screen).toBe('playing');
    expect(sim.fracture.boss?.active).toBe(false);

    // Now collect shards -> timeline completion gives victory
    sim.shardsCollectedInTimeline = bossLvl.timeline.shardsPerTimeline;
    (sim as unknown as { completeTimeline: () => void }).completeTimeline();
    expect(sim.screen).toBe('victory');

    // Bounded overtime test: boss still alive on final timeline
    const sim2 = new ParadoxSimulation(undefined, { levelConfig: bossLvl });
    sim2.startNewRun(100);
    sim2.timeline = bossLvl.timeline.totalTimelines;
    sim2.fracture.spawnBossIfNeeded(bossLvl.fracture, 430, 430);
    sim2.shardsCollectedInTimeline = bossLvl.timeline.shardsPerTimeline;

    (sim2 as unknown as { completeTimeline: () => void }).completeTimeline();
    expect(sim2.bossOvertimeUsed).toBe(true);
    expect(sim2.screen).toBe('playing');
    expect(sim2.timeDebtBonusTicks).toBe(bossLvl.timeline.ticksPerSecond * 10);

    // Second expiry while boss still alive -> defeat (no infinite overtime!)
    (sim2 as unknown as { completeTimeline: () => void }).completeTimeline();
    expect(sim2.screen).toBe('gameover');
  });

  it('Last Chance activates a real countdown and fails cleanly if expired without shards', () => {
    const lvl: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'lc-test',
      fracture: {
        lastChance: { enabled: true, survivalSec: 2, restoreHp: 35 },
      },
    };
    const sim = new ParadoxSimulation(undefined, { levelConfig: lvl });
    sim.startNewRun(77);
    sim.transitionTicksRemaining = 0;
    sim.countdownTicksRemaining = 0;
    sim.player.hp = 10;
    sim.shardsCollectedInTimeline = 0;

    (sim as unknown as { completeTimeline: () => void }).completeTimeline();
    expect(sim.lastChanceTicksRemaining).toBe(120);
    expect(sim.getHudSnapshot().lastChanceSecRemaining).toBeCloseTo(2, 1);

    // Tick down inside step() until expiry -> gameover
    const idle = { moveX: 0, moveY: 0, attackPressed: false, dashPressed: false };
    for (let i = 0; i < 125; i++) {
      if (sim.screen !== 'playing') break;
      sim.step(idle);
    }
    expect(sim.screen).toBe('gameover');
  });

  it('Seasonal Event tracks completions, awards milestone Chronons, and keeps cosmetics owned', () => {
    const storage = createMemoryStorage();
    const ev = SEASONAL_EVENTS[0]; // Winter Festival
    const stats = makeStats({ score: 2500 });

    applyRunCompletionAtomic('ev-run-1', ev.levelConfig, stats, true, storage);
    const res1 = recordSeasonalEventCompletion(ev.levelConfig.id, true, storage);
    expect(res1.persisted).toBe(true);
    expect(res1.newlyClaimedMilestoneIds).toContain('ev-winter-m1');
    expect(res1.chrononsAwarded).toBe(75);
    expect(res1.unlockedCosmeticIds).toContain(ev.exclusiveCosmeticId);

    // Duplicate call does not double-grant milestone Chronons
    const resDup = recordSeasonalEventCompletion(ev.levelConfig.id, true, storage);
    expect(resDup.chrononsAwarded).toBe(0);

    const progress = getSeasonalEventProgress(ev.id, storage);
    expect(progress.claimedMilestones).toContain('ev-winter-m1');

    // Earned cosmetic persists in unified save even after event expiry
    const save = loadUnifiedSave(storage);
    expect(save.progression.ownedCosmeticIds).toContain(ev.exclusiveCosmeticId);
    expect(save.progression.eventRecords[ev.levelConfig.id]?.victories).toBe(1);
    expect(save.progression.classicRecord.attempts).toBe(0);
  });

  it('Daily Challenge uses deterministic seed and binds rewards to original date', () => {
    const storage = createMemoryStorage();
    const day1 = new Date('2026-12-28T23:55:00Z');
    const c1 = generateDailyChallenge(day1);
    const c1Retry = generateDailyChallenge(day1);
    expect(c1.seed).toBe(c1Retry.seed);
    expect(c1.levelConfig.id).toBe(c1Retry.levelConfig.id);

    // Record run in dailyRecords (separate from classicRecord & levelRecords)
    applyRunCompletionAtomic('daily-run-1', c1.levelConfig, makeStats(), true, storage, day1);
    const claimed = claimDailyChallengeReward(c1, storage, new Date('2026-12-29T00:02:00Z'));
    expect(claimed.claimed).toBe(true);

    // Cannot double-claim same original date
    const dup = claimDailyChallengeReward(c1, storage, new Date('2026-12-29T00:05:00Z'));
    expect(dup.claimed).toBe(false);
    expect(dup.reason).toBe('already_claimed');

    const save = loadUnifiedSave(storage);
    expect(save.progression.dailyRecords[c1.levelConfig.id]?.victories).toBe(1);
    expect(save.progression.classicRecord.attempts).toBe(0);
  });

  it('Obstacle validation rejects spawn-blocking and overlapping obstacles, and v4 migrates cleanly', () => {
    const badSpawn: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'bad-obs-spawn',
      fracture: {
        obstacles: [{ x: 430, y: 430, radius: 30 }],
      },
    };
    const r1 = validateLevelConfig(badSpawn);
    expect(r1.ok).toBe(false);
    expect(r1.errors.some((e) => e.includes('spawn'))).toBe(true);

    const badOverlap: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'bad-obs-overlap',
      fracture: {
        obstacles: [
          { x: 200, y: 200, radius: 40 },
          { x: 230, y: 200, radius: 40 },
        ],
      },
    };
    const r2 = validateLevelConfig(badOverlap);
    expect(r2.ok).toBe(false);
    expect(r2.errors.some((e) => e.includes('overlaps'))).toBe(true);

    const migrated = migrateSaveData({ schemaVersion: 3, progression: { wallet: { chronons: 500 } } });
    expect(migrated.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.progression.wallet.chronons).toBe(500);
    expect(migrated.progression.dailyRecords).toEqual({});
    expect(migrated.progression.eventRecords).toEqual({});
  });
});
