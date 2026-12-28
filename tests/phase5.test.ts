import { describe, expect, it } from 'vitest';
import {
  CHAPTER_1_LEVELS,
  allLevelsRegistry,
  campaignChapters,
  getAllCampaignLevelIds,
  getNextCampaignLevel,
} from '../src/game/content/campaign.ts';
import {
  CURSED_ABILITIES,
  FRACTURE_MECHANICS,
  areAnomaliesCompatible,
  cursedAbilityRegistry,
} from '../src/game/content/fracture.ts';
import { CHAPTER_2_CONFIG, CHAPTER_2_LEVELS } from '../src/game/content/fractureCampaign.ts';
import {
  BASELINE_LEVEL_CONFIG,
  validateLevelConfig,
  type LevelConfig,
} from '../src/game/content/levels.ts';
import { ParadoxSimulation } from '../src/game/engine.ts';
import { FractureRuntime } from '../src/game/fractureRuntime.ts';
import {
  CHAPTER_MILESTONES,
  REWARD_CONFIG,
} from '../src/game/progression/rewardsConfig.ts';

describe('Chapter 2: Reality Fracture campaign & cross-chapter unlock', () => {
  it('registers 10 valid levels (11–20), keeps Chapter 1 & Classic unchanged, and links ch1-10 -> ch2-01', () => {
    expect(CHAPTER_2_LEVELS).toHaveLength(10);
    expect(CHAPTER_2_CONFIG.levelIds).toHaveLength(10);
    expect(campaignChapters).toHaveLength(2);
    expect(getAllCampaignLevelIds()).toHaveLength(20);
    expect(CHAPTER_1_LEVELS[0].fracture).toBeUndefined();
    expect(BASELINE_LEVEL_CONFIG.fracture).toBeUndefined();

    // Cross-chapter sequential progression
    expect(getNextCampaignLevel('ch1-10')?.id).toBe('ch2-01');
    expect(getNextCampaignLevel('ch2-10')).toBeNull();

    for (let i = 0; i < CHAPTER_2_LEVELS.length; i++) {
      const lvl = CHAPTER_2_LEVELS[i];
      expect(lvl.order).toBe(11 + i);
      expect(allLevelsRegistry.has(lvl.id)).toBe(true);
      const res = validateLevelConfig(lvl);
      expect(res.ok, `${lvl.id}: ${res.errors.join('; ')}`).toBe(true);
    }

    // Chapter 2 milestones registered
    expect(CHAPTER_MILESTONES.some((m) => m.id === 'ms-ch2-half')).toBe(true);
    expect(CHAPTER_MILESTONES.some((m) => m.id === 'ms-ch2-clear')).toBe(true);
  });

  it('rejects invalid fracture obstacle bounds and unknown cursed abilities', () => {
    const bad: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'bad-fracture',
      fracture: {
        obstacles: [{ x: 10, y: 10, radius: 40 }],
        cursedPool: ['not_real' as 'blood_surge'],
      },
    };
    const res = validateLevelConfig(bad);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => /outside playable arena/.test(e))).toBe(true);
    expect(res.errors.some((e) => /unknown cursed ability/.test(e))).toBe(true);
  });
});

