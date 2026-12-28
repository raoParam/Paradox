import { describe, expect, it } from 'vitest';
import {
  COSMETIC_ITEMS,
  DEFAULT_EQUIPPED_COSMETICS,
  cosmeticRegistry,
  getCosmeticsBySlot,
} from '../src/game/content/cosmetics.ts';
import { CHAPTER_1_LEVELS } from '../src/game/content/campaign.ts';
import {
  SAVE_SCHEMA_VERSION,
  UNIFIED_SAVE_KEY,
  V3_SAVE_KEY,
  loadUnifiedSave,
  writeUnifiedSave,
} from '../src/game/persistence/schema.ts';
import {
  equipCosmetic,
  getEquippedCosmetics,
  isCosmeticOwned,
  purchaseCosmetic,
} from '../src/game/progression/cosmetics.ts';
import {
  applyRunCompletionAtomic,
  claimDailyLoginReward,
  creditChronons,
  getChrononBalance,
  spendChronons,
} from '../src/game/progression/economy.ts';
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

function failingStorage(initial: Record<string, string> = {}) {
  const map: Record<string, string> = { ...initial };
  return {
    getItem: (k: string) => (k in map ? map[k] : null),
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
}

function makeStats(): GameStats {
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
  };
}

describe('cosmetic catalog registry completeness', () => {
  it('registers required initial content counts with unique IDs and free defaults', () => {
    expect(getCosmeticsBySlot('ship')).toHaveLength(8);
    expect(cosmeticRegistry.get('ship-paper-plane').priceChronons).toBe(0);
    expect(getCosmeticsBySlot('arena_theme')).toHaveLength(6);
    expect(getCosmeticsBySlot('trail')).toHaveLength(5);
    expect(getCosmeticsBySlot('pulse')).toHaveLength(5);
    expect(getCosmeticsBySlot('dash')).toHaveLength(4);
    expect(getCosmeticsBySlot('banner')).toHaveLength(4);
    expect(COSMETIC_ITEMS).toHaveLength(32);

    const themeNames = getCosmeticsBySlot('arena_theme').map((t) => t.name.toLowerCase());
    expect(themeNames.some((n) => n.includes('winter'))).toBe(true);
    expect(themeNames.some((n) => n.includes('christmas'))).toBe(true);
    expect(themeNames.some((n) => n.includes('diwali'))).toBe(true);
    expect(themeNames.some((n) => n.includes('cyberpunk'))).toBe(true);
    expect(themeNames.some((n) => n.includes('cosmic void'))).toBe(true);
  });
});

