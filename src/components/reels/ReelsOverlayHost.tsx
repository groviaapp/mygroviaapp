'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { ReelsStream } from './ReelsStream';
import {
  closeReelsOverlay,
  getActiveReelsOverlay,
  ReelsOverlayLaunchPayload,
  subscribeReelsOverlay,
} from './reels-launcher';

/**
 * Global zero-lag Reels overlay portal mounted once at root layout.
 * Opens instantly on top of any feed page while adopting the already-playing
 * HTMLVideoElement so there is 0ms lag, 0 re-buffering, and exact scroll-position return.
 */
export function ReelsOverlayHost() {
  const pathname = usePathname();
  const [payload, setPayload] = useState<ReelsOverlayLaunchPayload | null>(() =>
    getActiveReelsOverlay()
  );
  const pushedHistoryRef = useRef(false);
  const prevPathRef = useRef(pathname);

  useEffect(() => {
    return subscribeReelsOverlay(setPayload);
  }, []);

  // Close cleanly if user navigates to another route from inside the overlay
  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      if (getActiveReelsOverlay()) {
        pushedHistoryRef.current = false;
        closeReelsOverlay();
      }
    }
  }, [pathname]);

  // Lock document scroll and sync browser Back button while overlay is open
  useEffect(() => {
    if (!payload || typeof window === 'undefined') return;

    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';

    // Push a lightweight history entry so mobile swipe-back / browser Back closes the overlay
    try {
      window.history.pushState(
        { ...(window.history.state || {}), groviaReelsOverlay: payload.launchId },
        ''
      );
      pushedHistoryRef.current = true;
    } catch {
      pushedHistoryRef.current = false;
    }

    const onPopState = () => {
      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        closeReelsOverlay();
      }
    };
    window.addEventListener('popstate', onPopState);

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      window.removeEventListener('popstate', onPopState);
    };
  }, [payload]);

  const handleClose = useCallback(() => {
    if (pushedHistoryRef.current && typeof window !== 'undefined') {
      pushedHistoryRef.current = false;
      closeReelsOverlay();
      // Pop our synthetic history entry without causing a page navigation
      try {
        window.history.back();
      } catch {
        // ignore
      }
      return;
    }
    closeReelsOverlay();
  }, []);

  if (!payload || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[125] h-[100dvh] w-screen bg-black overflow-hidden overscroll-none"
      role="dialog"
      aria-modal="true"
      aria-label="Reels video player"
    >
      <ReelsStream
        key={payload.launchId}
        overlayMode
        initialPost={payload.post}
        initialQueue={payload.initialQueue}
        initialTab={payload.tab}
        initialTime={payload.initialTime}
        initialMuted={payload.initialMuted}
        sourceVideoEl={payload.sourceVideoEl}
        onRestoreVideo={payload.restoreVideo}
        onClose={handleClose}
      />
    </div>,
    document.body
  );
}
