import { BASELINE_LEVEL_ID } from '../content/levels.ts';
import { getDefaultOwnedCosmeticIds } from '../content/cosmetics.ts';
import { buildDefaultLayouts, type HudLayouts } from '../hudLayout.ts';
import { DEFAULT_SETTINGS, type CompactLobbyRecording } from '../state.ts';
import type { GameSettings, HighScoreEntry } from '../types.ts';

export const SAVE_SCHEMA_VERSION = 4;
export const UNIFIED_SAVE_KEY = 'paradox.save.v4';
export const V3_SAVE_KEY = 'paradox.save.v3';
export const V2_SAVE_KEY = 'paradox.save.v2';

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

export interface LevelRecordV2 {
  attempts: number;
  victories: number;
  bestScore: number;
  bestTimeSec: number | null;
  bestHp: number;
  bestStars: number; // 0..3
  completed: boolean;
  lastPlayedIso: string;
}

export interface PlayerProfileV3 {
  username: string;
  xp: number;
  totalPlaytimeSec: number;
  runsPlayed: number;
  victories: number;
  defeats: number;
  totalShards: number;
  totalStuns: number;
  totalNearMisses: number;
  maxCombo: number;
  totalTimelinesCleared: number;
}

export interface DailyLoginStateV3 {
  lastClaimDateKey: string | null;
  lastSeenDateKey: string | null;
  streak: number;
  totalClaims: number;
}

export interface ChrononTransaction {
  id: string;
  amount: number; // positive credit, negative debit (integer)
  balanceAfter: number;
  reason: string;
  category:
    | 'first_clear'
    | 'star_bonus'
    | 'milestone'
    | 'achievement'
    | 'daily_login'
    | 'streak_bonus'
    | 'classic'
    | 'purchase'
    | 'system';
  createdAtIso: string;
}

export interface EconomyStateV3 {
  /** Display-only recent ledger (capped at 60 rows). */
  transactions: ChrononTransaction[];
  /** Durable idempotency set — never truncated by display ledger slicing. */
  processedTxIds: string[];
  processedRunIds: string[];
  claimedRewardIds: string[];
}

export interface SaveProgressionV2 {
  selectedLevelId: string;
  selectedAvatarId: string | null;
  unlockedAchievementIds: string[];
  ownedCosmeticIds: string[];
  equippedCosmetics: Record<string, string>;
  wallet: Record<string, number>;
  unlockedLevelIds: string[];
  completedLevelIds: string[];
  levelRecords: Record<string, LevelRecordV2>;
  dailyRecords: Record<string, LevelRecordV2>;
  eventRecords: Record<string, LevelRecordV2>;
  classicRecord: LevelRecordV2;
  profile: PlayerProfileV3;
  dailyLogin: DailyLoginStateV3;
  economy: EconomyStateV3;
}

export interface SaveDataV4 {
  schemaVersion: 4;
  updatedAtIso: string;
  clearedHighScoresAtIso: string | null;
  settings: GameSettings;
  highScores: HighScoreEntry[];
  hudLayouts: HudLayouts;
  hints: SaveHintsV2;
  lastRecording: CompactLobbyRecording | null;
  progression: SaveProgressionV2;
}

/** Backwards-compatible aliases. */
export type SaveDataV3 = SaveDataV4;
export type SaveDataV2 = SaveDataV4;

export interface LegacySaveBundle {
  settings?: unknown;
  highScores?: unknown;
  hudLayouts?: unknown;
  hints?: unknown;
  lastRecording?: unknown;
}

export function createEmptyLevelRecord(nowIso = ''): LevelRecordV2 {
  return {
    attempts: 0,
    victories: 0,
    bestScore: 0,
    bestTimeSec: null,
    bestHp: 0,
    bestStars: 0,
    completed: false,
    lastPlayedIso: nowIso,
  };
}

export function createDefaultProfile(): PlayerProfileV3 {
  return {
    username: 'ECHO-01',
    xp: 0,
    totalPlaytimeSec: 0,
    runsPlayed: 0,
    victories: 0,
    defeats: 0,
    totalShards: 0,
    totalStuns: 0,
    totalNearMisses: 0,
    maxCombo: 0,
    totalTimelinesCleared: 0,
  };
}

