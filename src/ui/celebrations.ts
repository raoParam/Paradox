import { COSMETIC_ITEMS, type CosmeticItemDef } from '../game/content/cosmetics.ts';
import { computeRank } from '../game/progression/profile.ts';
import { ACHIEVEMENTS, CHAPTER_MILESTONES } from '../game/progression/rewardsConfig.ts';
import { getAchievementIconSvg, getRankInsigniaSvg, UI_ICONS } from './icons.ts';

export type CelebrationKind = 'rank_up' | 'milestone' | 'cosmetic' | 'achievement';

export const CELEBRATION_PRIORITY: Readonly<Record<CelebrationKind, number>> = Object.freeze({
  rank_up: 100,
  milestone: 80,
  cosmetic: 60,
  achievement: 40,
});

export interface CelebrationItem {
  readonly id: string;
  readonly kind: CelebrationKind;
  readonly priority: number;
  readonly kicker: string;
  readonly title: string;
  readonly subtitle: string;
  readonly rewardCr?: number;
  readonly accent: string;
  readonly iconSvg: string;
  readonly autoDismissMs: number;
}

export interface RunCelebrationParams {
  readonly runId: string;
  readonly duplicate: boolean;
  readonly persisted: boolean;
  readonly xpBefore: number;
  readonly xpAfter: number;
  readonly unlockedAchievementIds: readonly string[];
  readonly claimedMilestoneIds: readonly string[];
  readonly unlockedCosmeticIds?: readonly string[];
}

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

function getRarityAccent(rarity: CosmeticItemDef['rarity']): string {
  switch (rarity) {
    case 'mythic': return '#fbbf24';
    case 'epic': return '#a78bfa';
    case 'rare': return '#38bdf8';
    default: return '#00e5a0';
  }
}

export function sortCelebrationQueue(items: readonly CelebrationItem[]): CelebrationItem[] {
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => (b.item.priority - a.item.priority) || (a.idx - b.idx))
    .map((entry) => entry.item);
}

export function buildAchievementCelebration(
  achId: string,
  dedupeKey: string
): CelebrationItem | null {
  const ach = ACHIEVEMENTS.find((a) => a.id === achId);
  if (!ach) return null;
  return {
    id: dedupeKey,
    kind: 'achievement',
    priority: CELEBRATION_PRIORITY.achievement,
    kicker: 'ACHIEVEMENT UNLOCKED',
    title: ach.name,
    subtitle: ach.description,
    rewardCr: ach.rewardChronons,
    accent: '#a78bfa',
    iconSvg: getAchievementIconSvg(ach.id, true, 22),
    autoDismissMs: 5200,
  };
}

export function buildMilestoneCelebration(
  milestoneId: string,
  dedupeKey: string
): CelebrationItem | null {
  const ms = CHAPTER_MILESTONES.find((m) => m.id === milestoneId);
  if (!ms) return null;
  return {
    id: dedupeKey,
    kind: 'milestone',
    priority: CELEBRATION_PRIORITY.milestone,
    kicker: 'CHAPTER MILESTONE',
    title: ms.name,
    subtitle:
      ms.kind === 'total_stars'
        ? `Reached ${ms.threshold} stars in this chapter.`
        : `Cleared ${ms.threshold} stages in this chapter.`,
    rewardCr: ms.rewardChronons,
    accent: '#fbbf24',
    iconSvg: UI_ICONS.crown(22),
    autoDismissMs: 6500,
  };
}

export function buildCosmeticCelebration(
  item: CosmeticItemDef,
  dedupeKey = `cosmetic-${item.id}`
): CelebrationItem {
  const rarityLabel = item.rarity.toUpperCase();
  return {
    id: dedupeKey,
    kind: 'cosmetic',
    priority: CELEBRATION_PRIORITY.cosmetic,
    kicker: `${rarityLabel} UNLOCK`,
    title: item.name,
    subtitle: `${item.slot.toUpperCase()} added to your Collection.`,
    accent: getRarityAccent(item.rarity),
    iconSvg: UI_ICONS.star(20),
    autoDismissMs: 5200,
  };
}

