import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import {
  OtaManager,
  isNativeVersionCompatible,
  validateOtaManifest,
  type OtaDriver,
  type OtaManifest,
  type StorageLike,
} from '../src/game/ota.ts';
const SETTINGS_KEY = 'paradox.settings.v1';
const HIGH_SCORES_KEY = 'paradox.highscores.v1';
const LAST_RECORDING_KEY = 'paradox.last_recording.v1';
import type { GameScreen } from '../src/game/types.ts';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
}

function makeManifest(overrides: Partial<OtaManifest> = {}): OtaManifest {
  return {
    schemaVersion: 1,
    bundleId: '1.0.1-abc123def456',
    version: '1.0.1',
    channel: 'production',
    minNativeVersionCode: 1,
    maxNativeVersionCode: null,
    url: 'https://paraadox.vercel.app/ota/bundles/1.0.1-abc123def456.zip',
    sha256: 'a'.repeat(64),
    signature: Buffer.alloc(256, 7).toString('base64'),
    releasedAt: '2026-12-28T03:00:00.000Z',
    sizeBytes: 42000,
    ...overrides,
  };
}

function createMockDriver(overrides: Partial<OtaDriver> = {}): OtaDriver {
  return {
    ready: vi.fn(async () => ({ currentBundleId: null, previousBundleId: null, rollback: false })),
    getVersionCode: vi.fn(async () => '1'),
    getVersionName: vi.fn(async () => '1.0'),
    getCurrentBundle: vi.fn(async () => null),
    getNextBundle: vi.fn(async () => null),
    getDownloadedBundles: vi.fn(async () => []),
    getBlockedBundles: vi.fn(async () => []),
    downloadBundle: vi.fn(async () => {}),
    setNextBundle: vi.fn(async () => {}),
    deleteBundle: vi.fn(async () => {}),
    ...overrides,
  };
}

function okFetch(payload: unknown): typeof fetch {
  return vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => payload,
  })) as unknown as typeof fetch;
}

describe('OTA manifest validation & native version compatibility', () => {
  it('accepts a valid HTTPS signed manifest on the allowed Vercel origin', () => {
    const res = validateOtaManifest(makeManifest());
    expect(res.ok).toBe(true);
    expect(res.manifest?.bundleId).toBe('1.0.1-abc123def456');
  });

  it('rejects insecure HTTP, wrong origin, path traversal, reserved id, bad checksum, and missing signature', () => {
    expect(validateOtaManifest(makeManifest({ url: 'http://paraadox.vercel.app/ota/bundles/a.zip' })).ok).toBe(false);
    expect(validateOtaManifest(makeManifest({ url: 'https://evil.example.com/ota/bundles/a.zip' })).ok).toBe(false);
    expect(validateOtaManifest(makeManifest({ url: 'https://paraadox.vercel.app/ota/bundles/../evil.zip' })).ok).toBe(false);
    expect(validateOtaManifest(makeManifest({ bundleId: 'public' })).ok).toBe(false);
    expect(validateOtaManifest(makeManifest({ sha256: 'not-a-hash' })).ok).toBe(false);
    expect(validateOtaManifest(makeManifest({ signature: '' })).ok).toBe(false);
    expect(validateOtaManifest(makeManifest({ channel: 'beta' })).ok).toBe(false);
    expect(validateOtaManifest(makeManifest({ schemaVersion: 2 as 1 })).ok).toBe(false);
  });

  it('checks min/max native versionCode bounds accurately', () => {
    expect(isNativeVersionCompatible({ minNativeVersionCode: 1, maxNativeVersionCode: null }, 1)).toBe(true);
    expect(isNativeVersionCompatible({ minNativeVersionCode: 2, maxNativeVersionCode: null }, 1)).toBe(false);
    expect(isNativeVersionCompatible({ minNativeVersionCode: 1, maxNativeVersionCode: 2 }, 3)).toBe(false);
    expect(isNativeVersionCompatible({ minNativeVersionCode: 1, maxNativeVersionCode: 3 }, 2)).toBe(true);
  });
});

