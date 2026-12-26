'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FastForward,
  Film,
  Heart,
  Loader2,
  MessageCircle,
  Play,
  Plus,
  Send,
  Share2,
  Star,
  Tv,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SerializedPost } from '@/components/feed/PostCard';
import { Avatar } from '@/components/ui/avatar';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch, apiFetchWithMeta } from '@/lib/api-client';
import { formatRelativeTime } from '@/lib/i18n';
import { resolveMediaUrl } from '@/lib/media-url';
import { abbreviateNumber } from '@/lib/utils';

const LOVE_REACTION_ID = '2764-fe0f';

interface ReelCommentItem {
  id: string;
  content: string;
  createdAt: string;
  author?: {
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified?: boolean;
  };
}

function ReelSlide({
  post,
  isActive,
  shouldMountVideo,
  muted,
  autoplayBlocked,
  onAutoplayBlocked,
  onToggleMute,
  onOpenComments,
}: {
  post: SerializedPost;
  isActive: boolean;
  shouldMountVideo: boolean;
  muted: boolean;
  autoplayBlocked: boolean;
  onAutoplayBlocked: () => void;
  onToggleMute: () => void;
  onOpenComments: (post: SerializedPost) => void;
}) {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const videoRef = useRef<HTMLVideoElement>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapRef = useRef<number>(0);

  const [paused, setPaused] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [fastForward, setFastForward] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const [progress, setProgress] = useState(0);
  const [captionExpanded, setCaptionExpanded] = useState(false);

  const [liked, setLiked] = useState(Boolean(post.viewerReactions?.includes(LOVE_REACTION_ID)));
  const [likesCount, setLikesCount] = useState(post.reactionsCount || 0);
  const [bookmarked, setBookmarked] = useState(Boolean(post.isBookmarked));
  const [followingAuthor, setFollowingAuthor] = useState(false);

  const videoMedia = post.media?.find((m) => m.type === 'video');
  const videoSrc = resolveMediaUrl(videoMedia?.publicUrl || videoMedia?.url) || '';
  const posterSrc =
    resolveMediaUrl(videoMedia?.thumbnailUrl || videoMedia?.lqipBase64 || undefined) || undefined;

  const authorId = String(post.author?._id || post.author?.id || '');
  const isSelf = Boolean(user && authorId && user.id === authorId);
  const authorName =
    `${post.author?.firstName || ''} ${post.author?.lastName || ''}`.trim() ||
    post.author?.username ||
    'Creator';

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (isActive && !paused) {
      const effectiveMuted = muted || autoplayBlocked;
      vid.muted = effectiveMuted;
      vid.playbackRate = fastForward ? 2 : 1;
      const playPromise = vid.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: unknown) => {
          // Match Social-Node reels.js: if browser blocks unmuted autoplay, retry muted and show single "Tap to unmute" pill
          const errName = err instanceof Error ? err.name : '';
          if (!effectiveMuted && errName === 'NotAllowedError') {
            onAutoplayBlocked();
            vid.muted = true;
            vid.play().catch(() => {
              setPaused(true);
            });
          } else {
            setPaused(true);
          }
        });
      }
    } else {
      vid.pause();
      if (!isActive) {
        vid.currentTime = 0;
        setPlaying(false);
        setProgress(0);
        setPaused(false);
      }
    }
  }, [isActive, paused, muted, autoplayBlocked, fastForward, onAutoplayBlocked]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = muted || autoplayBlocked;
  }, [muted, autoplayBlocked]);

  async function triggerLike(forceLike = false) {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (forceLike && liked) return;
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

  async function handleFollowAuthor() {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!authorId) return;
    try {
      const res = await apiFetch<{ following: boolean }>('/relations', {
        method: 'POST',
        json: { action: 'follow', targetUserId: authorId },
      });
      setFollowingAuthor(res.following);
      success(res.following ? `Following @${post.author?.username}` : `Unfollowed @${post.author?.username}`);
    } catch (err) {
      error('Action failed', err instanceof Error ? err.message : undefined);
    }
  }

  function handleShare() {
    const url = `${window.location.origin}/publication/${post.hashId}`;
    if (navigator.share) {
      navigator.share({ title: post.title || 'Grovia Reel', url }).catch(() => undefined);
    } else {
      navigator.clipboard.writeText(url).then(() => success('Reel link copied'));
    }
  }

  // Gesture handling matching Social-Node reels.js: tap = play/pause, double-tap = heart, hold = 2x speed
  function handlePointerDown() {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      setFastForward(true);
      if (videoRef.current) videoRef.current.playbackRate = 2;
    }, 320);
  }

  function handlePointerUp() {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (fastForward) {
      setFastForward(false);
      if (videoRef.current) videoRef.current.playbackRate = 1;
      return;
    }

    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      lastTapRef.current = 0;
      setHeartBurst(true);
      setTimeout(() => setHeartBurst(false), 650);
      void triggerLike(true);
      return;
    }
    lastTapRef.current = now;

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

  function handlePointerLeave() {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (fastForward) {
      setFastForward(false);
      if (videoRef.current) videoRef.current.playbackRate = 1;
    }
  }

  if (!videoSrc) return null;

  return (
    <section className="relative flex h-full w-full snap-start snap-always items-center justify-center lg:gap-4">
      {/* Video Frame matching Social-Node Nova __feeds_reel.ejs */}
      <div className="absolute inset-0 overflow-hidden bg-black lg:relative lg:inset-auto lg:aspect-[9/16] lg:h-[calc(100%-2rem)] lg:max-w-[calc(100%-4.5rem)] lg:rounded-2xl lg:shadow-2xl">
        {shouldMountVideo && (
          <video
            ref={videoRef}
            src={videoSrc}
            poster={posterSrc}
            playsInline
            loop
            muted={muted || autoplayBlocked}
            preload={isActive ? 'auto' : 'metadata'}
            onPlaying={() => setPlaying(true)}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration && Number.isFinite(v.duration)) {
                setProgress(Math.min(100, (v.currentTime / v.duration) * 100));
              }
            }}
            className="pointer-events-none absolute inset-0 size-full object-contain bg-black"
          />
        )}

        {posterSrc && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={posterSrc}
            alt=""
            className={`pointer-events-none absolute inset-0 size-full object-contain transition-opacity duration-200 ${
              playing ? 'opacity-0' : 'opacity-100'
            }`}
          />
        )}

        {/* Interactive gesture surface */}
        <div
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerLeave}
          onPointerLeave={handlePointerLeave}
          className="absolute inset-0 z-10 cursor-pointer touch-pan-y select-none"
        />

        {/* Paused indicator */}
        {paused && (
          <div className="pointer-events-none absolute inset-0 z-10 m-auto flex size-16 items-center justify-center rounded-full bg-black/45 backdrop-blur-xs">
            <Play className="size-8 fill-white text-white ml-0.5" />
          </div>
        )}

        {/* 2x Speed hold indicator */}
        {fastForward && (
          <div className="pointer-events-none absolute inset-x-0 top-[calc(env(safe-area-inset-top)+4rem)] z-20 flex justify-center lg:top-4">
            <span className="flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-par-s font-semibold text-white">
              <FastForward className="size-4 fill-white" />
              2x
            </span>
          </div>
        )}

        {/* Double-tap heart burst */}
        <div
          className={`pointer-events-none absolute inset-0 z-20 m-auto flex size-24 items-center justify-center transition-all duration-300 ${
            heartBurst ? 'scale-110 opacity-100' : 'scale-75 opacity-0'
          }`}
        >
          <Heart className="size-24 fill-white text-white drop-shadow-lg" />
        </div>

        {/* Single Mute button — hidden while the centered "Tap to unmute" pill is visible to avoid duplicate controls */}
        {!autoplayBlocked && (
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="absolute right-3 top-[calc(env(safe-area-inset-top)+3.75rem)] z-20 flex size-10 items-center justify-center rounded-full bg-black/35 text-white transition-colors hover:bg-black/55 cursor-pointer lg:left-3 lg:right-auto lg:top-3"
          >
            {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
          </button>
        )}

        {/* Bottom gradient + Author & Caption details */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-56 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col gap-2 pl-4 pr-16 pb-[calc(env(safe-area-inset-bottom)+1rem)] lg:pr-4 lg:pb-4">
          <div className="pointer-events-auto flex max-w-full items-center gap-2.5 self-start">
            {post.author?.username ? (
              <Link
                href={`/@${post.author.username}`}
                className="flex items-center gap-2 min-w-0 hover:underline"
              >
                <span className="rounded-full border border-white/70 shrink-0 overflow-hidden">
                  <Avatar
                    src={post.author.avatar}
                    alt={post.author.username}
                    size="sm"
                  />
                </span>
                <span className="truncate text-par-s font-semibold text-white drop-shadow-sm">
                  {authorName}
                </span>
                {post.author.verified && (
                  <CheckCircle2 className="size-4 fill-brand-900 text-white shrink-0" />
                )}
              </Link>
            ) : (
              <span className="text-par-s font-semibold text-white">{authorName}</span>
            )}

            {!isSelf && authorId && (
              <button
                type="button"
                onClick={handleFollowAuthor}
                className={`shrink-0 rounded-full px-3 py-1 text-cap-s font-semibold transition-colors cursor-pointer ${
                  followingAuthor
                    ? 'bg-white/20 text-white'
                    : 'border border-white/75 text-white hover:bg-white/15'
                }`}
              >
                {followingAuthor ? 'Following' : 'Follow'}
              </button>
            )}
          </div>

          {post.content && (
            <button
              type="button"
              onClick={() => setCaptionExpanded((v) => !v)}
              className={`pointer-events-auto text-left text-par-s text-white/95 drop-shadow-sm cursor-pointer ${
                captionExpanded ? 'max-h-[40dvh] overflow-y-auto' : 'line-clamp-2'
              }`}
            >
              {post.content}
            </button>
          )}
        </div>

        {/* Bottom thin live playback progress bar */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-0.5 bg-white/25">
          <div
            className="h-full bg-white transition-[width] duration-150"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* External Right Action Rail (exact Social-Node Nova positioning) */}
      <div className="absolute right-2 bottom-[calc(env(safe-area-inset-bottom)+1.25rem)] z-20 flex flex-col items-center gap-3.5 text-center text-cap-s font-medium text-white lg:static lg:mb-4 lg:self-end">
        {/* Like */}
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={() => void triggerLike(false)}
            aria-label={liked ? 'Unlike' : 'Like'}
            className="flex size-10 items-center justify-center rounded-full bg-black/35 transition-colors hover:bg-black/55 cursor-pointer lg:bg-white/10 lg:hover:bg-white/20"
          >
            <Heart
              className={`size-5 ${liked ? 'fill-red-500 text-red-500' : 'text-white'}`}
            />
          </button>
          <span className="drop-shadow-sm">{abbreviateNumber(likesCount)}</span>
        </div>

        {/* Comments drawer trigger */}
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={() => onOpenComments(post)}
            aria-label="Comments"
            className="flex size-10 items-center justify-center rounded-full bg-black/35 transition-colors hover:bg-black/55 cursor-pointer lg:bg-white/10 lg:hover:bg-white/20"
          >
            <MessageCircle className="size-5 text-white" />
          </button>
          <span className="drop-shadow-sm">{abbreviateNumber(post.commentsCount || 0)}</span>
        </div>

        {/* Share */}
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share"
            className="flex size-10 items-center justify-center rounded-full bg-black/35 transition-colors hover:bg-black/55 cursor-pointer lg:bg-white/10 lg:hover:bg-white/20"
          >
            <Share2 className="size-5 text-white" />
          </button>
          <span className="drop-shadow-sm">{abbreviateNumber(post.repostsCount || 0)}</span>
        </div>

        {/* Save / Bookmark */}
        <button
          type="button"
          onClick={toggleBookmark}
          aria-label={bookmarked ? 'Remove bookmark' : 'Save reel'}
          className="flex size-10 items-center justify-center rounded-full bg-black/35 transition-colors hover:bg-black/55 cursor-pointer lg:bg-white/10 lg:hover:bg-white/20"
        >
          <Bookmark
            className={`size-5 ${bookmarked ? 'fill-white text-white' : 'text-white'}`}
          />
        </button>

        {/* Open full publication */}
        <Link
          href={`/publication/${post.hashId}`}
          aria-label="Open publication"
          className="flex size-10 items-center justify-center rounded-full bg-black/35 transition-colors hover:bg-black/55 lg:bg-white/10 lg:hover:bg-white/20"
        >
          <ExternalLink className="size-4 text-white" />
        </Link>
      </div>
    </section>
  );
}