export function buildRankUpCelebration(
  xpBefore: number,
  xpAfter: number,
  dedupeKey: string
): CelebrationItem | null {
  if (xpAfter <= xpBefore) return null;
  const prevRank = computeRank(xpBefore);
  const nextRank = computeRank(xpAfter);
  if (nextRank.current.index <= prevRank.current.index) return null;
  return {
    id: dedupeKey,
    kind: 'rank_up',
    priority: CELEBRATION_PRIORITY.rank_up,
    kicker: 'RANK PROMOTED',
    title: `RANK ${nextRank.current.index} · ${nextRank.current.name}`,
    subtitle: nextRank.next
      ? `Next promotion at ${nextRank.next.minXp.toLocaleString()} XP.`
      : 'Maximum rank achieved — Loop Breaker!',
    accent: nextRank.current.accent,
    iconSvg: getRankInsigniaSvg(nextRank.current.index, nextRank.current.accent, 26),
    autoDismissMs: 6800,
  };
}

/**
 * Converts a newly settled, non-duplicate run reward summary into prioritized celebration items.
 */
export function buildRunCelebrations(params: RunCelebrationParams): CelebrationItem[] {
  if (params.duplicate || !params.persisted) return [];
  const items: CelebrationItem[] = [];

  const rankUp = buildRankUpCelebration(
    params.xpBefore,
    params.xpAfter,
    `rank-${params.runId}`
  );
  if (rankUp) items.push(rankUp);

  for (const msId of params.claimedMilestoneIds) {
    const ms = buildMilestoneCelebration(msId, `ms-${params.runId}-${msId}`);
    if (ms) items.push(ms);
  }

  for (const cosId of params.unlockedCosmeticIds ?? []) {
    const cos = COSMETIC_ITEMS.find((c) => c.id === cosId);
    if (cos) items.push(buildCosmeticCelebration(cos, `cos-${params.runId}-${cosId}`));
  }

  for (const achId of params.unlockedAchievementIds) {
    const ach = buildAchievementCelebration(achId, `ach-${params.runId}-${achId}`);
    if (ach) items.push(ach);
  }

  return sortCelebrationQueue(items);
}

/** Pure state queue for testing prioritization, deduplication, and gameplay deferral. */
export class CelebrationQueue {
  private seenIds = new Set<string>();
  private queue: CelebrationItem[] = [];
  private active: CelebrationItem | null = null;
  private batchTotal = 0;
  private batchIndex = 0;

  enqueue(items: readonly CelebrationItem[]): boolean {
    let added = false;
    for (const item of items) {
      if (this.seenIds.has(item.id)) continue;
      this.seenIds.add(item.id);
      this.queue.push(item);
      added = true;
    }
    if (added) {
      this.queue = sortCelebrationQueue(this.queue);
      this.batchTotal = (this.active ? 1 : 0) + this.queue.length + this.batchIndex;
    }
    return added;
  }

  peekActive(): CelebrationItem | null {
    return this.active;
  }

  pendingCount(): number {
    return this.queue.length;
  }

  progressLabel(): string {
    const remaining = this.queue.length + (this.active ? 1 : 0);
    if (this.batchTotal <= 1 || remaining <= 0) return '';
    return `${this.batchIndex + 1} / ${this.batchTotal}`;
  }

  advance(isBlocked: boolean): CelebrationItem | null {
    if (isBlocked) return this.active;
    if (this.active) {
      this.batchIndex += 1;
    }
    this.active = this.queue.shift() ?? null;
    if (!this.active) {
      this.batchTotal = 0;
      this.batchIndex = 0;
    }
    return this.active;
  }

  dismissCurrent(): void {
    if (this.active) {
      this.batchIndex += 1;
    }
    this.active = null;
    if (this.queue.length === 0) {
      this.batchTotal = 0;
      this.batchIndex = 0;
    }
  }

  clearAll(): void {
    this.active = null;
    this.queue = [];
    this.batchTotal = 0;
    this.batchIndex = 0;
  }
}

class ProgressionCelebrationController {
  private model = new CelebrationQueue();
  private hostEl: HTMLElement | null = null;
  private timer: number | null = null;
  private paused = false;
  private gameplayGuard: () => boolean = () => false;
  private keyListenerBound = false;

