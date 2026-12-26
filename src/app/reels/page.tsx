'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Bookmark,
  Film,
  Heart,
  MessageCircle,
  Play,
  Plus,
  Share2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SerializedPost } from '@/components/feed/PostCard';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

const LOVE_REACTION_ID = '2764-fe0f';

function ReelSlide({
  post,
  isActive,
  muted,
  onToggleMute,
}: {
  post: SerializedPost;
  isActive: boolean;
  muted: boolean;
  onToggleMute: () => void;
}) {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();
  const videoRef = useRef<HTMLVideoElement>(null);

  const [paused, setPaused] = useState(false);
  const [liked, setLiked] = useState(Boolean(post.viewerReactions?.includes(LOVE_REACTION_ID)));
  const [likesCount, setLikesCount] = useState(post.reactionsCount || 0);
  const [bookmarked, setBookmarked] = useState(Boolean(post.isBookmarked));

  const videoMedia = post.media?.find((m) => m.type === 'video');
  const videoSrc = resolveMediaUrl(videoMedia?.publicUrl || videoMedia?.url) || '';
  const posterSrc = resolveMediaUrl(videoMedia?.thumbnailUrl || videoMedia?.lqipBase64 || undefined) || undefined;

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (isActive && !paused) {
      vid.play().catch(() => {
        setPaused(true);
      });
    } else {
      vid.pause();
    }
  }, [isActive, paused]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  function togglePlay() {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      setPaused(false);
      vid.play().catch(() => undefined);
    } else {
      setPaused(true);
      vid.pause();
    }
  }

  async function toggleLike() {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    const prevLiked = liked;
    setLiked(!prevLiked);
    setLikesCount((c) => Math.max(0, c + (prevLiked ? -1 : 1)));
    try {
      await apiFetch(`/posts/${post.id}/react`, {
        method: 'POST',
        json: { action: 'react', unifiedId: LOVE_REACTION_ID, nativeSymbol: '❤️' },
      });
    } catch (err) {
      setLiked(prevLiked);
      setLikesCount((c) => Math.max(0, c + (prevLiked ? 1 : -1)));
      error('Could not react', err instanceof Error ? err.message : undefined);
    }
  }

  async function toggleBookmark() {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    const prev = bookmarked;
    setBookmarked(!prev);
    try {
      const res = await apiFetch<{ bookmarked: boolean }>(`/posts/${post.id}/react`, {
        method: 'POST',
        json: { action: 'bookmark' },
      });
      setBookmarked(res.bookmarked);
      success(res.bookmarked ? 'Saved to bookmarks' : 'Removed from bookmarks');
    } catch {
      setBookmarked(prev);
    }
  }

  function handleShare() {
    const url = `${window.location.origin}/publication/${post.hashId}`;
    if (navigator.share) {
      navigator.share({ title: post.title || 'Grovia Reel', url }).catch(() => undefined);
    } else {
      navigator.clipboard.writeText(url).then(() => success('Link copied'));
    }
  }

  if (!videoSrc) return null;

  return (
    <div className="relative w-full max-w-[420px] mx-auto aspect-[9/16] max-h-[78dvh] rounded-2xl overflow-hidden bg-black border border-bord-pr shadow-lg snap-center shrink-0">
      <video
        ref={videoRef}
        src={videoSrc}
        poster={posterSrc}
        playsInline
        loop
        muted={muted}
        preload={isActive ? 'metadata' : 'none'}
        onClick={togglePlay}
        className="w-full h-full object-contain bg-black cursor-pointer"
      />

      {paused && (
        <button
          type="button"
          onClick={togglePlay}
          className="absolute inset-0 flex items-center justify-center bg-black/20 cursor-pointer"
          aria-label="Play reel"
        >
          <span className="size-16 rounded-full bg-black/60 text-white flex items-center justify-center backdrop-blur-xs">
            <Play className="h-7 w-7 fill-current ml-0.5" />
          </span>
        </button>
      )}

      {/* Top-right mute button */}
      <button
        type="button"
        onClick={onToggleMute}
        className="absolute top-3 right-3 size-9 rounded-full bg-black/50 text-white backdrop-blur-xs flex items-center justify-center hover:bg-black/70 cursor-pointer z-10"
        aria-label={muted ? 'Unmute' : 'Mute'}
      >
        {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
      </button>

      {/* Right action rail */}
      <div className="absolute right-3 bottom-20 flex flex-col items-center gap-4 z-10 text-white">
        <button
          type="button"
          onClick={toggleLike}
          className="flex flex-col items-center gap-1 cursor-pointer"
          aria-label="Like reel"
        >
          <span className="size-10 rounded-full bg-black/45 backdrop-blur-xs flex items-center justify-center">
            <Heart className={`h-5 w-5 ${liked ? 'fill-red-500 text-red-500' : 'text-white'}`} />
          </span>
          <span className="text-cap-s font-semibold drop-shadow">{likesCount}</span>
        </button>

        <Link
          href={`/publication/${post.hashId}`}
          className="flex flex-col items-center gap-1"
          aria-label="Comments"
        >
          <span className="size-10 rounded-full bg-black/45 backdrop-blur-xs flex items-center justify-center">
            <MessageCircle className="h-5 w-5 text-white" />
          </span>
          <span className="text-cap-s font-semibold drop-shadow">{post.commentsCount || 0}</span>
        </Link>

        <button
          type="button"
          onClick={toggleBookmark}
          className="flex flex-col items-center gap-1 cursor-pointer"
          aria-label="Save reel"
        >
          <span className="size-10 rounded-full bg-black/45 backdrop-blur-xs flex items-center justify-center">
            <Bookmark className={`h-5 w-5 ${bookmarked ? 'fill-white text-white' : 'text-white'}`} />
          </span>
        </button>

        <button
          type="button"
          onClick={handleShare}
          className="flex flex-col items-center gap-1 cursor-pointer"
          aria-label="Share reel"
        >
          <span className="size-10 rounded-full bg-black/45 backdrop-blur-xs flex items-center justify-center">
            <Share2 className="h-5 w-5 text-white" />
          </span>
        </button>
      </div>

      {/* Bottom author + caption overlay */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-4 pr-16 text-white pointer-events-none">
        {post.author && (
          <Link
            href={`/@${post.author.username}`}
            className="inline-flex items-center gap-2 pointer-events-auto hover:underline"
          >
            <Avatar
              src={post.author.avatar}
              alt={post.author.username}
              verified={post.author.verified}
              size="sm"
            />
            <span className="text-par-n font-bold drop-shadow">
              {post.author.firstName} {post.author.lastName}
            </span>
          </Link>
        )}
        {post.content && (
          <p className="text-par-s text-white/95 line-clamp-2 mt-1.5 drop-shadow">
            {post.content}
          </p>
        )}
      </div>
    </div>
  );
}

export default function ReelsPage() {
  const [reels, setReels] = useState<SerializedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);

  const loadReels = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<SerializedPost[]>('/posts?mode=reels&limit=20');
      const withVideo = (Array.isArray(res) ? res : []).filter((p) =>
        p.media?.some((m) => m.type === 'video' && (m.publicUrl || m.url))
      );
      setReels(withVideo);
    } catch {
      setReels([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReels();
  }, [loadReels]);

  useEffect(() => {
    if (reels.length === 0 || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idx = Number((entry.target as HTMLElement).dataset.reelIdx);
            if (!Number.isNaN(idx)) setActiveIndex(idx);
          }
        }
      },
      { threshold: [0.6] }
    );
    slideRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [reels]);

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/explore"
                className="p-1.5 -ml-1.5 rounded-full text-lab-pr hover:bg-fill-tr shrink-0"
                aria-label="Back to explore"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Reels</h1>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/watch">
                <Button size="sm" variant="secondary">
                  Watch
                </Button>
              </Link>
              <Link href="/new/post">
                <Button size="sm" variant="primary">
                  <Plus className="h-4 w-4" />
                  <span>Upload</span>
                </Button>
              </Link>
            </div>
          </div>
        </div>

        <div className="p-4 space-y-6 snap-y snap-mandatory">
          {loading ? (
            <div className="max-w-[420px] mx-auto aspect-[9/16] max-h-[75dvh] rounded-2xl bg-fill-qt animate-pulse" />
          ) : reels.length === 0 ? (
            <EmptyState
              icon={Film}
              title="No reels yet"
              description="Upload a video and check 'Share to Reels feed' to be the first creator here."
              action={
                <Link href="/new/post">
                  <Button size="sm" variant="primary">
                    Create Reel
                  </Button>
                </Link>
              }
            />
          ) : (
            reels.map((post, idx) => (
              <div
                key={post.id}
                ref={(el) => {
                  slideRefs.current[idx] = el;
                }}
                data-reel-idx={idx}
              >
                <ReelSlide
                  post={post}
                  isActive={activeIndex === idx}
                  muted={muted}
                  onToggleMute={() => setMuted((m) => !m)}
                />
              </div>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
