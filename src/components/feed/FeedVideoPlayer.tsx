'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Play, VideoOff } from 'lucide-react';
import { cn } from '@/lib/utils';

interface FeedVideoPlayerProps {
  src: string;
  poster?: string | null;
  className?: string;
  videoClassName?: string;
  compact?: boolean;
  children?: React.ReactNode;
}

/**
 * Data-saver, instant-loading feed video player matching Social-Node's pattern:
 * - Uses `preload="none"` until the user hits Play (zero wasted bytes or competing downloads on feed load).
 * - Displays poster/thumbnail + clean centered Play overlay immediately.
 * - Shows a buffering spinner only while actively loading/waiting after Play is tapped.
 * - Adds `playsInline` and native controls once activated.
 */
export function FeedVideoPlayer({
  src,
  poster,
  className,
  videoClassName,
  compact = false,
  children,
}: FeedVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [activated, setActivated] = useState(false);
  const [ready, setReady] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!activated) return;
    const vid = videoRef.current;
    if (!vid) return;
    vid.preload = 'auto';
    vid.play().catch(() => {
      setBuffering(false);
    });
  }, [activated]);

  const handleActivate = () => {
    if (failed) return;
    setBuffering(true);
    setActivated(true);
  };

  return (
    <div
      className={cn(
        'relative w-full overflow-hidden bg-black flex items-center justify-center',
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
          <video
            ref={videoRef}
            src={activated ? src : poster ? undefined : `${src}#t=0.5`}
            poster={poster || undefined}
            controls={activated}
            playsInline
            preload="none"
            crossOrigin="anonymous"
            onLoadedData={() => {
              setReady(true);
              setBuffering(false);
            }}
            onCanPlay={() => {
              setReady(true);
              setBuffering(false);
            }}
            onWaiting={() => {
              if (activated) setBuffering(true);
            }}
            onPlaying={() => {
              setReady(true);
              setBuffering(false);
            }}
            onError={() => {
              if (activated) {
                setFailed(true);
                setBuffering(false);
              }
            }}
            className={cn(
              'w-full object-contain block mx-auto transition-opacity duration-200',
              compact ? 'max-h-56' : 'max-h-[500px] sm:max-h-[540px]',
              activated && ready ? 'opacity-100' : poster ? 'opacity-100' : 'opacity-90',
              videoClassName
            )}
          />

          {!activated && (
            <button
              type="button"
              onClick={handleActivate}
              aria-label="Play video"
              className="absolute inset-0 flex items-center justify-center bg-black/25 hover:bg-black/35 transition-colors cursor-pointer group"
            >
              <span
                className={cn(
                  'flex items-center justify-center rounded-full bg-black/65 text-white ring-2 ring-white/80 shadow-lg transition-transform group-hover:scale-105',
                  compact ? 'size-11' : 'size-14'
                )}
              >
                <Play className={cn('fill-current ml-0.5', compact ? 'size-5' : 'size-6')} />
              </span>
            </button>
          )}

          {activated && buffering && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30"
            >
              <Loader2 className="size-7 text-white/90 animate-spin" />
            </div>
          )}

          {children}
        </>
      )}
    </div>
  );
}
