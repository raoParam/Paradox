import { describe, expect, it } from 'vitest';
import { containsPoint, resolveArenaGeometry } from '../src/game/arena.ts';
import { resolveArenaMovement } from '../src/game/collision.ts';
import { BASELINE_LEVEL_CONFIG, type LevelConfig } from '../src/game/content/levels.ts';
import { ParadoxSimulation } from '../src/game/engine.ts';
import { createDevArenaLevel, isDevArenaPreviewLevel } from '../src/ui/devArenaSelector.ts';

describe('Phase 7.2 — Engine Obstacle Integration & Replay Determinism', () => {
  it('prevents dash tunneling through a small solid pillar', () => {
    const geom = resolveArenaGeometry({ shape: 'square', width: 860, height: 860, margin: 28 });
    const pillar = { id: 'p1', x: 430, y: 430, prevX: 430, prevY: 430, radius: 16, moving: false };
    // Attempt to dash 6x radius straight across the pillar center in one frame
    const res = resolveArenaMovement(380, 430, 110, 0, 3800, 0, 18, geom, [pillar]);
    expect(res.obstacleCollided).toBe(true);
    expect(res.x).toBeLessThan(pillar.x); // Stopped cleanly on approach side, never tunneled past
    expect(Math.hypot(res.x - pillar.x, res.y - pillar.y)).toBeGreaterThanOrEqual(18 + 16 - 0.05);
  });

  it('keeps moving-obstacle pinch safely inside arena boundary with zero crush damage', () => {
    const lvl: LevelConfig = {
      ...BASELINE_LEVEL_CONFIG,
      id: 'moving-pinch-test',
      isCampaign: false,
      fracture: {
        obstacles: [
          {
            id: 'sweeper',
            x: 200,
            y: 430,
            radius: 26,
            motion: { type: 'linear', toX: 660, toY: 430, periodTicks: 120, easing: 'linear' },
          },
        ],
      },
    };
    const sim = new ParadoxSimulation(undefined, { levelConfig: lvl });
    sim.startNewRun(42);
    const initialHp = sim.player.hp;
    for (let i = 0; i < 300; i++) {
      sim.step({ moveX: 1, moveY: 0, attackPressed: false, dashPressed: i % 60 === 0 });
      expect(
        containsPoint(sim.getArenaGeometry(), sim.player.x, sim.player.y, sim.player.radius - 0.05)
      ).toBe(true);
    }
    // Obstacles never deal crush damage directly
    expect(sim.player.hp).toBe(initialHp);
  });

  it('records post-obstacle-collision positions so echo replay matches live movement identically', () => {
    const lvl = createDevArenaLevel('hex', 'static');
    expect(isDevArenaPreviewLevel(lvl)).toBe(true);
    const sim = new ParadoxSimulation(undefined, { levelConfig: lvl });
    sim.startNewRun(101);
    for (let i = 0; i < 180; i++) {
      sim.step({ moveX: 1, moveY: -0.5, attackPressed: false, dashPressed: i === 120 });
    }
    const frames = sim.replay.getActiveFrameCount();
    expect(frames).toBeGreaterThan(0);
    // Commit timeline and confirm live replay playback stays deterministic
    const rec = sim.replay.commitTimeline();
    const lastFrame = rec.frames[rec.frames.length - 1];
    expect(lastFrame.x).toBeCloseTo(sim.player.x, 5);
    expect(lastFrame.y).toBeCloseTo(sim.player.y, 5);
  });
});