export function createDefaultSaveData(nowIso = new Date().toISOString()): SaveDataV4 {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    updatedAtIso: nowIso,
    clearedHighScoresAtIso: null,
    settings: { ...DEFAULT_SETTINGS },
    highScores: [],
    hudLayouts: buildDefaultLayouts(DEFAULT_SETTINGS.leftHandedControls),
    hints: { rotationDismissed: false },
    lastRecording: null,
    progression: {
      selectedLevelId: BASELINE_LEVEL_ID,
      selectedAvatarId: null,
      unlockedAchievementIds: [],
      ownedCosmeticIds: getDefaultOwnedCosmeticIds(),
      equippedCosmetics: {},
      wallet: { chronons: 0 },
      unlockedLevelIds: [],
      completedLevelIds: [],
      levelRecords: {},
      dailyRecords: {},
      eventRecords: {},
      classicRecord: createEmptyLevelRecord(),
      profile: createDefaultProfile(),
      dailyLogin: {
        lastClaimDateKey: null,
        lastSeenDateKey: null,
        streak: 0,
        totalClaims: 0,
      },
      economy: {
        transactions: [],
        processedTxIds: [],
        processedRunIds: [],
        claimedRewardIds: [],
      },
    },
  };
}

function safeNonNegInt(v: unknown, fallback = 0): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return fallback;
  return Math.floor(Math.min(Number.MAX_SAFE_INTEGER, v));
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
    .slice(0, 12);
}

function mergeHighScores(
  primary: HighScoreEntry[],
  legacy: HighScoreEntry[],
  clearedAtIso: string | null
): HighScoreEntry[] {
  if (legacy.length === 0) return primary;
  const byId = new Map<string, HighScoreEntry>();
  for (const e of primary) {
    if (e && typeof e.id === 'string') byId.set(e.id, e);
  }
  const clearedMs = clearedAtIso ? Date.parse(clearedAtIso) : NaN;
  for (const e of legacy) {
    if (!e || typeof e.id !== 'string' || byId.has(e.id)) continue;
    if (Number.isFinite(clearedMs)) {
      const entryMs = Date.parse(e.dateIso);
      if (!Number.isFinite(entryMs) || entryMs <= clearedMs) continue;
    }
    byId.set(e.id, e);
  }
  return Array.from(byId.values())
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.victory !== a.victory) return b.victory ? 1 : -1;
      return b.totalTimeSec - a.totalTimeSec;
    })
    .slice(0, 12);
}

function sanitizeLevelRecord(raw: unknown): LevelRecordV2 {
  if (!raw || typeof raw !== 'object') return createEmptyLevelRecord();
  const r = raw as Partial<LevelRecordV2>;
  return {
    attempts: safeNonNegInt(r.attempts, 0),
    victories: safeNonNegInt(r.victories, 0),
    bestScore: typeof r.bestScore === 'number' && Number.isFinite(r.bestScore) && r.bestScore >= 0 ? r.bestScore : 0,
    bestTimeSec: typeof r.bestTimeSec === 'number' && Number.isFinite(r.bestTimeSec) && r.bestTimeSec >= 0 ? r.bestTimeSec : null,
    bestHp: safeNonNegInt(r.bestHp, 0),
    bestStars: Math.min(3, safeNonNegInt(r.bestStars, r.completed ? 1 : 0)),
    completed: Boolean(r.completed),
    lastPlayedIso: typeof r.lastPlayedIso === 'string' ? r.lastPlayedIso : '',
  };
}

function sanitizeLevelRecords(raw: unknown): Record<string, LevelRecordV2> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, LevelRecordV2> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    out[key] = sanitizeLevelRecord(val);
  }
  return out;
}

function sanitizeProfile(raw: unknown): PlayerProfileV3 {
  const base = createDefaultProfile();
  if (!raw || typeof raw !== 'object') return base;
  const p = raw as Partial<PlayerProfileV3>;
  const name = typeof p.username === 'string' ? p.username.trim().slice(0, 18) : base.username;
  return {
    username: name || base.username,
    xp: safeNonNegInt(p.xp, 0),
    totalPlaytimeSec:
      typeof p.totalPlaytimeSec === 'number' && Number.isFinite(p.totalPlaytimeSec) && p.totalPlaytimeSec >= 0
        ? p.totalPlaytimeSec
        : 0,
    runsPlayed: safeNonNegInt(p.runsPlayed, 0),
    victories: safeNonNegInt(p.victories, 0),
    defeats: safeNonNegInt(p.defeats, 0),
    totalShards: safeNonNegInt(p.totalShards, 0),
    totalStuns: safeNonNegInt(p.totalStuns, 0),
    totalNearMisses: safeNonNegInt(p.totalNearMisses, 0),
    maxCombo: safeNonNegInt(p.maxCombo, 0),
    totalTimelinesCleared: safeNonNegInt(p.totalTimelinesCleared, 0),
  };
}

