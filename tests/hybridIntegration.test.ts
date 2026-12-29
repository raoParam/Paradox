import { describe, expect, it, vi } from 'vitest';
import {
  HybridUpdateCoordinator,
  type NativeDownloadProgress,
  type NativeReleaseManifest,
  type NativeUpdaterBridge,
} from '../src/game/hybridUpdate.ts';
import {
  computeBackupChecksum,
  exportProgressBackup,
  exportProgressBackupConfirmed,
  importProgressBackup,
  validateProgressBackup,
} from '../src/game/persistence/backup.ts';
import { createDefaultSaveData } from '../src/game/persistence/schema.ts';

const SHA = '1'.repeat(64);
const SIGNER = '2'.repeat(64);
const OLD_DEBUG_SIGNER = '9'.repeat(64);

function makeManifest(overrides: Partial<NativeReleaseManifest> = {}): NativeReleaseManifest {
  return {
    schemaVersion: 1,
    versionName: '1.1.3',
    versionCode: 2,
    apkUrl: 'https://github.com/raoParam/Paradox/releases/download/native-v1.1.3/PARADOX-v1.1.3-b2.apk',
    sha256: SHA,
    signerSha256: SIGNER,
    sizeBytes: 4_194_304,
    releaseNotes: 'Landscape launch and in-app updates.',
    releasedAt: '2026-12-29T10:00:00Z',
    ...overrides,
  };
}

function makeBridge(overrides: Partial<NativeUpdaterBridge> = {}) {
  let progressCb: ((p: NativeDownloadProgress) => void) | null = null;
  const bridge: NativeUpdaterBridge = {
    getAppInfo: vi.fn().mockResolvedValue({
      packageName: 'com.raoparam.paradox',
      versionName: '1.0.0',
      versionCode: 1,
      signerSha256: SIGNER,
      canInstallPackages: false,
    }),
    canRequestPackageInstalls: vi.fn().mockResolvedValue({ allowed: false }),
    openInstallPermissionSettings: vi.fn().mockResolvedValue(undefined),
    downloadAndVerifyApk: vi.fn().mockResolvedValue({
      filePath: '/data/cache/updates/PARADOX-1.1.3-2.apk',
      sha256: SHA,
      sizeBytes: 4_194_304,
      versionName: '1.1.3',
      versionCode: 2,
      canInstallPackages: false,
    }),
    cancelDownload: vi.fn().mockResolvedValue(undefined),
    installApk: vi.fn().mockResolvedValue(undefined),
    cleanupUpdates: vi.fn().mockResolvedValue(undefined),
    saveBackupFile: vi.fn().mockResolvedValue({
      fileName: 'paradox-backup-2026-12-29.json',
      location: 'Downloads/paradox-backup-2026-12-29.json',
      sizeBytes: 2048,
      method: 'downloads',
    }),
    addListener: vi.fn().mockImplementation(async (_event, cb) => {
      progressCb = cb;
      return { remove: vi.fn().mockResolvedValue(undefined) };
    }),
    ...overrides,
  };
  return {
    bridge,
    emitProgress: (p: NativeDownloadProgress) => progressCb?.(p),
  };
}

