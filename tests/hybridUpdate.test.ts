import { describe, expect, it, vi } from 'vitest';
import {
  NativeUpdateController,
  evaluateNativeUpdate,
  validateNativeManifest,
  type NativeDownloadProgress,
  type NativeReleaseManifest,
  type NativeUpdaterBridge,
} from '../src/game/hybridUpdate.ts';
import {
  exportProgressBackup,
  importProgressBackup,
  validateProgressBackup,
} from '../src/game/persistence/backup.ts';
import { createDefaultSaveData } from '../src/game/persistence/schema.ts';

const VALID_SHA = 'a'.repeat(64);
const VALID_SIGNER = 'b'.repeat(64);
const OTHER_SIGNER = 'c'.repeat(64);

function makeValidManifest(overrides: Partial<NativeReleaseManifest> = {}): NativeReleaseManifest {
  return {
    schemaVersion: 1,
    versionName: '1.1.3',
    versionCode: 2,
    apkUrl: 'https://github.com/raoParam/Paradox/releases/download/native-v1.1.3/PARADOX-v1.1.3-b2.apk',
    sha256: VALID_SHA,
    signerSha256: VALID_SIGNER,
    sizeBytes: 5_242_880,
    releaseNotes: 'Native landscape launch & in-app updater.',
    releasedAt: '2026-12-29T10:00:00Z',
    ...overrides,
  };
}