function sanitizeWallet(raw: unknown): Record<string, number> {
  const out: Record<string, number> = { chronons: 0 };
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = Math.floor(Math.min(Number.MAX_SAFE_INTEGER, v));
    }
  }
  if (!('chronons' in out)) out.chronons = 0;
  return out;
}

function sanitizeEconomy(raw: unknown): EconomyStateV3 {
  if (!raw || typeof raw !== 'object') {
    return { transactions: [], processedTxIds: [], processedRunIds: [], claimedRewardIds: [] };
  }
  const e = raw as Partial<EconomyStateV3>;
  const txs = Array.isArray(e.transactions)
    ? e.transactions
        .filter(
          (t): t is ChrononTransaction =>
            Boolean(t) &&
            typeof t.id === 'string' &&
            typeof t.amount === 'number' &&
            Number.isFinite(t.amount) &&
            Number.isInteger(t.amount) &&
            typeof t.balanceAfter === 'number' &&
            Number.isFinite(t.balanceAfter) &&
            typeof t.reason === 'string'
        )
        .slice(0, 60)
    : [];
  // Seed durable processedTxIds from any existing display transactions as well (migration safety).
  const txIdSet = new Set<string>();
  if (Array.isArray(e.processedTxIds)) {
    for (const id of e.processedTxIds) if (typeof id === 'string') txIdSet.add(id);
  }
  for (const t of txs) txIdSet.add(t.id);

  const processedRunIds = Array.isArray(e.processedRunIds)
    ? Array.from(new Set(e.processedRunIds.filter((x): x is string => typeof x === 'string')))
    : [];
  const claimedRewardIds = Array.isArray(e.claimedRewardIds)
    ? Array.from(new Set(e.claimedRewardIds.filter((x): x is string => typeof x === 'string')))
    : [];
  return {
    transactions: txs,
    processedTxIds: Array.from(txIdSet),
    processedRunIds,
    claimedRewardIds,
  };
}

