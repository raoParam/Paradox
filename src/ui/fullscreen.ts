interface FullscreenDocument extends Document {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

/**
 * Returns true only inside web browsers that genuinely expose the Fullscreen API.
 * Always returns false inside native Capacitor APK (which already runs sticky immersive mode).
 */
export function isFullscreenSupported(isNativeCapacitor: boolean): boolean {
  if (isNativeCapacitor) return false;
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  const el = doc.documentElement as FullscreenElement | null;
  if (!el) return false;
  const enabled = doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled;
  if (enabled === false) return false;
  return (
    typeof el.requestFullscreen === 'function' ||
    typeof el.webkitRequestFullscreen === 'function'
  );
}

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

async function tryLockLandscape(): Promise<void> {
  try {
    const orientation = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (mode: string) => Promise<void> })
      | undefined;
    if (typeof orientation?.lock === 'function') {
      await orientation.lock('landscape');
    }
  } catch {
    // Graceful fallback: browsers/desktops that disallow orientation lock simply keep portrait hint/auto-pause
  }
}

function tryUnlockOrientation(): void {
  try {
    const orientation = window.screen?.orientation as
      | (ScreenOrientation & { unlock?: () => void })
      | undefined;
    if (typeof orientation?.unlock === 'function') {
      orientation.unlock();
    }
  } catch {
    // Ignore unsupported unlock
  }
}

export async function toggleFullscreen(target?: HTMLElement): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  try {
    if (isFullscreenActive()) {
      tryUnlockOrientation();
      if (typeof doc.exitFullscreen === 'function') {
        await doc.exitFullscreen();
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        await doc.webkitExitFullscreen();
      }
      return false;
    }
    const el = (target ?? doc.documentElement) as FullscreenElement;
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      await tryLockLandscape();
      return true;
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      await el.webkitRequestFullscreen();
      await tryLockLandscape();
      return true;
    }
  } catch {
    // Gracefully ignore browser rejections (e.g., gesture/policy restrictions)
  }
  return isFullscreenActive();
}

export function subscribeFullscreenChange(listener: (active: boolean) => void): () => void {
  if (typeof document === 'undefined') return () => {};
  const handler = () => listener(isFullscreenActive());
  document.addEventListener('fullscreenchange', handler);
  document.addEventListener('webkitfullscreenchange', handler);
  return () => {
    document.removeEventListener('fullscreenchange', handler);
    document.removeEventListener('webkitfullscreenchange', handler);
  };
}
