import { describe, expect, it, vi } from 'vitest';
import { ParadoxSimulation } from '../src/game/engine.ts';
import { BASELINE_LEVEL_CONFIG, type LevelConfig } from '../src/game/content/levels.ts';
import { OtaManager, type OtaDriver, type OtaManifest } from '../src/game/ota.ts';
import {
  loadUnifiedSave,
  reconcileRollbackSaves,
  createDefaultSaveData,
  UNIFIED_SAVE_KEY,
  V3_SAVE_KEY,
} from '../src/game/persistence/schema.ts';
import {
  recordSeasonalEventCompletion,
  getSeasonalEventProgress,
  SEASONAL_EVENTS,
} from '../src/game/content/events.ts';
import { applyRunCompletionAtomic } from '../src/game/progression/economy.ts';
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
    score: 1500,
    timelinesSurvived: 3,
    currentTimeline: 3,
    totalTimeSec: 34,
    shardsCollectedTotal: 9,
    shardsCollectedInTimeline: 3,
    clonesDisabled: 1,
    nearMisses: 1,
    maxCombo: 3,
    abilitiesUsed: 1,
    damageTaken: 5,
    dashesUsed: 3,
    attacksUsed: 4,
    hpRemaining: 95,
    endReason: 'survived',
    newHighScore: false,
    ...overrides,
  };
}

