'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FastForward,
  Film,
  Heart,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Play,
  Plus,
  Send,
  Share2,
  Smile,
  Star,
  User as UserIcon,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { SerializedPost } from '@/components/feed/PostCard';
import { WhoReactedModal } from '@/components/feed/WhoReactedModal';
import { Avatar } from '@/components/ui/avatar';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import {
  FloatingReactionBar,
  getNovaReactionById,
  NOVA_REACTIONS,
  NovaReactionDef,
  NovaReactionIcon,
} from '@/components/ui/reaction-picker';
import { useBottomSheetDrag } from '@/components/mobile/useBottomSheetDrag';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch, apiFetchWithMeta } from '@/lib/api-client';
import { formatRelativeTime } from '@/lib/i18n';
import { resolveMediaUrl } from '@/lib/media-url';
import { abbreviateNumber } from '@/lib/utils';
import type { ReelsLaunchTab } from './reels-launcher';

const LOVE_REACTION_ID = '2764-fe0f';
const REELS_PAGE_SIZE = 6;
const REELS_CACHE_TTL_MS = 45_000;
const REELS_STORAGE_PREFIX = 'grovia_reels_cache_v1:';
const REELS_LAUNCH_KEY = 'grovia_reels_launch_v1';

export type ReelTab = 'for_you' | 'following';

interface ReelPost extends SerializedPost {
  authorIsFollowing?: boolean;
}

interface ReelsLaunchHandoff {
  post: ReelPost;
  currentTime?: number;
  muted?: boolean;
  ts: number;
}

interface ReelsCacheEntry {
  items: ReelPost[];
  page: number;
  hasMore: boolean;
  ts: number;
  userId?: string;
}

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

const reelsMemoryCache = new Map<ReelTab, ReelsCacheEntry>();

