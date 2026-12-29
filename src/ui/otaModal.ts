import { formatDownloadSize, type OtaStatusSnapshot } from '../game/ota.ts';
import type { HybridUpdateState } from '../game/hybridUpdate.ts';

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

export interface OtaPromptCallbacks {
  onApproveDownload: () => void;
  onLater: () => void;
  onCancelDownload?: () => void;
  onOpenPermissionSettings?: () => void;
  onConfirmInstall?: () => void;
  onExportBackup?: () => void;
}

export interface UnifiedModalHandle {
  element: HTMLElement;
  updateState: (next: HybridUpdateState) => void;
  close: () => void;
}

function buildStateFromOtaSnapshot(snapshot: OtaStatusSnapshot): HybridUpdateState {
  const m = snapshot.availableUpdate;
  return {
    phase: snapshot.kind === 'incompatible' ? 'signer_migration_required' : 'available',
    kind: snapshot.kind === 'incompatible' ? 'native' : 'ota',
    versionLabel: m ? `PARADOX v${m.version}` : 'NEW RELEASE READY',
    releaseNotes: m?.notes || snapshot.message,
    sizeBytes: m?.sizeBytes,
    receivedBytes: 0,
    percent: 0,
  };
}

/**
 * Single unified update popup for both OTA web bundles and signed in-app native APK updates.
 * Displays release notes, download size, live progress, Update/Cancel/Install, and Later.
 * Never redirects players to GitHub during the normal update flow.
 */
export function renderUnifiedUpdateModal(
  container: HTMLElement,
  initialState: HybridUpdateState,
  callbacks: OtaPromptCallbacks
): UnifiedModalHandle {
  const el = document.createElement('div');
  el.className = 'ota-modal-backdrop';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');

  const render = (st: HybridUpdateState) => {
    const eyebrow =
      st.phase === 'downloading'
        ? 'DOWNLOADING UPDATE'
        : st.phase === 'verifying'
          ? 'VERIFYING UPDATE'
          : st.phase === 'permission_required'
            ? 'PERMISSION NEEDED'
            : st.phase === 'ready_to_install'
              ? 'READY TO INSTALL'
              : st.phase === 'signer_migration_required'
                ? 'APP REINSTALL NEEDED'
                : st.phase === 'cancelled'
                  ? 'DOWNLOAD CANCELLED'
                  : st.phase === 'error'
                    ? 'UPDATE FAILED'
                    : st.kind === 'native'
                      ? 'APP UPDATE AVAILABLE'
                      : 'UPDATE AVAILABLE';

    const showProgress = st.phase === 'downloading' || st.phase === 'verifying';
    const pctSafe = st.percent >= 0 ? Math.min(100, Math.max(0, st.percent)) : 0;
    const progressText =
      st.phase === 'verifying'
        ? 'Checking integrity & signature…'
        : st.sizeBytes && st.sizeBytes > 0
          ? `${formatDownloadSize(st.receivedBytes)} / ${formatDownloadSize(st.sizeBytes)} (${pctSafe}%)`
          : st.receivedBytes > 0
            ? `${formatDownloadSize(st.receivedBytes)} downloaded`
            : 'Starting download…';

    let primaryBtnHtml = '';
    if (st.phase === 'downloading' || st.phase === 'verifying') {
      primaryBtnHtml = `<button class="blade-cta danger" type="button" data-ota-cancel>CANCEL</button>`;
    } else if (st.phase === 'permission_required') {
      primaryBtnHtml = `<button class="arcade-play compact" type="button" data-ota-perm><span class="arcade-play-core">ALLOW INSTALLS</span></button>`;
    } else if (st.phase === 'ready_to_install') {
      primaryBtnHtml = `<button class="arcade-play compact" type="button" data-ota-install><span class="arcade-play-core">INSTALL NOW</span></button>`;
    } else if (st.phase === 'signer_migration_required') {
      primaryBtnHtml = `<button class="arcade-play compact" type="button" data-ota-backup><span class="arcade-play-core">EXPORT BACKUP</span></button>`;
    } else if (st.phase === 'cancelled' || st.phase === 'error') {
      primaryBtnHtml = `<button class="arcade-play compact" type="button" data-ota-approve><span class="arcade-play-core">RETRY</span></button>`;
    } else {
      primaryBtnHtml = `<button class="arcade-play compact" type="button" data-ota-approve><span class="arcade-play-core">UPDATE</span></button>`;
    }

    el.innerHTML = `
      <div class="ota-modal-card">
        <span class="eyebrow">${eyebrow}</span>
        <h3>${escapeHtml(st.versionLabel)}</h3>
        <p class="ota-modal-notes">${escapeHtml(st.errorMessage || st.releaseNotes)}</p>
        ${
          st.sizeBytes && st.sizeBytes > 0 && !showProgress
            ? `<div class="ota-modal-meta"><span>DOWNLOAD SIZE</span><strong>${formatDownloadSize(st.sizeBytes)}</strong></div>`
            : ''
        }
        ${
          showProgress
            ? `<div class="ota-progress-wrap">
                <div class="ota-progress-track">
                  <div class="ota-progress-fill${st.percent < 0 || st.phase === 'verifying' ? ' indeterminate' : ''}" style="width:${st.percent < 0 || st.phase === 'verifying' ? 100 : pctSafe}%"></div>
                </div>
                <span class="ota-progress-label">${escapeHtml(progressText)}</span>
              </div>`
            : ''
        }
        <div class="ota-modal-actions">
          ${primaryBtnHtml}
          <button class="blade-cta" type="button" data-ota-later>${showProgress ? 'HIDE' : 'LATER'}</button>
        </div>
      </div>
    `;

    el.querySelector('[data-ota-approve]')?.addEventListener('click', () => {
      if (st.kind === 'ota') {
        el.remove();
      }
      callbacks.onApproveDownload();
    });
    el.querySelector('[data-ota-cancel]')?.addEventListener('click', () => {
      callbacks.onCancelDownload?.();
    });
    el.querySelector('[data-ota-perm]')?.addEventListener('click', () => {
      callbacks.onOpenPermissionSettings?.();
    });
    el.querySelector('[data-ota-install]')?.addEventListener('click', () => {
      callbacks.onConfirmInstall?.();
    });
    el.querySelector('[data-ota-backup]')?.addEventListener('click', () => {
      callbacks.onExportBackup?.();
    });
    el.querySelector('[data-ota-later]')?.addEventListener('click', () => {
      el.remove();
      callbacks.onLater();
    });
  };

  render(initialState);
  container.appendChild(el);

  return {
    element: el,
    updateState: render,
    close: () => el.remove(),
  };
}

/** Backwards-compatible wrapper used by existing OTA prompt call sites. */
export function renderOtaUpdateModal(
  container: HTMLElement,
  snapshot: OtaStatusSnapshot,
  callbacks: OtaPromptCallbacks
): HTMLElement {
  return renderUnifiedUpdateModal(container, buildStateFromOtaSnapshot(snapshot), callbacks).element;
}
