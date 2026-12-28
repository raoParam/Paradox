import { describe, expect, it, vi } from 'vitest';
import { pickRandomAbilityCards, ABILITY_REGISTRY, abilityRegistry } from '../src/game/abilities.ts';
import { ANOMALY_REGISTRY, anomalyRegistry, pickAnomalyForLevel } from '../src/game/anomalies.ts';
import {
  BASELINE_CHAPTER_ID,
  BASELINE_LEVEL_CONFIG,
  BASELINE_LEVEL_ID,
  chapterRegistry,
  levelRegistry,
  validateLevelConfig,
  type LevelConfig,
} from '../src/game/content/levels.ts';
import { createRegistry } from '../src/game/content/registry.ts';
import { ParadoxSimulation } from '../src/game/engine.ts';
import {
  buildDefaultLayouts,
  dismissRotationHint,
  isRotationHintDismissed,
  loadHudLayouts,
  saveHudLayouts,
} from '../src/game/hudLayout.ts';
import {
  LEGACY_KEYS,
  SAVE_SCHEMA_VERSION,
  UNIFIED_SAVE_KEY,
  loadUnifiedSave,
  migrateSaveData,
  writeUnifiedSave,
} from '../src/game/persistence/schema.ts';
import { CURRENCY_DEFINITIONS, type CurrencyId } from '../src/game/progression/contracts.ts';
import {
  DEFAULT_SETTINGS,
  clearHighScores,
  loadHighScores,
  loadSettings,
  recordHighScore,
  saveSettings,
} from '../src/game/state.ts';
import { GAME_CONFIG } from '../src/game/types.ts';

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

describe('generic typed content registries & baseline level config', () => {
  it('enforces unique IDs and safe lookup in createRegistry', () => {
    const reg = createRegistry('demo', [
      { id: 'alpha', val: 1 },
      { id: 'beta', val: 2 },
    ]);
    expect(reg.has('alpha')).toBe(true);
    expect(reg.has('gamma')).toBe(false);
    expect(reg.get('beta').val).toBe(2);
    expect(reg.tryGet('gamma')).toBeUndefined();
    expect(reg.filter((x) => x.val > 1)).toHaveLength(1);
    expect(() =>
      createRegistry('dup', [
        { id: 'x' },
        { id: 'x' },
      ])
    ).toThrow(/Duplicate id/);
  });

  it('keeps generalized abilityRegistry and anomalyRegistry in full parity', () => {
    expect(abilityRegistry.ids()).toEqual(Object.keys(ABILITY_REGISTRY));
    expect(anomalyRegistry.ids()).toEqual(Object.keys(ANOMALY_REGISTRY));
    expect(abilityRegistry.get('laser_beam').offensive).toBe(true);
    expect(anomalyRegistry.get('black_hole').id).toBe('black_hole');
  });

  it('standardizes future currency naming as Chronons (CR)', () => {
    const id: CurrencyId = 'chronons';
    expect(CURRENCY_DEFINITIONS[id]).toEqual({
      id: 'chronons',
      name: 'Chronons',
      symbol: 'CR',
    });
  });

  it('registers baseline level core-loop-v1 matching GAME_CONFIG identically', () => {
    expect(levelRegistry.has(BASELINE_LEVEL_ID)).toBe(true);
    expect(chapterRegistry.has(BASELINE_CHAPTER_ID)).toBe(true);
    const cfg = levelRegistry.get(BASELINE_LEVEL_ID);
    expect(validateLevelConfig(cfg).ok).toBe(true);
    expect(cfg.player.maxHp).toBe(GAME_CONFIG.playerMaxHp);
    expect(cfg.timeline.totalTimelines).toBe(GAME_CONFIG.totalTimelines);
    expect(cfg.timeline.durationSec).toBe(GAME_CONFIG.timelineDurationSec);
    expect(cfg.timeline.shardsPerTimeline).toBe(GAME_CONFIG.shardsPerTimeline);
    expect(cfg.arena.width).toBe(GAME_CONFIG.arenaWidth);
    expect(cfg.arena.height).toBe(GAME_CONFIG.arenaHeight);
    expect(cfg.scoring.perShard).toBe(GAME_CONFIG.scorePerShard);
  });

  it('rejects invalid level configurations explicitly (integers, duplicates, feasibility, kinematics)', () => {
    const bad: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'INVALID ID!',
      player: { ...BASELINE_LEVEL_CONFIG.player, maxHp: -10.5, speed: 300, dashSpeed: 100 },
      timeline: { ...BASELINE_LEVEL_CONFIG.timeline, totalTimelines: 2.5, shardsPerTimeline: 1.5, durationSec: 0.5 },
      arena: { ...BASELINE_LEVEL_CONFIG.arena, width: 80, height: 80 },
      pools: {
        abilities: ['nonexistent_ability' as 'rewind', 'rewind', 'rewind'],
        anomalies: ['nonexistent_anomaly' as 'black_hole', 'black_hole', 'black_hole'],
      },
    };
    const res = validateLevelConfig(bad);
    expect(res.ok).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(8);
    expect(res.errors.some((e) => /duplicate/i.test(e))).toBe(true);
    expect(res.errors.some((e) => /dashSpeed/.test(e))).toBe(true);
    expect(res.errors.some((e) => /integer/i.test(e))).toBe(true);
    expect(() => new ParadoxSimulation(undefined, { levelConfig: bad })).toThrow(/Invalid LevelConfig/);
  });

  it('handles empty and single-item ability/anomaly pools cleanly', () => {
    const cardsEmpty = pickRandomAbilityCards(3, Math.random, false, []);
    expect(cardsEmpty).toEqual([]);
    const noAnom = pickAnomalyForLevel(Math.random, null, []);
    expect(noAnom).toBeNull();
    const singleAnom = pickAnomalyForLevel(Math.random, 'black_hole', ['black_hole']);
    expect(singleAnom?.id).toBe('black_hole');
  });
});

