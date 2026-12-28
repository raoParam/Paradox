import { describe, expect, it } from 'vitest';
import { ABILITY_REGISTRY, ALL_ABILITY_IDS } from '../src/game/abilities.ts';
import { ANOMALY_REGISTRY, ALL_ANOMALY_IDS } from '../src/game/anomalies.ts';
import { InputController } from '../src/game/input.ts';
import { ParadoxSimulation } from '../src/game/engine.ts';
import { renderGuideSection } from '../src/ui/guide.ts';

describe('registry-driven 4-section Guide & orientation input safety', () => {
  it('generates Basics, Controls, all 8 Abilities, and all 6 Anomalies directly from registries', () => {
    const basics = renderGuideSection('basics');
    expect(basics).toContain('VICTORY');
    expect(basics).toContain('DEFEAT');
    expect(basics).toContain('SCORING');
    expect(basics).toContain('SURVIVAL STRATEGY');

    const controls = renderGuideSection('controls');
    expect(controls).toContain('ACTIVE SLOT');
    expect(controls).toContain('PASSIVE SLOTS');
    expect(controls).toContain('Left-Handed');

    const abilities = renderGuideSection('abilities');
    for (const id of ALL_ABILITY_IDS) {
      expect(abilities).toContain(ABILITY_REGISTRY[id].name);
      expect(abilities).toContain(ABILITY_REGISTRY[id].tradeoff);
      expect(abilities).toContain('demo-svg');
    }
    expect(abilities).toContain('REPLAYED BY ECHOES');

    const anomalies = renderGuideSection('anomalies');
    for (const id of ALL_ANOMALY_IDS) {
      expect(anomalies).toContain(ANOMALY_REGISTRY[id].name);
      expect(anomalies).toContain('demo-svg');
    }
  });

  it('clearing stale pointers on orientation change never resets HP, timer, or replay data', () => {
    const sim = new ParadoxSimulation();
    sim.startNewRun(77);
    // Advance past intro and play 120 ticks with damage & recording
    for (let i = 0; i < 200; i++) {
      sim.step({ moveX: 1, moveY: 0, attackPressed: i === 180, dashPressed: false });
    }
    sim.player.hp = 63;
    const hpBefore = sim.player.hp;
    const tickBefore = sim.tickInTimeline;
    const recordedBefore = sim.replay.getActiveFrameCount();

    const input = new InputController();
    input.setJoystickPointer(11, 1, 0);
    input.pressAttackPointer(12);
    input.pressDashPointer(13);
    input.pressAbilityPointer(14);

    // Simulate orientation change clearing stale pointers
    input.clearAll();
    const after = input.consumeInput();
    expect(after.moveX).toBe(0);
    expect(after.moveY).toBe(0);
    expect(after.attackPressed).toBe(false);
    expect(after.dashPressed).toBe(false);
    expect(after.abilityPressed).toBe(false);

    // Simulation state completely intact
    expect(sim.player.hp).toBe(hpBefore);
    expect(sim.tickInTimeline).toBe(tickBefore);
    expect(sim.replay.getActiveFrameCount()).toBe(recordedBefore);
  });

  it('disables web fullscreen inside native Capacitor APK and never advances simulation while paused', async () => {
    const { isFullscreenSupported } = await import('../src/ui/fullscreen.ts');
    expect(isFullscreenSupported(true)).toBe(false);

    const sim = new ParadoxSimulation();
    sim.startNewRun(99);
    // Advance past intro, collect 1 shard, damage HP, record frames
    for (let i = 0; i < 180; i++) {
      sim.step({ moveX: 0.5, moveY: 0.2, attackPressed: i === 150, dashPressed: false });
    }
    sim.player.hp = 74;
    sim.score = 150;
    sim.shardsCollectedInTimeline = 1;
    sim.screen = 'paused';

    const snap = {
      hp: sim.player.hp,
      score: sim.score,
      tick: sim.tickInTimeline,
      shards: sim.shardsCollectedInTimeline,
      frames: sim.replay.getActiveFrameCount(),
      anomaly: sim.activeAnomaly?.id ?? null,
    };

    // Calling step while paused (e.g. player adjusting in-game Settings or Custom HUD Editor) MUST be a no-op
    for (let i = 0; i < 120; i++) {
      sim.step({ moveX: 1, moveY: 1, attackPressed: true, dashPressed: true, abilityPressed: true });
    }

    expect(sim.player.hp).toBe(snap.hp);
    expect(sim.score).toBe(snap.score);
    expect(sim.tickInTimeline).toBe(snap.tick);
    expect(sim.shardsCollectedInTimeline).toBe(snap.shards);
    expect(sim.replay.getActiveFrameCount()).toBe(snap.frames);
    expect(sim.activeAnomaly?.id ?? null).toBe(snap.anomaly);
  });
});
