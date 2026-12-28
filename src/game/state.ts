import type { GameSettings, GameStats, HighScoreEntry, RecordedFrame, TimelineRecording } from './types.ts';
import { loadUnifiedSave, updateUnifiedSave } from './persistence/schema.ts';

const SCORES_KEY = 'paradox.highscores.v1';
const SETTINGS_KEY = 'paradox.settings.v1';
const LOBBY_RECORDING_KEY = 'paradox.last_recording.v1';
const MAX_HIGH_SCORES = 8;
const MAX_LOBBY_FRAMES = 900; // cap to 1 timeline (~15s @ 60Hz)
const LOBBY_SAMPLE_STRIDE = 2; // store @ 30Hz to keep localStorage lightweight (~25-40 KB)

export const DEFAULT_SETTINGS: GameSettings = {
  soundEnabled: true,
  volume: 0.7,
  screenShake: true,
  reducedMotion: false,
  leftHandedControls: false,
  vibrationEnabled: true,
  lowEffects: false,
};

function safeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadSettings(): GameSettings {
  const storage = safeStorage();
  if (!storage) return { ...DEFAULT_SETTINGS };
  return { ...loadUnifiedSave(storage).settings };
}

export function saveSettings(settings: GameSettings): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    // Dual-write legacy v1 key so OTA rollbacks remain compatible.
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    updateUnifiedSave((cur) => ({ ...cur, settings: { ...settings } }), storage);
  } catch {
    // ignore storage quota / privacy errors
  }
}

export function loadHighScores(): HighScoreEntry[] {
  const storage = safeStorage();
  if (!storage) return [];
  return loadUnifiedSave(storage).highScores.slice(0, MAX_HIGH_SCORES);
}

export function recordHighScore(
  stats: GameStats,
  victory: boolean,
  levelMeta?: { levelId?: string; levelName?: string; totalTimelines?: number }
): {
  entries: HighScoreEntry[];
  isNewBest: boolean;
} {
  const existing = loadHighScores();
  const storage = safeStorage();
  const save = storage ? loadUnifiedSave(storage) : null;
  const scoped = levelMeta?.levelId
    ? existing.filter((e) => e.levelId === levelMeta.levelId)
    : existing;
  const lbBest = scoped.length > 0 ? Math.max(...scoped.map((e) => e.score)) : 0;
  let persistentBest = 0;
  if (save && levelMeta?.levelId) {
    const id = levelMeta.levelId;
    persistentBest = Math.max(
      save.progression.levelRecords[id]?.bestScore ?? 0,
      save.progression.dailyRecords[id]?.bestScore ?? 0,
      save.progression.eventRecords[id]?.bestScore ?? 0,
      id === 'core-loop-v1' ? (save.progression.classicRecord?.bestScore ?? 0) : 0
    );
  }
  const prevBest = Math.max(lbBest, persistentBest);
  const entry: HighScoreEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    score: stats.score,
    timelinesSurvived: stats.timelinesSurvived,
    totalTimeSec: Number(stats.totalTimeSec.toFixed(1)),
    shardsCollected: stats.shardsCollectedTotal,
    clonesDisabled: stats.clonesDisabled,
    victory,
    dateIso: new Date().toISOString(),
    levelId: levelMeta?.levelId,
    levelName: levelMeta?.levelName,
    totalTimelines: levelMeta?.totalTimelines,
  };

  const merged = [...existing, entry]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.victory !== a.victory) return b.victory ? 1 : -1;
      return b.totalTimeSec - a.totalTimeSec;
    })
    .slice(0, MAX_HIGH_SCORES);

  if (storage) {
    try {
      storage.setItem(SCORES_KEY, JSON.stringify(merged));
      updateUnifiedSave((cur) => ({ ...cur, highScores: merged }), storage);
    } catch {
      // ignore storage errors
    }
  }

  return {
    entries: merged,
    isNewBest: stats.score > prevBest && stats.score > 0,
  };
}

export function clearHighScores(): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    const nowIso = new Date().toISOString();
    storage.removeItem(SCORES_KEY);
    updateUnifiedSave(
      (cur) => ({ ...cur, highScores: [], clearedHighScoresAtIso: nowIso }),
      storage
    );
  } catch {
    // ignore storage errors
  }
}

export interface CompactLobbyRecording {
  stride: number;
  frames: RecordedFrame[];
  savedAtIso: string;
}

/**
 * Persists a lightweight snapshot of a completed gameplay timeline for optional lobby replay.
 * Never affects real scoring, progression, or high scores.
 */
export function saveLastLobbyRecording(recording: TimelineRecording): void {
  const storage = safeStorage();
  if (!storage || !recording.frames || recording.frames.length < 180) return;
  try {
    const compacted: RecordedFrame[] = [];
    const limit = Math.min(recording.frames.length, MAX_LOBBY_FRAMES);
    for (let i = 0; i < limit; i += LOBBY_SAMPLE_STRIDE) {
      const f = recording.frames[i];
      // Carry forward dash/attack triggers that occurred inside the skipped stride window
      let dashTriggered = f.dashTriggered;
      let attackTriggered = f.attackTriggered;
      for (let j = 1; j < LOBBY_SAMPLE_STRIDE && i + j < limit; j++) {
        dashTriggered = dashTriggered || recording.frames[i + j].dashTriggered;
        attackTriggered = attackTriggered || recording.frames[i + j].attackTriggered;
      }
      compacted.push({
        tick: i,
        x: Math.round(f.x * 10) / 10,
        y: Math.round(f.y * 10) / 10,
        vx: Math.round(f.vx * 10) / 10,
        vy: Math.round(f.vy * 10) / 10,
        angle: Math.round(f.angle * 1000) / 1000,
        isDashing: f.isDashing,
        dashTriggered,
        attackTriggered,
      });
    }
    const payload: CompactLobbyRecording = {
      stride: LOBBY_SAMPLE_STRIDE,
      frames: compacted,
      savedAtIso: new Date().toISOString(),
    };
    storage.setItem(LOBBY_RECORDING_KEY, JSON.stringify(payload));
    updateUnifiedSave((cur) => ({ ...cur, lastRecording: payload }), storage);
  } catch {
    // ignore storage quota errors
  }
}

export function loadLastLobbyRecording(): CompactLobbyRecording | null {
  const storage = safeStorage();
  if (!storage) return null;
  return loadUnifiedSave(storage).lastRecording;
}
