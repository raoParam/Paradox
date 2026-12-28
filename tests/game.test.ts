import { describe, expect, it } from 'vitest';
import { getAbilityDefinition, pickRandomAbilityCards } from '../src/game/abilities.ts';
import { ALL_ANOMALY_IDS, getAnomalyDefinition } from '../src/game/anomalies.ts';
import {
  beamHitsCircle,
  circlesOverlap,
  clampToArena,
  createSeededRng,
  distance,
  generateReachableShardPositions,
} from '../src/game/collision.ts';
import { ParadoxSimulation } from '../src/game/engine.ts';
import { InputController } from '../src/game/input.ts';
import { LobbyDemoSimulation } from '../src/game/lobbyDemo.ts';
import { loadSettings } from '../src/game/state.ts';
import { GAME_CONFIG, type AbilityId, type PlayerInput } from '../src/game/types.ts';

const IDLE: PlayerInput = {
  moveX: 0,
  moveY: 0,
  attackPressed: false,
  dashPressed: false,
  abilityPressed: false,
};

function skipIntro(sim: ParadoxSimulation): void {
  while (
    sim.screen === 'playing' &&
    (sim.transitionTicksRemaining > 0 || sim.countdownTicksRemaining > 0)
  ) {
    sim.step(IDLE);
  }
}

function collectAllShards(sim: ParadoxSimulation): void {
  for (const shard of sim.shards) {
    shard.collected = true;
    sim.shardsCollectedInTimeline++;
    sim.shardsCollectedTotal++;
  }
}

function advanceTimeline(sim: ParadoxSimulation, forceAbility?: AbilityId): void {
  if (sim.screen === 'ability_choice') {
    const target = forceAbility ?? sim.abilityChoices[0].id;
    if (!sim.abilityChoices.some((c) => c.id === target)) {
      sim.abilityChoices[0] = {
        ...getAbilityDefinition(target),
      };
    }
    sim.selectAbility(target);
  }
}

function finishCurrentTimeline(sim: ParadoxSimulation, inputFn?: (tick: number) => PlayerInput): void {
  skipIntro(sim);
  for (let tick = 0; tick < GAME_CONFIG.ticksPerTimeline; tick++) {
    if (tick === 20) collectAllShards(sim);
    sim.player.invulnTicks = 10;
    sim.step(inputFn ? inputFn(tick) : IDLE);
  }
}

describe('collision, beam math, and fair anomaly shard placement', () => {
  it('clamps entities inside normal and shrinking arena bounds', () => {
    const out = clampToArena(-100, 2000, GAME_CONFIG.playerRadius, 108);
    expect(out.x).toBe(GAME_CONFIG.arenaMargin + 108 + GAME_CONFIG.playerRadius);
    expect(out.y).toBe(
      GAME_CONFIG.arenaHeight - GAME_CONFIG.arenaMargin - 108 - GAME_CONFIG.playerRadius
    );
  });

  it('detects piercing laser beam hits along segment', () => {
    expect(beamHitsCircle(100, 100, 0, 300, 24, 250, 108, 18)).toBe(true);
    expect(beamHitsCircle(100, 100, 0, 300, 24, 250, 200, 18)).toBe(false);
    expect(beamHitsCircle(100, 100, 0, 100, 24, 300, 100, 18)).toBe(false);
  });

  it('generates reachable shards strictly inside Shrinking Arena final safe zone & outside Black Hole core', () => {
    const spawn = { x: GAME_CONFIG.arenaWidth / 2, y: GAME_CONFIG.arenaHeight / 2 };
    const shrinkInset = getAnomalyDefinition('shrinking_arena').shrinkMaxInset ?? 108;
    const bhAvoid = getAnomalyDefinition('black_hole').blackHoleAvoidCenterRadius ?? 145;

    for (let t = 1; t <= GAME_CONFIG.totalTimelines; t++) {
      const shrinkPts = generateReachableShardPositions(3, t, spawn, 99, { extraInset: shrinkInset });
      for (const p of shrinkPts) {
        expect(p.x).toBeGreaterThanOrEqual(GAME_CONFIG.arenaMargin + shrinkInset + 64);
        expect(p.x).toBeLessThanOrEqual(GAME_CONFIG.arenaWidth - GAME_CONFIG.arenaMargin - shrinkInset - 64);
      }

      const bhPts = generateReachableShardPositions(3, t, spawn, 99, { avoidCenterRadius: bhAvoid });
      for (const p of bhPts) {
        expect(distance(p.x, p.y, spawn.x, spawn.y)).toBeGreaterThanOrEqual(bhAvoid);
      }
      expect(circlesOverlap(bhPts[0].x, bhPts[0].y, 15, bhPts[1].x, bhPts[1].y, 15)).toBe(false);
    }
  });
});