function makeDriver(): OtaDriver {
  return {
    ready: vi.fn(async () => ({ currentBundleId: null, previousBundleId: null, rollback: false })),
    getVersionCode: vi.fn(async () => '1'),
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

function makeManifest(): OtaManifest {
  return {
    schemaVersion: 1,
    bundleId: 'ota-rc-2026-12-28',
    version: '1.2.0',
    channel: 'production',
    minNativeVersionCode: 1,
    maxNativeVersionCode: null,
    url: 'https://paraadox.vercel.app/ota/bundles/ota-rc-2026-12-28.zip',
    sha256: 'b'.repeat(64),
    signature: 'B'.repeat(340) + '==',
    releasedAt: '2026-12-28T00:00:00Z',
    sizeBytes: 312000,
    notes: 'RC update',
  };
}

describe('Release Candidate Regression Tests', () => {
  it('OTA Later does not suppress subsequent manual update check', async () => {
    const manifest = makeManifest();
    let currentScreen: 'menu' | 'playing' = 'menu';
    const mgr = new OtaManager({
      isNative: true,
      driver: makeDriver(),
      storage: createMemoryStorage(),
      getCurrentScreen: () => currentScreen,
      manifestUrl: 'https://paraadox.vercel.app/ota/manifest.json',
      allowedOrigin: 'https://paraadox.vercel.app',
      channel: 'production',
      fetchFn: vi.fn(async () => new Response(JSON.stringify(manifest), { status: 200 })),
    });

    const first = await mgr.checkForUpdate({ manual: false });
    expect(first.kind).toBe('update_available');

    mgr.dismissAvailableUpdate(manifest.bundleId);
    expect(mgr.getDismissedBundleId()).toBe(manifest.bundleId);

    // Background check while playing is deferred
    currentScreen = 'playing';
    const duringRun = await mgr.checkForUpdate({ manual: false });
    expect(duringRun.kind).toBe('idle');

    // Subsequent manual check clears dismissedBundleId and surfaces update_available again
    currentScreen = 'menu';
    const manual = await mgr.checkForUpdate({ manual: true });
    expect(manual.kind).toBe('update_available');
    expect(mgr.getDismissedBundleId()).toBeNull();
  });

  it('Rollback save reconciliation preserves newer v3 settings, purchases, wallet & progression on re-upgrade', () => {
    const storage = createMemoryStorage();
    const oldV4 = createDefaultSaveData('2026-12-28T10:00:00Z');
    oldV4.settings.soundEnabled = true;
    oldV4.progression.wallet.chronons = 200;
    oldV4.progression.ownedCosmeticIds = ['ship-paper-plane'];
    oldV4.progression.completedLevelIds = ['ch1-01'];

    const newerV3 = createDefaultSaveData('2026-12-28T12:00:00Z');
    newerV3.settings.soundEnabled = false;
    newerV3.progression.wallet.chronons = 650;
    newerV3.progression.ownedCosmeticIds = ['ship-paper-plane', 'theme-winter'];
    newerV3.progression.completedLevelIds = ['ch1-01', 'ch1-02'];
    newerV3.progression.levelRecords['ch1-02'] = {
      attempts: 1,
      victories: 1,
      bestScore: 3400,
      bestTimeSec: 28,
      bestHp: 90,
      bestStars: 3,
      completed: true,
      lastPlayedIso: '2026-12-28T12:00:00Z',
    };

    storage.setItem(UNIFIED_SAVE_KEY, JSON.stringify(oldV4));
    storage.setItem(V3_SAVE_KEY, JSON.stringify({ ...newerV3, schemaVersion: 3 }));

    const loaded = loadUnifiedSave(storage);
    expect(loaded.schemaVersion).toBe(4);
    expect(loaded.settings.soundEnabled).toBe(false);
    expect(loaded.progression.wallet.chronons).toBe(650);
    expect(loaded.progression.ownedCosmeticIds).toContain('theme-winter');
    expect(loaded.progression.completedLevelIds).toEqual(expect.arrayContaining(['ch1-01', 'ch1-02']));
    expect(loaded.progression.levelRecords['ch1-02']?.bestScore).toBe(3400);

    // Direct helper check: symmetric merge keeps union of purchases/levels
    const sym = reconcileRollbackSaves(oldV4, newerV3);
    expect(sym.progression.ownedCosmeticIds).toContain('theme-winter');
  });

  it('Rollback wallet reconciliation never restores spent Chronons from a stale pre-purchase mirror', () => {
    const storage = createMemoryStorage();
    const stalePrePurchaseV3 = createDefaultSaveData('2026-12-28T09:00:00Z');
    stalePrePurchaseV3.progression.wallet.chronons = 1000;
    stalePrePurchaseV3.progression.ownedCosmeticIds = ['ship-paper-plane'];

    const newerPostPurchaseV4 = createDefaultSaveData('2026-12-28T11:00:00Z');
    newerPostPurchaseV4.progression.wallet.chronons = 600; // spent 400 CR
    newerPostPurchaseV4.progression.ownedCosmeticIds = ['ship-paper-plane', 'theme-cyberpunk'];
    newerPostPurchaseV4.progression.economy.processedTxIds = ['purchase-theme-cyberpunk'];

    storage.setItem(UNIFIED_SAVE_KEY, JSON.stringify(newerPostPurchaseV4));
    storage.setItem(V3_SAVE_KEY, JSON.stringify({ ...stalePrePurchaseV3, schemaVersion: 3 }));

    const loaded = loadUnifiedSave(storage);
    expect(loaded.progression.wallet.chronons).toBe(600);
    expect(loaded.progression.ownedCosmeticIds).toContain('theme-cyberpunk');
    expect(loaded.progression.economy.processedTxIds).toContain('purchase-theme-cyberpunk');

    // Also verify the reverse case: rollback mirror has a NEWER legitimate spend
    const newerPostSpendV3 = createDefaultSaveData('2026-12-28T13:00:00Z');
    newerPostSpendV3.progression.wallet.chronons = 450; // spent 150 more during rollback
    newerPostSpendV3.progression.ownedCosmeticIds = ['ship-paper-plane', 'theme-cyberpunk', 'trail-ember'];
    storage.setItem(V3_SAVE_KEY, JSON.stringify({ ...newerPostSpendV3, schemaVersion: 3 }));

    const reUpgraded = loadUnifiedSave(storage);
    expect(reUpgraded.progression.wallet.chronons).toBe(450);
    expect(reUpgraded.progression.ownedCosmeticIds).toContain('trail-ember');
  });

  it('Cursed lifecycle: Blood Surge costs HP only on cast, Glass Mirror restores maxHp on expiration', () => {
    const lvl: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'cursed-lifecycle',
      timeline: { ...BASELINE_LEVEL_CONFIG.timeline, totalTimelines: 4, durationSec: 8, shardsPerTimeline: 1 },
      fracture: {
        abilityExhaustion: { enabled: true, cycleLength: 6 },
        cursedPool: ['blood_surge', 'glass_mirror'],
      },
    };
    const sim = new ParadoxSimulation(undefined, { levelConfig: lvl });
    sim.startNewRun(123);
    sim.transitionTicksRemaining = 0;
    sim.countdownTicksRemaining = 0;

    // Equip Blood Surge -> NO HP deducted yet
    const startHp = sim.player.hp;
    expect(sim.equipCursedAbility('blood_surge')).toBe(true);
    expect(sim.player.hp).toBe(startHp);

    // Cast Blood Surge -> HP deducted NOW
    expect(sim.triggerCursedAbility()).toBe(true);
    expect(sim.player.hp).toBe(startHp - 14);

    // Equip Glass Mirror -> maxHp drops 15% (100 -> 85)
    expect(sim.equipCursedAbility('glass_mirror')).toBe(true);
    expect(sim.player.maxHp).toBe(85);
    expect(sim.player.hp).toBeLessThanOrEqual(85);

    // Exhaustion on timeline clear -> restores original maxHp (100) and clears equippedCursed
    sim.shardsCollectedInTimeline = 1;
    (sim as unknown as { completeTimeline: () => void }).completeTimeline();
    expect(sim.fracture.equippedCursed).toBeNull();
    expect(sim.player.maxHp).toBe(100);
  });

  it('Lethal damage activates Last Chance countdown and ends in defeat if timer expires', () => {
    const lvl: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'lc-lethal-test',
      fracture: {
        lastChance: { enabled: true, survivalSec: 2, restoreHp: 40 },
      },
    };
    const sim = new ParadoxSimulation(undefined, { levelConfig: lvl });
    sim.startNewRun(55);
    sim.transitionTicksRemaining = 0;
    sim.countdownTicksRemaining = 0;
    sim.player.spawnShieldTicks = 0;
    sim.player.invulnTicks = 0;
    sim.player.hp = 10;

    (sim as unknown as { handleIncomingHostileHit: (amt: number) => void }).handleIncomingHostileHit(50);
    expect(sim.screen).toBe('playing');
    expect(sim.player.hp).toBe(40);
    expect(sim.lastChanceTicksRemaining).toBe(120);

    // Tick down to 0 -> gameover
    const idle = { moveX: 0, moveY: 0, attackPressed: false, dashPressed: false };
    for (let i = 0; i < 125; i++) {
      if (sim.screen !== 'playing') break;
      sim.step(idle);
    }
    expect(sim.screen).toBe('gameover');
  });

  it('Seasonal progress record keys match across applyRunCompletionAtomic and getSeasonalEventProgress', () => {
    const storage = createMemoryStorage();
    const ev = SEASONAL_EVENTS[0];
    applyRunCompletionAtomic('ev-rc-1', ev.levelConfig, makeStats({ score: 2100 }), true, storage);
    recordSeasonalEventCompletion(ev.levelConfig.id, true, storage);

    const progress = getSeasonalEventProgress(ev.id, storage);
    expect(progress.runs).toBe(1);
    expect(progress.victories).toBe(1);
    expect(progress.claimedMilestones).toContain('ev-winter-m1');

    const save = loadUnifiedSave(storage);
    // Must NOT pollute campaign levelRecords
    expect(save.progression.levelRecords[ev.levelConfig.id]).toBeUndefined();
    expect(save.progression.eventRecords[ev.levelConfig.id]?.bestScore).toBe(2100);
  });
});