  setGameplayGuard(fn: () => boolean): void {
    this.gameplayGuard = fn;
  }

  isPaused(): boolean {
    return this.paused;
  }

  setPausedForTest(paused: boolean): void {
    this.paused = paused;
    if (paused) this.clearTimer();
  }

  enqueue(items: readonly CelebrationItem[]): void {
    if (items.length === 0) return;
    if (!this.model.enqueue(items)) return;
    if (!this.model.peekActive()) {
      this.showNext();
    } else {
      this.render();
    }
  }

  flushPending(): void {
    if (this.gameplayGuard()) return;
    if (!this.model.peekActive() && this.model.pendingCount() > 0) {
      this.showNext();
    }
  }

  dismissCurrent(): void {
    this.clearTimer();
    this.paused = false;
    this.model.dismissCurrent();
    if (this.model.pendingCount() > 0 && !this.gameplayGuard()) {
      this.showNext();
    } else {
      this.render();
    }
  }

  dismissAll(): void {
    this.clearTimer();
    this.paused = false;
    this.model.clearAll();
    this.render();
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleAutoDismiss(ms: number): void {
    this.clearTimer();
    if (this.paused || typeof window === 'undefined') return;
    this.timer = window.setTimeout(() => {
      this.dismissCurrent();
    }, ms);
  }

  private ensureHost(): HTMLElement | null {
    if (typeof document === 'undefined') return null;
    if (this.hostEl && document.body.contains(this.hostEl)) return this.hostEl;
    const el = document.createElement('div');
    el.className = 'cel-host';
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    document.body.appendChild(el);
    this.hostEl = el;
    if (!this.keyListenerBound) {
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.model.peekActive()) {
          this.dismissCurrent();
        }
      });
      this.keyListenerBound = true;
    }
    return el;
  }

  private showNext(): void {
    if (this.gameplayGuard()) return;
    this.paused = false;
    const next = this.model.advance(false);
    this.render();
    if (next) {
      this.scheduleAutoDismiss(next.autoDismissMs);
    }
  }

  private render(): void {
    const host = this.ensureHost();
    if (!host) return;
    const item = this.model.peekActive();
    if (!item || this.gameplayGuard()) {
      host.innerHTML = '';
      host.classList.remove('active');
      return;
    }

    const pending = this.model.pendingCount();
    const progLabel = this.model.progressLabel();
    host.classList.add('active');
    host.innerHTML = `
      <div
        class="cel-banner cel-${item.kind}"
        role="status"
        style="--cel-accent:${item.accent}"
        tabindex="-1"
      >
        <span class="cel-edge" aria-hidden="true"></span>
        <span class="cel-ico" aria-hidden="true">${item.iconSvg}</span>
        <div class="cel-copy">
          <div class="cel-kicker-row">
            <span class="cel-kicker">${escapeHtml(item.kicker)}</span>
            ${progLabel ? `<span class="cel-queue-pill">${escapeHtml(progLabel)}</span>` : ''}
          </div>
          <strong class="cel-title">${escapeHtml(item.title)}</strong>
          <span class="cel-sub">${escapeHtml(item.subtitle)}</span>
        </div>
        ${item.rewardCr && item.rewardCr > 0 ? `<strong class="cel-cr">+${item.rewardCr} CR</strong>` : ''}
        <button type="button" class="cel-dismiss" data-cel-dismiss aria-label="${pending > 0 ? 'Next reward' : 'Dismiss notification'}">
          ${pending > 0 ? 'NEXT' : 'OK'}
        </button>
      </div>
    `;

    const banner = host.querySelector<HTMLElement>('.cel-banner');
    banner?.addEventListener('pointerenter', () => {
      this.paused = true;
      this.clearTimer();
    });
    banner?.addEventListener('pointerleave', () => {
      this.paused = false;
      const cur = this.model.peekActive();
      if (cur) this.scheduleAutoDismiss(2400);
    });
    host.querySelector<HTMLButtonElement>('[data-cel-dismiss]')?.addEventListener('click', () => {
      this.dismissCurrent();
    });
  }
}

export const progressionCelebrations = new ProgressionCelebrationController();
