import { BASELINE_LEVEL_ID } from '../content/levels.ts';
import { buildDefaultLayouts, type HudLayouts } from '../hudLayout.ts';
import { DEFAULT_SETTINGS, type CompactLobbyRecording } from '../state.ts';
import type { GameSettings, HighScoreEntry } from '../types.ts';

export const SAVE_SCHEMA_VERSION = 2;
export const UNIFIED_SAVE_KEY = 'paradox.save.v2';

// Legacy v1 keys kept intact for backward compatibility & safe OTA rollback.
export const LEGACY_KEYS = {
  settings: 'paradox.settings.v1',
  highScores: 'paradox.highscores.v1',
  recording: 'paradox.last_recording.v1',
  hudLayouts: 'paradox.hud_layout.v1',
  hints: 'paradox.hints.v1',
} as const;

export interface SaveHintsV2 {
  rotationDismissed: boolean;
}

export interface SaveProgressionV2 {
  selectedLevelId: string;
  selectedAvatarId: string | null;
  unlockedAchievementIds: string[];
  equippedCosmetics: Record<string, string>;
  wallet: Record<string, number>;
}

export interface SaveDataV2 {
  schemaVersion: 2;
  updatedAtIso: string;
  settings: GameSettings;
  highScores: HighScoreEntry[];
  hudLayouts: HudLayouts;
  hints: SaveHintsV2;
  lastRecording: CompactLobbyRecording | null;
  progression: SaveProgressionV2;
}

export interface LegacySaveBundle {
  settings?: unknown;
  highScores?: unknown;
  hudLayouts?: unknown;
  hints?: unknown;
  lastRecording?: unknown;
}

export function createDefaultSaveData(nowIso = new Date().toISOString()): SaveDataV2 {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    updatedAtIso: nowIso,
    settings: { ...DEFAULT_SETTINGS },
    highScores: [],
    hudLayouts: buildDefaultLayouts(DEFAULT_SETTINGS.leftHandedControls),
    hints: { rotationDismissed: false },
    lastRecording: null,
    progression: {
      selectedLevelId: BASELINE_LEVEL_ID,
      selectedAvatarId: null,
      unlockedAchievementIds: [],
      equippedCosmetics: {},
      wallet: {},
    },
  };
}

function sanitizeSettings(raw: unknown): GameSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
  const p = raw as Partial<GameSettings>;
  return {
    soundEnabled: typeof p.soundEnabled === 'boolean' ? p.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    volume: typeof p.volume === 'number' && Number.isFinite(p.volume) ? Math.max(0, Math.min(1, p.volume)) : DEFAULT_SETTINGS.volume,
    screenShake: typeof p.screenShake === 'boolean' ? p.screenShake : DEFAULT_SETTINGS.screenShake,
    reducedMotion: typeof p.reducedMotion === 'boolean' ? p.reducedMotion : DEFAULT_SETTINGS.reducedMotion,
    leftHandedControls: typeof p.leftHandedControls === 'boolean' ? p.leftHandedControls : DEFAULT_SETTINGS.leftHandedControls,
    vibrationEnabled: typeof p.vibrationEnabled === 'boolean' ? p.vibrationEnabled : DEFAULT_SETTINGS.vibrationEnabled,
    lowEffects: typeof p.lowEffects === 'boolean' ? p.lowEffects : DEFAULT_SETTINGS.lowEffects,
  };
}

function sanitizeScores(raw: unknown): HighScoreEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (e): e is HighScoreEntry =>
        Boolean(e) &&
        typeof e.score === 'number' &&
        Number.isFinite(e.score) &&
        typeof e.timelinesSurvived === 'number' &&
        typeof e.totalTimeSec === 'number'
    )
    .slice(0, 8);
}

function sanitizeRecording(raw: unknown): CompactLobbyRecording | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<CompactLobbyRecording>;
  if (
    typeof r.stride !== 'number' ||
    r.stride < 1 ||
    r.stride > 6 ||
    !Array.isArray(r.frames) ||
    r.frames.length < 60
  ) {
    return null;
  }
  const validFrames = r.frames.filter(
    (f) =>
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
    stride: r.stride,
    frames: validFrames,
    savedAtIso: typeof r.savedAtIso === 'string' ? r.savedAtIso : '',
  };
}

/**
 * Pure, backward-compatible migration runner converting either:
 * - legacy unversioned v1 localStorage payloads (`LegacySaveBundle`), or
 * - a previously persisted v2 snapshot, or
 * - corrupt / partial / unknown-future data
 * into a validated SaveDataV2 snapshot without throwing.
 */
