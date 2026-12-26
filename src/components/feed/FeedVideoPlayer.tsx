'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Loader2, Maximize2, Pause, Play, VideoOff, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface FeedVideoExpandPayload {
  currentTime: number;
  muted: boolean;
  videoEl: HTMLVideoElement | null;
  restoreVideo?: (el: HTMLVideoElement) => void;
}

interface FeedVideoPlayerProps {
  src: string;
  poster?: string | null;
  className?: string;
  videoClassName?: string;
  compact?: boolean;
  onExpand?: (state: FeedVideoExpandPayload) => void;
  children?: React.ReactNode;
}

// Global X.com-style single-active-video coordinator & shared mute preference
let globalActivePlayerId: string | null = null;
let globalMutedPreference = true;
const activeListeners = new Set<(activeId: string | null) => void>();
const muteListeners = new Set<(muted: boolean) => void>();

function claimActivePlayer(id: string) {
  if (globalActivePlayerId === id) return;
  globalActivePlayerId = id;
  activeListeners.forEach((fn) => fn(id));
}

function releaseActivePlayer(id: string) {
  if (globalActivePlayerId !== id) return;
  globalActivePlayerId = null;
  activeListeners.forEach((fn) => fn(null));
}

function setGlobalMuted(nextMuted: boolean) {
  globalMutedPreference = nextMuted;
  muteListeners.forEach((fn) => fn(nextMuted));
}