function makeMockBridge(overrides: Partial<NativeUpdaterBridge> = {}) {
  let progressCb: ((p: NativeDownloadProgress) => void) | null = null;
  const bridge: NativeUpdaterBridge = {
    getAppInfo: vi.fn().mockResolvedValue({
      packageName: 'com.raoparam.paradox',
      versionName: '1.0.0',
      versionCode: 1,
      signerSha256: VALID_SIGNER,
      canInstallPackages: true,
    }),
    canRequestPackageInstalls: vi.fn().mockResolvedValue({ allowed: true }),
    openInstallPermissionSettings: vi.fn().mockResolvedValue(undefined),
    downloadAndVerifyApk: vi.fn().mockResolvedValue({
      filePath: '/data/cache/updates/PARADOX-1.1.3-2.apk',
      sha256: VALID_SHA,
      sizeBytes: 5_242_880,
      versionName: '1.1.3',
      versionCode: 2,
      canInstallPackages: true,
    }),
    cancelDownload: vi.fn().mockResolvedValue(undefined),
    installApk: vi.fn().mockResolvedValue(undefined),
    cleanupUpdates: vi.fn().mockResolvedValue(undefined),
    saveBackupFile: vi.fn().mockResolvedValue({
      fileName: 'paradox-backup.json',
      location: 'Downloads/paradox-backup.json',
      sizeBytes: 1024,
      method: 'downloads',
    }),
    addListener: vi.fn().mockImplementation(async (_name, cb) => {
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

describe('hybrid native update manifest validation', () => {
  it('accepts a valid GitHub Release APK manifest', () => {
    const parsed = validateNativeManifest(makeValidManifest());
    expect(parsed).not.toBeNull();
    expect(parsed?.versionCode).toBe(2);
    expect(parsed?.sha256).toBe(VALID_SHA);
  });

  it('rejects non-HTTPS URLs, untrusted hosts, and non-APK assets', () => {
    expect(
      validateNativeManifest(makeValidManifest({ apkUrl: 'http://github.com/raoParam/Paradox/releases/download/x/a.apk' }))
    ).toBeNull();
    expect(
      validateNativeManifest(makeValidManifest({ apkUrl: 'https://evil.example.com/a.apk' }))
    ).toBeNull();
    expect(
      validateNativeManifest(makeValidManifest({ apkUrl: 'https://github.com/raoParam/Paradox/releases/download/x/a.zip' }))
    ).toBeNull();
  });

  it('rejects malformed checksums or signer fingerprints', () => {
    expect(validateNativeManifest(makeValidManifest({ sha256: 'short' }))).toBeNull();
    expect(validateNativeManifest(makeValidManifest({ signerSha256: 'xyz' }))).toBeNull();
  });

  it('detects available update, up-to-date, and signer migration mismatch', () => {
    const m = makeValidManifest({ versionCode: 3 });
    expect(evaluateNativeUpdate(m, 3, VALID_SIGNER).status).toBe('none');
    expect(evaluateNativeUpdate(m, 4, VALID_SIGNER).status).toBe('none');
    expect(evaluateNativeUpdate(m, 2, VALID_SIGNER).status).toBe('available');
    expect(evaluateNativeUpdate(m, 2, OTHER_SIGNER).status).toBe('signer_migration_required');
  });
});

describe('NativeUpdateController lifecycle', () => {
  it('streams progress, verifies, and reaches ready_to_install when permission granted', async () => {
    const phases: string[] = [];
    const { bridge, emitProgress } = makeMockBridge({
      downloadAndVerifyApk: vi.fn().mockImplementation(async () => {
        emitProgress({ receivedBytes: 1024, totalBytes: 2048, percent: 50 });
        emitProgress({ receivedBytes: 2048, totalBytes: 2048, percent: 100 });
        return {
          filePath: '/data/cache/updates/PARADOX-1.1.3-2.apk',
          sha256: VALID_SHA,
          sizeBytes: 2048,
          versionName: '1.1.3',
          versionCode: 2,
          canInstallPackages: true,
        };
      }),
    });

    const ctrl = new NativeUpdateController(bridge, makeValidManifest(), (s) => phases.push(s.phase));
    await ctrl.startDownload();

    expect(phases).toEqual(['downloading', 'downloading', 'verifying', 'ready_to_install']);
    await ctrl.confirmInstall();
    expect(bridge.installApk).toHaveBeenCalledWith({
      filePath: '/data/cache/updates/PARADOX-1.1.3-2.apk',
    });
  });

  it('handles download cancellation cleanly', async () => {
    let rejectFn!: (err: Error) => void;
    const { bridge } = makeMockBridge({
      downloadAndVerifyApk: vi.fn().mockImplementation(
        () => new Promise((_, reject) => { rejectFn = reject; })
      ),
    });

    const ctrl = new NativeUpdateController(bridge, makeValidManifest(), () => {});
    const p = ctrl.startDownload();
    await Promise.resolve();
    await ctrl.cancel();
    rejectFn(new Error('Download cancelled.'));
    await p;

    expect(bridge.cancelDownload).toHaveBeenCalledTimes(1);
    expect(ctrl.getState().phase).toBe('cancelled');
  });

  it('handles interrupted downloads and invalid signatures with error state', async () => {
    const { bridge } = makeMockBridge({
      downloadAndVerifyApk: vi
        .fn()
        .mockRejectedValueOnce(new Error('Download interrupted. Check your connection and try again.'))
        .mockRejectedValueOnce(new Error('Update signing certificate does not match expected key.')),
    });

    const ctrl = new NativeUpdateController(bridge, makeValidManifest(), () => {});
    await ctrl.startDownload();
    expect(ctrl.getState().phase).toBe('error');
    expect(ctrl.getState().errorMessage).toContain('interrupted');

    await ctrl.startDownload();
    expect(ctrl.getState().phase).toBe('error');
    expect(ctrl.getState().errorMessage).toContain('signing certificate');
  });

  it('handles missing install permission and allows recheck to install', async () => {
    const canInstall = vi
      .fn()
      .mockResolvedValueOnce({ allowed: false })
      .mockResolvedValueOnce({ allowed: true });

    const { bridge } = makeMockBridge({
      downloadAndVerifyApk: vi.fn().mockResolvedValue({
        filePath: '/data/cache/updates/PARADOX-1.1.3-2.apk',
        sha256: VALID_SHA,
        sizeBytes: 5_242_880,
        versionName: '1.1.3',
        versionCode: 2,
        canInstallPackages: false,
      }),
      canRequestPackageInstalls: canInstall,
    });

    const ctrl = new NativeUpdateController(bridge, makeValidManifest(), () => {});
    await ctrl.startDownload();
    expect(ctrl.getState().phase).toBe('permission_required');

    await ctrl.recheckPermissionAndInstall();
    expect(bridge.installApk).not.toHaveBeenCalled();

    await ctrl.recheckPermissionAndInstall();
    expect(bridge.installApk).toHaveBeenCalledTimes(1);
  });
});

describe('save progress export/import backup', () => {
  it('round-trips a unified save with full data preservation', () => {
    const save = createDefaultSaveData();
    save.progression.profile.username = 'PARAM_ACE';
    save.progression.wallet.chronons = 1250;
    save.progression.completedLevelIds.push('ch1-01', 'ch1-02');

    const json = exportProgressBackup(save);
    let persisted: typeof save | null = null;
    const res = importProgressBackup(json, (next) => {
      persisted = next;
      return true;
    });

    expect(res.ok).toBe(true);
    expect(persisted?.progression.profile.username).toBe('PARAM_ACE');
    expect(persisted?.progression.wallet.chronons).toBe(1250);
    expect(persisted?.progression.completedLevelIds).toEqual(['ch1-01', 'ch1-02']);
  });

  it('rejects tampered backup checksums without modifying persisted save', () => {
    const save = createDefaultSaveData();
    const exported = JSON.parse(exportProgressBackup(save));
    exported.save.progression.wallet.chronons = 999999;

    const persistSpy = vi.fn().mockReturnValue(true);
    const res = importProgressBackup(JSON.stringify(exported), persistSpy);

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('checksum_mismatch');
    expect(persistSpy).not.toHaveBeenCalled();
  });

  it('rejects malformed JSON and unsupported schema versions', () => {
    expect(validateProgressBackup('{bad json').ok).toBe(false);

    const badSchema = JSON.parse(exportProgressBackup(createDefaultSaveData()));
    badSchema.saveSchemaVersion = 999;
    const res = validateProgressBackup(JSON.stringify(badSchema));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('unsupported_schema');
  });
});
