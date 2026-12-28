import { describe, expect, it } from 'vitest';
import { CHAPTER_2_LEVELS } from '../src/game/content/fractureCampaign.ts';
import {
  claimDailyChallengeReward,
  generateDailyChallenge,
  isDailyChallengeClaimed,
} from '../src/game/content/dailyChallenge.ts';
import {
  SEASONAL_EVENTS,
  getActiveSeasonalEvents,
  seasonalEventRegistry,
} from '../src/game/content/events.ts';
import { BASELINE_LEVEL_CONFIG, validateLevelConfig, type LevelConfig } from '../src/game/content/levels.ts';
import { ParadoxSimulation } from '../src/game/engine.ts';
import { formatDownloadSize, isVerifiedReleasesUrl } from '../src/game/ota.ts';
import { getChrononBalance } from '../src/game/progression/economy.ts';
import { loadPlayerProfile } from '../src/game/progression/profile.ts';

function memStorage() {
  const map: Record<string, string> = {};
  return {
    getItem: (k: string) => (k in map ? map[k] : null),
    setItem: (k: string, v: string) => {
      map[k] = v;
    },
  };
}

function skipIntro(sim: ParadoxSimulation): void {
  let guard = 0;
  while ((sim.transitionTicksRemaining > 0 || sim.getCountdownValue() > 0) && guard < 300) {
    sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
    guard++;
  }
}

describe('Phase 5 simulation-level gameplay integration', () => {
  it('enforces obstacle collision for player and keeps shards clear of obstacles', () => {
    const lvl = CHAPTER_2_LEVELS[2]; // Monolith Court with 2 pillars
    const obs = lvl.fracture!.obstacles!;
    const sim = new ParadoxSimulation(undefined, { levelConfig: lvl });
    sim.startNewRun(12345);

    for (const s of sim.shards) {
      for (const o of obs) {
        expect(Math.hypot(s.x - o.x, s.y - o.y)).toBeGreaterThanOrEqual(o.radius + 10);
      }
    }

    skipIntro(sim);
    sim.player.x = obs[0].x + 5;
    sim.player.y = obs[0].y;
    sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
    expect(Math.hypot(sim.player.x - obs[0].x, sim.player.y - obs[0].y)).toBeGreaterThanOrEqual(
      obs[0].radius + sim.player.radius - 0.1
    );
  });

  it('wires Time Debt directly into live HP and timeline clock', () => {
    const lvl = CHAPTER_2_LEVELS[5]; // Chrono Debt
    const sim = new ParadoxSimulation(undefined, { levelConfig: lvl });
    sim.startNewRun(777);
    skipIntro(sim);
    const startHp = sim.player.hp;
    const startTicks = sim.ticksPerTimeline;

    expect(sim.triggerTimeDebt()).toBe(true);
    expect(sim.player.hp).toBe(startHp - lvl.fracture!.timeDebt!.hpCostPerBorrow);
    expect(sim.ticksPerTimeline).toBe(
      startTicks + Math.round(lvl.fracture!.timeDebt!.bonusSec * lvl.timeline.ticksPerSecond)
    );
    expect(sim.triggerTimeDebt()).toBe(true);
    expect(sim.triggerTimeDebt()).toBe(false); // maxUses = 2
  });

  it('wires Cursed Abilities (drawbacks, waves, freeze, and 1.5x incoming damage)', () => {
    const lvl = CHAPTER_2_LEVELS[6]; // Cursed Bargain
    const sim = new ParadoxSimulation(undefined, { levelConfig: lvl });
    sim.startNewRun(888);
    skipIntro(sim);

    expect(sim.equipCursedAbility('glass_mirror')).toBe(true);
    expect(sim.player.maxHp).toBe(Math.round(lvl.player.maxHp * 0.85));

    expect(sim.equipCursedAbility('blood_surge')).toBe(true);
    const hpBeforeCast = sim.player.hp;
    expect(sim.triggerCursedAbility()).toBe(true);
    expect(sim.player.hp).toBe(hpBeforeCast - 14);
    expect(sim.waves.some((w) => w.owner === 'player' && w.maxRadius >= 250)).toBe(true);

    expect(sim.equipCursedAbility('fragile_chronos')).toBe(true);
    expect(sim.triggerCursedAbility()).toBe(true);
    expect(sim.timeFreezeTicks).toBeGreaterThan(0);
    expect(sim.fracture.cursedVulnerabilityTicks).toBeGreaterThan(0);
  });

  it('intercepts lethal failure once via Last Chance, then ends run on second failure', () => {
    const lvl: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'lc-sim-test',
      timeline: { ...BASELINE_LEVEL_CONFIG.timeline, durationSec: 2, totalTimelines: 2 },
      fracture: { lastChance: { enabled: true, survivalSec: 2, restoreHp: 40 } },
    };
    const sim = new ParadoxSimulation(undefined, { levelConfig: lvl });
    sim.startNewRun(42);
    skipIntro(sim);

    // Expire clock with 0 shards collected -> activates Last Chance instead of gameover
    for (let i = 0; i < lvl.timeline.durationSec * lvl.timeline.ticksPerSecond + 5; i++) {
      sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
    }
    expect(sim.fracture.lastChanceUsed).toBe(true);
    expect(sim.screen).toBe('playing');

    // Expire again -> now ends as gameover (missed_shards)
    for (let i = 0; i < 200; i++) {
      if (sim.screen !== 'playing') break;
      sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
    }
    expect(sim.screen).toBe('gameover');
    expect(sim.endReason).toBe('missed_shards');
  });

  it('spawns Paradox Boss on final timeline, damages via waves, transitions phases, and grants victory on defeat', () => {
    const lvl: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'boss-sim-test',
      timeline: { ...BASELINE_LEVEL_CONFIG.timeline, totalTimelines: 1, durationSec: 5, shardsPerTimeline: 1 },
      fracture: { paradoxBoss: { enabled: true, baseHp: 90, phases: 3 } },
    };
    const sim = new ParadoxSimulation(undefined, { levelConfig: lvl });
    sim.startNewRun(901);
    expect(sim.fracture.boss).not.toBeNull();
    expect(sim.fracture.boss!.active).toBe(true);
    skipIntro(sim);

    // Collect shard and let clock expire while boss is alive -> blocks victory!
    sim.shards[0].collected = true;
    sim.shardsCollectedInTimeline = 1;
    for (let i = 0; i < 320; i++) {
      sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
    }
    expect(sim.screen).toBe('playing'); // cannot win until boss defeated!

    sim.applyBossDamage(40); // 50/90 = 0.55 -> phase 2
    expect(sim.fracture.boss!.phase).toBe(2);
    sim.applyBossDamage(50); // 0 -> defeated -> victory!
    expect(sim.screen).toBe('victory');
  });

  it('applies compatible dual anomalies simultaneously via hasAnomaly', () => {
    const lvl = CHAPTER_2_LEVELS[4]; // Dual Rift
    const sim = new ParadoxSimulation(undefined, { levelConfig: lvl });
    sim.startNewRun(555);
    sim.setForcedAnomaly('black_hole');
    const sec = sim.fracture.pickSecondaryAnomaly('black_hole', lvl.pools.anomalies, lvl.fracture, () => 0);
    sim.secondaryAnomaly = sec ? { id: sec, name: sec, description: '', accent: '#fff', icon: '◆' } : null;
    expect(sim.activeAnomaly?.id).toBe('black_hole');
    expect(sim.hasAnomaly('black_hole')).toBe(true);
    expect(sim.secondaryAnomaly).not.toBeNull();
    expect(sim.hasAnomaly(sim.secondaryAnomaly!.id)).toBe(true);
    expect(sim.secondaryAnomaly!.id).not.toBe('black_hole');
  });
});