describe('roguelike ability cards, anomalies, and timer pause integrity', () => {
  it('pauses timeline clock during transition, ready countdown, pause, and ability_choice', () => {
    const sim = new ParadoxSimulation();
    sim.startNewRun(42);
    expect(sim.transitionTicksRemaining).toBeGreaterThan(0);
    expect(sim.tickInTimeline).toBe(0);

    // Step through transition and countdown
    while (sim.transitionTicksRemaining > 0) sim.step(IDLE);
    expect(sim.getCountdownValue()).toBe(3);
    expect(sim.tickInTimeline).toBe(0);

    while (sim.countdownTicksRemaining > 0) sim.step(IDLE);
    expect(sim.getCountdownValue()).toBe(0);
    sim.step(IDLE);
    expect(sim.tickInTimeline).toBe(1);

    // Pause freezes timer completely
    sim.screen = 'paused';
    for (let i = 0; i < 60; i++) sim.step(IDLE);
    expect(sim.tickInTimeline).toBe(1);

    // Resume and complete T1 -> ability_choice freezes timer completely
    sim.screen = 'playing';
    for (let i = 1; i < GAME_CONFIG.ticksPerTimeline; i++) {
      if (i === 50) collectAllShards(sim);
      sim.step(IDLE);
    }
    expect(sim.screen).toBe('ability_choice');
    expect(sim.abilityChoices).toHaveLength(3);
    const ids = new Set(sim.abilityChoices.map((c) => c.id));
    expect(ids.size).toBe(3);

    const savedTicks = sim.totalTicksElapsed;
    for (let i = 0; i < 60; i++) sim.step(IDLE);
    expect(sim.totalTicksElapsed).toBe(savedTicks);

    // Selecting a card starts T2 with a valid random anomaly
    advanceTimeline(sim);
    expect(sim.screen).toBe('playing');
    expect(sim.timeline).toBe(2);
    expect(sim.activeAnomaly).not.toBeNull();
    expect(ALL_ANOMALY_IDS).toContain(sim.activeAnomaly!.id);
  });

  it('produces 3 unique ability cards every draw', () => {
    const rng = createSeededRng(777);
    for (let i = 0; i < 20; i++) {
      const cards = pickRandomAbilityCards(3, rng, i % 2 === 0);
      expect(cards).toHaveLength(3);
      expect(new Set(cards.map((c) => c.id)).size).toBe(3);
    }
  });
});

describe('historical offensive ability replay accuracy', () => {
  it('replays recorded laser beam and time bomb with original historical parameters', () => {
    const sim = new ParadoxSimulation();
    sim.startNewRun(101);
    finishCurrentTimeline(sim); // T1 complete -> ability choice

    // Equip Laser Beam in T2 and fire it at tick 40
    advanceTimeline(sim, 'laser_beam');
    skipIntro(sim);
    sim.setForcedAnomaly(null);
    for (let tick = 0; tick < GAME_CONFIG.ticksPerTimeline; tick++) {
      if (tick === 20) collectAllShards(sim);
      sim.player.invulnTicks = 10;
      sim.step({
        moveX: tick < 40 ? 1 : 0,
        moveY: 0,
        attackPressed: false,
        dashPressed: false,
        abilityPressed: tick === 40,
      });
    }
    expect(sim.screen).toBe('ability_choice');
    const laserFrame = sim.replay.sample(1, 40);
    expect(laserFrame?.abilityEvent?.abilityId).toBe('laser_beam');
    const origRange = laserFrame!.abilityEvent!.range;
    const origDamage = laserFrame!.abilityEvent!.damage;

    // Switch player's equipped ability to Time Bomb in T3!
    advanceTimeline(sim, 'time_bomb');
    skipIntro(sim);
    let sawCloneLaser = false;
    for (let tick = 0; tick < 80; tick++) {
      sim.player.invulnTicks = 10;
      sim.step({
        moveX: -1,
        moveY: -1,
        attackPressed: false,
        dashPressed: false,
        abilityPressed: tick === 15,
      });
      const cloneBeam = sim.beams.find((b) => b.owner === 'clone');
      if (cloneBeam) {
        sawCloneLaser = true;
        // Must match original T2 recorded parameters even though player now has Time Bomb!
        expect(cloneBeam.range).toBe(origRange);
        expect(cloneBeam.damage).toBe(origDamage);
      }
    }
    expect(sawCloneLaser).toBe(true);
    expect(sim.bombs.some((b) => b.owner === 'player')).toBe(true);
  });
});

