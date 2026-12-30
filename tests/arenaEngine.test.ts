import { describe, expect, it } from 'vitest';
import { getAnomalyDefinition } from '../src/game/anomalies.ts';
import { containsPoint } from '../src/game/arena.ts';
import { getLevelById } from '../src/game/content/campaign.ts';
import { BASELINE_LEVEL_CONFIG, validateLevelConfig, type LevelConfig } from '../src/game/content/levels.ts';
import { ParadoxSimulation } from '../src/game/engine.ts';
import { createDevArenaLevel, isDevArenaPreviewLevel } from '../src/ui/devArenaSelector.ts';

function makeShapedLevel(shape: 'square' | 'rect' | 'circle' | 'hex', extra: Partial<LevelConfig['arena']> = {}): LevelConfig {
  return {
    ...BASELINE_LEVEL_CONFIG,
    id: `test-${shape}`,
    isCampaign: false,
    arena: {
      ...BASELINE_LEVEL_CONFIG.arena,
      shape,
      width: shape === 'rect' ? 940 : 860,
      height: shape === 'rect' ? 620 : 860,
      radius: 390,
      ...extra,
    },
  };
}

describe('Phase 7.1 — Engine Integration & Replay Determinism', () => {
  it('resolves campaign CH 01 · EP 01 labels and hides them in Classic mode', () => {
    const ch1ep1 = getLevelById('ch1-01');
    expect(ch1ep1).toBeTruthy();
    const simCamp = new ParadoxSimulation(undefined, { levelConfig: ch1ep1 });
    expect(simCamp.getArenaLabel()).toBe('CH 01 · EP 01');

    const simClassic = new ParadoxSimulation(undefined, { levelConfig: BASELINE_LEVEL_CONFIG });
    expect(simClassic.getArenaLabel()).toBe('');
  });

  it('keeps player and shards strictly inside circle and hex arenas under dash and shrinking', () => {
    for (const shape of ['square', 'rect', 'circle', 'hex'] as const) {
      const sim = new ParadoxSimulation(undefined, { levelConfig: makeShapedLevel(shape) });
      sim.startNewRun(12345);
      // Fast-forward countdown
      for (let i = 0; i < 120; i++) {
        sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
      }
      // Dash directly into walls in 8 directions
      for (let d = 0; d < 8; d++) {
        const a = (Math.PI / 4) * d;
        for (let t = 0; t < 35; t++) {
          sim.step({
            moveX: Math.cos(a),
            moveY: Math.sin(a),
            attackPressed: false,
            dashPressed: t === 0,
          });
          expect(
            containsPoint(sim.getArenaGeometry(), sim.player.x, sim.player.y, sim.player.radius - 0.01)
          ).toBe(true);
        }
      }
      for (const s of sim.shards) {
        expect(containsPoint(sim.getArenaGeometry(), s.x, s.y, s.radius - 0.01)).toBe(true);
      }
    }
  });

  it('produces 100% deterministic identical replay positions for identical inputs', () => {
    const run = () => {
      const sim = new ParadoxSimulation(undefined, { levelConfig: BASELINE_LEVEL_CONFIG });
      sim.startNewRun(987654);
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < 240; i++) {
        sim.step({
          moveX: Math.cos(i * 0.09),
          moveY: Math.sin(i * 0.07),
          attackPressed: i % 50 === 0,
          dashPressed: i % 85 === 0,
        });
        pts.push([sim.player.x, sim.player.y]);
      }
      return pts;
    };

    const a = run();
    const b = run();
    expect(a).toHaveLength(b.length);
    for (let i = 0; i < a.length; i++) {
      expect(a[i][0]).toBeCloseTo(b[i][0], 6);
      expect(a[i][1]).toBeCloseTo(b[i][1], 6);
    }
  });

  it('clamps glitch_portals warp destination inside shrinking_arena boundary across all shapes', () => {
    for (const shape of ['square', 'rect', 'circle', 'hex'] as const) {
      const sim = new ParadoxSimulation(undefined, { levelConfig: makeShapedLevel(shape) });
      sim.startNewRun(2026);
      for (let i = 0; i < 120; i++) {
        sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
      }
      sim.activeAnomaly = getAnomalyDefinition('shrinking_arena');
      sim.secondaryAnomaly = getAnomalyDefinition('glitch_portals');
      sim.currentArenaInset = 95;
      const outer = sim.getArenaGeometry(0);
      sim.portalPair = {
        a: { x: sim.player.x, y: sim.player.y },
        b: { x: outer.cx + outer.halfW - 10, y: outer.cy },
        radius: 32,
        cooldownTicks: 0,
      };
      sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
      expect(
        containsPoint(sim.getArenaGeometry(sim.currentArenaInset), sim.player.x, sim.player.y, sim.player.radius - 0.01)
      ).toBe(true);
    }
  });

  it('pulls toward arena geometric center under black_hole even when spawnHint is offset', () => {
    const lvl = makeShapedLevel('circle', { spawnHint: { x: 240, y: 430 } });
    const sim = new ParadoxSimulation(undefined, { levelConfig: lvl });
    sim.startNewRun(5150);
    for (let i = 0; i < 120; i++) {
      sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
    }
    sim.activeAnomaly = getAnomalyDefinition('black_hole');
    const geom = sim.getArenaGeometry();
    sim.player.x = geom.cx + 180;
    sim.player.y = geom.cy;
    const startX = sim.player.x;
    sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
    expect(sim.player.x).toBeLessThan(startX);
  });

  it('validates all four dev preview arena levels and marks them non-campaign', () => {
    for (const shape of ['square', 'rect', 'circle', 'hex'] as const) {
      const lvl = createDevArenaLevel(shape);
      expect(validateLevelConfig(lvl).ok).toBe(true);
      expect(lvl.isCampaign).toBe(false);
      expect(isDevArenaPreviewLevel(lvl)).toBe(true);
    }
  });

  it('prevents dev preview runs from writing high scores or lobby recordings to localStorage', () => {
    const store = new Map<string, string>();
    const prevLS = (globalThis as { localStorage?: Storage }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
        clear: () => { store.clear(); },
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() { return store.size; },
      } as Storage,
    });
    try {
      const sim = new ParadoxSimulation(undefined, { levelConfig: createDevArenaLevel('hex') });
      sim.startNewRun(4242);
      // Fast-forward countdown + collect nothing until timeline ends (gameover / missed_shards)
      for (let i = 0; i < sim.ticksPerTimeline + 180 && sim.screen !== 'gameover'; i++) {
        sim.step({ moveX: 0, moveY: 0, attackPressed: false, dashPressed: false });
      }
      expect(sim.screen).toBe('gameover');
      expect(sim.newHighScore).toBe(false);
      expect(store.size).toBe(0);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevLS,
      });
    }
  });
});
