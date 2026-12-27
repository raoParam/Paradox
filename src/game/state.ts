import type { GameSettings, GameStats, HighScoreEntry } from './types.ts';

const SCORES_KEY = 'paradox.highscores.v1';
const SETTINGS_KEY = 'paradox.settings.v1';
const MAX_HIGH_SCORES = 8;

export const DEFAULT_SETTINGS: GameSettings = {
  soundEnabled: true,
  volume: 0.7,
  screenShake: true,
  reducedMotion: false,
  leftHandedControls: false,
  vibrationEnabled: true,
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
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_SETTINGS.soundEnabled,
      volume:
        typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
          ? Math.max(0, Math.min(1, parsed.volume))
          : DEFAULT_SETTINGS.volume,
      screenShake:
        typeof parsed.screenShake === 'boolean'
          ? parsed.screenShake
          : DEFAULT_SETTINGS.screenShake,
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean'
          ? parsed.reducedMotion
          : DEFAULT_SETTINGS.reducedMotion,
      leftHandedControls:
        typeof parsed.leftHandedControls === 'boolean'
          ? parsed.leftHandedControls
          : DEFAULT_SETTINGS.leftHandedControls,
      vibrationEnabled:
        typeof parsed.vibrationEnabled === 'boolean'
          ? parsed.vibrationEnabled
          : DEFAULT_SETTINGS.vibrationEnabled,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota / privacy errors
  }
}

export function loadHighScores(): HighScoreEntry[] {
  const storage = safeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(SCORES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (e): e is HighScoreEntry =>
          e &&
          typeof e.score === 'number' &&
          typeof e.timelinesSurvived === 'number' &&
          typeof e.totalTimeSec === 'number'
      )
      .slice(0, MAX_HIGH_SCORES);
  } catch {
    return [];
  }
}

export function recordHighScore(stats: GameStats, victory: boolean): {
  entries: HighScoreEntry[];
  isNewBest: boolean;
} {
  const existing = loadHighScores();
  const prevBest = existing.length > 0 ? existing[0].score : 0;
  const entry: HighScoreEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    score: stats.score,
    timelinesSurvived: stats.timelinesSurvived,
    totalTimeSec: Number(stats.totalTimeSec.toFixed(1)),
    shardsCollected: stats.shardsCollectedTotal,
    clonesDisabled: stats.clonesDisabled,
    victory,
    dateIso: new Date().toISOString(),
  };

  const merged = [...existing, entry]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.victory !== a.victory) return b.victory ? 1 : -1;
      return b.totalTimeSec - a.totalTimeSec;
    })
    .slice(0, MAX_HIGH_SCORES);

  const storage = safeStorage();
  if (storage) {
    try {
      storage.setItem(SCORES_KEY, JSON.stringify(merged));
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
    storage.removeItem(SCORES_KEY);
  } catch {
    // ignore storage errors
  }
}
