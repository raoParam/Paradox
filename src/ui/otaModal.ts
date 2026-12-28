import { formatDownloadSize, isVerifiedReleasesUrl, type OtaStatusSnapshot } from '../game/ota.ts';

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
}

/**
 * Renders a user-approved native update popup showing version, release notes,
 * download size, and Update Now / Later actions — or a verified GitHub Releases
 * link when the update requires a newer native APK.
 */
export function renderOtaUpdateModal(
  container: HTMLElement,
  snapshot: OtaStatusSnapshot,
  callbacks: OtaPromptCallbacks
): HTMLElement {
  const m = snapshot.availableUpdate;
  const isIncompatible = snapshot.kind === 'incompatible';
  const safeReleaseUrl =
    snapshot.nativeUpdateUrl && isVerifiedReleasesUrl(snapshot.nativeUpdateUrl)
      ? snapshot.nativeUpdateUrl
      : 'https://github.com/raoParam/Paradox/releases';

  const el = document.createElement('div');
  el.className = 'ota-modal-backdrop';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = `
    <div class="ota-modal-card">
      <span class="eyebrow">${isIncompatible ? 'APK UPDATE REQUIRED' : 'UPDATE AVAILABLE'}</span>
      <h3>${escapeHtml(m ? `PARADOX v${m.version}` : 'NEW RELEASE READY')}</h3>
      <p class="ota-modal-notes">${escapeHtml(m?.notes || snapshot.message)}</p>
      ${
        m && !isIncompatible
          ? `<div class="ota-modal-meta"><span>DOWNLOAD SIZE</span><strong>${formatDownloadSize(m.sizeBytes)}</strong></div>`
          : ''
      }
      <div class="ota-modal-actions">
        ${
          isIncompatible
            ? `<a class="arcade-play compact ota-modal-link" href="${escapeHtml(safeReleaseUrl)}" target="_blank" rel="noopener noreferrer"><span class="arcade-play-core">DOWNLOAD APK</span></a>`
            : `<button class="arcade-play compact" type="button" data-ota-approve><span class="arcade-play-core">UPDATE NOW</span></button>`
        }
        <button class="blade-cta" type="button" data-ota-later>LATER</button>
      </div>
    </div>
  `;

  el.querySelector('[data-ota-approve]')?.addEventListener('click', () => {
    el.remove();
    callbacks.onApproveDownload();
  });
  el.querySelector('[data-ota-later]')?.addEventListener('click', () => {
    el.remove();
    callbacks.onLater();
  });
  container.appendChild(el);
  return el;
}