describe('ability effects, combos, near-miss, and stun', () => {
  it('Time Freeze pauses clone progression while player moves freely', () => {
    const sim = new ParadoxSimulation();
    sim.startNewRun(12);
    finishCurrentTimeline(sim, (tick) => ({
      moveX: tick < 200 ? 1 : 0,
      moveY: 0,
      attackPressed: false,
      dashPressed: false,
    }));
    advanceTimeline(sim, 'time_freeze');
    skipIntro(sim);
    sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false, abilityPressed: true });
    expect(sim.timeFreezeTicks).toBeGreaterThan(0);

    const cloneXBefore = sim.clones[0].x;
    const playerXBefore = sim.player.x;
    for (let i = 0; i < 30; i++) {
      sim.step({ moveX: -1, moveY: 0, attackPressed: false, dashPressed: false });
    }
    expect(sim.clones[0].x).toBe(cloneXBefore);
    expect(sim.player.x).toBeLessThan(playerXBefore);
  });

  it('Rewind snaps back and heals up to 12 HP; Ghost Mode phases without damage; Teleport blinks safely', () => {
    const sim = new ParadoxSimulation();
    sim.startNewRun(15);
    finishCurrentTimeline(sim);
    advanceTimeline(sim, 'rewind');
    skipIntro(sim);
    sim.player.hp = 50;
    const startX = sim.player.x;
    for (let i = 0; i < 120; i++) sim.step({ moveX: 1, moveY: 0, attackPressed: false, dashPressed: false });
    const movedX = sim.player.x;
    sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false, abilityPressed: true });
    expect(sim.player.x).toBeLessThan(movedX);
    expect(sim.player.x).toBeGreaterThanOrEqual(startX);
    expect(sim.player.hp).toBe(62);

    // Ghost Mode
    sim.activeAbilityId = 'ghost_mode';
    sim.player.abilityCooldownTicks = 0;
    sim.player.spawnShieldTicks = 0;
    sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false, abilityPressed: true });
    expect(sim.player.ghostTicks).toBeGreaterThan(0);
    const hpBefore = sim.player.hp;
    sim.player.x = sim.clones[0].x;
    sim.player.y = sim.clones[0].y;
    sim.step(IDLE);
    expect(sim.player.hp).toBe(hpBefore);

    // Teleport
    sim.activeAbilityId = 'teleport';
    sim.player.abilityCooldownTicks = 0;
    sim.player.angle = 0;
    const beforeTp = sim.player.x;
    sim.step({ moveX: 1, moveY: 0, attackPressed: false, dashPressed: false, abilityPressed: true });
    expect(sim.player.x).toBeGreaterThan(beforeTp + 100);
  });

  it('Magnetic Field pulls nearby shards & Reflect negates hit and stuns attacker', () => {
    const sim = new ParadoxSimulation();
    sim.startNewRun(88);
    finishCurrentTimeline(sim);
    advanceTimeline(sim, 'magnetic_field');
    skipIntro(sim);
    const s = sim.shards[0];
    s.x = sim.player.x + 150;
    s.y = sim.player.y;
    const distBefore = distance(s.x, s.y, sim.player.x, sim.player.y);
    for (let i = 0; i < 10; i++) sim.step(IDLE);
    expect(distance(s.x, s.y, sim.player.x, sim.player.y)).toBeLessThan(distBefore);

    // Reflect passive
    sim.passiveAbilities.push('reflect');
    sim.player.reflectReady = true;
    sim.player.spawnShieldTicks = 0;
    sim.player.invulnTicks = 0;
    const clone = sim.clones[0];
    clone.stunTicks = 0;
    const hpBefore = sim.player.hp;
    sim.player.x = clone.x;
    sim.player.y = clone.y;
    sim.step(IDLE);
    expect(sim.player.hp).toBe(hpBefore);
    expect(clone.stunTicks).toBeGreaterThan(0);
    expect(sim.player.reflectReady).toBe(false);
  });

  it('awards shard combo bonuses and near-miss bonuses', () => {
    const sim = new ParadoxSimulation();
    sim.startNewRun(64);
    skipIntro(sim);
    // Collect two shards rapidly for x2 combo
    sim.shards[0].x = sim.player.x;
    sim.shards[0].y = sim.player.y;
    sim.shards[1].x = sim.player.x + 4;
    sim.shards[1].y = sim.player.y;
    sim.step(IDLE);
    expect(sim.combo).toBe(2);
    expect(sim.score).toBe(GAME_CONFIG.scorePerShard * 2 + GAME_CONFIG.scorePerComboBonus);

    // Near-miss against active clone
    sim.shards[2].collected = true;
    sim.shardsCollectedInTimeline = 3;
    for (let i = 1; i < GAME_CONFIG.ticksPerTimeline; i++) sim.step(IDLE);
    advanceTimeline(sim);
    skipIntro(sim);
    sim.player.spawnShieldTicks = 0;
    sim.player.invulnTicks = 0;
    sim.clones[0].stunTicks = 0;
    sim.clones[0].nearMissCooldownTicks = 0;
    sim.player.x = sim.clones[0].x + sim.player.radius + sim.clones[0].radius + 10;
    sim.player.y = sim.clones[0].y;
    const scoreBefore = sim.score;
    sim.step(IDLE);
    expect(sim.nearMisses).toBeGreaterThanOrEqual(1);
    expect(sim.score).toBeGreaterThan(scoreBefore);
  });

  it('player attack disables clone damage WITHOUT interrupting clone recorded movement', () => {
    const sim = new ParadoxSimulation();
    sim.startNewRun(123);
    finishCurrentTimeline(sim, (tick) => ({
      moveX: tick < 40 ? 1 : 0,
      moveY: 0,
      attackPressed: false,
      dashPressed: false,
    }));
    advanceTimeline(sim);
    skipIntro(sim);
    sim.player.spawnShieldTicks = 0;
    sim.step({ moveX: 0, moveY: 0, attackPressed: true, dashPressed: false });
    const clone = sim.clones[0];
    expect(clone.stunTicks).toBeGreaterThan(0);
    const hpAfterStun = sim.player.hp;
    const xAfterStun = clone.x;
    for (let i = 0; i < 20; i++) {
      sim.player.x = clone.x;
      sim.player.y = clone.y;
      sim.step(IDLE);
    }
    expect(clone.x).toBeGreaterThan(xAfterStun);
    expect(sim.player.hp).toBe(hpAfterStun);
  });
});

