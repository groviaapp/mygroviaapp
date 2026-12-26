'use client';

import type { SerializedPost } from '@/components/feed/PostCard';

export type ReelsLaunchTab = 'for_you' | 'following' | 'auto';

export interface ReelsOverlayLaunchPayload {
  launchId: number;
  post: SerializedPost;
  /** Optional already-loaded sibling video posts so swiping up works on frame 1 (0ms). */
  initialQueue?: SerializedPost[];
  tab: ReelsLaunchTab;
  initialTime: number;
  initialMuted?: boolean;
  /**
   * Live already-buffered HTMLVideoElement from FeedVideoPlayer.
   * Reparented directly into Slide 0 so expanding continues playing
   * at the exact millisecond with 0ms lag, 0 re-buffering, and 0 network refetch.
   */
  sourceVideoEl?: HTMLVideoElement | null;
  restoreVideo?: (el: HTMLVideoElement) => void;
}

type Listener = (payload: ReelsOverlayLaunchPayload | null) => void;

let currentPayload: ReelsOverlayLaunchPayload | null = null;
let launchCounter = 0;
const listeners = new Set<Listener>();

export function openReelsOverlay(
  params: Omit<ReelsOverlayLaunchPayload, 'launchId'>
): void {
  // If an earlier overlay was somehow open with an adopted video, restore it first
  if (currentPayload?.sourceVideoEl && currentPayload.restoreVideo) {
    try {
      currentPayload.restoreVideo(currentPayload.sourceVideoEl);
    } catch {
      // ignore restore errors
    }
  }
  currentPayload = {
    ...params,
    launchId: ++launchCounter,
  };
  listeners.forEach((fn) => fn(currentPayload));
}

export function closeReelsOverlay(): void {
  if (!currentPayload) return;
  currentPayload = null;
  listeners.forEach((fn) => fn(null));
}

export function getActiveReelsOverlay(): ReelsOverlayLaunchPayload | null {
  return currentPayload;
}

export function subscribeReelsOverlay(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
