import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isVerifiedReleasesUrl } from './ota.ts';

export const NATIVE_MANIFEST_URL =
  'https://github.com/raoParam/Paradox/releases/latest/download/native-latest.json';

export interface NativeReleaseManifest {
  schemaVersion: 1;
  versionName: string;
  versionCode: number;
  minSupportedVersionCode?: number;
  apkUrl: string;
  sha256: string;
  signerSha256: string;
  sizeBytes: number;
  releaseNotes: string;
  releasedAt: string;
}

export interface NativeAppInfo {
  packageName: string;
  versionName: string;
  versionCode: number;
  signerSha256: string;
  canInstallPackages: boolean;
}

export interface NativeDownloadProgress {
  receivedBytes: number;
  totalBytes: number;
  percent: number; // 0..100 or -1 when unknown
}

export interface NativeDownloadResult {
  filePath: string;
  sha256: string;
  sizeBytes: number;
  versionName: string;
  versionCode: number;
  canInstallPackages: boolean;
}

export interface NativeUpdaterBridge {
  getAppInfo(): Promise<NativeAppInfo>;
  canRequestPackageInstalls(): Promise<{ allowed: boolean }>;
  openInstallPermissionSettings(): Promise<void>;
  downloadAndVerifyApk(options: {
    url: string;
    expectedSha256: string;
    expectedVersionCode: number;
    expectedSignerSha256: string;
    fileName?: string;
  }): Promise<NativeDownloadResult>;
  cancelDownload(): Promise<void>;
  installApk(options: { filePath: string }): Promise<void>;
  cleanupUpdates(): Promise<void>;
  fetchManifest?(options: { url: string }): Promise<{
    rawJson: string;
    statusCode: number;
  }>;
  saveBackupFile(options: { fileName: string; content: string }): Promise<{
    fileName: string;
    location: string;
    sizeBytes: number;
    method: string;
  }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (progress: NativeDownloadProgress) => void
  ): Promise<PluginListenerHandle>;
}

const NativeUpdater = registerPlugin<NativeUpdaterBridge>('NativeUpdater');

export function getNativeUpdaterBridge(): NativeUpdaterBridge | null {
  if (!Capacitor.isNativePlatform()) return null;
  return NativeUpdater;
}

function normalizeHex(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^0-9a-fA-F]/g, '').toLowerCase();
}

export function validateNativeManifest(raw: unknown): NativeReleaseManifest | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.schemaVersion !== 1) return null;
  if (typeof r.versionName !== 'string' || !r.versionName.trim()) return null;
  if (typeof r.versionCode !== 'number' || !Number.isInteger(r.versionCode) || r.versionCode < 1) {
    return null;
  }
  if (typeof r.apkUrl !== 'string' || !isVerifiedReleasesUrl(r.apkUrl) || !r.apkUrl.toLowerCase().endsWith('.apk')) {
    return null;
  }
  const sha256 = normalizeHex(r.sha256);
  const signerSha256 = normalizeHex(r.signerSha256);
  if (sha256.length !== 64 || signerSha256.length !== 64) return null;
  const sizeBytes =
    typeof r.sizeBytes === 'number' && Number.isFinite(r.sizeBytes) && r.sizeBytes > 0
      ? Math.round(r.sizeBytes)
      : 0;
  return {
    schemaVersion: 1,
    versionName: r.versionName.trim(),
    versionCode: r.versionCode,
    minSupportedVersionCode:
      typeof r.minSupportedVersionCode === 'number' && Number.isInteger(r.minSupportedVersionCode)
        ? r.minSupportedVersionCode
        : undefined,
    apkUrl: r.apkUrl,
    sha256,
    signerSha256,
    sizeBytes,
    releaseNotes: typeof r.releaseNotes === 'string' ? r.releaseNotes.trim() : '',
    releasedAt: typeof r.releasedAt === 'string' ? r.releasedAt : '',
  };
}

export type NativeUpdateDecision =
  | { status: 'none' }
  | { status: 'available'; manifest: NativeReleaseManifest }
  | { status: 'signer_migration_required'; manifest: NativeReleaseManifest }
  | { status: 'invalid'; reason: string };

export function evaluateNativeUpdate(
  manifest: NativeReleaseManifest,
  installedVersionCode: number,
  installedSignerSha256: string
): NativeUpdateDecision {
  if (!Number.isInteger(installedVersionCode) || installedVersionCode < 1) {
    return { status: 'invalid', reason: 'Invalid installed app version.' };
  }
  if (manifest.versionCode <= installedVersionCode) {
    return { status: 'none' };
  }
  const installedSigner = normalizeHex(installedSignerSha256);
  if (installedSigner.length === 64 && installedSigner !== manifest.signerSha256) {
    // Old debug-signed APK cannot be updated in place — safe backup/export migration required
    return { status: 'signer_migration_required', manifest };
  }
  return { status: 'available', manifest };
}