export default function ReelsPage() {
  const router = useRouter();
  const { user, locale } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'for_you' | 'following'>('for_you');
  const [reels, setReels] = useState<SerializedPost[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem('reels_muted') === '1';
    } catch {
      return false;
    }
  });
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const setMutedPersist = useCallback((nextMuted: boolean) => {
    setMuted(nextMuted);
    setAutoplayBlocked(false);
    try {
      window.sessionStorage.setItem('reels_muted', nextMuted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleAutoplayBlocked = useCallback(() => {
    setAutoplayBlocked(true);
  }, []);

  // Slide-out / Bottom-sheet Comments Panel matching Social-Node #reels-comments
  const [commentsPost, setCommentsPost] = useState<SerializedPost | null>(null);
  const [comments, setComments] = useState<ReelCommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const streamRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);

  const loadReels = useCallback(
    async (pageNum: number, activeTab: 'for_you' | 'following', append: boolean) => {
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setActiveIndex(0);
      }
      try {
        const qs = new URLSearchParams({
          mode: 'reels',
          tab: activeTab,
          page: String(pageNum),
          limit: '15',
        });
        const { data, meta } = await apiFetchWithMeta<SerializedPost[]>(`/posts?${qs.toString()}`);
        const withVideo = (Array.isArray(data) ? data : []).filter((p) =>
          p.media?.some((m) => m.type === 'video' && (m.publicUrl || m.url))
        );
        setReels((prev) => (append ? [...prev, ...withVideo] : withVideo));
        setHasMore(Boolean(meta?.hasMore));
        setPage(pageNum);
      } catch {
        if (!append) setReels([]);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadReels(1, tab, false);
  }, [tab, loadReels]);

  // Observe active slide in snap container
  useEffect(() => {
    const root = streamRef.current;
    if (!root || reels.length === 0 || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idx = Number((entry.target as HTMLElement).dataset.reelIdx);
            if (!Number.isNaN(idx)) {
              setActiveIndex(idx);
              if (idx >= reels.length - 2 && hasMore && !loadingMore) {
                void loadReels(page + 1, tab, true);
              }
            }
          }
        }
      },
      { root, threshold: [0.6] }
    );
    slideRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [reels, hasMore, loadingMore, page, tab, loadReels]);

  const scrollToIndex = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(reels.length - 1, nextIdx));
      const target = slideRefs.current[clamped];
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [reels.length]
  );

  // Desktop keyboard navigation (ArrowUp / ArrowDown / M)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      } else if (e.key.toLowerCase() === 'm') {
        setMutedPersist(!(muted || autoplayBlocked));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, scrollToIndex, muted, autoplayBlocked, setMutedPersist]);

  const openCommentsFor = useCallback(async (post: SerializedPost) => {
    setCommentsPost(post);
    setLoadingComments(true);
    try {
      const res = await apiFetch<ReelCommentItem[]>(`/posts/${post.id}/comments`);
      setComments(Array.isArray(res) ? res : []);
    } catch {
      setComments([]);
    } finally {
      setLoadingComments(false);
    }
  }, []);

  async function handlePostComment(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!commentsPost || !commentText.trim()) return;
    setPostingComment(true);
    try {
      const created = await apiFetch<ReelCommentItem>(`/posts/${commentsPost.id}/comments`, {
        method: 'POST',
        json: { content: commentText.trim() },
      });
      setComments((prev) => [created, ...prev]);
      setReels((prev) =>
        prev.map((r) =>
          r.id === commentsPost.id ? { ...r, commentsCount: (r.commentsCount || 0) + 1 } : r
        )
      );
      setCommentsPost((prev) =>
        prev ? { ...prev, commentsCount: (prev.commentsCount || 0) + 1 } : prev
      );
      setCommentText('');
      success('Comment posted');
    } catch (err) {
      error('Could not post comment', err instanceof Error ? err.message : undefined);
    } finally {
      setPostingComment(false);
    }
  }

  return (
    <AppShell fullWidth hideDesktopSidebar hideMobileChrome hideMobileHeader viewportLocked>
      <div className="relative flex h-dvh w-full overflow-hidden bg-black text-white">
        {/* Desktop Left Sidebar matching Social-Node Nova reels.ejs */}
        <aside className="hidden w-56 shrink-0 flex-col gap-1 border-r border-white/10 p-3 lg:flex">
          <div className="mb-3 flex items-center gap-2">
            <BackButton
              fallbackHref="/"
              label="Back"
              className="size-10 ml-0 text-white hover:bg-white/10"
            />
            <h1 className="text-title-3 font-bold text-white">Reels</h1>
          </div>

          <button
            type="button"
            onClick={() => setTab('for_you')}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-par-s font-semibold text-white transition-colors cursor-pointer ${
              tab === 'for_you' ? 'bg-white/12' : 'hover:bg-white/10 text-white/75'
            }`}
          >
            <Star className="size-5 shrink-0" />
            <span className="truncate">For You</span>
          </button>

          {user && (
            <button
              type="button"
              onClick={() => setTab('following')}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-par-s font-semibold text-white transition-colors cursor-pointer ${
                tab === 'following' ? 'bg-white/12' : 'hover:bg-white/10 text-white/75'
              }`}
            >
              <Users className="size-5 shrink-0" />
              <span className="truncate">Following</span>
            </button>
          )}

          <div className="my-2 h-px bg-white/10" />

          <Link
            href="/watch"
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-par-s font-semibold text-white/80 hover:bg-white/10 hover:text-white transition-colors"
          >
            <Tv className="size-5 shrink-0" />
            <span className="truncate">Watch Videos</span>
          </Link>
          <Link
            href="/new/post"
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-par-s font-semibold text-white/80 hover:bg-white/10 hover:text-white transition-colors"
          >
            <Plus className="size-5 shrink-0" />
            <span className="truncate">Upload Reel</span>
          </Link>
        </aside>

        {/* Main Reels Stage */}
        <div className="relative min-w-0 flex-1 h-full">
          {/* Mobile Translucent Top Bar matching Social-Node Nova */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center bg-gradient-to-b from-black/60 to-transparent px-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-6 lg:hidden">
            <div className="pointer-events-auto">
              <BackButton
                fallbackHref="/"
                label="Back"
                className="size-10 ml-0 text-white hover:bg-white/15"
              />
            </div>
            <div className="pointer-events-auto flex min-w-0 flex-1 items-center justify-center gap-5 pr-10 text-par-m font-semibold drop-shadow-sm">
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => setTab('following')}
                    className={`cursor-pointer text-white transition-opacity ${
                      tab === 'following' ? 'opacity-100' : 'opacity-60'
                    }`}
                  >
                    Following
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('for_you')}
                    className={`cursor-pointer text-white transition-opacity ${
                      tab === 'for_you' ? 'opacity-100' : 'opacity-60'
                    }`}
                  >
                    For You
                  </button>
                </>
              ) : (
                <span>Reels</span>
              )}
            </div>
          </div>

          {loading ? (
            <div className="flex h-full items-center justify-center">
              <Loader2 className="size-8 animate-spin text-white/70" />
            </div>
          ) : reels.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center space-y-4">
              <div className="size-16 rounded-full bg-white/10 flex items-center justify-center">
                <Film className="size-8 text-white/80" />
              </div>
              <div className="space-y-1">
                <h2 className="text-title-3 font-bold text-white">
                  {tab === 'following' ? 'No reels from people you follow' : 'No reels yet'}
                </h2>
                <p className="text-par-s text-white/65 max-w-xs">
                  {tab === 'following'
                    ? 'Switch to For You to discover trending reels across Grovia.'
                    : 'Upload a video and toggle "Share to Reels feed" to publish the first reel.'}
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                {tab === 'following' && (
                  <Button size="sm" variant="primary" onClick={() => setTab('for_you')}>
                    For You
                  </Button>
                )}
                <Link href="/new/post">
                  <Button size="sm" variant="secondary">
                    <Plus className="size-4" /> Upload Reel
                  </Button>
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Vertical snap stream */}
              <div
                ref={streamRef}
                className="h-full snap-y snap-mandatory overflow-y-auto overscroll-y-contain hidden-scroll"
              >
                {reels.map((post, idx) => (
                  <div
                    key={post.id}
                    ref={(el) => {
                      slideRefs.current[idx] = el;
                    }}
                    data-reel-idx={idx}
                    className="h-full w-full snap-start snap-always"
                  >
                    <ReelSlide
                      post={post}
                      isActive={activeIndex === idx}
                      shouldMountVideo={Math.abs(activeIndex - idx) <= 1}
                      muted={muted}
                      autoplayBlocked={autoplayBlocked}
                      onAutoplayBlocked={handleAutoplayBlocked}
                      onToggleMute={() => setMutedPersist(!(muted || autoplayBlocked))}
                      onOpenComments={(p) => void openCommentsFor(p)}
                    />
                  </div>
                ))}
              </div>

              {/* Single floating "Tap to unmute" pill — only appears when browser blocks unmuted autoplay (exact Social-Node reels.js behavior) */}
              {autoplayBlocked && (
                <button
                  type="button"
                  onClick={() => setMutedPersist(false)}
                  className="absolute left-1/2 top-[calc(env(safe-area-inset-top)+4rem)] z-30 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/60 px-4 py-2 text-par-s font-semibold text-white backdrop-blur-xs hover:bg-black/75 cursor-pointer lg:top-6"
                >
                  <VolumeX className="size-4" />
                  <span>Tap to unmute</span>
                </button>
              )}

              {/* Desktop Prev / Next Vertical Arrows */}
              <div className="absolute right-6 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-3 lg:flex">
                <button
                  type="button"
                  disabled={activeIndex <= 0}
                  onClick={() => scrollToIndex(activeIndex - 1)}
                  aria-label="Previous reel"
                  className="flex size-11 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 disabled:pointer-events-none disabled:opacity-30 cursor-pointer"
                >
                  <ChevronUp className="size-6" />
                </button>
                <button
                  type="button"
                  disabled={activeIndex >= reels.length - 1}
                  onClick={() => scrollToIndex(activeIndex + 1)}
                  aria-label="Next reel"
                  className="flex size-11 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 disabled:pointer-events-none disabled:opacity-30 cursor-pointer"
                >
                  <ChevronDown className="size-6" />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Comments Panel: Mobile Bottom Sheet / Desktop Right Docked Drawer (matching Social-Node #reels-comments) */}
        {commentsPost && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/45 lg:hidden"
              onClick={() => setCommentsPost(null)}
            />
            <aside
              role="dialog"
              aria-label="Comments"
              className="fixed inset-x-0 bottom-0 z-40 flex h-[72dvh] flex-col rounded-t-3xl bg-bg-pr pb-safe text-lab-pr shadow-2xl lg:static lg:z-auto lg:h-full lg:w-[25rem] lg:shrink-0 lg:rounded-none lg:border-l lg:border-bord-pr lg:pb-0"
            >
              <div className="shrink-0 border-b border-bord-pr">
                <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-bord-pr lg:hidden" />
                <div className="flex items-center justify-between gap-2 px-5 py-3">
                  <h2 className="text-par-l font-bold text-lab-pr">
                    Comments{' '}
                    <span className="text-lab-sc font-medium">
                      ({commentsPost.commentsCount || 0})
                    </span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setCommentsPost(null)}
                    aria-label="Close comments"
                    className="size-8 rounded-full flex items-center justify-center text-lab-sc hover:bg-fill-qt hover:text-lab-pr cursor-pointer"
                  >
                    <X className="size-5" />
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
                {loadingComments ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="size-5 animate-spin text-lab-sc" />
                  </div>
                ) : comments.length === 0 ? (
                  <p className="text-center text-par-s text-lab-sc py-10">
                    No comments yet. Start the conversation!
                  </p>
                ) : (
                  comments.map((c) => (
                    <div key={c.id} className="flex items-start gap-2.5">
                      <Avatar
                        src={c.author?.avatar}
                        alt={c.author?.username || 'user'}
                        verified={c.author?.verified}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <Link
                            href={c.author?.username ? `/@${c.author.username}` : '#'}
                            className="text-par-s font-bold text-lab-pr hover:underline truncate"
                          >
                            {c.author?.firstName} {c.author?.lastName}
                          </Link>
                          <span className="text-cap-s text-lab-sc shrink-0">
                            {formatRelativeTime(c.createdAt, locale)}
                          </span>
                        </div>
                        <p className="text-par-n text-lab-pr2 mt-0.5 whitespace-pre-wrap break-words">
                          {c.content}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {commentsPost.commentsDisabled ? (
                <div className="shrink-0 border-t border-bord-pr px-4 py-3 text-center text-cap-l text-lab-sc">
                  Comments are disabled for this reel.
                </div>
              ) : (
                <form
                  onSubmit={handlePostComment}
                  className="shrink-0 border-t border-bord-pr p-3 flex items-center gap-2 bg-bg-pr"
                >
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={user ? 'Write a comment...' : 'Sign in to comment...'}
                    className="flex-1 h-10 rounded-full bg-input-pr border border-transparent focus:border-bord-pr px-4 text-par-s text-lab-pr placeholder:text-lab-tr outline-hidden"
                  />
                  <Button
                    type="submit"
                    size="icon"
                    variant="primary"
                    loading={postingComment}
                    disabled={!commentText.trim()}
                    aria-label="Send comment"
                  >
                    <Send className="size-4" />
                  </Button>
                </form>
              )}
            </aside>
          </>
        )}
      </div>
    </AppShell>
  );
}