describe('OtaManager lifecycle, failure handling, rollback & data preservation', () => {
  it('stages a valid update for next restart without reloading and preserves localStorage keys', async () => {
    const storage = createMemoryStorage({
      [SETTINGS_KEY]: JSON.stringify({ soundEnabled: false }),
      [HIGH_SCORES_KEY]: JSON.stringify([{ score: 420 }]),
      [LAST_RECORDING_KEY]: JSON.stringify({ stride: 2, frames: [] }),
    });
    const driver = createMockDriver();
    const manifest = makeManifest();

    const mgr = new OtaManager({
      isNative: true,
      driver,
      fetchFn: okFetch(manifest),
      storage,
      getCurrentScreen: () => 'menu',
    });

    await mgr.confirmAppReady();
    const status = await mgr.checkAndStageUpdate();

    expect(driver.ready).toHaveBeenCalledTimes(1);
    expect(driver.downloadBundle).toHaveBeenCalledWith({
      bundleId: manifest.bundleId,
      url: manifest.url,
      checksum: manifest.sha256,
      signature: manifest.signature,
    });
    expect(driver.setNextBundle).toHaveBeenCalledWith(manifest.bundleId);
    expect(status.kind).toBe('ready_on_restart');
    expect(status.pendingBundleId).toBe(manifest.bundleId);

    // Existing player data untouched
    expect(JSON.parse(storage.data[SETTINGS_KEY]).soundEnabled).toBe(false);
    expect(JSON.parse(storage.data[HIGH_SCORES_KEY])[0].score).toBe(420);
    expect(JSON.parse(storage.data[LAST_RECORDING_KEY]).stride).toBe(2);
  });

  it('handles offline startup gracefully without blocking or mutating installed bundle', async () => {
    const driver = createMockDriver();
    const mgr = new OtaManager({
      isNative: true,
      driver,
      fetchFn: vi.fn(async () => {
        throw new Error('Failed to fetch');
      }) as unknown as typeof fetch,
      storage: createMemoryStorage(),
    });

    await mgr.confirmAppReady();
    const status = await mgr.checkAndStageUpdate();

    expect(status.kind).toBe('offline');
    expect(driver.setNextBundle).not.toHaveBeenCalled();
  });

  it('handles interrupted download cleanly without blocking valid bundle forever', async () => {
    const storage = createMemoryStorage();
    const driver = createMockDriver({
      downloadBundle: vi.fn(async () => {
        throw new Error('REQUEST_FAILED: connection reset');
      }),
    });
    const manifest = makeManifest();
    const mgr = new OtaManager({
      isNative: true,
      driver,
      fetchFn: okFetch(manifest),
      storage,
    });

    const status = await mgr.checkAndStageUpdate();
    expect(status.kind).toBe('offline');
    expect(driver.setNextBundle).not.toHaveBeenCalled();

    // Retry later succeeds once network returns
    (driver.downloadBundle as ReturnType<typeof vi.fn>).mockResolvedValueOnce(undefined);
    const retryStatus = await mgr.checkAndStageUpdate();
    expect(retryStatus.kind).toBe('ready_on_restart');
  });

  it('rejects invalid signature immediately, cleans partial download, and blocks repeat attempts', async () => {
    const storage = createMemoryStorage();
    const manifest = makeManifest({ bundleId: '1.0.2-bad-sig' });
    const driver = createMockDriver({
      downloadBundle: vi.fn(async () => {
        throw new Error('Signature verification failed');
      }),
      getDownloadedBundles: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(['1.0.2-bad-sig'])
        .mockResolvedValue([]),
    });
    const mgr = new OtaManager({
      isNative: true,
      driver,
      fetchFn: okFetch(manifest),
      storage,
    });

    const status1 = await mgr.checkAndStageUpdate();
    expect(status1.kind).toBe('signature_rejected');
    expect(driver.deleteBundle).toHaveBeenCalledWith('1.0.2-bad-sig');

    // Subsequent check skips the blocked bundle without redownloading
    const status2 = await mgr.checkAndStageUpdate();
    expect(status2.kind).toBe('blocked');
    expect(driver.downloadBundle).toHaveBeenCalledTimes(1);
  });

  it('skips incompatible native APK versions', async () => {
    const driver = createMockDriver({ getVersionCode: vi.fn(async () => '1') });
    const mgr = new OtaManager({
      isNative: true,
      driver,
      fetchFn: okFetch(makeManifest({ minNativeVersionCode: 2 })),
      storage: createMemoryStorage(),
    });

    const status = await mgr.checkAndStageUpdate();
    expect(status.kind).toBe('incompatible');
    expect(driver.downloadBundle).not.toHaveBeenCalled();
  });

  it('records rolled-back bundle from ready() and prevents reinstalling it', async () => {
    const storage = createMemoryStorage({
      [HIGH_SCORES_KEY]: JSON.stringify([{ score: 999 }]),
    });
    const driver = createMockDriver({
      ready: vi.fn(async () => ({
        currentBundleId: null,
        previousBundleId: '1.0.3-broken',
        rollback: true,
      })),
    });
    const mgr = new OtaManager({
      isNative: true,
      driver,
      fetchFn: okFetch(makeManifest({ bundleId: '1.0.3-broken' })),
      storage,
    });

    const readyRes = await mgr.confirmAppReady();
    expect(readyRes?.rollback).toBe(true);
    expect(mgr.getStatus().kind).toBe('rolled_back');

    const status = await mgr.checkAndStageUpdate();
    expect(status.kind).toBe('blocked');
    expect(driver.downloadBundle).not.toHaveBeenCalled();
    expect(JSON.parse(storage.data[HIGH_SCORES_KEY])[0].score).toBe(999);
  });

  it('blocks a bundle after repeated non-network install failures and respects native blocked list', async () => {
    const storage = createMemoryStorage();
    const manifest = makeManifest({ bundleId: '1.0.4-corrupt' });
    const driver = createMockDriver({
      downloadBundle: vi.fn(async () => {
        throw new Error('Zip extract error');
      }),
    });
    const mgr = new OtaManager({
      isNative: true,
      driver,
      fetchFn: okFetch(manifest),
      storage,
    });

    expect((await mgr.checkAndStageUpdate()).kind).toBe('error');
    expect((await mgr.checkAndStageUpdate()).kind).toBe('error');
    // 3rd attempt blocked locally without redownload
    expect((await mgr.checkAndStageUpdate()).kind).toBe('blocked');
    expect(driver.downloadBundle).toHaveBeenCalledTimes(2);

    // Also respects native blocked list
    const driver2 = createMockDriver({
      getBlockedBundles: vi.fn(async () => ['1.0.5-native-blocked']),
    });
    const mgr2 = new OtaManager({
      isNative: true,
      driver: driver2,
      fetchFn: okFetch(makeManifest({ bundleId: '1.0.5-native-blocked' })),
      storage: createMemoryStorage(),
    });
    expect((await mgr2.checkAndStageUpdate()).kind).toBe('blocked');
    expect(driver2.downloadBundle).not.toHaveBeenCalled();
  });

  it('never checks automatically during active gameplay and stays idle on web PWA', async () => {
    let screen: GameScreen = 'playing';
    const fetchSpy = okFetch(makeManifest());
    const driver = createMockDriver();
    const nativeMgr = new OtaManager({
      isNative: true,
      driver,
      fetchFn: fetchSpy,
      storage: createMemoryStorage(),
      getCurrentScreen: () => screen,
    });

    await nativeMgr.checkAndStageUpdate({ manual: false });
    expect(fetchSpy).not.toHaveBeenCalled();

    // Switching back to menu allows safe background staging
    screen = 'menu';
    await nativeMgr.checkAndStageUpdate({ manual: false });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Web/PWA never invokes OTA fetch or native plugin
    const pwaFetch = okFetch(makeManifest());
    const pwaDriver = createMockDriver();
    const pwaMgr = new OtaManager({
      isNative: false,
      driver: pwaDriver,
      fetchFn: pwaFetch,
      storage: createMemoryStorage(),
    });
    expect(pwaMgr.getStatus().kind).toBe('web_pwa');
    await pwaMgr.confirmAppReady();
    await pwaMgr.checkAndStageUpdate({ manual: true });
    expect(pwaFetch).not.toHaveBeenCalled();
    expect(pwaDriver.ready).not.toHaveBeenCalled();
  });
});