describe('non-baseline LevelConfig single source of truth', () => {
  const customLevel: LevelConfig = {
    ...BASELINE_LEVEL_CONFIG,
    id: 'compact-blitz',
    name: 'Compact Blitz',
    arena: {
      ...BASELINE_LEVEL_CONFIG.arena,
      width: 640,
      height: 520,
      margin: 24,
      theme: {
        ...BASELINE_LEVEL_CONFIG.arena.theme,
        clonePalette: ['#ff3b6b', '#ffa41b'],
      },
    },
    player: {
      ...BASELINE_LEVEL_CONFIG.player,
      maxHp: 60,
    },
    timeline: {
      ...BASELINE_LEVEL_CONFIG.timeline,
      ticksPerSecond: 60,
      totalTimelines: 3,
      durationSec: 8,
      shardsPerTimeline: 2,
    },
    scoring: {
      ...BASELINE_LEVEL_CONFIG.scoring,
      perShard: 250,
      perTimelineClear: 500,
      perVictoryHpBonus: 15,
    },
    pools: {
      abilities: [],
      anomalies: [],
    },
  };

  it('drives simulation bounds, shards, timers, HUD snapshots, and victory from custom LevelConfig', () => {
    expect(validateLevelConfig(customLevel).ok).toBe(true);
    const hooks = {
      onRunStarted: vi.fn(),
      onShardCollected: vi.fn(),
      onTimelineCleared: vi.fn(),
      onRunEnded: vi.fn(),
    };
    const sim = new ParadoxSimulation(undefined, { levelConfig: customLevel, progressionHooks: hooks });
    sim.startNewRun(4242);

    expect(hooks.onRunStarted).toHaveBeenCalledWith({ levelId: 'compact-blitz', seed: 4242 });
    const snap0 = sim.getHudSnapshot();
    expect(snap0.maxHp).toBe(60);
    expect(snap0.hp).toBe(60);
    expect(snap0.totalTimelines).toBe(3);
    expect(snap0.shardsRequired).toBe(2);
    expect(snap0.timelineDurationSec).toBe(8);
    expect(sim.shards).toHaveLength(2);
    for (const s of sim.shards) {
      expect(s.x).toBeGreaterThanOrEqual(24);
      expect(s.x).toBeLessThanOrEqual(640 - 24);
      expect(s.y).toBeGreaterThanOrEqual(24);
      expect(s.y).toBeLessThanOrEqual(520 - 24);
    }

    // Walk into far corner to verify clamping uses custom 640x520 bounds
    for (let t = 0; t < 180; t++) {
      sim.step({ moveX: 1, moveY: 1, attackPressed: false, dashPressed: false });
    }
    expect(sim.player.x).toBeLessThanOrEqual(640 - 24 - customLevel.player.radius + 0.01);
    expect(sim.player.y).toBeLessThanOrEqual(520 - 24 - customLevel.player.radius + 0.01);

    // Clear all 3 timelines with empty ability & anomaly pools without blocking on ability_choice
    let guard = 0;
    while (sim.screen === 'playing' && guard < 3500) {
      guard++;
      const target = sim.shards.find((s) => !s.collected);
      if (target) {
        const dx = target.x - sim.player.x;
        const dy = target.y - sim.player.y;
        const d = Math.hypot(dx, dy) || 1;
        sim.step({ moveX: dx / d, moveY: dy / d, attackPressed: false, dashPressed: false });
      } else {
        // Dodge past clones by sweeping gently along the arena edge while waiting out the timeline clock
        const angle = guard * 0.04;
        sim.step({ moveX: Math.cos(angle), moveY: Math.sin(angle), attackPressed: guard % 45 === 0, dashPressed: false });
      }
      expect(sim.screen).not.toBe('ability_choice');
    }

    expect(sim.screen).toBe('victory');
    expect(hooks.onShardCollected).toHaveBeenCalledTimes(6);
    expect(hooks.onTimelineCleared).toHaveBeenCalledTimes(3);
    expect(hooks.onRunEnded).toHaveBeenCalledTimes(1);
    expect(hooks.onRunEnded.mock.calls[0][0].victory).toBe(true);
    expect(hooks.onRunEnded.mock.calls[0][0].levelId).toBe('compact-blitz');
    expect(sim.score).toBeGreaterThanOrEqual(6 * 250 + 3 * 500 + 1200);
  });
});

