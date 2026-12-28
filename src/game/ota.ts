import { Capacitor } from '@capacitor/core';
import { LiveUpdate } from '@capawesome/capacitor-live-update';
import {
  APP_VERSION,
  OTA_BUNDLE_PATH_PREFIX,
  OTA_CHANNEL,
  OTA_MANIFEST_URL,
  OTA_ORIGIN,
  UPDATE_LABEL,
  WEB_BUILD_ID,
} from './version.ts';
import type { GameScreen } from './types.ts';

export const OTA_STATE_STORAGE_KEY = 'paradox.ota_state.v1';
export const OTA_MAX_FAILURE_ATTEMPTS = 2;
export const OTA_MANIFEST_TIMEOUT_MS = 8000;
export const OTA_MAX_BLOCKED_LOCAL = 50;

export interface OtaManifest {
  schemaVersion: 1;
  bundleId: string;
  version: string;
  channel: string;
  minNativeVersionCode: number;
  maxNativeVersionCode?: number | null;
  url: string;
  sha256: string;
  signature: string;
  releasedAt: string;
  sizeBytes?: number;
  notes?: string;
}

export interface PersistedOtaState {
  blockedBundleIds: string[];
  failureCounts: Record<string, number>;
  lastRolledBackBundleId: string | null;
  lastCheckedAt: string | null;
}

export type OtaStatusKind =
  | 'web_pwa'
  | 'idle'
  | 'checking'
  | 'update_available'
  | 'up_to_date'
  | 'downloading'
  | 'ready_on_restart'
  | 'offline'
  | 'incompatible'
  | 'invalid_manifest'
  | 'signature_rejected'
  | 'blocked'
  | 'rolled_back'
  | 'error';

export const VERIFIED_RELEASES_PREFIX = 'https://github.com/raoParam/Paradox/releases';

export function isVerifiedReleasesUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === 'https:' &&
      u.hostname === 'github.com' &&
      u.pathname.startsWith('/raoParam/Paradox/releases')
    );
  } catch {
    return false;
  }
}