function formatRemaining(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const rounded = Math.ceil(seconds);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * X.com-style in-feed video player:
 * 1. Far off-screen: attaches no source bytes (`preload="none"`).
 * 2. Approaching viewport (~700px): warms metadata/first frame so there is zero black flash.
 * 3. In viewport (>= 60% visible): auto-plays muted seamlessly; only 1 video plays at a time.
 * 4. Clean X.com overlay: bottom-left remaining countdown pill, bottom-right mute & fullscreen pills,
 *    thin scrubbable progress bar, and instant tap-to-play/pause.
 */
export function FeedVideoPlayer({
  src,
  poster,
  className,
  videoClassName,
  compact = false,
  onExpand,
  children,
}: FeedVideoPlayerProps) {
  const playerId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoHostRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isAdoptedOutRef = useRef<boolean>(false);
  const inViewRef = useRef<boolean>(false);

  const [nearViewport, setNearViewport] = useState(false);
  const [inView, setInView] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(() => globalMutedPreference);
  const [buffering, setBuffering] = useState(false);
  const [failed, setFailed] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [showControls, setShowControls] = useState(false);

  const isSaveData =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);

  // Sync shared mute state across feed videos
  useEffect(() => {
    const onMute = (m: boolean) => {
      setMuted(m);
      if (videoRef.current && !isAdoptedOutRef.current) videoRef.current.muted = m;
    };
    muteListeners.add(onMute);
    return () => {
      muteListeners.delete(onMute);
    };
  }, []);

  // Pause immediately if another video claims focus
  useEffect(() => {
    const onActiveChange = (activeId: string | null) => {
      if (isAdoptedOutRef.current) return;
      if (activeId !== playerId && videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
    };
    activeListeners.add(onActiveChange);
    return () => {
      activeListeners.delete(onActiveChange);
      releaseActivePlayer(playerId);
    };
  }, [playerId]);

  // 2-stage IntersectionObserver: warm near viewport, autoplay in viewport
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setNearViewport(true);
      return;
    }

    const warmObserver = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setNearViewport(true);
          warmObserver.disconnect();
        }
      },
      { rootMargin: '700px 0px' }
    );

    const viewObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        const visible = Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.6);
        inViewRef.current = visible;
        setInView(visible);
        if (!visible) {
          releaseActivePlayer(playerId);
          setUserPaused(false);
        }
      },
      { threshold: [0, 0.25, 0.6, 0.85] }
    );

    warmObserver.observe(el);
    viewObserver.observe(el);
    return () => {
      warmObserver.disconnect();
      viewObserver.disconnect();
    };
  }, [playerId]);

  // Autoplay when centered in viewport (unless user manually paused, Save-Data, or adopted into Reels)
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || failed || isAdoptedOutRef.current) return;

    if (inView && !userPaused && !isSaveData) {
      claimActivePlayer(playerId);
      vid.muted = globalMutedPreference;
      setMuted(globalMutedPreference);
      const playPromise = vid.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // If browser blocked unmuted autoplay, retry muted like X.com
          if (!vid.muted) {
            vid.muted = true;
            setGlobalMuted(true);
            vid.play().catch(() => setBuffering(false));
          } else {
            setBuffering(false);
          }
        });
      }
    } else if (!inView && !vid.paused) {
      vid.pause();
    }
  }, [inView, userPaused, isSaveData, failed, playerId]);

  function handleTogglePlay(e: React.MouseEvent) {
    e.stopPropagation();
    const vid = videoRef.current;
    if (!vid || failed) return;
    setNearViewport(true);
    if (vid.paused) {
      setUserPaused(false);
      claimActivePlayer(playerId);
      setBuffering(true);
      vid.muted = muted;
      vid.play().catch(() => {
        vid.muted = true;
        setGlobalMuted(true);
        vid.play().catch(() => setBuffering(false));
      });
    } else {
      setUserPaused(true);
      vid.pause();
    }
  }

  function handleToggleMute(e: React.MouseEvent) {
    e.stopPropagation();
    const nextMuted = !muted;
    setGlobalMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
      if (!nextMuted && videoRef.current.paused) {
        setUserPaused(false);
        claimActivePlayer(playerId);
        videoRef.current.play().catch(() => undefined);
      }
    }
  }

  function handleFullscreen(e: React.MouseEvent) {
    e.stopPropagation();
    if (isAdoptedOutRef.current) return;
    const vid = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (onExpand) {
      let targetMuted = muted;
      if (typeof window !== 'undefined') {
        try {
          const saved = window.sessionStorage.getItem('reels_muted');
          if (saved === '1') targetMuted = true;
          else if (saved === '0' || saved === null) targetMuted = false;
        } catch {
          // ignore
        }
      }

      if (vid) {
        setNearViewport(true);
        if (!vid.getAttribute('src') && src) {
          vid.src = src;
        }
        // Keep playing seamlessly inside the user click gesture so audio unmutes with zero lag
        isAdoptedOutRef.current = true;
        vid.muted = targetMuted;
        if (vid.paused) {
          vid.play().catch(() => {
            vid.muted = true;
            vid.play().catch(() => undefined);
          });
        }
      }

      const restoreVideo = (el: HTMLVideoElement) => {
        isAdoptedOutRef.current = false;
        const host = videoHostRef.current;
        if (host && host.isConnected && el.parentNode !== host) {
          host.appendChild(el);
        }
        el.muted = globalMutedPreference;
        setMuted(globalMutedPreference);
        setCurrentTime(el.currentTime || 0);
        if (inViewRef.current) {
          if (el.paused) {
            el.play().catch(() => undefined);
          }
        } else if (!el.paused) {
          el.pause();
        }
      };

      onExpand({
        currentTime: vid?.currentTime || 0,
        muted: targetMuted,
        videoEl: vid,
        restoreVideo,
      });
      return;
    }
    if (!vid) return;
    if (vid.requestFullscreen) {
      vid.requestFullscreen().catch(() => undefined);
    } else if (vid.webkitEnterFullscreen) {
      vid.webkitEnterFullscreen();
    }
  }

  function handleScrub(e: React.MouseEvent<HTMLDivElement>) {
    e.stopPropagation();
    const vid = videoRef.current;
    if (!vid || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    vid.currentTime = pct * duration;
    setCurrentTime(vid.currentTime);
  }

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const remaining = Math.max(0, duration - currentTime);

  return (
    <div
      ref={containerRef}
      onMouseEnter={() => setShowControls(true)}
      onMouseLeave={() => setShowControls(false)}
      onClick={onExpand && !failed ? handleFullscreen : handleTogglePlay}
      className={cn(
        'relative w-full overflow-hidden bg-black flex items-center justify-center cursor-pointer select-none group',
        compact ? 'min-h-[160px] max-h-56 rounded-xl' : 'min-h-[240px] max-h-[500px] sm:max-h-[540px]',
        className
      )}
    >
      {failed ? (
        <div className="flex flex-col items-center justify-center gap-2 py-10 px-4 text-center text-white/70">
          <VideoOff className="size-7" />
          <p className="text-cap-l">Video unavailable right now</p>
        </div>
      ) : (
        <>
          <div ref={videoHostRef} className="w-full flex items-center justify-center">
            <video
              ref={videoRef}
              src={nearViewport ? src : undefined}
              poster={poster || undefined}
              playsInline
              loop
              muted={muted}
              preload={inView ? 'auto' : nearViewport ? 'metadata' : 'none'}
              crossOrigin="anonymous"
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) setDuration(d);
              }}
              onCanPlay={() => setBuffering(false)}
              onWaiting={() => {
                if (inView && !userPaused && !isAdoptedOutRef.current) setBuffering(true);
              }}
              onPlaying={() => {
                setIsPlaying(true);
                setBuffering(false);
              }}
              onPause={() => {
                setIsPlaying(false);
                setBuffering(false);
              }}
              onTimeUpdate={(e) => {
                setCurrentTime(e.currentTarget.currentTime);
              }}
              onError={() => {
                if (nearViewport) {
                  setFailed(true);
                  setBuffering(false);
                }
              }}
              className={cn(
                'w-full object-contain block mx-auto',
                compact ? 'max-h-56' : 'max-h-[500px] sm:max-h-[540px]',
                videoClassName
              )}
            />
          </div>

          {/* Centered Play icon only when paused or Save-Data mode */}
          {!isPlaying && !buffering && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
              <span
                className={cn(
                  'flex items-center justify-center rounded-full bg-brand-900/90 text-white ring-2 ring-white/90 shadow-lg transition-transform group-hover:scale-105',
                  compact ? 'size-11' : 'size-14'
                )}
              >
                <Play className={cn('fill-current ml-0.5', compact ? 'size-5' : 'size-6')} />
              </span>
            </div>
          )}

          {/* Buffering spinner only when actively waiting on network */}
          {buffering && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25"
            >
              <Loader2 className="size-7 text-white/90 animate-spin" />
            </div>
          )}

          {/* X.com-style bottom HUD: countdown timer + play/mute/fullscreen + progress bar */}
          <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/70 via-black/20 to-transparent pt-6 pb-2.5 px-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {showControls && (
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="size-7 rounded-full bg-black/65 text-white hover:bg-black/85 flex items-center justify-center cursor-pointer"
                  >
                    {isPlaying ? (
                      <Pause className="size-3.5 fill-current" />
                    ) : (
                      <Play className="size-3.5 fill-current ml-0.5" />
                    )}
                  </button>
                )}
                {duration > 0 && (
                  <span className="rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-mono font-semibold text-white leading-none">
                    {formatRemaining(remaining)}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted ? 'Unmute video' : 'Mute video'}
                  className="size-7 rounded-full bg-black/70 text-white hover:bg-black/90 flex items-center justify-center cursor-pointer transition-colors"
                >
                  {muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleFullscreen}
                  aria-label={onExpand ? 'Expand in Reels' : 'Fullscreen'}
                  className="size-7 rounded-full bg-black/70 text-white hover:bg-black/90 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Maximize2 className="size-3.5" />
                </button>
              </div>
            </div>

            {duration > 0 && (
              <div
                onClick={handleScrub}
                className="h-1 w-full rounded-full bg-white/30 overflow-hidden cursor-pointer hover:h-1.5 transition-all"
                role="slider"
                aria-label="Video progress"
                aria-valuemin={0}
                aria-valuemax={Math.round(duration)}
                aria-valuenow={Math.round(currentTime)}
              >
                <div
                  className="h-full bg-white rounded-full transition-[width] duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>

          {children}
        </>
      )}
    </div>
  );
}