describe('HybridUpdateCoordinator end-to-end application update flow', () => {
  it('gracefully falls back when running on an older APK without NativeUpdaterPlugin', async () => {
    const { bridge } = makeBridge({
      getAppInfo: vi.fn().mockRejectedValue(new Error('UNIMPLEMENTED')),
    });
    const fetchSpy = vi.fn();
    const coord = new HybridUpdateCoordinator({
      isNative: true,
      bridge,
      fetchFn: fetchSpy as unknown as typeof fetch,
    });

    const outcome = await coord.checkForNativeUpdate({ manual: false });
    expect(outcome.status).toBe('bridge_unavailable');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('discovers update, honors Later dismissal on auto-check, and re-prompts on manual check', async () => {
    const { bridge } = makeBridge();
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => makeManifest({ versionCode: 2 }),
    }) as unknown as typeof fetch;

    const coord = new HybridUpdateCoordinator({
      isNative: true,
      bridge,
      fetchFn,
    });

    const first = await coord.checkForNativeUpdate({ manual: false });
    expect(first.status).toBe('available');
    if (first.status !== 'available') return;

    coord.dismissCurrent(first.controller.getVersionCode());

    const autoRetry = await coord.checkForNativeUpdate({ manual: false });
    expect(autoRetry.status).toBe('dismissed');

    const manualRetry = await coord.checkForNativeUpdate({ manual: true });
    expect(manualRetry.status).toBe('available');
  });

  it('runs cancel -> retry -> permission_required -> resume recheck -> install end-to-end', async () => {
    let callCount = 0;
    let cancelReject!: (err: Error) => void;
    const { bridge, emitProgress } = makeBridge({
      downloadAndVerifyApk: vi.fn().mockImplementation(() => {
        callCount += 1;
        if (callCount === 1) {
          return new Promise((_res, rej) => { cancelReject = rej; });
        }
        emitProgress({ receivedBytes: 2_097_152, totalBytes: 4_194_304, percent: 50 });
        emitProgress({ receivedBytes: 4_194_304, totalBytes: 4_194_304, percent: 100 });
        return Promise.resolve({
          filePath: '/data/cache/updates/PARADOX-1.1.3-2.apk',
          sha256: SHA,
          sizeBytes: 4_194_304,
          versionName: '1.1.3',
          versionCode: 2,
          canInstallPackages: false,
        });
      }),
      canRequestPackageInstalls: vi
        .fn()
        .mockResolvedValueOnce({ allowed: true }),
    });

    const seenPhases: string[] = [];
    const coord = new HybridUpdateCoordinator({
      isNative: true,
      bridge,
      fetchFn: vi.fn().mockResolvedValue({
        ok: true,
        json: async () => makeManifest(),
      }) as unknown as typeof fetch,
      onNativeState: (s) => seenPhases.push(s.phase),
    });

    const outcome = await coord.checkForNativeUpdate({ manual: true });
    expect(outcome.status).toBe('available');
    if (outcome.status !== 'available') return;

    const firstDownload = outcome.controller.startDownload();
    await Promise.resolve();
    await outcome.controller.cancel();
    cancelReject(new Error('Download cancelled.'));
    await firstDownload;
    expect(outcome.controller.getState().phase).toBe('cancelled');

    // Retry download -> lands in permission_required
    await outcome.controller.startDownload();
    expect(outcome.controller.getState().phase).toBe('permission_required');

    // Simulate returning from Android Install Unknown Apps settings with permission enabled
    await coord.recheckPermissionOnResume();
    expect(outcome.controller.getState().phase).toBe('ready_to_install');
    expect(bridge.installApk).toHaveBeenCalledWith({
      filePath: '/data/cache/updates/PARADOX-1.1.3-2.apk',
    });
    expect(seenPhases).toContain('cancelled');
    expect(seenPhases).toContain('permission_required');
    expect(seenPhases).toContain('ready_to_install');
  });

  it('surfaces signer_migration_required when old debug APK faces permanently signed release', async () => {
    const { bridge } = makeBridge({
      getAppInfo: vi.fn().mockResolvedValue({
        packageName: 'com.raoparam.paradox',
        versionName: '1.0.0',
        versionCode: 1,
        signerSha256: OLD_DEBUG_SIGNER,
        canInstallPackages: true,
      }),
    });
    const coord = new HybridUpdateCoordinator({
      isNative: true,
      bridge,
      fetchFn: vi.fn().mockResolvedValue({
        ok: true,
        json: async () => makeManifest({ signerSha256: SIGNER }),
      }) as unknown as typeof fetch,
    });

    const outcome = await coord.checkForNativeUpdate({ manual: false });
    expect(outcome.status).toBe('signer_migration_required');
  });

  it('prefers CORS-free native bridge fetchManifest over WebView fetch when available', async () => {
    const nativeFetch = vi.fn().mockResolvedValue({
      rawJson: JSON.stringify(makeManifest({ versionCode: 3 })),
      statusCode: 200,
    });
    const webFetch = vi.fn();
    const { bridge } = makeBridge({
      fetchManifest: nativeFetch,
    });
    const coord = new HybridUpdateCoordinator({
      isNative: true,
      bridge,
      fetchFn: webFetch as unknown as typeof fetch,
    });

    const outcome = await coord.checkForNativeUpdate({ manual: true });
    expect(outcome.status).toBe('available');
    expect(nativeFetch).toHaveBeenCalledTimes(1);
    expect(webFetch).not.toHaveBeenCalled();
  });
});

describe('confirmed backup export & strict import structure validation', () => {
  it('uses native saveBackupFile on Android and reports verified location', async () => {
    const { bridge } = makeBridge();
    const res = await exportProgressBackupConfirmed({
      isNative: true,
      nativeWriter: bridge,
      saveOverride: createDefaultSaveData(),
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.method).toBe('native_file');
      expect(res.location).toContain('Downloads/');
    }
    expect(bridge.saveBackupFile).toHaveBeenCalledTimes(1);
  });

  it('never fakes file download success on older native APKs without saveBackupFile', async () => {
    const res = await exportProgressBackupConfirmed({
      isNative: true,
      nativeWriter: null,
      saveOverride: createDefaultSaveData(),
    });
    // Without nativeWriter or clipboard in Node/older WebView, must honestly report failure with backupJson
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.backupJson).toBeTruthy();
      expect(res.message).toContain('Could not confirm a saved file');
    }
  });

  it('rejects backups missing required save sections even when checksum matches', () => {
    const broken = {
      settings: {},
      // missing highScores array, hudLayouts, hints, progression
    };
    const json = JSON.stringify({
      format: 'paradox-save-backup',
      formatVersion: 1,
      exportedAtIso: new Date().toISOString(),
      appVersion: '1.1.2',
      saveSchemaVersion: 4,
      checksum: computeBackupChecksum(JSON.stringify(broken)),
      save: broken,
    });
    const res = validateProgressBackup(json);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('invalid_format');
  });

  it('preserves full settings object on import so runtime settings refresh cleanly', () => {
    const save = createDefaultSaveData();
    save.settings.volume = 0.35;
    save.settings.reducedMotion = true;
    save.settings.leftHandedControls = true;

    const json = exportProgressBackup(save);
    let restoredSettings = null as typeof save.settings | null;
    const res = importProgressBackup(json, (next) => {
      restoredSettings = next.settings;
      return true;
    });
    expect(res.ok).toBe(true);
    expect(restoredSettings?.volume).toBe(0.35);
    expect(restoredSettings?.reducedMotion).toBe(true);
    expect(restoredSettings?.leftHandedControls).toBe(true);
  });
});