export type HybridUpdatePhase =
  | 'idle'
  | 'available'
  | 'downloading'
  | 'verifying'
  | 'permission_required'
  | 'ready_to_install'
  | 'signer_migration_required'
  | 'cancelled'
  | 'error';

export interface HybridUpdateState {
  phase: HybridUpdatePhase;
  kind: 'ota' | 'native';
  versionLabel: string;
  releaseNotes: string;
  sizeBytes?: number;
  receivedBytes: number;
  percent: number; // 0..100 or -1
  errorMessage?: string;
  verifiedFilePath?: string;
}

export class NativeUpdateController {
  private bridge: NativeUpdaterBridge;
  private listener: PluginListenerHandle | null = null;
  private state: HybridUpdateState;
  private manifest: NativeReleaseManifest;
  private onStateChange: (next: HybridUpdateState) => void;

  constructor(
    bridge: NativeUpdaterBridge,
    manifest: NativeReleaseManifest,
    onStateChange: (next: HybridUpdateState) => void,
    initialPhase: HybridUpdatePhase = 'available'
  ) {
    this.bridge = bridge;
    this.manifest = manifest;
    this.onStateChange = onStateChange;
    this.state = {
      phase: initialPhase,
      kind: 'native',
      versionLabel: `PARADOX v${manifest.versionName}`,
      releaseNotes: manifest.releaseNotes || 'A new version of PARADOX is ready to install.',
      sizeBytes: manifest.sizeBytes,
      receivedBytes: 0,
      percent: 0,
    };
  }

  public getState(): HybridUpdateState {
    return this.state;
  }

  public getVersionCode(): number {
    return this.manifest.versionCode;
  }

  private emit(patch: Partial<HybridUpdateState>): void {
    this.state = { ...this.state, ...patch };
    this.onStateChange(this.state);
  }

