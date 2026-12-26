'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, VideoOff } from 'lucide-react';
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
 * Viewport-aware video player for feed posts:
 * - Defers network preload for off-screen videos so visible videos buffer immediately.
 * - Shows a subtle buffering indicator until the first frame / playback is ready.
 * - Appends `#t=0.001` when no poster is present so browsers paint the first frame.
 */
export function FeedVideoPlayer({
  src,
  poster,
  className,
  videoClassName,
  compact = false,
  children,
}: FeedVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  const [ready, setReady] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '250px 0px', threshold: 0.01 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const videoSrc =
    src && !poster && !src.includes('#') ? `${src}#t=0.001` : src;

  return (
    <div
      ref={containerRef}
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
            src={videoSrc}
            poster={poster || undefined}
            controls
            playsInline
            preload={inView ? 'metadata' : 'none'}
            onLoadedData={() => {
              setReady(true);
              setBuffering(false);
            }}
            onCanPlay={() => {
              setReady(true);
              setBuffering(false);
            }}
            onWaiting={() => setBuffering(true)}
            onPlaying={() => {
              setReady(true);
              setBuffering(false);
            }}
            onError={() => {
              setFailed(true);
              setBuffering(false);
            }}
            className={cn(
              'w-full object-contain block mx-auto transition-opacity duration-200',
              compact ? 'max-h-56' : 'max-h-[500px] sm:max-h-[540px]',
              ready || poster ? 'opacity-100' : 'opacity-0',
              videoClassName
            )}
          />
          {!failed && (buffering || (!ready && !poster)) && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35"
            >
              <Loader2 className="size-7 text-white/85 animate-spin" />
            </div>
          )}
          {children}
        </>
      )}
    </div>
  );
}
