import { UI_ICONS } from './icons.ts';

export const DIRECT_APK_DOWNLOAD_URL =
  'https://github.com/raoParam/Paradox/releases/download/native-v1.1.4-b2/PARADOX-v1.1.4-b2.apk';

export interface WebApkPromptHandle {
  close: () => void;
}

export function showWebApkPrompt(
  apkUrl: string = DIRECT_APK_DOWNLOAD_URL,
  onContinue?: () => void
): WebApkPromptHandle {
  const existing = document.querySelector('[data-web-apk-prompt]');
  if (existing) existing.remove();

  const backdrop = document.createElement('div');
  backdrop.className = 'web-apk-backdrop';
  backdrop.setAttribute('data-web-apk-prompt', '1');
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'web-apk-title');

  backdrop.innerHTML = `
    <div class="web-apk-card panel-enter">
      <div class="web-apk-badge">ANDROID APK</div>
      <h2 id="web-apk-title" class="web-apk-title">GET PARADOX ON ANDROID</h2>
      <p class="web-apk-desc">
        Play in true native fullscreen with zero browser bars, offline support, and automatic in-app updates.
      </p>
      <div class="web-apk-actions">
        <a
          class="web-apk-btn primary"
          href="${apkUrl}"
          download="PARADOX-v1.1.4-b2.apk"
          data-web-apk-download
        >
          ${UI_ICONS.updates(15)}
          <span>DOWNLOAD APK</span>
        </a>
        <button class="web-apk-btn secondary" type="button" data-web-apk-continue>
          <span>CONTINUE IN WEB</span>
        </button>
      </div>
    </div>
  `;

  const close = () => {
    backdrop.remove();
    onContinue?.();
  };

  backdrop.querySelector('[data-web-apk-continue]')?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  document.body.appendChild(backdrop);
  return { close };
}
