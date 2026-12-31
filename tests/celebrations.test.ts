import { describe, expect, it } from 'vitest';
import { getLevelById } from '../src/game/content/campaign.ts';
import { evaluateStarsForRun } from '../src/game/progression/rewardsConfig.ts';
import {
  CelebrationQueue,
  buildRunCelebrations,
} from '../src/ui/celebrations.ts';

describe('Progression celebration queue', () => {
  it('prioritizes rank_up > milestone > cosmetic > achievement for simultaneous unlocks', () => {
    const items = buildRunCelebrations({
      runId: 'run-multi-1',
      duplicate: false,
      persisted: true,
      xpBefore: 200, // Rank 1
      xpAfter: 320,  // Rank 2
      unlockedAchievementIds: ['ach-first-clear', 'ach-three-star'],
      claimedMilestoneIds: ['ms-ch1-half'],
      unlockedCosmeticIds: ['skin-ember'],
    });

    expect(items.length).toBeGreaterThanOrEqual(4);
    expect(items[0].kind).toBe('rank_up');
    expect(items[1].kind).toBe('milestone');
    const achIndex = items.findIndex((i) => i.kind === 'achievement');
    const cosIndex = items.findIndex((i) => i.kind === 'cosmetic');
    if (cosIndex !== -1) {
      expect(cosIndex).toBeGreaterThan(1);
      expect(achIndex).toBeGreaterThan(cosIndex);
    }
  });

  it('suppresses celebrations on duplicate or non-persisted runs', () => {
    expect(
      buildRunCelebrations({
        runId: 'run-dup',
        duplicate: true,
        persisted: true,
        xpBefore: 0,
        xpAfter: 400,
        unlockedAchievementIds: ['ach-first-clear'],
        claimedMilestoneIds: ['ms-ch1-half'],
      })
    ).toEqual([]);

    expect(
      buildRunCelebrations({
        runId: 'run-fail',
        duplicate: false,
        persisted: false,
        xpBefore: 0,
        xpAfter: 400,
        unlockedAchievementIds: ['ach-first-clear'],
        claimedMilestoneIds: [],
      })
    ).toEqual([]);
  });

  it('deduplicates repeated events and defers during active gameplay', () => {
    const queue = new CelebrationQueue();
    const batch = buildRunCelebrations({
      runId: 'run-dedupe-1',
      duplicate: false,
      persisted: true,
      xpBefore: 220,
      xpAfter: 310,
      unlockedAchievementIds: ['ach-first-clear'],
      claimedMilestoneIds: ['ms-ch1-half'],
    });

    expect(queue.enqueue(batch)).toBe(true);
    // Re-enqueuing the same runId batch is a no-op
    expect(queue.enqueue(batch)).toBe(false);
    expect(queue.pendingCount()).toBe(3);

    // Blocked during active gameplay
    expect(queue.advance(true)).toBeNull();
    expect(queue.pendingCount()).toBe(3);

    // Released after gameplay ends in priority order
    const first = queue.advance(false);
    expect(first?.kind).toBe('rank_up');
    expect(queue.progressLabel()).toBe('1 / 3');

    const second = queue.advance(false);
    expect(second?.kind).toBe('milestone');
    expect(queue.progressLabel()).toBe('2 / 3');

    const third = queue.advance(false);
    expect(third?.kind).toBe('achievement');
    expect(queue.progressLabel()).toBe('3 / 3');

    expect(queue.advance(false)).toBeNull();
  });

  it('does not emit rank_up when XP stays inside the same rank', () => {
    const items = buildRunCelebrations({
      runId: 'run-same-rank',
      duplicate: false,
      persisted: true,
      xpBefore: 100,
      xpAfter: 200,
      unlockedAchievementIds: [],
      claimedMilestoneIds: [],
    });
    expect(items).toEqual([]);
  });

  it('matches campaign Stage 01 3-star combo requirement capped by shardsPerTimeline', () => {
    const stage1 = getLevelById('ch1-01');
    expect(stage1).toBeDefined();
    if (!stage1) return;
    expect(stage1.timeline.shardsPerTimeline).toBe(2);
    // Achieving maxCombo = 2 (the capped requirement) with full HP earns 3 stars
    expect(evaluateStarsForRun(stage1, stage1.player.maxHp, 2, true)).toBe(3);
  });

  it('advances queue counter properly across dismissCurrent and mid-batch enqueue', () => {
    const queue = new CelebrationQueue();
    const initial = buildRunCelebrations({
      runId: 'run-dismiss-counter',
      duplicate: false,
      persisted: true,
      xpBefore: 220,
      xpAfter: 310,
      unlockedAchievementIds: ['ach-first-clear'],
      claimedMilestoneIds: ['ms-ch1-half'],
    });

    queue.enqueue(initial);
    expect(queue.advance(false)?.kind).toBe('rank_up');
    expect(queue.progressLabel()).toBe('1 / 3');

    // Simulate clicking NEXT/OK (dismissCurrent -> advance)
    queue.dismissCurrent();
    expect(queue.advance(false)?.kind).toBe('milestone');
    expect(queue.progressLabel()).toBe('2 / 3');

    // Enqueue another item mid-batch
    const extra = buildRunCelebrations({
      runId: 'run-dismiss-extra',
      duplicate: false,
      persisted: true,
      xpBefore: 0,
      xpAfter: 0,
      unlockedAchievementIds: ['ach-three-star'],
      claimedMilestoneIds: [],
    });
    expect(queue.enqueue(extra)).toBe(true);
    expect(queue.progressLabel()).toBe('2 / 4');

    queue.dismissCurrent();
    expect(queue.advance(false)?.kind).toBe('achievement');
    expect(queue.progressLabel()).toBe('3 / 4');

    queue.dismissCurrent();
    expect(queue.advance(false)?.kind).toBe('achievement');
    expect(queue.progressLabel()).toBe('4 / 4');

    queue.dismissCurrent();
    expect(queue.progressLabel()).toBe('');
  });

  it('resets paused auto-dismiss state when advancing or clearing notifications', async () => {
    const { progressionCelebrations } = await import('../src/ui/celebrations.ts');
    progressionCelebrations.dismissAll();
    progressionCelebrations.setPausedForTest(true);
    expect(progressionCelebrations.isPaused()).toBe(true);

    progressionCelebrations.dismissCurrent();
    expect(progressionCelebrations.isPaused()).toBe(false);

    progressionCelebrations.setPausedForTest(true);
    progressionCelebrations.dismissAll();
    expect(progressionCelebrations.isPaused()).toBe(false);
  });
});