function sanitizeDailyLogin(raw: unknown): DailyLoginStateV3 {
  if (!raw || typeof raw !== 'object') {
    return { lastClaimDateKey: null, lastSeenDateKey: null, streak: 0, totalClaims: 0 };
  }
  const d = raw as Partial<DailyLoginStateV3>;
  return {
    lastClaimDateKey: typeof d.lastClaimDateKey === 'string' ? d.lastClaimDateKey : null,
    lastSeenDateKey: typeof d.lastSeenDateKey === 'string' ? d.lastSeenDateKey : null,
    streak: safeNonNegInt(d.streak, 0),
    totalClaims: safeNonNegInt(d.totalClaims, 0),
  };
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
 * Pure, backward-compatible migration runner converting v1, v2, v3, v4, or corrupt/unknown
 * payloads into a validated SaveDataV4 snapshot.
 */
export function migrateSaveData(
  raw: unknown,
  legacyFallback?: LegacySaveBundle,
  nowIso = new Date().toISOString()
): SaveDataV4 {
  const base = createDefaultSaveData(nowIso);

  if (raw && typeof raw === 'object') {
    const ver = (raw as { schemaVersion?: unknown }).schemaVersion;
    if (ver === 2 || ver === 3 || ver === 4) {
      const s = raw as Partial<SaveDataV4>;
      const prog = s.progression && typeof s.progression === 'object' ? s.progression : undefined;
      const ownedSet = new Set<string>(getDefaultOwnedCosmeticIds());
      if (Array.isArray(prog?.ownedCosmeticIds)) {
        for (const id of prog.ownedCosmeticIds) if (typeof id === 'string') ownedSet.add(id);
      }
      return {
        schemaVersion: SAVE_SCHEMA_VERSION,
        updatedAtIso: typeof s.updatedAtIso === 'string' ? s.updatedAtIso : nowIso,
        clearedHighScoresAtIso:
          typeof s.clearedHighScoresAtIso === 'string' ? s.clearedHighScoresAtIso : null,
        settings: sanitizeSettings(s.settings),
        highScores: sanitizeScores(s.highScores),
        hudLayouts:
          s.hudLayouts && typeof s.hudLayouts === 'object' && (s.hudLayouts as HudLayouts).version === 1
            ? (s.hudLayouts as HudLayouts)
            : base.hudLayouts,
        hints: {
          rotationDismissed: Boolean(s.hints?.rotationDismissed),
        },
        lastRecording: sanitizeRecording(s.lastRecording),
        progression: {
          selectedLevelId:
            typeof prog?.selectedLevelId === 'string' && prog.selectedLevelId
              ? prog.selectedLevelId
              : BASELINE_LEVEL_ID,
          selectedAvatarId: typeof prog?.selectedAvatarId === 'string' ? prog.selectedAvatarId : null,
          unlockedAchievementIds: Array.isArray(prog?.unlockedAchievementIds)
            ? Array.from(new Set(prog.unlockedAchievementIds.filter((id): id is string => typeof id === 'string')))
            : [],
          ownedCosmeticIds: Array.from(ownedSet),
          equippedCosmetics:
            prog?.equippedCosmetics && typeof prog.equippedCosmetics === 'object'
              ? { ...prog.equippedCosmetics }
              : {},
          wallet: sanitizeWallet(prog?.wallet),
          unlockedLevelIds: Array.isArray(prog?.unlockedLevelIds)
            ? Array.from(new Set(prog.unlockedLevelIds.filter((id): id is string => typeof id === 'string')))
            : [],
          completedLevelIds: Array.isArray(prog?.completedLevelIds)
            ? Array.from(new Set(prog.completedLevelIds.filter((id): id is string => typeof id === 'string')))
            : [],
          levelRecords: sanitizeLevelRecords(prog?.levelRecords),
          dailyRecords: sanitizeLevelRecords(prog?.dailyRecords),
          eventRecords: sanitizeLevelRecords(prog?.eventRecords),
          classicRecord: sanitizeLevelRecord(prog?.classicRecord),
          profile: sanitizeProfile(prog?.profile),
          dailyLogin: sanitizeDailyLogin(prog?.dailyLogin),
          economy: sanitizeEconomy(prog?.economy),
        },
      };
    }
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
    schemaVersion: SAVE_SCHEMA_VERSION,
    updatedAtIso: nowIso,
    clearedHighScoresAtIso: null,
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

function mergeLevelRecord(a: LevelRecordV2, b: LevelRecordV2): LevelRecordV2 {
  const newer = Date.parse(b.lastPlayedIso || '') > Date.parse(a.lastPlayedIso || '') ? b : a;
  const bestTime =
    a.bestTimeSec === null
      ? b.bestTimeSec
      : b.bestTimeSec === null
        ? a.bestTimeSec
        : Math.min(a.bestTimeSec, b.bestTimeSec);
  return {
    attempts: Math.max(a.attempts, b.attempts),
    victories: Math.max(a.victories, b.victories),
    bestScore: Math.max(a.bestScore, b.bestScore),
    bestTimeSec: bestTime,
    bestHp: Math.max(a.bestHp, b.bestHp),
    bestStars: Math.max(a.bestStars, b.bestStars),
    completed: a.completed || b.completed,
    lastPlayedIso: newer.lastPlayedIso,
  };
}

function mergeLevelRecordMaps(
  a: Record<string, LevelRecordV2>,
  b: Record<string, LevelRecordV2>
): Record<string, LevelRecordV2> {
  const out: Record<string, LevelRecordV2> = { ...a };
  for (const [k, v] of Object.entries(b)) {
    out[k] = out[k] ? mergeLevelRecord(out[k], v) : v;
  }
  return out;
}

/**
 * Reconciles two SaveDataV4 snapshots when an OTA rollback mirror (v3/v2) has been
 * updated more recently than v4, preserving newer settings, purchases, wallet, and progression.
 */
export function reconcileRollbackSaves(base: SaveDataV4, mirror: SaveDataV4): SaveDataV4 {
  const baseMs = Date.parse(base.updatedAtIso || '');
  const mirrorMs = Date.parse(mirror.updatedAtIso || '');
  const newer = Number.isFinite(mirrorMs) && (!Number.isFinite(baseMs) || mirrorMs > baseMs) ? mirror : base;
  const older = newer === mirror ? base : mirror;

  const unionStr = (x: string[], y: string[]) => Array.from(new Set([...x, ...y]));
  const clearedAt = newer.clearedHighScoresAtIso ?? older.clearedHighScoresAtIso;

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    updatedAtIso: newer.updatedAtIso,
    clearedHighScoresAtIso: clearedAt,
    settings: newer.settings,
    highScores: mergeHighScores(newer.highScores, older.highScores, clearedAt),
    hudLayouts: newer.hudLayouts,
    hints: {
      rotationDismissed: newer.hints.rotationDismissed || older.hints.rotationDismissed,
    },
    lastRecording: newer.lastRecording ?? older.lastRecording,
    progression: {
      selectedLevelId: newer.progression.selectedLevelId,
      selectedAvatarId: newer.progression.selectedAvatarId ?? older.progression.selectedAvatarId,
      unlockedAchievementIds: unionStr(
        newer.progression.unlockedAchievementIds,
        older.progression.unlockedAchievementIds
      ),
      ownedCosmeticIds: unionStr(
        newer.progression.ownedCosmeticIds,
        older.progression.ownedCosmeticIds
      ),
      equippedCosmetics: {
        ...older.progression.equippedCosmetics,
        ...newer.progression.equippedCosmetics,
      },
      wallet: {
        ...older.progression.wallet,
        ...newer.progression.wallet,
        // Never use Math.max here: a stale mirror with a pre-purchase balance must not restore spent Chronons.
        chronons: newer.progression.wallet.chronons ?? 0,
      },
      unlockedLevelIds: unionStr(
        newer.progression.unlockedLevelIds,
        older.progression.unlockedLevelIds
      ),
      completedLevelIds: unionStr(
        newer.progression.completedLevelIds,
        older.progression.completedLevelIds
      ),
      levelRecords: mergeLevelRecordMaps(
        older.progression.levelRecords,
        newer.progression.levelRecords
      ),
      dailyRecords: mergeLevelRecordMaps(
        older.progression.dailyRecords,
        newer.progression.dailyRecords
      ),
      eventRecords: mergeLevelRecordMaps(
        older.progression.eventRecords,
        newer.progression.eventRecords
      ),
      classicRecord: mergeLevelRecord(
        older.progression.classicRecord,
        newer.progression.classicRecord
      ),
      profile: {
        username: newer.progression.profile.username,
        xp: Math.max(newer.progression.profile.xp, older.progression.profile.xp),
        totalPlaytimeSec: Math.max(
          newer.progression.profile.totalPlaytimeSec,
          older.progression.profile.totalPlaytimeSec
        ),
        runsPlayed: Math.max(newer.progression.profile.runsPlayed, older.progression.profile.runsPlayed),
        victories: Math.max(newer.progression.profile.victories, older.progression.profile.victories),
        defeats: Math.max(newer.progression.profile.defeats, older.progression.profile.defeats),
        totalShards: Math.max(newer.progression.profile.totalShards, older.progression.profile.totalShards),
        totalStuns: Math.max(newer.progression.profile.totalStuns, older.progression.profile.totalStuns),
        totalNearMisses: Math.max(
          newer.progression.profile.totalNearMisses,
          older.progression.profile.totalNearMisses
        ),
        maxCombo: Math.max(newer.progression.profile.maxCombo, older.progression.profile.maxCombo),
        totalTimelinesCleared: Math.max(
          newer.progression.profile.totalTimelinesCleared,
          older.progression.profile.totalTimelinesCleared
        ),
      },
      dailyLogin:
        Date.parse(mirror.progression.dailyLogin.lastClaimDateKey ?? '') >
        Date.parse(base.progression.dailyLogin.lastClaimDateKey ?? '')
          ? mirror.progression.dailyLogin
          : newer.progression.dailyLogin,
      economy: {
        transactions: newer.progression.economy.transactions,
        processedTxIds: unionStr(
          newer.progression.economy.processedTxIds,
          older.progression.economy.processedTxIds
        ),
        processedRunIds: unionStr(
          newer.progression.economy.processedRunIds,
          older.progression.economy.processedRunIds
        ),
        claimedRewardIds: unionStr(
          newer.progression.economy.claimedRewardIds,
          older.progression.economy.claimedRewardIds
        ),
      },
    },
  };
}

export function loadUnifiedSave(storage?: StorageLike | null): SaveDataV4 {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!s) return createDefaultSaveData();
  try {
    const v4Raw = safeParse(s.getItem(UNIFIED_SAVE_KEY));
    const v3Raw = safeParse(s.getItem(V3_SAVE_KEY));
    const v2Raw = safeParse(s.getItem(V2_SAVE_KEY));
    const legacyScores = sanitizeScores(safeParse(s.getItem(LEGACY_KEYS.highScores)));
    const legacySettings = safeParse(s.getItem(LEGACY_KEYS.settings));
    const legacyLayouts = safeParse(s.getItem(LEGACY_KEYS.hudLayouts));
    const legacyHints = safeParse(s.getItem(LEGACY_KEYS.hints));
    const legacyRecording = safeParse(s.getItem(LEGACY_KEYS.recording));

    const validCandidates: Array<{ raw: Record<string, unknown>; migrated: SaveDataV4 }> = [];
    for (const [raw, ver] of [
      [v4Raw, 4],
      [v3Raw, 3],
      [v2Raw, 2],
    ] as const) {
      if (raw && typeof raw === 'object' && (raw as { schemaVersion?: unknown }).schemaVersion === ver) {
        validCandidates.push({
          raw: raw as Record<string, unknown>,
          migrated: migrateSaveData(raw),
        });
      }
    }

    if (validCandidates.length > 0) {
      let reconciled = validCandidates[0].migrated;
      for (let i = 1; i < validCandidates.length; i++) {
        reconciled = reconcileRollbackSaves(reconciled, validCandidates[i].migrated);
      }
      const primaryRaw = validCandidates[0].raw;
      if (legacyScores.length > 0) {
        reconciled.highScores = mergeHighScores(
          reconciled.highScores,
          legacyScores,
          reconciled.clearedHighScoresAtIso
        );
      }
      if (!('settings' in primaryRaw) && legacySettings) {
        reconciled.settings = sanitizeSettings(legacySettings);
      }
      if (
        !('hudLayouts' in primaryRaw) &&
        legacyLayouts &&
        typeof legacyLayouts === 'object' &&
        (legacyLayouts as HudLayouts).version === 1
      ) {
        reconciled.hudLayouts = legacyLayouts as HudLayouts;
      }
      return reconciled;
    }

    return migrateSaveData(null, {
      settings: legacySettings,
      highScores: legacyScores,
      hudLayouts: legacyLayouts,
      hints: legacyHints,
      lastRecording: legacyRecording,
    });
  } catch {
    return createDefaultSaveData();
  }
}

/**
 * Persists SaveDataV4 atomically and returns `true` only if the primary v4 key
 * was actually written. Best-effort mirrors v3 & v2 for OTA rollback safety.
 */
export function writeUnifiedSave(data: SaveDataV4, storage?: StorageLike | null): boolean {
  const s = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!s) return false;
  try {
    const validated = migrateSaveData(data);
    s.setItem(UNIFIED_SAVE_KEY, JSON.stringify(validated));
    try {
      s.setItem(V3_SAVE_KEY, JSON.stringify({ ...validated, schemaVersion: 3 }));
      s.setItem(V2_SAVE_KEY, JSON.stringify({ ...validated, schemaVersion: 2 }));
    } catch {
      // Secondary rollback mirrors are best-effort once primary v4 succeeded.
    }
    return true;
  } catch {
    return false;
  }
}

export function tryUpdateUnifiedSave(
  updater: (current: SaveDataV4) => SaveDataV4,
  storage?: StorageLike | null
): { ok: boolean; save: SaveDataV4 } {
  const current = loadUnifiedSave(storage);
  const next = updater(current);
  next.schemaVersion = SAVE_SCHEMA_VERSION;
  next.updatedAtIso = new Date().toISOString();
  const ok = writeUnifiedSave(next, storage);
  return { ok, save: next };
}

export function updateUnifiedSave(
  updater: (current: SaveDataV4) => SaveDataV4,
  storage?: StorageLike | null
): SaveDataV4 {
  return tryUpdateUnifiedSave(updater, storage).save;
}
