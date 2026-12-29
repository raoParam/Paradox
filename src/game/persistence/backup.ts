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
  | {
      ok: false;
      reason:
        | 'invalid_json'
        | 'invalid_format'
        | 'unsupported_schema'
        | 'checksum_mismatch'
        | 'persistence_failed';
      message: string;
    };

export type BackupExportResult =
  | {
      ok: true;
      method: 'native_file' | 'clipboard' | 'browser_download';
      filename: string;
      detail: string;
      location?: string;
    }
  | {
      ok: false;
      message: string;
      backupJson?: string;
    };

export interface NativeBackupWriter {
  saveBackupFile(options: { fileName: string; content: string }): Promise<{
    fileName: string;
    location: string;
    sizeBytes: number;
    method: string;
  }>;
}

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

function isValidSaveStructure(save: Record<string, unknown>): boolean {
  if (!isPlainObject(save.settings)) return false;
  if (!Array.isArray(save.highScores)) return false;
  if (!isPlainObject(save.hudLayouts)) return false;
  if (!isPlainObject(save.hints)) return false;
  if (!isPlainObject(save.progression)) return false;

  const prog = save.progression;
  if (!isPlainObject(prog.profile)) return false;
  if (!isPlainObject(prog.wallet)) return false;
  if (!isPlainObject(prog.equippedCosmetics)) return false;
  if (!Array.isArray(prog.ownedCosmeticIds)) return false;
  if (!Array.isArray(prog.unlockedLevelIds)) return false;
  if (!Array.isArray(prog.completedLevelIds)) return false;
  if (typeof prog.profile.username !== 'string') return false;
  if (typeof prog.profile.xp !== 'number' || !Number.isFinite(prog.profile.xp)) return false;
  return true;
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

  if (!isPlainObject(parsed.save) || !isValidSaveStructure(parsed.save)) {
    return {
      ok: false,
      reason: 'invalid_format',
      message: 'Backup structure is incomplete or corrupted.',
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

/**
 * Exports a persistent backup with honest confirmation:
 * - On native Android with NativeUpdater: writes to persistent Downloads storage and verifies byte count.
 * - On older native APKs without the bridge: NEVER claims fake <a download> success; falls back to clipboard or returns raw JSON.
 * - On standard web browsers: initiates a file download.
 */
export async function exportProgressBackupConfirmed(options: {
  isNative: boolean;
  nativeWriter?: NativeBackupWriter | null;
  saveOverride?: SaveDataV4;
}): Promise<BackupExportResult> {
  const json = exportProgressBackup(options.saveOverride);
  const datePart = new Date().toISOString().slice(0, 10);
  const filename = `paradox-backup-${datePart}.json`;

  if (options.isNative) {
    if (options.nativeWriter) {
      try {
        const res = await options.nativeWriter.saveBackupFile({
          fileName: filename,
          content: json,
        });
        if (res && res.sizeBytes > 0) {
          return {
            ok: true,
            method: 'native_file',
            filename: res.fileName || filename,
            location: res.location,
            detail: `Saved backup to ${res.location}`,
          };
        }
      } catch {
        // Fall through to clipboard fallback — never lie about file save success
      }
    }

    if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(json);
        return {
          ok: true,
          method: 'clipboard',
          filename,
          detail: 'File export unavailable on this app version. Backup copied to clipboard — save it in a note before reinstalling.',
        };
      } catch {
        // Clipboard denied — return JSON explicitly so UI can surface it
      }
    }

    return {
      ok: false,
      message: 'Could not confirm a saved file on this device. Copy the backup text below before reinstalling.',
      backupJson: json,
    };
  }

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
    return {
      ok: true,
      method: 'browser_download',
      filename,
      detail: `Download started: ${filename}`,
    };
  }

  return {
    ok: false,
    message: 'Export is unavailable in this environment.',
    backupJson: json,
  };
}