describe('Phase 5 Reality Fracture mechanics', () => {
  it('Ability Exhaustion prevents repeats in a 6-timeline cycle and resets safely when exhausted', () => {
    const rt = new FractureRuntime();
    const pool = ['rewind', 'time_freeze', 'ghost_mode'] as const;
    const cfg = { abilityExhaustion: { enabled: true, cycleLength: 6 } };

    rt.recordExhaustedAbility('rewind', cfg, pool);
    expect(rt.filterAvailableAbilities(pool, cfg)).toEqual(['time_freeze', 'ghost_mode']);
    rt.recordExhaustedAbility('time_freeze', cfg, pool);
    expect(rt.filterAvailableAbilities(pool, cfg)).toEqual(['ghost_mode']);
    // Exhausting the last item resets cleanly so progression never stalls
    rt.recordExhaustedAbility('ghost_mode', cfg, pool);
    expect(rt.filterAvailableAbilities(pool, cfg)).toEqual(pool);
  });

  it('Reverse Timeline plays recorded frames deterministically in reverse', () => {
    const rt = new FractureRuntime();
    const cfg = { reverseTimeline: { enabled: true, startAtTimeline: 2 } };
    expect(rt.resolvePlaybackTick(0, 100, 1, cfg)).toBe(0);
    expect(rt.resolvePlaybackTick(0, 100, 2, cfg)).toBe(99);
    expect(rt.resolvePlaybackTick(25, 100, 2, cfg)).toBe(74);
    expect(rt.resolvePlaybackTick(99, 100, 2, cfg)).toBe(0);
  });

  it('Echo Fusion telegraphs then fires at midpoint between active echoes', () => {
    const rt = new FractureRuntime();
    rt.fusionCooldownTicks = 2;
    const cfg = { echoFusion: { enabled: true, minClones: 2, intervalTicks: 2, telegraphTicks: 2 } };
    const clones = [
      { x: 100, y: 100, active: true },
      { x: 300, y: 200, active: true },
    ];
    expect(rt.stepEchoFusion(cfg, clones).firedAt).toBeNull();
    expect(rt.stepEchoFusion(cfg, clones).firedAt).toBeNull(); // starts telegraph
    expect(rt.fusionTelegraph).not.toBeNull();
    expect(rt.stepEchoFusion(cfg, clones).firedAt).toBeNull(); // ticking down
    const fired = rt.stepEchoFusion(cfg, clones).firedAt;
    expect(fired).toEqual({ x: 200, y: 150 });
  });

  it('Anomaly Collision respects compatibility matrix', () => {
    expect(areAnomaliesCompatible('black_hole', 'meteor_shower')).toBe(true);
    expect(areAnomaliesCompatible('frozen_ground', 'glitch_portals')).toBe(true);
    expect(areAnomaliesCompatible('darkness', 'meteor_shower')).toBe(false);
    expect(areAnomaliesCompatible('shrinking_arena', 'black_hole')).toBe(false);
    expect(areAnomaliesCompatible('black_hole', 'black_hole')).toBe(false);

    const rt = new FractureRuntime();
    const sec = rt.pickSecondaryAnomaly(
      'darkness',
      ['darkness', 'meteor_shower', 'glitch_portals'],
      { anomalyCollision: { enabled: true, maxSimultaneous: 2 } },
      () => 0
    );
    expect(sec).toBe('glitch_portals');
  });

  it('Time Debt exchanges HP for time with strict per-run limits and prevents self-KO', () => {
    const rt = new FractureRuntime();
    const cfg = { timeDebt: { enabled: true, hpCostPerBorrow: 15, bonusSec: 4, maxUses: 2 } };
    expect(rt.borrowTime(10, cfg).ok).toBe(false); // refuses self-KO
    expect(rt.borrowTime(50, cfg)).toEqual({ ok: true, hpCost: 15, bonusSec: 4 });
    expect(rt.borrowTime(35, cfg)).toEqual({ ok: true, hpCost: 15, bonusSec: 4 });
    expect(rt.borrowTime(20, cfg).ok).toBe(false); // maxUses reached
  });

  it('Cursed Abilities apply meaningful drawbacks and are registered for Guide', () => {
    expect(CURSED_ABILITIES).toHaveLength(3);
    expect(FRACTURE_MECHANICS.length).toBeGreaterThanOrEqual(8);
    expect(cursedAbilityRegistry.has('blood_surge')).toBe(true);
    expect(cursedAbilityRegistry.has('fragile_chronos')).toBe(true);
    expect(cursedAbilityRegistry.has('glass_mirror')).toBe(true);

    const rt = new FractureRuntime();
    const bs = rt.applyCursedAbility('blood_surge', 50, 100);
    expect(bs.hpAfter).toBe(36);
    const gm = rt.applyCursedAbility('glass_mirror', 100, 100);
    expect(gm.maxHpAfter).toBe(85);
    expect(gm.scoreMultBonus).toBe(0.25);
    const fc = rt.applyCursedAbility('fragile_chronos', 80, 100);
    expect(fc.incomingDamageMult).toBe(1.5);
  });

  it('Last Chance activates at most once per run', () => {
    const rt = new FractureRuntime();
    const cfg = { lastChance: { enabled: true, survivalSec: 5, restoreHp: 35 } };
    const first = rt.tryActivateLastChance(cfg, 60);
    expect(first.activated).toBe(true);
    expect(first.restoreHp).toBe(35);
    expect(first.durationTicks).toBe(300);
    expect(rt.tryActivateLastChance(cfg, 60).activated).toBe(false);
  });

  it('Paradox Boss transitions across 3 phases and reports defeat cleanly', () => {
    const rt = new FractureRuntime();
    const boss = rt.spawnBossIfNeeded({ paradoxBoss: { enabled: true, baseHp: 300, phases: 3 } }, 430, 430);
    expect(boss).not.toBeNull();
    expect(boss!.phase).toBe(1);

    const hit1 = rt.damageBoss(120); // 180/300 = 0.60 -> phase 2
    expect(hit1.phase).toBe(2);
    expect(hit1.phaseChanged).toBe(true);
    expect(hit1.defeated).toBe(false);

    const hit2 = rt.damageBoss(100); // 80/300 = 0.27 -> phase 3
    expect(hit2.phase).toBe(3);
    expect(hit2.phaseChanged).toBe(true);

    const hit3 = rt.damageBoss(80); // 0 -> defeated
    expect(hit3.defeated).toBe(true);
    expect(rt.boss!.active).toBe(false);
  });

  it('Environmental obstacles keep shard positions clear and push entities out', () => {
    const rt = new FractureRuntime();
    const obs = [{ x: 300, y: 300, radius: 40 }];
    expect(rt.isPointClearOfObstacles(300, 300, 12, obs)).toBe(false);
    expect(rt.isPointClearOfObstacles(400, 300, 12, obs)).toBe(true);
    const pushed = rt.resolveObstacles(310, 300, 16, obs);
    expect(Math.hypot(pushed.x - 300, pushed.y - 300)).toBeGreaterThanOrEqual(55.9);
  });

  it('Chapter 2 simulation stays deterministic with the same seed', () => {
    const lvl = CHAPTER_2_LEVELS[0];
    const a = new ParadoxSimulation(undefined, { levelConfig: lvl });
    const b = new ParadoxSimulation(undefined, { levelConfig: lvl });
    a.startNewRun(202655);
    b.startNewRun(202655);
    for (let t = 0; t < 200; t++) {
      const inp = { moveX: Math.sin(t * 0.08), moveY: Math.cos(t * 0.05), attackPressed: t === 150, dashPressed: false };
      a.step(inp);
      b.step(inp);
    }
    expect(a.player.x).toBe(b.player.x);
    expect(a.player.y).toBe(b.player.y);
    expect(a.score).toBe(b.score);
    expect(REWARD_CONFIG.firstClearByAttempt[1]).toBe(150);
  });
});