describe('win, loss, restart, and simultaneous multitouch', () => {
  it('ends on missed shards and triggers victory after 6 timelines', () => {
    const sim = new ParadoxSimulation();
    sim.startNewRun(10);
    skipIntro(sim);
    for (let i = 0; i < GAME_CONFIG.ticksPerTimeline; i++) sim.step(IDLE);
    expect(sim.screen).toBe('gameover');
    expect(sim.endReason).toBe('missed_shards');

    sim.startNewRun(30);
    for (let t = 1; t <= GAME_CONFIG.totalTimelines; t++) {
      finishCurrentTimeline(sim);
      if (t < GAME_CONFIG.totalTimelines) advanceTimeline(sim);
    }
    expect(sim.screen).toBe('victory');
    expect(sim.endReason).toBe('survived');
    expect(sim.timelinesSurvived).toBe(6);
  });

  it('cleanly resets abilities, anomalies, clones, and stats on restart', () => {
    const sim = new ParadoxSimulation();
    sim.startNewRun(40);
    finishCurrentTimeline(sim);
    advanceTimeline(sim, 'laser_beam');
    expect(sim.activeAbilityId).toBe('laser_beam');
    expect(sim.activeAnomaly).not.toBeNull();

    sim.startNewRun(41);
    expect(sim.timeline).toBe(1);
    expect(sim.player.hp).toBe(100);
    expect(sim.activeAbilityId).toBeNull();
    expect(sim.passiveAbilities).toHaveLength(0);
    expect(sim.activeAnomaly).toBeNull();
    expect(sim.clones).toHaveLength(0);
    expect(sim.score).toBe(0);
  });

  it('handles joystick + pulse + dash + active ability simultaneously with independent pointers', () => {
    const ctrl = new InputController();
    ctrl.setJoystickPointer(1, 0, -1);
    ctrl.pressAttackPointer(2);
    ctrl.pressDashPointer(3);
    ctrl.pressAbilityPointer(4);

    const frame = ctrl.consumeInput();
    expect(frame.moveY).toBeCloseTo(-1, 4);
    expect(frame.attackPressed).toBe(true);
    expect(frame.dashPressed).toBe(true);
    expect(frame.abilityPressed).toBe(true);

    ctrl.releaseAttackPointer(2);
    ctrl.releaseDashPointer(3);
    ctrl.releaseAbilityPointer(4);
    const frame2 = ctrl.consumeInput();
    expect(frame2.moveY).toBeCloseTo(-1, 4);
    expect(frame2.attackPressed).toBe(false);
    expect(frame2.dashPressed).toBe(false);
    expect(frame2.abilityPressed).toBe(false);
  });
});