export function migrateSaveData(
  raw: unknown,
  legacyFallback?: LegacySaveBundle,
  nowIso = new Date().toISOString()
): SaveDataV2 {
  const base = createDefaultSaveData(nowIso);

  // Version 2 payload path
  if (raw && typeof raw === 'object' && (raw as { schemaVersion?: unknown }).schemaVersion === 2) {
    const v2 = raw as Partial<SaveDataV2>;
    const prog = v2.progression && typeof v2.progression === 'object' ? v2.progression : undefined;
    return {
      schemaVersion: 2,
      updatedAtIso: typeof v2.updatedAtIso === 'string' ? v2.updatedAtIso : nowIso,
      settings: sanitizeSettings(v2.settings),
      highScores: sanitizeScores(v2.highScores),
      hudLayouts:
        v2.hudLayouts && typeof v2.hudLayouts === 'object' && (v2.hudLayouts as HudLayouts).version === 1
          ? (v2.hudLayouts as HudLayouts)
          : base.hudLayouts,
      hints: {
        rotationDismissed: Boolean(v2.hints?.rotationDismissed),
      },
      lastRecording: sanitizeRecording(v2.lastRecording),
      progression: {
        selectedLevelId:
          typeof prog?.selectedLevelId === 'string' && prog.selectedLevelId
            ? prog.selectedLevelId
            : BASELINE_LEVEL_ID,
        selectedAvatarId: typeof prog?.selectedAvatarId === 'string' ? prog.selectedAvatarId : null,
        unlockedAchievementIds: Array.isArray(prog?.unlockedAchievementIds)
          ? prog.unlockedAchievementIds.filter((id): id is string => typeof id === 'string')
          : [],
        equippedCosmetics:
          prog?.equippedCosmetics && typeof prog.equippedCosmetics === 'object'
            ? { ...prog.equippedCosmetics }
            : {},
        wallet: prog?.wallet && typeof prog.wallet === 'object' ? { ...prog.wallet } : {},
      },
    };
  }

  // Legacy v1 bundle migration path
  const src: LegacySaveBundle =
    legacyFallback ?? (raw && typeof raw === 'object' ? (raw as LegacySaveBundle) : {});
  const settings = sanitizeSettings(src.settings);
  const hintsObj = src.hints && typeof src.hints === 'object' ? (src.hints as { rotationDismissed?: boolean }) : {};
  const defaultLayouts = buildDefaultLayouts(settings.leftHandedControls);
  const hudLayouts =
    src.hudLayouts && typeof src.hudLayouts === 'object' && (src.hudLayouts as HudLayouts).version === 1
      ? (src.hudLayouts as HudLayouts)
      : defaultLayouts;

  return {
    schemaVersion: 2,
    updatedAtIso: nowIso,
    settings,
    highScores: sanitizeScores(src.highScores),
    hudLayouts,
    hints: {
      rotationDismissed: Boolean(hintsObj.rotationDismissed),
    },
    lastRecording: sanitizeRecording(src.lastRecording),
    progression: base.progression,
  };
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function safeParse(raw: string | null): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * Reads unified v2 save if present; otherwise migrates seamlessly from existing v1 keys
 * while leaving all v1 keys untouched for rollback safety.
 */
export function loadUnifiedSave(storage?: StorageLike | null): SaveDataV2 {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!s) return createDefaultSaveData();
  try {
    const v2Raw = safeParse(s.getItem(UNIFIED_SAVE_KEY));
    if (v2Raw && typeof v2Raw === 'object' && (v2Raw as { schemaVersion?: unknown }).schemaVersion === 2) {
      return migrateSaveData(v2Raw);
    }
    const legacy: LegacySaveBundle = {
      settings: safeParse(s.getItem(LEGACY_KEYS.settings)),
      highScores: safeParse(s.getItem(LEGACY_KEYS.highScores)),
      hudLayouts: safeParse(s.getItem(LEGACY_KEYS.hudLayouts)),
      hints: safeParse(s.getItem(LEGACY_KEYS.hints)),
      lastRecording: safeParse(s.getItem(LEGACY_KEYS.recording)),
    };
    return migrateSaveData(null, legacy);
  } catch {
    return createDefaultSaveData();
  }
}

export function writeUnifiedSave(data: SaveDataV2, storage?: StorageLike | null): void {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!s) return;
  try {
    const validated = migrateSaveData(data);
    s.setItem(UNIFIED_SAVE_KEY, JSON.stringify(validated));
  } catch {
    // ignore storage quota errors
  }
}

export function updateUnifiedSave(
  updater: (current: SaveDataV2) => SaveDataV2,
  storage?: StorageLike | null
): SaveDataV2 {
  const current = loadUnifiedSave(storage);
  const next = updater(current);
  next.schemaVersion = SAVE_SCHEMA_VERSION;
  next.updatedAtIso = new Date().toISOString();
  writeUnifiedSave(next, storage);
  return next;
}
