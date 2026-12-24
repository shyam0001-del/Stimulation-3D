import { useEffect, useState } from 'react';

export interface MobileViewportState {
  isMobile: boolean;
  isPortrait: boolean;
}

/**
 * Detects touch-primary mobile/tablet devices without switching fine-pointer desktop laptops out of Desktop mode.
 */
export function detectMobileViewport(): MobileViewportState {
  if (typeof window === 'undefined') {
    return { isMobile: false, isPortrait: false };
  }

  const hasTouch =
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
    'ontouchstart' in window;
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const mobileUA =
    typeof navigator !== 'undefined' &&
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

  const isMobile = Boolean(hasTouch && (coarsePointer || mobileUA));
  const isPortrait = window.innerHeight > window.innerWidth;

  return { isMobile, isPortrait };
}

export function useMobileViewport(): MobileViewportState {
  const [state, setState] = useState<MobileViewportState>(() => detectMobileViewport());

  useEffect(() => {
    const update = () => {
      const next = detectMobileViewport();
      setState((prev) =>
        prev.isMobile === next.isMobile && prev.isPortrait === next.isPortrait ? prev : next
      );
    };

    const coarseQuery =
      typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    coarseQuery?.addEventListener?.('change', update);

    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
      coarseQuery?.removeEventListener?.('change', update);
    };
  }, []);

  return state;
}
