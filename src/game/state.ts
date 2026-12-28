import type { GameSettings, GameStats, HighScoreEntry, RecordedFrame, TimelineRecording } from './types.ts';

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
      lowEffects:
        typeof parsed.lowEffects === 'boolean'
          ? parsed.lowEffects
          : DEFAULT_SETTINGS.lowEffects,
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
  } catch {
    // ignore storage quota errors
  }
}

export function loadLastLobbyRecording(): CompactLobbyRecording | null {
  const storage = safeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(LOBBY_RECORDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CompactLobbyRecording>;
    if (
      !parsed ||
      typeof parsed.stride !== 'number' ||
      parsed.stride < 1 ||
      parsed.stride > 6 ||
      !Array.isArray(parsed.frames) ||
      parsed.frames.length < 60
    ) {
      return null;
    }
    // Validate frame coordinates to guard against corrupted storage
    const validFrames = parsed.frames.filter(
      (f): f is RecordedFrame =>
        f &&
        typeof f.x === 'number' &&
        Number.isFinite(f.x) &&
        typeof f.y === 'number' &&
        Number.isFinite(f.y) &&
        typeof f.angle === 'number' &&
        Number.isFinite(f.angle)
    );
    if (validFrames.length < 60) return null;
    return {
      stride: parsed.stride,
      frames: validFrames,
      savedAtIso: typeof parsed.savedAtIso === 'string' ? parsed.savedAtIso : '',
    };
  } catch {
    return null;
  }
}