  public async startDownload(): Promise<void> {
    if (this.state.phase === 'downloading' || this.state.phase === 'verifying') return;
    this.emit({ phase: 'downloading', receivedBytes: 0, percent: 0, errorMessage: undefined });

    try {
      this.listener = await this.bridge.addListener('downloadProgress', (prog) => {
        if (prog.percent >= 100) {
          this.emit({ phase: 'verifying', receivedBytes: prog.receivedBytes, percent: 100 });
        } else {
          this.emit({
            phase: 'downloading',
            receivedBytes: prog.receivedBytes,
            percent: prog.percent,
          });
        }
      });

      const res = await this.bridge.downloadAndVerifyApk({
        url: this.manifest.apkUrl,
        expectedSha256: this.manifest.sha256,
        expectedVersionCode: this.manifest.versionCode,
        expectedSignerSha256: this.manifest.signerSha256,
        fileName: `PARADOX-${this.manifest.versionName}-${this.manifest.versionCode}.apk`,
      });

      this.emit({
        phase: res.canInstallPackages ? 'ready_to_install' : 'permission_required',
        receivedBytes: res.sizeBytes,
        percent: 100,
        verifiedFilePath: res.filePath,
        errorMessage: undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isCancelled = /cancel/i.test(msg);
      this.emit({
        phase: isCancelled ? 'cancelled' : 'error',
        errorMessage: isCancelled
          ? 'Download cancelled. You can retry anytime.'
          : msg || 'Download failed. Please check your connection and retry.',
      });
    } finally {
      await this.disposeListener();
    }
  }

  public async cancel(): Promise<void> {
    if (this.state.phase !== 'downloading' && this.state.phase !== 'verifying') return;
    try {
      await this.bridge.cancelDownload();
    } finally {
      await this.disposeListener();
      this.emit({
        phase: 'cancelled',
        errorMessage: 'Download cancelled. You can retry anytime.',
      });
    }
  }

  public async openPermissionSettings(): Promise<void> {
    await this.bridge.openInstallPermissionSettings();
  }

  public async recheckPermissionAndInstall(): Promise<void> {
    if (!this.state.verifiedFilePath) return;
    const perm = await this.bridge.canRequestPackageInstalls();
    if (!perm.allowed) {
      this.emit({
        phase: 'permission_required',
        errorMessage: 'Allow "Install unknown apps" for PARADOX, then tap Install again.',
      });
      return;
    }
    this.emit({ phase: 'ready_to_install', errorMessage: undefined });
    await this.bridge.installApk({ filePath: this.state.verifiedFilePath });
  }

  public async confirmInstall(): Promise<void> {
    if (!this.state.verifiedFilePath) return;
    try {
      const perm = await this.bridge.canRequestPackageInstalls();
      if (!perm.allowed) {
        this.emit({
          phase: 'permission_required',
          errorMessage: 'Permission needed to launch the Android installer.',
        });
        return;
      }
      await this.bridge.installApk({ filePath: this.state.verifiedFilePath });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.emit({
        phase: 'error',
        errorMessage: msg || 'Could not start the installer.',
      });
    }
  }

  private async disposeListener(): Promise<void> {
    if (this.listener) {
      try {
        await this.listener.remove();
      } catch {
        // Ignore cleanup errors
      }
      this.listener = null;
    }
  }
}

export interface HybridCoordinatorOptions {
  isNative: boolean;
  bridge?: NativeUpdaterBridge | null;
  fetchFn?: typeof fetch;
  manifestUrl?: string;
  onNativeState?: (state: HybridUpdateState, controller: NativeUpdateController) => void;
}

export type NativeCheckOutcome =
  | { status: 'not_native' }
  | { status: 'bridge_unavailable' }
  | { status: 'none' }
  | { status: 'offline' }
  | { status: 'invalid' }
  | { status: 'dismissed'; versionCode: number }
  | { status: 'available'; controller: NativeUpdateController; state: HybridUpdateState }
  | { status: 'signer_migration_required'; controller: NativeUpdateController; state: HybridUpdateState };

/**
 * Coordinates native APK manifest discovery & in-app update controller lifecycle.
 * Gracefully degrades to OTA-only on older APKs that do not include NativeUpdaterPlugin.
 */
export class HybridUpdateCoordinator {
  private isNative: boolean;
  private bridge: NativeUpdaterBridge | null;
  private fetchFn: typeof fetch;
  private manifestUrl: string;
  private onNativeState?: (state: HybridUpdateState, controller: NativeUpdateController) => void;
  private dismissedVersionCode: number | null = null;
  private activeController: NativeUpdateController | null = null;

  constructor(options: HybridCoordinatorOptions) {
    this.isNative = options.isNative;
    this.bridge = options.bridge ?? null;
    this.fetchFn = options.fetchFn ?? fetch;
    this.manifestUrl = options.manifestUrl ?? NATIVE_MANIFEST_URL;
    this.onNativeState = options.onNativeState;
  }

  public getActiveController(): NativeUpdateController | null {
    return this.activeController;
  }

  public getBridge(): NativeUpdaterBridge | null {
    return this.bridge;
  }

  public dismissCurrent(versionCode: number): void {
    this.dismissedVersionCode = versionCode;
  }

  public clearDismissal(): void {
    this.dismissedVersionCode = null;
  }

  public async checkForNativeUpdate(options: { manual?: boolean } = {}): Promise<NativeCheckOutcome> {
    if (!this.isNative) return { status: 'not_native' };
    if (!this.bridge) return { status: 'bridge_unavailable' };
    if (options.manual) this.dismissedVersionCode = null;

    let appInfo: NativeAppInfo;
    try {
      appInfo = await this.bridge.getAppInfo();
    } catch {
      // Older APKs without NativeUpdaterPlugin reject with UNIMPLEMENTED / missing plugin error
      return { status: 'bridge_unavailable' };
    }

    let rawManifest: unknown;
    try {
      if (typeof this.bridge.fetchManifest === 'function') {
        const nativeResp = await this.bridge.fetchManifest({ url: this.manifestUrl });
        rawManifest = JSON.parse(nativeResp.rawJson);
      } else {
        const resp = await this.fetchFn(this.manifestUrl, {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        if (!resp.ok) return { status: 'offline' };
        rawManifest = await resp.json();
      }
    } catch {
      return { status: 'offline' };
    }

    const manifest = validateNativeManifest(rawManifest);
    if (!manifest) return { status: 'invalid' };

    const decision = evaluateNativeUpdate(
      manifest,
      appInfo.versionCode,
      appInfo.signerSha256
    );
    if (decision.status === 'none') return { status: 'none' };
    if (decision.status === 'invalid') return { status: 'invalid' };

    if (!options.manual && this.dismissedVersionCode === manifest.versionCode) {
      return { status: 'dismissed', versionCode: manifest.versionCode };
    }

    const initialPhase: HybridUpdatePhase =
      decision.status === 'signer_migration_required'
        ? 'signer_migration_required'
        : 'available';

    const controller = new NativeUpdateController(
      this.bridge,
      manifest,
      (next) => this.onNativeState?.(next, controller),
      initialPhase
    );
    this.activeController = controller;
    return {
      status: decision.status,
      controller,
      state: controller.getState(),
    };
  }

  public async recheckPermissionOnResume(): Promise<void> {
    const ctrl = this.activeController;
    if (!ctrl || ctrl.getState().phase !== 'permission_required') return;
    await ctrl.recheckPermissionAndInstall();
  }
}