describe('Store, Inventory & atomic purchase/equip validation', () => {
  it('handles atomic purchase, duplicate rejection, insufficient funds, and independent slot equipping', () => {
    const storage = memStorage();
    expect(isCosmeticOwned('ship-paper-plane', storage)).toBe(true);
    expect(isCosmeticOwned('ship-delta-wing', storage)).toBe(false);
    expect(equipCosmetic('ship-delta-wing', storage).ok).toBe(false);

    // Insufficient funds
    const shortRes = purchaseCosmetic('ship-delta-wing', storage);
    expect(shortRes.ok).toBe(false);
    if (!shortRes.ok) expect(shortRes.reason).toBe('insufficient_funds');
    expect(isCosmeticOwned('ship-delta-wing', storage)).toBe(false);

    // Fund and purchase atomically
    creditChronons(500, 'Test grant', 'system', 'grant-1', storage);
    const buyShip = purchaseCosmetic('ship-delta-wing', storage);
    expect(buyShip.ok).toBe(true);
    expect(getChrononBalance(storage)).toBe(500 - 120);
    expect(isCosmeticOwned('ship-delta-wing', storage)).toBe(true);

    // Duplicate purchase rejected without extra charge
    const dup = purchaseCosmetic('ship-delta-wing', storage);
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.reason).toBe('already_owned');
    expect(getChrononBalance(storage)).toBe(380);

    // Purchase theme & equip independently without disturbing ship slot
    const buyTheme = purchaseCosmetic('theme-winter', storage);
    expect(buyTheme.ok).toBe(true);
    expect(equipCosmetic('ship-delta-wing', storage).ok).toBe(true);
    expect(equipCosmetic('theme-winter', storage).ok).toBe(true);
    const equipped = getEquippedCosmetics(storage);
    expect(equipped.ship).toBe('ship-delta-wing');
    expect(equipped.arena_theme).toBe('theme-winter');
    expect(equipped.trail).toBe(DEFAULT_EQUIPPED_COSMETICS.trail);
  });

  it('never reports success when storage persistence fails', () => {
    const seeded = memStorage();
    creditChronons(500, 'Seed', 'system', 'seed-1', seeded);
    const badStorage = failingStorage(seeded.map);

    const buy = purchaseCosmetic('ship-delta-wing', badStorage);
    expect(buy.ok).toBe(false);
    if (!buy.ok) expect(buy.reason).toBe('persistence_failed');

    const eq = equipCosmetic('ship-paper-plane', badStorage);
    expect(eq.ok).toBe(false);
    if (!eq.ok) expect(eq.reason).toBe('persistence_failed');

    const sp = spendChronons(10, 'Test', 'sp-fail-persist', badStorage);
    expect(sp.ok).toBe(false);
    expect(sp.reason).toBe('persistence_failed');

    const dl = claimDailyLoginReward(new Date(2026, 11, 20, 12, 0, 0), badStorage);
    expect(dl.claimed).toBe(false);
    expect(dl.reason).toBe('persistence_failed');

    const run = applyRunCompletionAtomic('run-fail', CHAPTER_1_LEVELS[0], makeStats(), true, badStorage);
    expect(run.persisted).toBe(false);
    expect(run.totalChrononsAwarded).toBe(0);
  });
});

describe('durable processedTxIds, daily achievement summary & v3→v4 migration', () => {
  it('prevents duplicate txId even after display ledger exceeds 60 entries', () => {
    const storage = memStorage();
    creditChronons(100, 'Original', 'system', 'tx-ancient', storage);
    for (let i = 0; i < 70; i++) {
      creditChronons(1, `Spam ${i}`, 'system', `tx-spam-${i}`, storage);
    }
    const save = loadUnifiedSave(storage);
    expect(save.progression.economy.transactions).toHaveLength(60);
    // Display ledger no longer contains tx-ancient, yet durable processedTxIds blocks replay!
    expect(save.progression.economy.transactions.some((t) => t.id === 'tx-ancient')).toBe(false);
    expect(creditChronons(100, 'Replay attempt', 'system', 'tx-ancient', storage)).toBe(170);
  });

  it('includes achievement rewards in daily login summary totals on day 7', () => {
    const storage = memStorage();
    for (let day = 1; day <= 6; day++) {
      claimDailyLoginReward(new Date(2026, 11, day, 12, 0, 0), storage);
    }
    const day7 = claimDailyLoginReward(new Date(2026, 11, 7, 12, 0, 0), storage);
    expect(day7.claimed).toBe(true);
    expect(day7.baseChronons).toBe(25);
    expect(day7.streakBonusChronons).toBe(200);
    expect(day7.achievementChronons).toBe(100);
    expect(day7.unlockedAchievementIds).toContain('ach-streak-7');
    expect(day7.totalChronons).toBe(325);
  });

  it('migrates v3 saves cleanly to v4 with default cosmetics owned and mirrors v3/v2', () => {
    const storage = memStorage({
      [V3_SAVE_KEY]: JSON.stringify({
        schemaVersion: 3,
        updatedAtIso: '2026-12-27T00:00:00Z',
        progression: {
          wallet: { chronons: 275 },
          unlockedLevelIds: ['ch1-01'],
        },
      }),
    });
    const migrated = loadUnifiedSave(storage);
    expect(migrated.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.progression.wallet.chronons).toBe(275);
    expect(migrated.progression.ownedCosmeticIds).toContain('ship-paper-plane');
    expect(migrated.progression.ownedCosmeticIds).toContain('theme-neon-core');
    expect(writeUnifiedSave(migrated, storage)).toBe(true);
    expect(storage.getItem(UNIFIED_SAVE_KEY)).not.toBeNull();
    expect(storage.getItem(V3_SAVE_KEY)).not.toBeNull();
  });
});