export function formatDownloadSize(sizeBytes?: number): string {
  if (!sizeBytes || !Number.isFinite(sizeBytes) || sizeBytes <= 0) return 'Unknown size';
  if (sizeBytes < 1024) return `${Math.round(sizeBytes)} B`;
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(1)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface OtaStatusSnapshot {
  isNative: boolean;
  appVersion: string;
  nativeVersionName: string | null;
  nativeVersionCode: number | null;
  webBuildId: string;
  updateLabel: string;
  currentBundleId: string | null;
  pendingBundleId: string | null;
  kind: OtaStatusKind;
  message: string;
  lastCheckedAt: string | null;
  availableUpdate?: OtaManifest | null;
  nativeUpdateUrl?: string | null;
}

export interface OtaReadyResult {
  currentBundleId: string | null;
  previousBundleId: string | null;
  rollback: boolean;
}

export interface OtaDriver {
  ready(): Promise<OtaReadyResult>;
  getVersionCode(): Promise<string>;
  getVersionName(): Promise<string>;
  getCurrentBundle(): Promise<string | null>;
  getNextBundle(): Promise<string | null>;
  getDownloadedBundles(): Promise<string[]>;
  getBlockedBundles(): Promise<string[]>;
  downloadBundle(options: {
    bundleId: string;
    url: string;
    checksum: string;
    signature: string;
  }): Promise<void>;
  setNextBundle(bundleId: string | null): Promise<void>;
  deleteBundle(bundleId: string): Promise<void>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface OtaManagerOptions {
  isNative: boolean;
  driver?: OtaDriver | null;
  fetchFn?: typeof fetch;
  storage?: StorageLike | null;
  getCurrentScreen?: () => GameScreen;
  manifestUrl?: string;
  allowedOrigin?: string;
  channel?: string;
  onStatusChange?: (snapshot: OtaStatusSnapshot) => void;
  now?: () => Date;
}

const BUNDLE_ID_RE = /^[a-zA-Z0-9._-]{3,80}$/;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

function createEmptyPersistedState(): PersistedOtaState {
  return {
    blockedBundleIds: [],
    failureCounts: {},
    lastRolledBackBundleId: null,
    lastCheckedAt: null,
  };
}

export function loadOtaState(storage?: StorageLike | null): PersistedOtaState {
  if (!storage) return createEmptyPersistedState();
  try {
    const raw = storage.getItem(OTA_STATE_STORAGE_KEY);
    if (!raw) return createEmptyPersistedState();
    const parsed = JSON.parse(raw) as Partial<PersistedOtaState>;
    const blockedBundleIds = Array.isArray(parsed.blockedBundleIds)
      ? parsed.blockedBundleIds.filter((id): id is string => typeof id === 'string' && BUNDLE_ID_RE.test(id))
      : [];
    const failureCounts: Record<string, number> = {};
    if (parsed.failureCounts && typeof parsed.failureCounts === 'object') {
      for (const [k, v] of Object.entries(parsed.failureCounts)) {
        if (BUNDLE_ID_RE.test(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
          failureCounts[k] = Math.floor(v);
        }
      }
    }
    return {
      blockedBundleIds: blockedBundleIds.slice(-OTA_MAX_BLOCKED_LOCAL),
      failureCounts,
      lastRolledBackBundleId:
        typeof parsed.lastRolledBackBundleId === 'string' ? parsed.lastRolledBackBundleId : null,
      lastCheckedAt: typeof parsed.lastCheckedAt === 'string' ? parsed.lastCheckedAt : null,
    };
  } catch {
    return createEmptyPersistedState();
  }
}

export function saveOtaState(storage: StorageLike | null | undefined, state: PersistedOtaState): void {
  if (!storage) return;
  try {
    const trimmed: PersistedOtaState = {
      ...state,
      blockedBundleIds: Array.from(new Set(state.blockedBundleIds)).slice(-OTA_MAX_BLOCKED_LOCAL),
    };
    storage.setItem(OTA_STATE_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Never disrupt startup if storage quota is full.
  }
}

export interface ManifestValidationResult {
  ok: boolean;
  manifest?: OtaManifest;
  reason?: string;
}

export function validateOtaManifest(
  raw: unknown,
  allowedOrigin: string = OTA_ORIGIN,
  expectedChannel: string = OTA_CHANNEL
): ManifestValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'Manifest is not an object' };
  }
  const m = raw as Record<string, unknown>;

  if (m.schemaVersion !== 1) {
    return { ok: false, reason: 'Unsupported manifest schemaVersion' };
  }
  if (typeof m.bundleId !== 'string' || !BUNDLE_ID_RE.test(m.bundleId) || m.bundleId === 'public') {
    return { ok: false, reason: 'Invalid or reserved bundleId' };
  }
  if (typeof m.version !== 'string' || m.version.trim().length === 0) {
    return { ok: false, reason: 'Missing version' };
  }
  if (typeof m.channel !== 'string' || m.channel !== expectedChannel) {
    return { ok: false, reason: 'Channel mismatch' };
  }
  if (
    typeof m.minNativeVersionCode !== 'number' ||
    !Number.isInteger(m.minNativeVersionCode) ||
    m.minNativeVersionCode < 1
  ) {
    return { ok: false, reason: 'Invalid minNativeVersionCode' };
  }
  if (m.maxNativeVersionCode !== undefined && m.maxNativeVersionCode !== null) {
    if (
      typeof m.maxNativeVersionCode !== 'number' ||
      !Number.isInteger(m.maxNativeVersionCode) ||
      m.maxNativeVersionCode < m.minNativeVersionCode
    ) {
      return { ok: false, reason: 'Invalid maxNativeVersionCode' };
    }
  }
  if (typeof m.url !== 'string') {
    return { ok: false, reason: 'Missing bundle URL' };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(m.url);
  } catch {
    return { ok: false, reason: 'Malformed bundle URL' };
  }

  if (parsedUrl.protocol !== 'https:') {
    return { ok: false, reason: 'Bundle URL must use HTTPS' };
  }
  if (parsedUrl.origin !== allowedOrigin) {
    return { ok: false, reason: 'Bundle URL origin not allowed' };
  }
  if (
    !parsedUrl.pathname.startsWith(OTA_BUNDLE_PATH_PREFIX) ||
    !parsedUrl.pathname.endsWith('.zip') ||
    parsedUrl.pathname.includes('..')
  ) {
    return { ok: false, reason: 'Bundle URL path not allowed' };
  }

  const sha256 = typeof m.sha256 === 'string' ? m.sha256.trim().toLowerCase() : '';
  if (!SHA256_HEX_RE.test(sha256)) {
    return { ok: false, reason: 'Invalid SHA-256 checksum' };
  }

  const signature = typeof m.signature === 'string' ? m.signature.replace(/\s+/g, '') : '';
  // RSA-2048 signature is 256 bytes => 344 Base64 chars; require at least 128 chars.
  if (signature.length < 128 || !BASE64_RE.test(signature)) {
    return { ok: false, reason: 'Missing or invalid RSA signature' };
  }

  const releasedAt = typeof m.releasedAt === 'string' ? m.releasedAt : '';
  return {
    ok: true,
    manifest: {
      schemaVersion: 1,
      bundleId: m.bundleId,
      version: m.version.trim(),
      channel: m.channel,
      minNativeVersionCode: m.minNativeVersionCode,
      maxNativeVersionCode:
        typeof m.maxNativeVersionCode === 'number' ? m.maxNativeVersionCode : null,
      url: parsedUrl.toString(),
      sha256,
      signature,
      releasedAt,
      sizeBytes: typeof m.sizeBytes === 'number' ? m.sizeBytes : undefined,
      notes: typeof m.notes === 'string' ? m.notes : undefined,
    },
  };
}

export function isNativeVersionCompatible(
  manifest: Pick<OtaManifest, 'minNativeVersionCode' | 'maxNativeVersionCode'>,
  nativeVersionCode: number
): boolean {
  if (!Number.isInteger(nativeVersionCode) || nativeVersionCode < 1) return false;
  if (nativeVersionCode < manifest.minNativeVersionCode) return false;
  if (
    manifest.maxNativeVersionCode !== undefined &&
    manifest.maxNativeVersionCode !== null &&
    nativeVersionCode > manifest.maxNativeVersionCode
  ) {
    return false;
  }
  return true;
}

function classifyError(err: unknown): 'signature' | 'network' | 'other' {
  const msg = String((err as { message?: unknown })?.message ?? err ?? '').toLowerCase();
  if (
    msg.includes('signature') ||
    msg.includes('checksum') ||
    msg.includes('public key') ||
    msg.includes('mismatch')
  ) {
    return 'signature';
  }
  if (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('abort') ||
    msg.includes('request_failed') ||
    msg.includes('offline') ||
    msg.includes('connection')
  ) {
    return 'network';
  }
  return 'other';
}

export function createNativeOtaDriver(): OtaDriver {
  return {
    async ready() {
      return LiveUpdate.ready();
    },
    async getVersionCode() {
      const res = await LiveUpdate.getVersionCode();
      return res.versionCode;
    },
    async getVersionName() {
      const res = await LiveUpdate.getVersionName();
      return res.versionName;
    },
    async getCurrentBundle() {
      const res = await LiveUpdate.getCurrentBundle();
      return res.bundleId;
    },
    async getNextBundle() {
      const res = await LiveUpdate.getNextBundle();
      return res.bundleId;
    },
    async getDownloadedBundles() {
      const res = await LiveUpdate.getDownloadedBundles();
      return res.bundleIds;
    },
    async getBlockedBundles() {
      const res = await LiveUpdate.getBlockedBundles();
      return res.bundleIds;
    },
    async downloadBundle(options) {
      await LiveUpdate.downloadBundle({
        artifactType: 'zip',
        bundleId: options.bundleId,
        url: options.url,
        checksum: options.checksum,
        signature: options.signature,
      });
    },
    async setNextBundle(bundleId) {
      await LiveUpdate.setNextBundle({ bundleId });
    },
    async deleteBundle(bundleId) {
      await LiveUpdate.deleteBundle({ bundleId });
    },
  };
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export class OtaManager {
  private readonly isNative: boolean;
  private readonly driver: OtaDriver | null;
  private readonly fetchFn: typeof fetch;
  private readonly storage: StorageLike | null;
  private readonly getCurrentScreen: () => GameScreen;
  private readonly manifestUrl: string;
  private readonly allowedOrigin: string;
  private readonly channel: string;
  private readonly onStatusChange?: (snapshot: OtaStatusSnapshot) => void;
  private readonly now: () => Date;

  private persisted: PersistedOtaState;
  private status: OtaStatusSnapshot;
  private readyCalled = false;
  private checkInFlight = false;
  private startupTimer: number | null = null;

  constructor(options: OtaManagerOptions) {
    this.isNative = options.isNative;
    this.driver = options.driver ?? null;
    this.fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
    this.storage = options.storage !== undefined ? options.storage : defaultStorage();
    this.getCurrentScreen = options.getCurrentScreen ?? (() => 'menu');
    this.manifestUrl = options.manifestUrl ?? OTA_MANIFEST_URL;
    this.allowedOrigin = options.allowedOrigin ?? OTA_ORIGIN;
    this.channel = options.channel ?? OTA_CHANNEL;
    this.onStatusChange = options.onStatusChange;
    this.now = options.now ?? (() => new Date());

    this.persisted = loadOtaState(this.storage);
    this.status = {
      isNative: this.isNative,
      appVersion: APP_VERSION,
      nativeVersionName: null,
      nativeVersionCode: null,
      webBuildId: WEB_BUILD_ID,
      updateLabel: UPDATE_LABEL,
      currentBundleId: null,
      pendingBundleId: null,
      kind: this.isNative ? 'idle' : 'web_pwa',
      message: this.isNative ? 'Bundled build' : 'PWA managed',
      lastCheckedAt: this.persisted.lastCheckedAt,
    };
  }

  public getStatus(): OtaStatusSnapshot {
    return { ...this.status };
  }

  private emit(patch: Partial<OtaStatusSnapshot>): void {
    this.status = { ...this.status, ...patch };
    this.onStatusChange?.(this.getStatus());
  }

  /**
   * Startup health check: call once the game shell has successfully mounted and started.
   * Stops the native rollback timer so this bundle is marked healthy. Never blocks rendering.
   */
  public async confirmAppReady(): Promise<OtaReadyResult | null> {
    if (!this.isNative || !this.driver || this.readyCalled) return null;
    this.readyCalled = true;

    try {
      const [readyRes, versionCodeStr, versionName, nextBundleId] = await Promise.all([
        this.driver.ready(),
        this.driver.getVersionCode().catch(() => ''),
        this.driver.getVersionName().catch(() => null),
        this.driver.getNextBundle().catch(() => null),
      ]);

      const parsedCode = Number.parseInt(versionCodeStr, 10);
      const nativeVersionCode = Number.isInteger(parsedCode) && parsedCode > 0 ? parsedCode : null;

      if (readyRes.rollback && readyRes.previousBundleId) {
        this.blockLocalBundle(readyRes.previousBundleId);
        this.persisted.lastRolledBackBundleId = readyRes.previousBundleId;
        saveOtaState(this.storage, this.persisted);
        this.emit({
          nativeVersionCode,
          nativeVersionName: versionName,
          currentBundleId: readyRes.currentBundleId,
          pendingBundleId: nextBundleId && nextBundleId !== readyRes.currentBundleId ? nextBundleId : null,
          kind: 'rolled_back',
          message: `Rolled back bad update (${readyRes.previousBundleId})`,
        });
      } else {
        const isPending = Boolean(nextBundleId && nextBundleId !== readyRes.currentBundleId);
        this.emit({
          nativeVersionCode,
          nativeVersionName: versionName,
          currentBundleId: readyRes.currentBundleId,
          pendingBundleId: isPending ? nextBundleId : null,
          kind: isPending ? 'ready_on_restart' : 'idle',
          message: isPending
            ? 'Update ready on next restart'
            : readyRes.currentBundleId
              ? 'OTA active'
              : 'Bundled fallback',
        });
      }
      return readyRes;
    } catch {
      this.emit({ kind: 'error', message: 'Health check unavailable' });
      return null;
    }
  }

  private pendingManifest: OtaManifest | null = null;
  private dismissedBundleId: string | null = null;

  /**
   * Non-blocking background discovery triggered shortly after app boot.
   * Emits `update_available` with manifest metadata and never downloads until approved.
   */
  public scheduleStartupCheck(delayMs = 1500): void {
    if (!this.isNative || !this.driver || this.startupTimer !== null) return;
    this.startupTimer = window.setTimeout(() => {
      this.startupTimer = null;
      void this.checkForUpdate({ manual: false });
    }, delayMs);
  }

  public cancelStartupCheck(): void {
    if (this.startupTimer !== null) {
      window.clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
  }

  public dismissAvailableUpdate(bundleId?: string): void {
    const id = bundleId ?? this.pendingManifest?.bundleId ?? null;
    if (id) this.dismissedBundleId = id;
    if (this.status.kind === 'update_available') {
      this.emit({
        kind: 'idle',
        message: 'Update deferred — later',
        availableUpdate: this.pendingManifest,
      });
    }
  }

  public getDismissedBundleId(): string | null {
    return this.dismissedBundleId;
  }

  /**
   * Discovery-only check: validates HTTPS manifest, compatibility, and block status,
   * then emits `update_available` with full manifest metadata WITHOUT downloading.
   */
  public async checkForUpdate(options: { manual?: boolean } = {}): Promise<OtaStatusSnapshot> {
    if (!this.isNative || !this.driver) return this.getStatus();
    if (this.checkInFlight) return this.getStatus();

    if (!this.readyCalled) {
      await this.confirmAppReady();
    }

    if (!options.manual && this.getCurrentScreen() === 'playing') {
      return this.getStatus();
    }
    if (options.manual) {
      this.dismissedBundleId = null;
    }

    this.checkInFlight = true;
    this.emit({ kind: 'checking', message: 'Checking for updates…' });

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller
      ? globalThis.setTimeout(() => controller.abort(), OTA_MANIFEST_TIMEOUT_MS)
      : null;

    try {
      const checkedAt = this.now().toISOString();
      const cacheBustUrl = `${this.manifestUrl}?t=${Date.now()}`;
      const res = await this.fetchFn(cacheBustUrl, {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller?.signal,
      });

      if (!res.ok) {
        throw new Error(`Manifest HTTP ${res.status}`);
      }

      const rawJson: unknown = await res.json();
      const validation = validateOtaManifest(rawJson, this.allowedOrigin, this.channel);
      if (!validation.ok || !validation.manifest) {
        this.persisted.lastCheckedAt = checkedAt;
        saveOtaState(this.storage, this.persisted);
        this.pendingManifest = null;
        this.emit({
          kind: 'invalid_manifest',
          message: `Update rejected: ${validation.reason ?? 'invalid metadata'}`,
          lastCheckedAt: checkedAt,
          availableUpdate: null,
        });
        return this.getStatus();
      }
      const manifest = validation.manifest;

      const [versionCodeStr, currentBundleId, nextBundleId, nativeBlocked] =
        await Promise.all([
          this.driver.getVersionCode(),
          this.driver.getCurrentBundle(),
          this.driver.getNextBundle(),
          this.driver.getBlockedBundles().catch(() => [] as string[]),
        ]);

      const nativeVersionCode = Number.parseInt(versionCodeStr, 10);
      this.persisted.lastCheckedAt = checkedAt;
      saveOtaState(this.storage, this.persisted);

      if (!isNativeVersionCompatible(manifest, nativeVersionCode)) {
        this.pendingManifest = manifest;
        this.emit({
          nativeVersionCode: Number.isInteger(nativeVersionCode) ? nativeVersionCode : null,
          currentBundleId,
          kind: 'incompatible',
          message: 'Requires newer APK version',
          lastCheckedAt: checkedAt,
          availableUpdate: manifest,
          nativeUpdateUrl: VERIFIED_RELEASES_PREFIX,
        });
        return this.getStatus();
      }

      if (manifest.bundleId === currentBundleId || manifest.bundleId === WEB_BUILD_ID) {
        this.pendingManifest = null;
        this.emit({
          currentBundleId,
          pendingBundleId: nextBundleId && nextBundleId !== currentBundleId ? nextBundleId : null,
          kind: 'up_to_date',
          message: 'Up to date',
          lastCheckedAt: checkedAt,
          availableUpdate: null,
        });
        return this.getStatus();
      }

      if (manifest.bundleId === nextBundleId) {
        this.pendingManifest = null;
        this.emit({
          currentBundleId,
          pendingBundleId: nextBundleId,
          kind: 'ready_on_restart',
          message: 'Update ready on next restart',
          lastCheckedAt: checkedAt,
          availableUpdate: null,
        });
        return this.getStatus();
      }

      const isBlocked =
        nativeBlocked.includes(manifest.bundleId) ||
        this.persisted.blockedBundleIds.includes(manifest.bundleId);
      if (isBlocked) {
        this.pendingManifest = null;
        this.emit({
          currentBundleId,
          kind: 'blocked',
          message: `Skipped blocked update (${manifest.bundleId})`,
          lastCheckedAt: checkedAt,
          availableUpdate: null,
        });
        return this.getStatus();
      }

      this.pendingManifest = manifest;
      this.emit({
        currentBundleId,
        kind: 'update_available',
        message: `Update v${manifest.version} available`,
        lastCheckedAt: checkedAt,
        availableUpdate: manifest,
        nativeUpdateUrl: null,
      });
      return this.getStatus();
    } catch (err) {
      const category = classifyError(err);
      if (category === 'network') {
        this.emit({
          kind: 'offline',
          message: this.status.currentBundleId ? 'Offline — using saved update' : 'Offline — using local build',
        });
      } else {
        this.emit({
          kind: 'error',
          message: 'Update check failed — keeping current build',
        });
      }
      return this.getStatus();
    } finally {
      if (timeoutId !== null) globalThis.clearTimeout(timeoutId);
      this.checkInFlight = false;
    }
  }

  /**
   * Downloads and stages a previously discovered update strictly after explicit user approval.
   * Never reloads mid-gameplay — stages cleanly for next restart.
   */
  public async approveAndDownloadUpdate(manifestOverride?: OtaManifest): Promise<OtaStatusSnapshot> {
    const manifest = manifestOverride ?? this.pendingManifest;
    if (!this.isNative || !this.driver || !manifest) return this.getStatus();
    if (this.checkInFlight) return this.getStatus();

    this.checkInFlight = true;
    try {
      const [currentBundleId, downloadedBundles] = await Promise.all([
        this.driver.getCurrentBundle(),
        this.driver.getDownloadedBundles().catch(() => [] as string[]),
      ]);

      this.emit({
        kind: 'downloading',
        message: `Downloading ${manifest.version}…`,
        availableUpdate: manifest,
      });

      if (!downloadedBundles.includes(manifest.bundleId)) {
        await this.driver.downloadBundle({
          bundleId: manifest.bundleId,
          url: manifest.url,
          checksum: manifest.sha256,
          signature: manifest.signature,
        });
      }

      await this.driver.setNextBundle(manifest.bundleId);

      if (this.persisted.failureCounts[manifest.bundleId]) {
        delete this.persisted.failureCounts[manifest.bundleId];
        saveOtaState(this.storage, this.persisted);
      }

      this.pendingManifest = null;
      this.emit({
        currentBundleId,
        pendingBundleId: manifest.bundleId,
        kind: 'ready_on_restart',
        message: 'Update ready on next restart',
        availableUpdate: null,
      });
      return this.getStatus();
    } catch (err) {
      const category = classifyError(err);
      if (manifest.bundleId && category !== 'network') {
        await this.cleanupPartialBundle(manifest.bundleId);
        this.recordFailureAttempt(manifest.bundleId, category === 'signature');
      }

      if (category === 'signature') {
        this.emit({
          kind: 'signature_rejected',
          message: 'Update rejected (signature mismatch)',
          availableUpdate: null,
        });
      } else if (category === 'network') {
        this.emit({
          kind: 'offline',
          message: this.status.currentBundleId ? 'Offline — using saved update' : 'Offline — using local build',
        });
      } else {
        this.emit({
          kind: 'error',
          message: 'Update failed — keeping current build',
          availableUpdate: null,
        });
      }
      return this.getStatus();
    } finally {
      this.checkInFlight = false;
    }
  }

  /**
   * Combined check-and-stage helper retained for manual/test flows.
   */
  public async checkAndStageUpdate(options: { manual?: boolean } = {}): Promise<OtaStatusSnapshot> {
    const discovered = await this.checkForUpdate(options);
    if (discovered.kind === 'update_available' && discovered.availableUpdate) {
      return this.approveAndDownloadUpdate(discovered.availableUpdate);
    }
    return discovered;
  }

  private async cleanupPartialBundle(bundleId: string): Promise<void> {
    if (!this.driver) return;
    try {
      const downloaded = await this.driver.getDownloadedBundles();
      if (downloaded.includes(bundleId)) {
        await this.driver.deleteBundle(bundleId);
      }
    } catch {
      // Ignore cleanup failures
    }
  }

  private recordFailureAttempt(bundleId: string, blockImmediately: boolean): void {
    const nextCount = (this.persisted.failureCounts[bundleId] ?? 0) + 1;
    this.persisted.failureCounts[bundleId] = nextCount;
    if (blockImmediately || nextCount >= OTA_MAX_FAILURE_ATTEMPTS) {
      this.blockLocalBundle(bundleId);
    } else {
      saveOtaState(this.storage, this.persisted);
    }
  }

  private blockLocalBundle(bundleId: string): void {
    if (!this.persisted.blockedBundleIds.includes(bundleId)) {
      this.persisted.blockedBundleIds.push(bundleId);
    }
    saveOtaState(this.storage, this.persisted);
  }
}

export function isNativeCapacitorRuntime(): boolean {
  try {
    return Boolean(Capacitor.isNativePlatform());
  } catch {
    return false;
  }
}

export function createAppOtaManager(
  getCurrentScreen: () => GameScreen,
  onStatusChange?: (snapshot: OtaStatusSnapshot) => void
): OtaManager {
  const isNative = isNativeCapacitorRuntime();
  return new OtaManager({
    isNative,
    driver: isNative ? createNativeOtaDriver() : null,
    getCurrentScreen,
    onStatusChange,
  });
}
