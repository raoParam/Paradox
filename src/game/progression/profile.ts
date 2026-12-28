import {
  loadUnifiedSave,
  updateUnifiedSave,
  type LevelRecordV2,
  type PlayerProfileV3,
} from '../persistence/schema.ts';
import { RANK_TIERS, type RankTierDef } from './rewardsConfig.ts';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface RankInfo {
  readonly current: RankTierDef;
  readonly next: RankTierDef | null;
  readonly xpIntoRank: number;
  readonly xpForNextRank: number;
  readonly progressRatio: number;
}

export function computeRank(xp: number): RankInfo {
  const safeXp = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0;
  let current = RANK_TIERS[0];
  let next: RankTierDef | null = null;
  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (safeXp >= RANK_TIERS[i].minXp) {
      current = RANK_TIERS[i];
      next = RANK_TIERS[i + 1] ?? null;
    }
  }
  if (!next) {
    return {
      current,
      next: null,
      xpIntoRank: safeXp - current.minXp,
      xpForNextRank: 0,
      progressRatio: 1,
    };
  }
  const span = Math.max(1, next.minXp - current.minXp);
  const into = Math.max(0, safeXp - current.minXp);
  return {
    current,
    next,
    xpIntoRank: into,
    xpForNextRank: span,
    progressRatio: Math.max(0, Math.min(1, into / span)),
  };
}

export function loadPlayerProfile(storage?: StorageLike | null): PlayerProfileV3 {
  return { ...loadUnifiedSave(storage).progression.profile };
}

export function updatePlayerUsername(rawName: string, storage?: StorageLike | null): string {
  const cleaned = rawName.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 18) || 'ECHO-01';
  updateUnifiedSave((cur) => {
    cur.progression.profile.username = cleaned;
    return cur;
  }, storage);
  return cleaned;
}

export function loadClassicRecord(storage?: StorageLike | null): LevelRecordV2 {
  return { ...loadUnifiedSave(storage).progression.classicRecord };
}

export function formatPlaytime(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}
