import {
  allLevelsRegistry,
  getAllCampaignLevelIds,
  getDefaultUnlockedLevelIds,
  getNextCampaignLevel,
} from '../content/campaign.ts';
import {
  createEmptyLevelRecord,
  loadUnifiedSave,
  updateUnifiedSave,
  type LevelRecordV2,
} from '../persistence/schema.ts';
import type { GameStats } from '../types.ts';
import { evaluateStarsForRun } from './rewardsConfig.ts';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface CampaignSnapshot {
  unlockedLevelIds: string[];
  completedLevelIds: string[];
  levelRecords: Record<string, LevelRecordV2>;
  classicRecord: LevelRecordV2;
  selectedLevelId: string;
  totalStars: number;
  maxPossibleStars: number;
}

export function getDefaultUnlockedIds(): string[] {
  return getDefaultUnlockedLevelIds();
}

export function loadCampaignSnapshot(storage?: StorageLike | null): CampaignSnapshot {
  const save = loadUnifiedSave(storage);
  const allCampaignIds = getAllCampaignLevelIds();
  const unlocked = new Set<string>([
    ...getDefaultUnlockedIds(),
    ...save.progression.unlockedLevelIds,
  ]);
  const completed = new Set<string>(save.progression.completedLevelIds);

  // If a level is marked completed, guarantee the following level (across chapters) is unlocked.
  for (const id of completed) {
    const next = getNextCampaignLevel(id);
    if (next) unlocked.add(next.id);
  }

  let totalStars = 0;
  for (const id of allCampaignIds) {
    totalStars += save.progression.levelRecords[id]?.bestStars ?? 0;
  }

  return {
    unlockedLevelIds: Array.from(unlocked),
    completedLevelIds: Array.from(completed),
    levelRecords: { ...save.progression.levelRecords },
    classicRecord: { ...save.progression.classicRecord },
    selectedLevelId: save.progression.selectedLevelId,
    totalStars,
    maxPossibleStars: allCampaignIds.length * 3,
  };
}

export function isLevelUnlocked(levelId: string, storage?: StorageLike | null): boolean {
  const lvl = allLevelsRegistry.tryGet(levelId);
  if (!lvl || !lvl.isCampaign) return true;
  return loadCampaignSnapshot(storage).unlockedLevelIds.includes(levelId);
}

export function getLatestUnlockedCampaignLevelId(storage?: StorageLike | null): string {
  const snap = loadCampaignSnapshot(storage);
  const ordered = getAllCampaignLevelIds();
  if (ordered.length === 0) return snap.selectedLevelId;
  let latest = ordered[0];
  for (const id of ordered) {
    if (snap.unlockedLevelIds.includes(id)) {
      latest = id;
    }
  }
  return latest;
}

export function recordCampaignAttempt(levelId: string, storage?: StorageLike | null): LevelRecordV2 {
  const lvl = allLevelsRegistry.tryGet(levelId);
  const nowIso = new Date().toISOString();
  // Keep Classic mode attempts separate from campaign stage records.
  if (lvl && !lvl.isCampaign) {
    return loadUnifiedSave(storage).progression.classicRecord;
  }
  let updated!: LevelRecordV2;
  updateUnifiedSave((cur) => {
    const prev = cur.progression.levelRecords[levelId] ?? createEmptyLevelRecord(nowIso);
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
  const lvl = allLevelsRegistry.tryGet(levelId);
  const nowIso = new Date().toISOString();
  let record!: LevelRecordV2;
  let isNewBest = false;
  let unlockedNextLevelId: string | null = null;

  updateUnifiedSave((cur) => {
    if (lvl && !lvl.isCampaign) {
      const prev = cur.progression.classicRecord;
      isNewBest = stats.score > prev.bestScore && stats.score > 0;
      record = {
        attempts: prev.attempts + 1,
        victories: prev.victories + (victory ? 1 : 0),
        bestScore: Math.max(prev.bestScore, stats.score),
        bestTimeSec:
          victory && (prev.bestTimeSec === null || stats.totalTimeSec < prev.bestTimeSec)
            ? Number(stats.totalTimeSec.toFixed(1))
            : prev.bestTimeSec,
        bestHp: victory ? Math.max(prev.bestHp, stats.hpRemaining) : prev.bestHp,
        bestStars: 0,
        completed: prev.completed || victory,
        lastPlayedIso: nowIso,
      };
      cur.progression.classicRecord = record;
      return cur;
    }

    const prev = cur.progression.levelRecords[levelId] ?? createEmptyLevelRecord(nowIso);
    const starsEarned = lvl ? evaluateStarsForRun(lvl, stats.hpRemaining, stats.maxCombo, victory) : victory ? 1 : 0;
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
      bestStars: Math.max(prev.bestStars, starsEarned),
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