describe('isolated living lobby demo & low-effects settings', () => {
  it('spawns a new clone every 15s, triggers reality-fracture, and resets periodically without touching real sim', () => {
    const realSim = new ParadoxSimulation();
    const demo = new LobbyDemoSimulation(null);
    expect(demo.mode).toBe('auto');
    expect(demo.clones).toHaveLength(2);

    // Advance one full 15s demo timeline (900 ticks)
    for (let i = 0; i < 900; i++) demo.step();
    expect(demo.timeline).toBe(2);
    expect(demo.clones).toHaveLength(3);
    expect(demo.fractureAlpha).toBeGreaterThan(0.2);

    // Advance through reset cycle (60s total = 3600 ticks)
    for (let i = 0; i < 2700; i++) demo.step();
    expect(demo.timeline).toBe(1);
    expect(demo.totalTicks).toBe(0);

    // Real simulation remains completely untouched
    expect(realSim.score).toBe(0);
    expect(realSim.timeline).toBe(1);
    expect(realSim.clones).toHaveLength(0);
  });

  it('creates interactive tap pulses, eases parallax, and respects lowEffects / reducedMotion mote caps', () => {
    const demo = new LobbyDemoSimulation(null);
    demo.setPointerNormalized(1, -0.5);
    demo.addTapPulse(180, 220);
    expect(demo.tapPulses).toHaveLength(1);
    expect(demo.fractures.length).toBeGreaterThan(0);
    const initialFractures = demo.fractures.length;
    demo.step();
    expect(demo.tapPulses[0].radius).toBeGreaterThan(8);
    expect(demo.pointerX).toBeGreaterThan(0);
    expect(demo.pointerX).toBeLessThan(1);
    expect(demo.pointerY).toBeLessThan(0);

    for (let i = 0; i < 180; i++) demo.step();
    expect(demo.fractures.length).toBeLessThan(initialFractures);

    demo.setQuality(true, false);
    expect(demo.motes.length).toBeLessThanOrEqual(12);
    demo.setQuality(false, true);
    expect(demo.motes.length).toBe(0);
  });

  it('safely ignores invalid saved recording and preserves lowEffects default', () => {
    const s = loadSettings();
    expect(typeof s.lowEffects).toBe('boolean');

    const demo = new LobbyDemoSimulation({
      stride: 2,
      frames: Array.from({ length: 120 }, (_, i) => ({
        tick: i * 2,
        x: 430 + Math.cos(i * 0.08) * 120,
        y: 430 + Math.sin(i * 0.08) * 120,
        vx: 0,
        vy: 0,
        angle: i * 0.08,
        isDashing: false,
        dashTriggered: false,
        attackTriggered: i === 20,
      })),
      savedAtIso: new Date().toISOString(),
    });
    expect(demo.mode).toBe('replay');
    expect(demo.hasSavedRecording).toBe(true);
    for (let i = 0; i < 45; i++) demo.step();
    expect(demo.waves.length).toBeGreaterThanOrEqual(1);

    demo.setMode('auto');
    expect(demo.mode).toBe('auto');
  });
});