describe('RSA-2048 deterministic ZIP signing & verification CLI pipeline', () => {
  it('builds a reproducible zip verified by unzip -tq, SHA-256, and RSA-SHA256, and rejects tampering', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paradox-ota-test-'));
    try {
      const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });

      const fakeDist = path.join(tmpDir, 'dist');
      const outA = path.join(tmpDir, 'out-a');
      const outB = path.join(tmpDir, 'out-b');
      fs.mkdirSync(path.join(fakeDist, 'assets'), { recursive: true });
      fs.mkdirSync(path.join(fakeDist, 'ota'), { recursive: true });
      fs.writeFileSync(path.join(fakeDist, 'index.html'), '<!doctype html><title>PARADOX</title>');
      fs.writeFileSync(path.join(fakeDist, 'assets', 'app.js'), 'console.log("ok");');
      fs.writeFileSync(path.join(fakeDist, 'sw.js'), '// excluded from native bundle');
      fs.writeFileSync(path.join(fakeDist, 'ota', 'old.zip'), 'must not recurse');

      const privPath = path.join(tmpDir, 'priv.pem');
      const pubPath = path.join(tmpDir, 'pub.pem');
      fs.writeFileSync(privPath, privateKey, { mode: 0o600 });
      fs.writeFileSync(pubPath, publicKey, { mode: 0o644 });

      execFileSync('node', [
        'scripts/build-ota-bundle.mjs',
        '--dist', fakeDist,
        '--out', outA,
        '--private-key', privPath,
        '--public-key', pubPath,
        '--bundle-id', '1.0.0-test',
        '--origin', 'https://paraadox.vercel.app',
      ]);
      execFileSync('node', [
        'scripts/build-ota-bundle.mjs',
        '--dist', fakeDist,
        '--out', outB,
        '--private-key', privPath,
        '--public-key', pubPath,
        '--bundle-id', '1.0.0-test',
        '--origin', 'https://paraadox.vercel.app',
      ]);

      const zipPath = path.join(outA, 'ota', 'bundles', '1.0.0-test.zip');
      const zipPathB = path.join(outB, 'ota', 'bundles', '1.0.0-test.zip');
      const manifestPath = path.join(outA, 'ota', 'latest.json');
      const zipBuf = fs.readFileSync(zipPath);

      // Reproducible byte-for-byte ZIP check
      expect(zipBuf.equals(fs.readFileSync(zipPathB))).toBe(true);

      // Cross-check archive integrity with system unzip -tq
      execFileSync('unzip', ['-tq', zipPath]);

      // Verify clean bundle passes scripts/verify-ota-bundle.mjs
      execFileSync('node', [
        'scripts/verify-ota-bundle.mjs',
        '--dir', path.join(outA, 'ota'),
        '--public-key', pubPath,
      ]);

      // Flip 1 byte in zip -> must fail SHA-256 verification
      const tampered = Buffer.from(zipBuf);
      tampered[tampered.length - 1] ^= 0xff;
      fs.writeFileSync(zipPath, tampered);
      expect(() =>
        execFileSync('node', [
          'scripts/verify-ota-bundle.mjs',
          '--dir', path.join(outA, 'ota'),
          '--public-key', pubPath,
        ], { stdio: 'pipe' })
      ).toThrow();

      // Restore zip, corrupt RSA signature -> must fail RSA verification
      fs.writeFileSync(zipPath, zipBuf);
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const badSig = Buffer.from(manifest.signature, 'base64');
      badSig[0] ^= 0xff;
      manifest.signature = badSig.toString('base64');
      fs.writeFileSync(manifestPath, JSON.stringify(manifest));
      expect(() =>
        execFileSync('node', [
          'scripts/verify-ota-bundle.mjs',
          '--dir', path.join(outA, 'ota'),
          '--public-key', pubPath,
        ], { stdio: 'pipe' })
      ).toThrow();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