describe('Phase 6: Seasonal Events, Daily Challenges & OTA UX helpers', () => {
  it('registers Winter Festival (active Dec 28, 2026) and reusable holiday templates', () => {
    expect(SEASONAL_EVENTS).toHaveLength(4);
    expect(seasonalEventRegistry.has('event-winter-festival')).toBe(true);
    expect(seasonalEventRegistry.has('event-christmas-eve')).toBe(true);
    expect(seasonalEventRegistry.has('event-diwali-lights')).toBe(true);
    expect(seasonalEventRegistry.has('event-halloween-void')).toBe(true);

    for (const ev of SEASONAL_EVENTS) {
      expect(validateLevelConfig(ev.levelConfig).ok).toBe(true);
    }
    const active = getActiveSeasonalEvents(new Date('2026-12-28T12:00:00Z'));
    expect(active.some((e) => e.id === 'event-winter-festival')).toBe(true);
  });

  it('generates deterministic Daily Challenges and blocks duplicate claims', () => {
    const d = new Date(2026, 11, 28, 12, 0, 0);
    const c1 = generateDailyChallenge(d);
    const c2 = generateDailyChallenge(d);
    expect(c1.seed).toBe(c2.seed);
    expect(c1.levelConfig.id).toBe(c2.levelConfig.id);
    expect(validateLevelConfig(c1.levelConfig).ok).toBe(true);

    const storage = memStorage();
    expect(isDailyChallengeClaimed(c1.dateKey, storage)).toBe(false);
    const first = claimDailyChallengeReward(c1, storage, d);
    expect(first.claimed).toBe(true);
    expect(getChrononBalance(storage)).toBe(c1.rewardChronons);
    expect(loadPlayerProfile(storage).xp).toBe(c1.rewardXp);
    expect(isDailyChallengeClaimed(c1.dateKey, storage)).toBe(true);

    const dup = claimDailyChallengeReward(c1, storage, d);
    expect(dup.claimed).toBe(false);
    expect(dup.reason).toBe('already_claimed');
  });

  it('validates verified GitHub Releases URLs and formats download sizes', () => {
    expect(isVerifiedReleasesUrl('https://github.com/raoParam/Paradox/releases/latest')).toBe(true);
    expect(isVerifiedReleasesUrl('https://evil.example.com/Paradox.apk')).toBe(false);
    expect(isVerifiedReleasesUrl('http://github.com/raoParam/Paradox/releases')).toBe(false);
    expect(formatDownloadSize(512)).toBe('512 B');
    expect(formatDownloadSize(2048)).toBe('2.0 KB');
    expect(formatDownloadSize(2 * 1024 * 1024)).toBe('2.00 MB');
  });
});
