import { describe, expect, it } from 'vitest';
import { containsPoint } from '../src/game/arena.ts';
import { getLevelById } from '../src/game/content/campaign.ts';
import { BASELINE_LEVEL_CONFIG, type LevelConfig } from '../src/game/content/levels.ts';
import { ParadoxSimulation } from '../src/game/engine.ts';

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
});
