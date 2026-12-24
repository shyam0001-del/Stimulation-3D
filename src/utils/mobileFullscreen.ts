import { useEffect, useState } from 'react';

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  const el = document.documentElement as FullscreenElement;
  const hasRequest = Boolean(el.requestFullscreen || el.webkitRequestFullscreen);
  const enabled = doc.fullscreenEnabled !== false && doc.webkitFullscreenEnabled !== false;
  return hasRequest && enabled;
}

export function isDocumentFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

/**
 * Invokes browser Fullscreen API synchronously inside the caller's user gesture
 * with navigationUI: "hide" and best-effort landscape orientation lock.
 */
export function requestImmersiveMobileFullscreen(): void {
  if (typeof document === 'undefined' || !isFullscreenSupported() || isDocumentFullscreen()) {
    return;
  }
  const el = document.documentElement as FullscreenElement;

  const tryLockLandscape = () => {
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>;
      };
      orientation?.lock?.('landscape')?.catch?.(() => {});
    } catch {
      // Orientation lock is optional and unsupported on some browsers
    }
  };

  try {
    if (el.requestFullscreen) {
      let p: Promise<void> | undefined;
      try {
        p = el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      } catch {
        p = el.requestFullscreen();
      }
      if (p && typeof p.then === 'function') {
        p.then(tryLockLandscape).catch(() => {});
      }
    } else if (el.webkitRequestFullscreen) {
      const res = el.webkitRequestFullscreen();
      if (res && typeof (res as Promise<void>).then === 'function') {
        (res as Promise<void>).then(tryLockLandscape).catch(() => {});
      }
    }
  } catch {
    // Gracefully ignore when browser disallows fullscreen
  }
}

export function exitMobileFullscreen(): void {
  if (typeof document === 'undefined' || !isDocumentFullscreen()) return;
  const doc = document as FullscreenDocument;
  try {
    if (doc.exitFullscreen) {
      doc.exitFullscreen().catch(() => {});
    } else if (doc.webkitExitFullscreen) {
      doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore errors when exiting fullscreen
  }
}

export function toggleMobileFullscreen(): void {
  if (isDocumentFullscreen()) {
    exitMobileFullscreen();
  } else {
    requestImmersiveMobileFullscreen();
  }
}

export function useMobileFullscreenState(enabled: boolean): {
  isFullscreen: boolean;
  fullscreenSupported: boolean;
} {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => isDocumentFullscreen());
  const fullscreenSupported = isFullscreenSupported();

  useEffect(() => {
    if (!enabled) return;
    const sync = () => setIsFullscreen(isDocumentFullscreen());
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, [enabled]);

  return { isFullscreen, fullscreenSupported };
}