describe('versioned SaveDataV2 schema & backward-compatible migrations', () => {
  it('migrates legacy v1 localStorage keys without deleting or losing data', () => {
    const storage = memStorage({
      [LEGACY_KEYS.settings]: JSON.stringify({ soundEnabled: false, volume: 0.4, leftHandedControls: true }),
      [LEGACY_KEYS.highScores]: JSON.stringify([{ id: '1', score: 1200, timelinesSurvived: 4, totalTimeSec: 55.2, shardsCollected: 12, clonesDisabled: 3, victory: false, dateIso: '2026-12-27T00:00:00Z' }]),
      [LEGACY_KEYS.hints]: JSON.stringify({ rotationDismissed: true }),
    });

    const migrated = loadUnifiedSave(storage);
    expect(migrated.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.settings.soundEnabled).toBe(false);
    expect(migrated.settings.volume).toBe(0.4);
    expect(migrated.settings.leftHandedControls).toBe(true);
    expect(migrated.highScores).toHaveLength(1);
    expect(migrated.highScores[0].score).toBe(1200);
    expect(migrated.hints.rotationDismissed).toBe(true);
    expect(migrated.progression.selectedLevelId).toBe(BASELINE_LEVEL_ID);

    // Legacy keys untouched for rollback safety
    expect(storage.getItem(LEGACY_KEYS.settings)).not.toBeNull();
    expect(storage.getItem(LEGACY_KEYS.highScores)).not.toBeNull();

    // Roundtrip unified v2 save
    migrated.progression.unlockedAchievementIds.push('first_clear');
    writeUnifiedSave(migrated, storage);
    expect(storage.getItem(UNIFIED_SAVE_KEY)).not.toBeNull();
    const reloaded = loadUnifiedSave(storage);
    expect(reloaded.progression.unlockedAchievementIds).toEqual(['first_clear']);
  });

  it('dual-writes state.ts and hudLayout.ts into SaveDataV2 and legacy v1 keys', () => {
    const storage = memStorage();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { localStorage: storage };
    try {
      saveSettings({ ...DEFAULT_SETTINGS, volume: 0.3, lowEffects: true });
      expect(loadSettings().volume).toBe(0.3);
      expect(loadSettings().lowEffects).toBe(true);
      expect(storage.getItem(LEGACY_KEYS.settings)).not.toBeNull();
      expect(JSON.parse(storage.getItem(UNIFIED_SAVE_KEY)!).settings.volume).toBe(0.3);

      const rec = recordHighScore(
        {
          score: 950,
          timelinesSurvived: 3,
          currentTimeline: 4,
          totalTimeSec: 40,
          shardsCollectedTotal: 9,
          shardsCollectedInTimeline: 0,
          clonesDisabled: 2,
          nearMisses: 1,
          maxCombo: 2,
          abilitiesUsed: 1,
          damageTaken: 30,
          dashesUsed: 4,
          attacksUsed: 6,
          hpRemaining: 70,
          endReason: 'missed_shards',
          newHighScore: false,
        },
        false
      );
      expect(rec.isNewBest).toBe(true);
      expect(loadHighScores()).toHaveLength(1);
      expect(storage.getItem(LEGACY_KEYS.highScores)).not.toBeNull();
      expect(JSON.parse(storage.getItem(UNIFIED_SAVE_KEY)!).highScores[0].score).toBe(950);

      const layouts = buildDefaultLayouts(false);
      layouts.portrait.joystick.x = 0.25;
      saveHudLayouts(layouts, storage);
      expect(loadHudLayouts(false, storage).portrait.joystick.x).toBe(0.25);
      expect(storage.getItem(LEGACY_KEYS.hudLayouts)).not.toBeNull();

      expect(isRotationHintDismissed(storage)).toBe(false);
      dismissRotationHint(storage);
      expect(isRotationHintDismissed(storage)).toBe(true);
      expect(storage.getItem(LEGACY_KEYS.hints)).not.toBeNull();

      clearHighScores();
      expect(loadHighScores()).toEqual([]);
      expect(JSON.parse(storage.getItem(UNIFIED_SAVE_KEY)!).highScores).toEqual([]);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  it('recovers safely from corrupted or unknown-version payloads', () => {
    const recovered = migrateSaveData({ schemaVersion: 99, garbage: true });
    expect(recovered.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(recovered.settings.volume).toBe(0.7);
    expect(recovered.highScores).toEqual([]);
  });
});

describe('replay determinism & passive progression hooks', () => {
  it('produces identical trajectories across runs with the same seed and emits lifecycle hooks', () => {
    const onRunStarted = vi.fn();
    const simA = new ParadoxSimulation(undefined, { progressionHooks: { onRunStarted } });
    const simB = new ParadoxSimulation(undefined, { levelConfig: BASELINE_LEVEL_CONFIG });

    simA.startNewRun(202601);
    simB.startNewRun(202601);
    expect(onRunStarted).toHaveBeenCalledWith({ levelId: BASELINE_LEVEL_ID, seed: 202601 });

    for (let t = 0; t < 240; t++) {
      const inp = {
        moveX: Math.cos(t * 0.05),
        moveY: Math.sin(t * 0.07),
        attackPressed: t === 140,
        dashPressed: t === 170,
      };
      simA.step(inp);
      simB.step(inp);
    }

    expect(simA.player.x).toBe(simB.player.x);
    expect(simA.player.y).toBe(simB.player.y);
    expect(simA.player.hp).toBe(simB.player.hp);
    expect(simA.score).toBe(simB.score);
    expect(simA.replay.getActiveFrameCount()).toBe(simB.replay.getActiveFrameCount());
  });
});
