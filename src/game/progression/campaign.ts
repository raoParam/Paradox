import {
  campaignChapters,
  campaignLevelRegistry,
  getNextCampaignLevel,
} from '../content/campaign.ts';
import {
  loadUnifiedSave,
  updateUnifiedSave,
  type LevelRecordV2,
} from '../persistence/schema.ts';
import type { GameStats } from '../types.ts';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface CampaignSnapshot {
  unlockedLevelIds: string[];
  completedLevelIds: string[];
  levelRecords: Record<string, LevelRecordV2>;
  selectedLevelId: string;
}

export function getDefaultUnlockedIds(): string[] {
  const out: string[] = [];
  for (const ch of campaignChapters) {
    if (ch.levelIds.length > 0) out.push(ch.levelIds[0]);
  }
  return out;
}

export function loadCampaignSnapshot(storage?: StorageLike | null): CampaignSnapshot {
  const save = loadUnifiedSave(storage);
  const unlocked = new Set<string>([
    ...getDefaultUnlockedIds(),
    ...save.progression.unlockedLevelIds,
  ]);
  const completed = new Set<string>(save.progression.completedLevelIds);

  // If a level is marked completed, guarantee the following level is unlocked.
  for (const id of completed) {
    const next = getNextCampaignLevel(id);
    if (next) unlocked.add(next.id);
  }

  return {
    unlockedLevelIds: Array.from(unlocked),
    completedLevelIds: Array.from(completed),
    levelRecords: { ...save.progression.levelRecords },
    selectedLevelId: save.progression.selectedLevelId,
  };
}

export function isLevelUnlocked(levelId: string, storage?: StorageLike | null): boolean {
  if (!campaignLevelRegistry.has(levelId)) return true;
  return loadCampaignSnapshot(storage).unlockedLevelIds.includes(levelId);
}

export function getLatestUnlockedCampaignLevelId(storage?: StorageLike | null): string {
  const snap = loadCampaignSnapshot(storage);
  const firstChapter = campaignChapters[0];
  if (!firstChapter || firstChapter.levelIds.length === 0) return snap.selectedLevelId;
  let latest = firstChapter.levelIds[0];
  for (const id of firstChapter.levelIds) {
    if (snap.unlockedLevelIds.includes(id)) {
      latest = id;
    }
  }
  return latest;
}

export function recordCampaignAttempt(levelId: string, storage?: StorageLike | null): LevelRecordV2 {
  const nowIso = new Date().toISOString();
  let updated!: LevelRecordV2;
  updateUnifiedSave((cur) => {
    const prev = cur.progression.levelRecords[levelId] ?? {
      attempts: 0,
      victories: 0,
      bestScore: 0,
      bestTimeSec: null,
      bestHp: 0,
      completed: false,
      lastPlayedIso: nowIso,
    };
    updated = {
      ...prev,
      attempts: prev.attempts + 1,
      lastPlayedIso: nowIso,
    };
    return {
      ...cur,
      progression: {
        ...cur.progression,
        selectedLevelId: levelId,
        levelRecords: {
          ...cur.progression.levelRecords,
          [levelId]: updated,
        },
      },
    };
  }, storage);
  return updated;
}

export interface CampaignResultOutcome {
  record: LevelRecordV2;
  isNewBest: boolean;
  unlockedNextLevelId: string | null;
}

export function recordCampaignResult(
  levelId: string,
  stats: GameStats,
  victory: boolean,
  storage?: StorageLike | null
): CampaignResultOutcome {
  const nowIso = new Date().toISOString();
  let record!: LevelRecordV2;
  let isNewBest = false;
  let unlockedNextLevelId: string | null = null;

  updateUnifiedSave((cur) => {
    const prev = cur.progression.levelRecords[levelId] ?? {
      attempts: 1,
      victories: 0,
      bestScore: 0,
      bestTimeSec: null,
      bestHp: 0,
      completed: false,
      lastPlayedIso: nowIso,
    };
    isNewBest = stats.score > prev.bestScore && stats.score > 0;
    const nextTime =
      victory && (prev.bestTimeSec === null || stats.totalTimeSec < prev.bestTimeSec)
        ? Number(stats.totalTimeSec.toFixed(1))
        : prev.bestTimeSec;

    record = {
      attempts: Math.max(1, prev.attempts),
      victories: prev.victories + (victory ? 1 : 0),
      bestScore: Math.max(prev.bestScore, stats.score),
      bestTimeSec: nextTime,
      bestHp: victory ? Math.max(prev.bestHp, stats.hpRemaining) : prev.bestHp,
      completed: prev.completed || victory,
      lastPlayedIso: nowIso,
    };

    const unlocked = new Set<string>([
      ...getDefaultUnlockedIds(),
      ...cur.progression.unlockedLevelIds,
    ]);
    const completed = new Set<string>(cur.progression.completedLevelIds);

    if (victory) {
      completed.add(levelId);
      const next = getNextCampaignLevel(levelId);
      if (next && !unlocked.has(next.id)) {
        unlocked.add(next.id);
        unlockedNextLevelId = next.id;
      } else if (next) {
        unlocked.add(next.id);
      }
    }

    return {
      ...cur,
      progression: {
        ...cur.progression,
        selectedLevelId: levelId,
        unlockedLevelIds: Array.from(unlocked),
        completedLevelIds: Array.from(completed),
        levelRecords: {
          ...cur.progression.levelRecords,
          [levelId]: record,
        },
      },
    };
  }, storage);

  return { record, isNewBest, unlockedNextLevelId };
}
