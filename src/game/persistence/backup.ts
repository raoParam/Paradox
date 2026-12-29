import { APP_VERSION } from '../version.ts';
import {
  SAVE_SCHEMA_VERSION,
  loadUnifiedSave,
  writeUnifiedSave,
  type SaveDataV4,
} from './schema.ts';

export const BACKUP_FORMAT_ID = 'paradox-save-backup';
export const BACKUP_FORMAT_VERSION = 1;

export interface ProgressBackupEnvelope {
  format: typeof BACKUP_FORMAT_ID;
  formatVersion: typeof BACKUP_FORMAT_VERSION;
  exportedAtIso: string;
  appVersion: string;
  saveSchemaVersion: number;
  checksum: string;
  save: SaveDataV4;
}

export type BackupImportResult =
  | { ok: true; exportedAtIso: string; appVersion: string; save: SaveDataV4 }
  | { ok: false; reason: 'invalid_json' | 'invalid_format' | 'unsupported_schema' | 'checksum_mismatch' | 'persistence_failed'; message: string };

/**
 * Deterministic 64-bit hex integrity checksum (dual FNV-1a mix) that works identically
 * in browsers, Android WebView, and Node/Vitest without async crypto requirements.
 */
export function computeBackupChecksum(payload: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h1 >>> 16) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Exports current unified save data wrapped in a checksummed backup envelope. */
export function exportProgressBackup(saveOverride?: SaveDataV4): string {
  const save = saveOverride ?? loadUnifiedSave();
  const canonicalSaveJson = JSON.stringify(save);
  const envelope: ProgressBackupEnvelope = {
    format: BACKUP_FORMAT_ID,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAtIso: new Date().toISOString(),
    appVersion: APP_VERSION,
    saveSchemaVersion: save.schemaVersion,
    checksum: computeBackupChecksum(canonicalSaveJson),
    save,
  };
  return JSON.stringify(envelope, null, 2);
}

/** Strictly validates a backup JSON string without modifying stored progress. */
export function validateProgressBackup(rawJson: string): BackupImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      reason: 'invalid_json',
      message: 'That file is not a valid PARADOX backup.',
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      reason: 'invalid_format',
      message: 'Backup format is invalid.',
    };
  }

  if (parsed.format !== BACKUP_FORMAT_ID || parsed.formatVersion !== BACKUP_FORMAT_VERSION) {
    return {
      ok: false,
      reason: 'invalid_format',
      message: 'Unrecognized backup file format.',
    };
  }

  if (
    typeof parsed.saveSchemaVersion !== 'number' ||
    parsed.saveSchemaVersion < 1 ||
    parsed.saveSchemaVersion > SAVE_SCHEMA_VERSION
  ) {
    return {
      ok: false,
      reason: 'unsupported_schema',
      message: 'This backup was created by an incompatible version of PARADOX.',
    };
  }

  if (!isPlainObject(parsed.save) || !isPlainObject(parsed.save.progression)) {
    return {
      ok: false,
      reason: 'invalid_format',
      message: 'Backup is missing progress data.',
    };
  }

  const canonicalSaveJson = JSON.stringify(parsed.save);
  const expectedChecksum = computeBackupChecksum(canonicalSaveJson);
  if (typeof parsed.checksum !== 'string' || parsed.checksum !== expectedChecksum) {
    return {
      ok: false,
      reason: 'checksum_mismatch',
      message: 'Backup failed integrity check (file was modified or corrupted).',
    };
  }

  return {
    ok: true,
    exportedAtIso: typeof parsed.exportedAtIso === 'string' ? parsed.exportedAtIso : '',
    appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : 'unknown',
    save: parsed.save as unknown as SaveDataV4,
  };
}

/**
 * Validates and imports a progress backup JSON string.
 * Existing saved progress is never cleared or modified if validation fails.
 */
export function importProgressBackup(
  rawJson: string,
  persistFn: (save: SaveDataV4) => boolean = writeUnifiedSave
): BackupImportResult {
  const checked = validateProgressBackup(rawJson);
  if (!checked.ok) return checked;

  const normalized: SaveDataV4 = {
    ...checked.save,
    updatedAtIso: new Date().toISOString(),
  };

  const saved = persistFn(normalized);
  if (!saved) {
    return {
      ok: false,
      reason: 'persistence_failed',
      message: 'Could not save imported progress on this device.',
    };
  }

  return {
    ok: true,
    exportedAtIso: checked.exportedAtIso,
    appVersion: checked.appVersion,
    save: normalized,
  };
}

/** Triggers a browser/WebView JSON file download for the player's progress backup. */
export function downloadProgressBackupFile(): { filename: string; json: string } {
  const json = exportProgressBackup();
  const datePart = new Date().toISOString().slice(0, 10);
  const filename = `paradox-backup-${datePart}.json`;
  if (typeof document !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return { filename, json };
}