function consumeReelsLaunchHandoff(startId: string | null): ReelsLaunchHandoff | null {
  if (!startId || typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(REELS_LAUNCH_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(REELS_LAUNCH_KEY);
    const parsed = JSON.parse(raw) as ReelsLaunchHandoff;
    if (!parsed?.post || Date.now() - Number(parsed.ts || 0) > 20_000) return null;
    const pid = String(parsed.post.id || parsed.post._id || '');
    const hid = String(parsed.post.hashId || '');
    if (pid === startId || hid === startId) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function readReelsCache(tab: ReelTab, userId?: string): ReelsCacheEntry | null {
  const mem = reelsMemoryCache.get(tab);
  if (mem && (!userId || !mem.userId || mem.userId === userId)) {
    return mem;
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(`${REELS_STORAGE_PREFIX}${tab}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ReelsCacheEntry;
    if (
      parsed &&
      Array.isArray(parsed.items) &&
      (!userId || !parsed.userId || parsed.userId === userId)
    ) {
      reelsMemoryCache.set(tab, parsed);
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeReelsCache(tab: ReelTab, entry: ReelsCacheEntry) {
  reelsMemoryCache.set(tab, entry);
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(`${REELS_STORAGE_PREFIX}${tab}`, JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }
}

function clearReelsTabCache(tab: ReelTab) {
  reelsMemoryCache.delete(tab);
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(`${REELS_STORAGE_PREFIX}${tab}`);
  } catch {
    // ignore
  }
}

function ReelSlide({
  post,
  isActive,
  isNext,
  shouldMountVideo,
  muted,
  autoplayBlocked,
  followingAuthor,
  initialTime = 0,
  adoptedVideoEl = null,
  onRestoreAdoptedVideo,
  onAutoplayBlocked,
  onToggleMute,
  onToggleFollowAuthor,
  onOpenComments,
  onNavigateAway,
}: {
  post: ReelPost;
  isActive: boolean;
  isNext: boolean;
  shouldMountVideo: boolean;
  muted: boolean;
  autoplayBlocked: boolean;
  followingAuthor: boolean;
  initialTime?: number;
  adoptedVideoEl?: HTMLVideoElement | null;
  onRestoreAdoptedVideo?: (el: HTMLVideoElement) => void;
  onAutoplayBlocked: () => void;
  onToggleMute: () => void;
  onToggleFollowAuthor: (authorId: string, username?: string) => Promise<void>;
  onOpenComments: (post: ReelPost) => void;
  onNavigateAway?: () => void;
}) {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const videoRef = useRef<HTMLVideoElement>(null);
  const adoptedSlotRef = useRef<HTMLDivElement>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapRef = useRef<number>(0);
  const appliedInitialTimeRef = useRef<boolean>(false);
  const pointerOriginRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const hasWarmAdopted = Boolean(adoptedVideoEl && adoptedVideoEl.readyState >= 2);
  const [paused, setPaused] = useState(false);
  const [playing, setPlaying] = useState(hasWarmAdopted);
  const [buffering, setBuffering] = useState(!hasWarmAdopted);
  const [isLandscape, setIsLandscape] = useState<boolean>(() =>
    Boolean(
      adoptedVideoEl &&
        adoptedVideoEl.videoWidth > 0 &&
        adoptedVideoEl.videoHeight > 0 &&
        adoptedVideoEl.videoWidth > adoptedVideoEl.videoHeight * 1.08
    )
  );
  const [fastForward, setFastForward] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const [progress, setProgress] = useState(() => {
    if (adoptedVideoEl && adoptedVideoEl.duration && Number.isFinite(adoptedVideoEl.duration)) {
      return Math.min(100, (adoptedVideoEl.currentTime / adoptedVideoEl.duration) * 100);
    }
    return 0;
  });
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  const [viewerReactions, setViewerReactions] = useState<string[]>(post.viewerReactions || []);
  const [reactionsCount, setReactionsCount] = useState(post.reactionsCount || 0);
  const [reactionBarOpen, setReactionBarOpen] = useState(false);
  const [whoReactedOpen, setWhoReactedOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const reactionWrapRef = useRef<HTMLDivElement>(null);
  const reactionHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const [bookmarked, setBookmarked] = useState(Boolean(post.isBookmarked));

  const activeReaction: NovaReactionDef | null =
    viewerReactions.length > 0
      ? getNovaReactionById(viewerReactions[0]) || NOVA_REACTIONS[0]
      : null;

  const openReactionBar = useCallback(() => {
    if (reactionHideTimerRef.current) {
      clearTimeout(reactionHideTimerRef.current);
      reactionHideTimerRef.current = null;
    }
    setReactionBarOpen(true);
  }, []);

  const scheduleCloseReactionBar = useCallback(() => {
    if (reactionHideTimerRef.current) clearTimeout(reactionHideTimerRef.current);
    reactionHideTimerRef.current = setTimeout(() => {
      setReactionBarOpen(false);
    }, 200);
  }, []);

  useEffect(() => {
    if (!reactionBarOpen && !menuOpen) return;
    const onDocDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (reactionBarOpen && reactionWrapRef.current && !reactionWrapRef.current.contains(target)) {
        setReactionBarOpen(false);
      }
      if (menuOpen && menuWrapRef.current && !menuWrapRef.current.contains(target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('touchstart', onDocDown, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('touchstart', onDocDown);
    };
  }, [reactionBarOpen, menuOpen]);

  useEffect(() => {
    return () => {
      if (reactionHideTimerRef.current) clearTimeout(reactionHideTimerRef.current);
    };
  }, []);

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

  const getVideoEl = useCallback(
    () => adoptedVideoEl || videoRef.current,
    [adoptedVideoEl]
  );

  const attemptPlay = useCallback(() => {
    const vid = getVideoEl();
    if (!vid || !isActive || paused) return;
    const effectiveMuted = muted || autoplayBlocked;
    vid.muted = effectiveMuted;
    vid.playbackRate = fastForward ? 2 : 1;
    if (!vid.paused) {
      setPlaying(true);
      setBuffering(false);
      return;
    }
    const playPromise = vid.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch((err: unknown) => {
        const errName = err instanceof Error ? err.name : '';
        if (!effectiveMuted && errName === 'NotAllowedError') {
          onAutoplayBlocked();
          vid.muted = true;
          vid.play().catch(() => {
            setPaused(true);
            setBuffering(false);
          });
        } else if (errName !== 'AbortError') {
          setPaused(true);
          setBuffering(false);
        }
      });
    }
  }, [getVideoEl, isActive, paused, muted, autoplayBlocked, fastForward, onAutoplayBlocked]);

  // Zero-lag live <video> DOM adoption: reparent the already-buffered in-feed <video>
  // directly into Slide 0 BEFORE first paint so playback continues at the exact millisecond!
  useLayoutEffect(() => {
    const el = adoptedVideoEl;
    const slot = adoptedSlotRef.current;
    if (!el || !slot) return;

    const prevClassName = el.className;
    const prevStyleCss = el.style.cssText;

    el.className = 'pointer-events-none absolute inset-0 size-full object-contain bg-black';
    el.style.cssText = '';
    el.loop = true;
    el.playsInline = true;
    el.muted = muted || autoplayBlocked;

    slot.appendChild(el);

    if (el.readyState >= 2) {
      setPlaying(true);
      setBuffering(false);
    }
    if (el.videoWidth > 0 && el.videoHeight > 0) {
      setIsLandscape(el.videoWidth > el.videoHeight * 1.08);
    }

    // Some browsers briefly pause a <video> during appendChild; resume immediately on the same tick
    if (isActive && !paused && el.paused) {
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err: unknown) => {
          const errName = err instanceof Error ? err.name : '';
          if (!el.muted && errName === 'NotAllowedError') {
            onAutoplayBlocked();
            el.muted = true;
            el.play().catch(() => undefined);
          }
        });
      }
    }

    const handleLoadedMeta = () => {
      if (el.videoWidth > 0 && el.videoHeight > 0) {
        setIsLandscape(el.videoWidth > el.videoHeight * 1.08);
      }
    };
    const handleCanPlay = () => {
      setBuffering(false);
      if (el.readyState >= 2) setPlaying(true);
    };
    const handlePlaying = () => {
      setPlaying(true);
      setBuffering(false);
    };
    const handleWaiting = () => {
      setBuffering(true);
    };
    const handleTimeUpdate = () => {
      if (el.duration && Number.isFinite(el.duration)) {
        setProgress(Math.min(100, (el.currentTime / el.duration) * 100));
      }
    };

    el.addEventListener('loadedmetadata', handleLoadedMeta);
    el.addEventListener('canplay', handleCanPlay);
    el.addEventListener('playing', handlePlaying);
    el.addEventListener('waiting', handleWaiting);
    el.addEventListener('timeupdate', handleTimeUpdate);

    return () => {
      el.removeEventListener('loadedmetadata', handleLoadedMeta);
      el.removeEventListener('canplay', handleCanPlay);
      el.removeEventListener('playing', handlePlaying);
      el.removeEventListener('waiting', handleWaiting);
      el.removeEventListener('timeupdate', handleTimeUpdate);
      el.playbackRate = 1;
      el.className = prevClassName;
      el.style.cssText = prevStyleCss;
      if (onRestoreAdoptedVideo) {
        onRestoreAdoptedVideo(el);
      }
    };
    // Intentionally run once per adoptedVideoEl mount/unmount so reparenting never flickers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adoptedVideoEl]);

  useEffect(() => {
    const vid = getVideoEl();
    if (!vid) return;
    if (isActive && !paused) {
      attemptPlay();
    } else {
      vid.pause();
      if (!isActive) {
        if (!adoptedVideoEl && vid.currentTime > 0) {
          try {
            vid.currentTime = 0;
          } catch {
            // ignore seek error before metadata
          }
        }
        setPlaying(false);
        setProgress(0);
        setPaused(false);
      }
    }
  }, [getVideoEl, adoptedVideoEl, isActive, paused, attemptPlay]);

  useEffect(() => {
    const vid = getVideoEl();
    if (!vid) return;
    vid.muted = muted || autoplayBlocked;
  }, [getVideoEl, muted, autoplayBlocked]);

  // Desktop Spacebar toggles play/pause on the active slide cleanly
  useEffect(() => {
    if (!isActive) return;
    const onSpace = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        const vid = getVideoEl();
        if (!vid) return;
        if (vid.paused) {
          setPaused(false);
          vid.play().catch(() => undefined);
        } else {
          setPaused(true);
          vid.pause();
        }
      }
    };
    window.addEventListener('keydown', onSpace);
    return () => window.removeEventListener('keydown', onSpace);
  }, [isActive, getVideoEl]);

  async function triggerReaction(
    unifiedId?: string,
    nativeSymbol?: string,
    forceKeep = false
  ) {
    if (!user) {
      onNavigateAway?.();
      router.push('/auth/login');
      return;
    }
    setReactionBarOpen(false);
    const prevReactions = viewerReactions;
    const prevCount = reactionsCount;
    const currentId = prevReactions[0] || null;
    const targetId = unifiedId || currentId || NOVA_REACTIONS[0].unifiedId;
    const targetDef = getNovaReactionById(targetId) || NOVA_REACTIONS[0];
    const targetSym = nativeSymbol || targetDef.nativeSymbol;

    if (forceKeep && currentId) return;

    const isRemoving = currentId === targetId && !forceKeep;
    const isSwitching = Boolean(currentId && currentId !== targetId);

    setViewerReactions(isRemoving ? [] : [targetId]);
    setReactionsCount((c) => {
      if (isRemoving) return Math.max(0, c - 1);
      if (isSwitching) return c;
      return c + 1;
    });

    try {
      const res = await apiFetch<{
        reactionsCount?: number;
        viewerReactions?: string[];
      }>(`/posts/${post.id}/react`, {
        method: 'POST',
        json: { action: 'react', unifiedId: targetId, nativeSymbol: targetSym },
      });
      if (typeof res.reactionsCount === 'number') setReactionsCount(res.reactionsCount);
      if (Array.isArray(res.viewerReactions)) setViewerReactions(res.viewerReactions);
    } catch (err) {
      setViewerReactions(prevReactions);
      setReactionsCount(prevCount);
      error('Could not react', err instanceof Error ? err.message : undefined);
    }
  }

  async function toggleBookmark() {
    if (!user) {
      onNavigateAway?.();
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

  async function handleFollowClick() {
    if (!authorId || followBusy) return;
    setFollowBusy(true);
    try {
      await onToggleFollowAuthor(authorId, post.author?.username);
    } finally {
      setFollowBusy(false);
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

  // TikTok / Social-Node gestures: tap = play/pause, double-tap = heart, hold = 2x speed
  // Tracks movement so fast vertical swipes never accidentally pause or trigger 2x speed
  function handlePointerDown(e: React.PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerOriginRef.current = { x: e.clientX, y: e.clientY, moved: false };
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      if (pointerOriginRef.current?.moved) return;
      setFastForward(true);
      const vid = getVideoEl();
      if (vid) vid.playbackRate = 2;
    }, 320);
  }

  function handlePointerMove(e: React.PointerEvent) {
    const origin = pointerOriginRef.current;
    if (!origin || origin.moved) return;
    if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 10) {
      origin.moved = true;
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
    }
  }

  function handlePointerUp(e: React.PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const origin = pointerOriginRef.current;
    pointerOriginRef.current = null;
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (fastForward) {
      setFastForward(false);
      const vid = getVideoEl();
      if (vid) vid.playbackRate = 1;
      return;
    }
    if (origin && (origin.moved || Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 10)) {
      return;
    }

    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      lastTapRef.current = 0;
      setHeartBurst(true);
      setTimeout(() => setHeartBurst(false), 650);
      void triggerReaction(LOVE_REACTION_ID, '❤️', true);
      // Restore playback if the first click of a desktop double-click paused it
      const vid = getVideoEl();
      if (vid && vid.paused) {
        setPaused(false);
        vid.play().catch(() => undefined);
      }
      return;
    }
    lastTapRef.current = now;

    const vid = getVideoEl();
    if (!vid) return;
    if (vid.paused) {
      setPaused(false);
      vid.play().catch(() => undefined);
    } else {
      setPaused(true);
      vid.pause();
    }
  }

  function handleScrubProgress(e: React.MouseEvent<HTMLDivElement>) {
    e.stopPropagation();
    const vid = getVideoEl();
    if (!vid || !vid.duration || !Number.isFinite(vid.duration)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    vid.currentTime = pct * vid.duration;
    setProgress(pct * 100);
  }

  function handlePointerLeave() {
    pointerOriginRef.current = null;
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (fastForward) {
      setFastForward(false);
      const vid = getVideoEl();
      if (vid) vid.playbackRate = 1;
    }
  }

  if (!videoSrc && !adoptedVideoEl) return null;

  return (
    <section className="relative flex h-full w-full snap-start snap-always items-center justify-center lg:gap-4">
      {/* Exact Social-Node Nova Desktop 9:16 Centered Video Frame */}
      <div className="absolute inset-0 overflow-hidden bg-black lg:relative lg:inset-auto lg:aspect-[9/16] lg:h-[calc(100%-2rem)] lg:max-w-[calc(100%-4.5rem)] lg:rounded-2xl">
        {adoptedVideoEl ? (
          <div ref={adoptedSlotRef} className="pointer-events-none absolute inset-0 size-full bg-black" />
        ) : (
          shouldMountVideo && (
            <video
              ref={videoRef}
              src={videoSrc}
              poster={posterSrc}
              playsInline
              loop
              muted={muted || autoplayBlocked}
              preload={isActive || isNext ? 'auto' : 'metadata'}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) {
                  setIsLandscape(v.videoWidth > v.videoHeight * 1.08);
                }
                if (initialTime > 0.25 && !appliedInitialTimeRef.current) {
                  appliedInitialTimeRef.current = true;
                  const d = v.duration;
                  const seekTo =
                    Number.isFinite(d) && d > 0.5 ? Math.min(initialTime, d - 0.25) : initialTime;
                  try {
                    v.currentTime = Math.max(0, seekTo);
                  } catch {
                    // ignore seek error
                  }
                }
              }}
              onCanPlay={() => {
                setBuffering(false);
                if (isActive && !paused) attemptPlay();
              }}
              onPlaying={() => {
                setPlaying(true);
                setBuffering(false);
              }}
              onWaiting={() => {
                if (isActive) setBuffering(true);
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (v.duration && Number.isFinite(v.duration)) {
                  setProgress(Math.min(100, (v.currentTime / v.duration) * 100));
                }
              }}
              className="pointer-events-none absolute inset-0 size-full object-contain bg-black"
            />
          )
        )}

        {posterSrc && !hasWarmAdopted && (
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
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerLeave}
          onPointerLeave={handlePointerLeave}
          className="absolute inset-0 z-10 cursor-pointer touch-pan-y select-none"
        />

        {/* Subtle TikTok-style buffering spinner while active video loads first frame */}
        {isActive && buffering && !paused && (
          <div className="pointer-events-none absolute inset-0 z-10 m-auto flex size-12 items-center justify-center rounded-full bg-black/40 backdrop-blur-xs">
            <Loader2 className="size-6 animate-spin text-white" />
          </div>
        )}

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

        {/* Single Mute button — hidden while the centered "Tap to unmute" pill is visible */}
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
                onClick={onNavigateAway}
                className="flex items-center gap-2.5 min-w-0 hover:underline"
              >
                <Avatar
                  src={post.author.avatar}
                  alt={post.author.username}
                  size="sm"
                  className="shrink-0 ring-[1.5px] ring-white/85"
                />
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
                disabled={followBusy}
                onClick={() => void handleFollowClick()}
                className={`shrink-0 rounded-full px-3 py-1 text-cap-s font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                  followingAuthor
                    ? 'bg-white/20 text-white'
                    : 'border border-white/80 text-white hover:bg-white/15'
                }`}
              >
                {followingAuthor ? 'Following' : 'Follow'}
              </button>
            )}
          </div>

          {post.content && (
            <button
              type="button"
              data-allow-wheel-scroll={captionExpanded ? 'true' : undefined}
              onClick={() => setCaptionExpanded((v) => !v)}
              className={`pointer-events-auto text-left text-par-s text-white/95 drop-shadow-sm cursor-pointer ${
                captionExpanded ? 'max-h-[40dvh] overflow-y-auto' : 'line-clamp-2'
              }`}
            >
              {post.content}
            </button>
          )}
        </div>

        {/* Bottom scrubbable playback progress bar */}
        <div
          onClick={handleScrubProgress}
          role="slider"
          aria-label="Video progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          className="group/progress absolute inset-x-0 bottom-0 z-30 flex h-3.5 items-end cursor-pointer"
        >
          <div className="w-full h-0.5 group-hover/progress:h-1.5 bg-white/25 transition-all">
            <div
              className="h-full bg-white transition-[width] duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>

      {/* External Right Action Rail matching Social-Node Nova (__feeds_reel.ejs) */}
      <div className="absolute right-2 bottom-[calc(env(safe-area-inset-bottom)+1.25rem)] z-20 flex flex-col items-center gap-3 text-center text-xs font-medium text-white lg:static lg:mb-4 lg:self-end">
        {/* Nova Floating Reactions + clickable reaction count */}
        <div className="flex flex-col items-center gap-0.5">
          <div
            ref={reactionWrapRef}
            className="relative inline-flex items-center justify-center"
            onMouseEnter={() => {
              if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) {
                return;
              }
              openReactionBar();
            }}
            onMouseLeave={() => {
              if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) {
                return;
              }
              scheduleCloseReactionBar();
            }}
          >
            {reactionBarOpen && (
              <div className="absolute bottom-full right-0 pb-2 z-40">
                <FloatingReactionBar
                  activeId={activeReaction?.unifiedId || null}
                  onMouseEnter={openReactionBar}
                  onMouseLeave={scheduleCloseReactionBar}
                  onSelect={(r) => void triggerReaction(r.unifiedId, r.nativeSymbol)}
                />
              </div>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const isTouch =
                  typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
                if (isTouch && !activeReaction) {
                  setReactionBarOpen((prev) => !prev);
                  return;
                }
                void triggerReaction();
              }}
              aria-label={activeReaction ? `Remove ${activeReaction.title} reaction` : 'React'}
              className="flex size-10 items-center justify-center rounded-full bg-black/35 transition-colors hover:bg-black/55 cursor-pointer lg:bg-white/10 lg:hover:bg-white/20"
            >
              {activeReaction ? (
                <NovaReactionIcon
                  unifiedId={activeReaction.unifiedId}
                  nativeSymbol={activeReaction.nativeSymbol}
                  size={24}
                  className="size-6"
                />
              ) : (
                <Smile className="size-5 text-white" />
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              if (reactionsCount > 0) setWhoReactedOpen(true);
            }}
            className="cursor-pointer text-white drop-shadow-sm hover:underline"
            aria-label={`${reactionsCount} reactions`}
          >
            {abbreviateNumber(reactionsCount)}
          </button>
        </div>

        {/* Comments drawer trigger */}
        <div className="flex flex-col items-center gap-0.5">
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
        <div className="flex flex-col items-center gap-0.5">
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
          <Bookmark className={`size-5 ${bookmarked ? 'fill-white text-white' : 'text-white'}`} />
        </button>

        {/* More Menu matching Social-Node Nova (__feeds_reel.ejs menu) */}
        <div ref={menuWrapRef} className="relative">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
            aria-label="More options"
            className="flex size-10 items-center justify-center rounded-full bg-black/35 transition-colors hover:bg-black/55 cursor-pointer lg:bg-white/10 lg:hover:bg-white/20"
          >
            <MoreHorizontal className="size-5 text-white" />
          </button>

          {menuOpen && (
            <div className="absolute bottom-full right-0 mb-2 w-48 rounded-2xl border border-white/15 bg-neutral-900/95 backdrop-blur-md py-1.5 shadow-2xl text-left z-40">
              {post.hashId && (
                <Link
                  href={`/publication/${post.hashId}`}
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigateAway?.();
                  }}
                  className="flex items-center gap-2.5 px-3.5 py-2 text-par-s font-medium text-white hover:bg-white/10 transition-colors"
                >
                  <ExternalLink className="size-4 text-white/75 shrink-0" />
                  <span>Open publication</span>
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  const url = `${window.location.origin}/publication/${post.hashId}`;
                  navigator.clipboard?.writeText(url).then(() => success('Reel link copied'));
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-par-s font-medium text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Copy className="size-4 text-white/75 shrink-0" />
                <span>Copy link</span>
              </button>
              {post.author?.username && (
                <Link
                  href={`/@${post.author.username}`}
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigateAway?.();
                  }}
                  className="flex items-center gap-2.5 px-3.5 py-2 text-par-s font-medium text-white hover:bg-white/10 transition-colors"
                >
                  <UserIcon className="size-4 text-white/75 shrink-0" />
                  <span className="truncate">View profile</span>
                </Link>
              )}
            </div>
          )}
        </div>
      </div>

      {whoReactedOpen && (
        <WhoReactedModal
          open={whoReactedOpen}
          onClose={() => setWhoReactedOpen(false)}
          postId={post.id}
        />
      )}
    </section>
  );
}

export interface ReelsStreamProps {
  /** When true, runs inside ReelsOverlayHost on top of the current page with zero route lag. */
  overlayMode?: boolean;
  initialPost?: SerializedPost | null;
  initialQueue?: SerializedPost[];
  initialTab?: ReelsLaunchTab;
  initialTime?: number;
  initialMuted?: boolean;
  sourceVideoEl?: HTMLVideoElement | null;
  onRestoreVideo?: (el: HTMLVideoElement) => void;
  onClose?: () => void;
}

export function ReelsStream({
  overlayMode = false,
  initialPost = null,
  initialQueue,
  initialTab,
  initialTime = 0,
  initialMuted,
  sourceVideoEl = null,
  onRestoreVideo,
  onClose,
}: ReelsStreamProps) {
  const router = useRouter();
  const { user, locale } = useApp();
  const { success, error } = useToast();

  const [initialLaunch] = useState(() => {
    if (overlayMode && initialPost) {
      const autoTab = initialTab === 'auto';
      const tab: ReelTab = initialTab === 'following' ? 'following' : 'for_you';
      const startId = String(initialPost.id || initialPost._id || initialPost.hashId || '') || null;
      return {
        startId,
        tab,
        autoTab,
        handoff: { post: initialPost as ReelPost, currentTime: initialTime, muted: initialMuted, ts: Date.now() } as ReelsLaunchHandoff,
      };
    }

    if (typeof window === 'undefined') {
      return {
        startId: null as string | null,
        tab: 'for_you' as ReelTab,
        autoTab: false,
        handoff: null as ReelsLaunchHandoff | null,
      };
    }

    const sp = new URLSearchParams(window.location.search);
    const startId = (sp.get('start') || '').trim() || null;
    const rawTab = (sp.get('tab') || '').trim().toLowerCase();
    const autoTab = rawTab === 'auto';
    const tab: ReelTab = rawTab === 'following' ? 'following' : 'for_you';
    const handoff = consumeReelsLaunchHandoff(startId);
    return { startId, tab, autoTab, handoff };
  });

  const [startPostId, setStartPostId] = useState<string | null>(initialLaunch.startId);
  const [tab, setTab] = useState<ReelTab>(initialLaunch.tab);
  const [activeAdoptedVideoEl, setActiveAdoptedVideoEl] = useState<HTMLVideoElement | null>(
    sourceVideoEl
  );
  const autoResolveTabRef = useRef<boolean>(initialLaunch.autoTab);
  const skipNextTabEffectRef = useRef<boolean>(false);
  const startInitialTimeRef = useRef<number>(initialLaunch.handoff?.currentTime || 0);
  const [sessionSeed] = useState<number>(() => Math.floor(Math.random() * 90000) + 1000);

  const initialCache = readReelsCache(initialLaunch.tab, user?.id);
  const [reels, setReels] = useState<ReelPost[]>(() => {
    if (initialLaunch.handoff?.post) {
      const startPost = initialLaunch.handoff.post;
      const seen = new Set<string>([startPost.id]);
      const seeded: ReelPost[] = [startPost];
      // Immediately seed sibling video posts from caller (e.g. Videos/Home feed) + Reels cache
      // so swiping up works seamlessly on frame 1 (0ms) without waiting for API fetch!
      const candidateLists = [
        Array.isArray(initialQueue) ? initialQueue : [],
        initialCache?.items || [],
      ];
      for (const list of candidateLists) {
        for (const item of list) {
          if (!item?.id || seen.has(item.id)) continue;
          if (!item.media?.some((m) => m.type === 'video' && (m.publicUrl || m.url))) continue;
          seen.add(item.id);
          seeded.push(item as ReelPost);
          if (seeded.length >= 12) break;
        }
        if (seeded.length >= 12) break;
      }
      return seeded;
    }
    return initialCache?.items || [];
  });
  const [page, setPage] = useState<number>(() => (initialLaunch.startId ? 1 : initialCache?.page || 1));
  const [hasMore, setHasMore] = useState<boolean>(() =>
    initialLaunch.handoff?.post ? true : initialCache?.hasMore || false
  );
  const [loading, setLoading] = useState<boolean>(() =>
    initialLaunch.handoff?.post ? false : !(initialCache && initialCache.items.length > 0)
  );
  const [loadingMore, setLoadingMore] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const activeIndexRef = useRef(0);

  // Shared follow state across all reels (TikTok behavior)
  const [followedAuthors, setFollowedAuthors] = useState<Record<string, boolean>>({});

  const [muted, setMuted] = useState<boolean>(() => {
    if (typeof initialMuted === 'boolean') return initialMuted;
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

  // Comments Panel: Mobile Bottom Sheet / Desktop Right Docked Drawer
  const [commentsPost, setCommentsPost] = useState<ReelPost | null>(null);
  const [comments, setComments] = useState<ReelCommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const closeCommentsSheet = useCallback(() => setCommentsPost(null), []);
  const commentsSheetDrag = useBottomSheetDrag({
    open: Boolean(commentsPost),
    onClose: closeCommentsSheet,
    maxViewportWidth: 1024,
  });

  const streamRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const requestIdRef = useRef(0);

  const syncFollowMapFromReels = useCallback((items: ReelPost[]) => {
    setFollowedAuthors((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const item of items) {
        const aid = String(item.author?._id || item.author?.id || '');
        if (
          aid &&
          typeof item.authorIsFollowing === 'boolean' &&
          next[aid] !== item.authorIsFollowing
        ) {
          next[aid] = item.authorIsFollowing;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const loadReels = useCallback(
    async (
      pageNum: number,
      activeTab: ReelTab,
      append: boolean,
      silent = false,
      opts?: { startId?: string | null; requestAutoTab?: boolean }
    ) => {
      const reqId = ++requestIdRef.current;
      const startId = opts?.startId ?? null;
      const useAutoTab = Boolean(opts?.requestAutoTab);

      if (append) {
        setLoadingMore(true);
      } else if (!silent) {
        setLoading(true);
        setActiveIndex(0);
      }

      try {
        const qs = new URLSearchParams({
          mode: 'reels',
          tab: useAutoTab ? 'auto' : activeTab,
          page: String(pageNum),
          limit: String(REELS_PAGE_SIZE),
          seed: String(sessionSeed),
        });
        if (startId) qs.set('start', startId);

        const { data, meta } = await apiFetchWithMeta<ReelPost[]>(`/posts?${qs.toString()}`);
        if (reqId !== requestIdRef.current) return;

        const withVideo = (Array.isArray(data) ? data : []).filter((p) =>
          p.media?.some((m) => m.type === 'video' && (m.publicUrl || m.url))
        );
        syncFollowMapFromReels(withVideo);

        const metaObj = (meta || {}) as { hasMore?: boolean; resolvedTab?: ReelTab };
        const nextHasMore = Boolean(metaObj.hasMore);
        const resolvedTab: ReelTab =
          metaObj.resolvedTab === 'following' || metaObj.resolvedTab === 'for_you'
            ? metaObj.resolvedTab
            : activeTab;

        if (useAutoTab) {
          autoResolveTabRef.current = false;
          if (resolvedTab !== activeTab) {
            skipNextTabEffectRef.current = true;
            setTab(resolvedTab);
          }
          if (!overlayMode && typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (resolvedTab === 'following') url.searchParams.set('tab', 'following');
            else url.searchParams.delete('tab');
            window.history.replaceState(null, '', url.toString());
          }
        }

        setReels((prev) => {
          let nextList: ReelPost[];
          if (append) {
            nextList = [...prev, ...withVideo.filter((w) => !prev.some((e) => e.id === w.id))];
          } else if (startId && prev.length > 0) {
            // Preserve Slide 0 AND any slide the user already swiped up to while the API was in-flight
            const keepCount = Math.max(1, Math.min(prev.length, activeIndexRef.current + 1));
            const preserved = prev.slice(0, keepCount).map((existing) => {
              const fresh = withVideo.find((w) => w.id === existing.id);
              return fresh ? { ...existing, ...fresh } : existing;
            });
            const preservedIds = new Set(preserved.map((p) => p.id));
            const trailingFromApi = withVideo.filter((w) => !preservedIds.has(w.id));
            if (trailingFromApi.length > 0) {
              nextList = [...preserved, ...trailingFromApi];
            } else {
              // Keep pre-seeded sibling videos if API returned only Slide 0
              const remainingSeeded = prev.slice(keepCount).filter((p) => !preservedIds.has(p.id));
              nextList = [...preserved, ...remainingSeeded];
            }
          } else {
            nextList = withVideo;
          }
          if (!startId || nextList.length > 1) {
            writeReelsCache(resolvedTab, {
              items: nextList,
              page: pageNum,
              hasMore: nextHasMore,
              ts: Date.now(),
              userId: user?.id,
            });
          }
          return nextList;
        });
        setHasMore(nextHasMore);
        setPage(pageNum);
      } catch {
        if (reqId === requestIdRef.current && !append && !silent) {
          setReels([]);
        }
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [overlayMode, sessionSeed, syncFollowMapFromReels, user?.id]
  );

  const handleSelectTab = useCallback(
    (nextTab: ReelTab) => {
      if (nextTab === 'following' && !user) {
        onClose?.();
        router.push('/auth/login');
        return;
      }
      const hadStart = Boolean(startPostId);
      autoResolveTabRef.current = false;
      startInitialTimeRef.current = 0;
      if (activeAdoptedVideoEl) {
        setActiveAdoptedVideoEl(null);
      }
      if (hadStart) {
        setStartPostId(null);
        if (!overlayMode && typeof window !== 'undefined') {
          const url = new URL(window.location.href);
          url.searchParams.delete('start');
          if (nextTab === 'following') url.searchParams.set('tab', 'following');
          else url.searchParams.delete('tab');
          window.history.replaceState(null, '', url.toString());
        }
      }
      if (nextTab !== tab) {
        setTab(nextTab);
      } else if (hadStart) {
        if (streamRef.current) streamRef.current.scrollTo({ top: 0 });
        void loadReels(1, nextTab, false, false, { startId: null });
      }
    },
    [user, onClose, router, startPostId, activeAdoptedVideoEl, overlayMode, tab, loadReels]
  );

  // Instant TikTok tab switch & expanded-video Reels handoff
  useEffect(() => {
    if (skipNextTabEffectRef.current) {
      skipNextTabEffectRef.current = false;
      return;
    }

    if (!overlayMode && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (startPostId) url.searchParams.set('start', startPostId);
      else url.searchParams.delete('start');
      if (!autoResolveTabRef.current) {
        if (tab === 'following') url.searchParams.set('tab', 'following');
        else url.searchParams.delete('tab');
      }
      window.history.replaceState(null, '', url.toString());
    }

    if (startPostId) {
      const hasImmediateSlide = Boolean(initialLaunch.handoff?.post);
      void loadReels(1, tab, false, hasImmediateSlide, {
        startId: startPostId,
        requestAutoTab: autoResolveTabRef.current,
      });
      return;
    }

    const cached = readReelsCache(tab, user?.id);
    if (cached && cached.items.length > 0) {
      setReels(cached.items);
      setPage(cached.page);
      setHasMore(cached.hasMore);
      setActiveIndex(0);
      setLoading(false);
      syncFollowMapFromReels(cached.items);
      if (streamRef.current) streamRef.current.scrollTo({ top: 0 });
      if (Date.now() - cached.ts > REELS_CACHE_TTL_MS) {
        void loadReels(1, tab, false, true, { startId: null });
      }
      return;
    }

    if (streamRef.current) streamRef.current.scrollTo({ top: 0 });
    void loadReels(1, tab, false, false, { startId: null });
  }, [overlayMode, tab, startPostId, user?.id, loadReels, syncFollowMapFromReels, initialLaunch.handoff]);

  // Observe active slide & prefetch next batch early (TikTok infinite stream)
  useEffect(() => {
    const root = streamRef.current;
    if (!root || reels.length === 0) return;

    const handleActiveChange = (idx: number) => {
      activeIndexRef.current = idx;
      setActiveIndex(idx);
      if (idx >= reels.length - 3 && hasMore && !loadingMore) {
        void loadReels(page + 1, tab, true, true, { startId: startPostId });
      }
    };

    // Scroll fallback keeps activeIndex synced on iOS/mobile rapid swipes inside portals
    let rafId = 0;
    const onScroll = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const slideH = root.clientHeight;
        if (!slideH) return;
        const idx = Math.max(0, Math.min(reels.length - 1, Math.round(root.scrollTop / slideH)));
        if (idx !== activeIndexRef.current) {
          handleActiveChange(idx);
        }
      });
    };
    root.addEventListener('scroll', onScroll, { passive: true });

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
              const idx = Number((entry.target as HTMLElement).dataset.reelIdx);
              if (!Number.isNaN(idx)) {
                handleActiveChange(idx);
              }
            }
          }
        },
        { root, threshold: [0.6] }
      );
      slideRefs.current.forEach((el) => {
        if (el) observer?.observe(el);
      });
    }

    return () => {
      root.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [reels, hasMore, loadingMore, page, tab, startPostId, loadReels]);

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

  // Desktop mouse wheel / trackpad one-notch-per-reel smooth navigation
  const wheelLockUntilRef = useRef<number>(0);
  useEffect(() => {
    const root = streamRef.current;
    if (!root || reels.length <= 1) return;

    const onWheel = (e: WheelEvent) => {
      // Allow native scrolling inside expanded captions or nested scrollable elements
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-allow-wheel-scroll="true"]')) return;
      if (Math.abs(e.deltaY) < 16 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

      e.preventDefault();
      const now = performance.now();
      if (now < wheelLockUntilRef.current) return;
      wheelLockUntilRef.current = now + 380;

      const direction = e.deltaY > 0 ? 1 : -1;
      const nextIdx = Math.max(0, Math.min(reels.length - 1, activeIndexRef.current + direction));
      if (nextIdx !== activeIndexRef.current) {
        const slideEl = slideRefs.current[nextIdx];
        if (slideEl) {
          slideEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    };

    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
  }, [reels.length]);

  // Desktop keyboard navigation (ArrowUp / ArrowDown / PageUp / PageDown / M / Escape in overlay mode)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) return;
      if (e.key === 'Escape' && overlayMode && onClose) {
        e.preventDefault();
        if (commentsPost) setCommentsPost(null);
        else onClose();
      } else if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      } else if (e.key.toLowerCase() === 'm') {
        setMutedPersist(!(muted || autoplayBlocked));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, scrollToIndex, muted, autoplayBlocked, setMutedPersist, overlayMode, onClose, commentsPost]);

  const handleToggleFollowAuthor = useCallback(
    async (authorId: string, username?: string) => {
      if (!user) {
        onClose?.();
        router.push('/auth/login');
        return;
      }
      const prevState = Boolean(followedAuthors[authorId]);
      setFollowedAuthors((prev) => ({ ...prev, [authorId]: !prevState }));
      try {
        const res = await apiFetch<{ following: boolean }>('/relations', {
          method: 'POST',
          json: { action: 'follow', targetUserId: authorId },
        });
        setFollowedAuthors((prev) => ({ ...prev, [authorId]: res.following }));
        clearReelsTabCache('following');
        success(
          res.following
            ? `Following @${username || 'creator'}`
            : `Unfollowed @${username || 'creator'}`
        );
      } catch (err) {
        setFollowedAuthors((prev) => ({ ...prev, [authorId]: prevState }));
        error('Action failed', err instanceof Error ? err.message : undefined);
      }
    },
    [user, onClose, router, followedAuthors, success, error]
  );

  const openCommentsFor = useCallback(async (post: ReelPost) => {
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
      onClose?.();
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

  const renderBackControl = (className: string) =>
    overlayMode && onClose ? (
      <button
        type="button"
        onClick={onClose}
        aria-label="Back"
        className={`inline-flex items-center justify-center rounded-full transition-colors cursor-pointer ${className}`}
      >
        <ArrowLeft className="size-5" />
      </button>
    ) : (
      <BackButton fallbackHref="/" label="Back" className={className} />
    );

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-black text-white">
      {/* Desktop Left Sidebar matching Social-Node Nova (reels.ejs) */}
      <aside className="hidden w-56 shrink-0 flex-col gap-1 p-3 lg:flex">
        <div className="mb-3 flex items-center gap-2">
          {renderBackControl('size-10 ml-0 text-white hover:bg-white/10')}
          <h1 className="text-xl font-bold text-white">Reels</h1>
        </div>

        <button
          type="button"
          onClick={() => handleSelectTab('for_you')}
          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10 cursor-pointer ${
            tab === 'for_you' ? 'bg-white/10' : ''
          }`}
        >
          <Star className="size-5 shrink-0" />
          <span className="truncate">For You</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectTab('following')}
          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10 cursor-pointer ${
            tab === 'following' ? 'bg-white/10' : ''
          }`}
        >
          <Users className="size-5 shrink-0" />
          <span className="truncate">Following</span>
        </button>
      </aside>

      {/* Main Reels Stage */}
      <div className="relative min-w-0 flex-1 h-full">
        {/* Mobile TikTok-Style Translucent Top Bar */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center bg-gradient-to-b from-black/60 to-transparent px-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-6 lg:hidden">
          <div className="pointer-events-auto">
            {renderBackControl('size-10 ml-0 text-white hover:bg-white/15')}
          </div>
          <div className="pointer-events-auto flex min-w-0 flex-1 items-center justify-center gap-6 pr-10 text-par-m font-semibold drop-shadow-sm">
            <button
              type="button"
              onClick={() => handleSelectTab('following')}
              className={`relative pb-1 cursor-pointer text-white transition-opacity ${
                tab === 'following' ? 'opacity-100' : 'opacity-65'
              }`}
            >
              Following
              {tab === 'following' && (
                <span className="absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-white" />
              )}
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('for_you')}
              className={`relative pb-1 cursor-pointer text-white transition-opacity ${
                tab === 'for_you' ? 'opacity-100' : 'opacity-65'
              }`}
            >
              For You
              {tab === 'for_you' && (
                <span className="absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-white" />
              )}
            </button>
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
                {tab === 'following' ? 'No reels from accounts you follow' : 'No reels yet'}
              </h2>
              <p className="text-par-s text-white/65 max-w-xs">
                {tab === 'following'
                  ? 'Follow creators in For You and their latest reels will appear here.'
                  : 'Post a video anywhere on Grovia and it will automatically appear in Reels.'}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              {tab === 'following' ? (
                <Button size="sm" variant="primary" onClick={() => handleSelectTab('for_you')}>
                  Explore For You
                </Button>
              ) : (
                <Link href="/new/post" onClick={onClose}>
                  <Button size="sm" variant="primary">
                    <Plus className="size-4" /> Upload Reel
                  </Button>
                </Link>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Vertical snap stream */}
            <div
              ref={streamRef}
              style={{ WebkitOverflowScrolling: 'touch' }}
              className="h-full snap-y snap-mandatory overflow-y-auto overscroll-y-contain touch-pan-y hidden-scroll"
            >
              {reels.map((post, idx) => {
                const authorId = String(post.author?._id || post.author?.id || '');
                const isFollowing =
                  authorId in followedAuthors
                    ? followedAuthors[authorId]
                    : Boolean(post.authorIsFollowing);
                const useAdopted = idx === 0 && Boolean(startPostId) && Boolean(activeAdoptedVideoEl);
                return (
                  <div
                    key={post.id}
                    ref={(el) => {
                      slideRefs.current[idx] = el;
                    }}
                    data-reel-idx={idx}
                    className="h-full min-h-full w-full snap-start snap-always"
                  >
                    <ReelSlide
                      post={post}
                      isActive={activeIndex === idx}
                      isNext={idx === activeIndex + 1}
                      shouldMountVideo={Math.abs(activeIndex - idx) <= 1}
                      muted={muted}
                      autoplayBlocked={autoplayBlocked}
                      followingAuthor={isFollowing}
                      initialTime={idx === 0 && startPostId ? startInitialTimeRef.current : 0}
                      adoptedVideoEl={useAdopted ? activeAdoptedVideoEl : null}
                      onRestoreAdoptedVideo={useAdopted ? onRestoreVideo : undefined}
                      onAutoplayBlocked={handleAutoplayBlocked}
                      onToggleMute={() => setMutedPersist(!(muted || autoplayBlocked))}
                      onToggleFollowAuthor={handleToggleFollowAuthor}
                      onOpenComments={(p) => void openCommentsFor(p)}
                      onNavigateAway={onClose}
                    />
                  </div>
                );
              })}
            </div>

            {/* Single floating "Tap to unmute" pill — only appears when browser blocks unmuted autoplay */}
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

      {/* Comments Panel: Mobile Bottom Sheet / Desktop Right Docked Drawer */}
      {commentsPost && (
        <>
          <div
            style={commentsSheetDrag.backdropStyle}
            className="fixed inset-0 z-30 bg-black/45 lg:hidden"
            onClick={closeCommentsSheet}
          />
          <aside
            ref={commentsSheetDrag.sheetRef}
            style={commentsSheetDrag.sheetStyle}
            role="dialog"
            aria-label="Comments"
            className="fixed inset-x-0 bottom-0 z-40 flex h-[72dvh] flex-col rounded-t-3xl bg-bg-pr pb-safe text-lab-pr shadow-2xl lg:static lg:z-auto lg:h-full lg:w-[26rem] lg:shrink-0 lg:rounded-none lg:border-l lg:border-bord-pr lg:pb-0"
          >
            <div
              {...commentsSheetDrag.handleProps}
              className="shrink-0 border-b border-bord-pr touch-none lg:touch-auto select-none"
            >
              <div className="flex justify-center pt-2.5 pb-0.5 lg:hidden cursor-grab active:cursor-grabbing">
                <span className="h-1 w-10 rounded-full bg-bord-pr" aria-hidden="true" />
              </div>
              <div className="flex items-center justify-between gap-2 px-5 py-2.5">
                <h2 className="text-par-l font-semibold text-lab-pr">
                  Comments{' '}
                  <span className="text-lab-sc font-normal">
                    {commentsPost.commentsCount || 0}
                  </span>
                </h2>
                <button
                  type="button"
                  data-no-sheet-drag
                  onClick={closeCommentsSheet}
                  aria-label="Close comments"
                  className="size-8 rounded-full flex items-center justify-center text-lab-sc hover:bg-fill-qt hover:text-lab-pr cursor-pointer"
                >
                  <X className="size-5" />
                </button>
              </div>
            </div>

            <div
              ref={commentsSheetDrag.scrollRef}
              {...commentsSheetDrag.bodyProps}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-4"
            >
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
                          onClick={onClose}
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
  );
}
