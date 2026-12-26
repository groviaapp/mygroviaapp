'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { doc, onSnapshot } from 'firebase/firestore';
import { Bookmark, MessageSquareDashed, PencilLine, RefreshCw } from 'lucide-react';
import { apiFetchWithMeta } from '@/lib/api-client';
import {
  getFirebaseClientFirestore,
  isFirebaseClientConfigured,
  markFirestoreDisabled,
} from '@/lib/firebase/client';
import { useApp } from '@/components/providers/AppContext';
import { PostCard, SerializedPost } from './PostCard';
import { PostComposer } from './PostComposer';
import { FeedAdCard } from '@/components/ads/FeedAdCard';
import { computeFeedAdSlotIndices } from '@/lib/ads-client';
import { FeedSkeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';

interface FeedCacheEntry {
  posts: SerializedPost[];
  hasMore: boolean;
  ts: number;
  userId?: string;
}

const FEED_CACHE_TTL_MS = 35_000;
const FEED_STORAGE_PREFIX = 'weto_feed_cache_v1:';
const feedPostsCache = new Map<string, FeedCacheEntry>();
const feedScrollCache = new Map<string, number>();

function readFeedCache(key: string): FeedCacheEntry | undefined {
  const inMemory = feedPostsCache.get(key);
  if (inMemory) return inMemory;
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = window.sessionStorage.getItem(`${FEED_STORAGE_PREFIX}${key}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as FeedCacheEntry;
    if (parsed && Array.isArray(parsed.posts) && parsed.posts.length > 0) {
      feedPostsCache.set(key, parsed);
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return undefined;
}

function writeFeedCache(key: string, entry: FeedCacheEntry): void {
  feedPostsCache.set(key, entry);
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(`${FEED_STORAGE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }
}

export function removePostFromAllFeedCaches(postId: string): void {
  if (!postId) return;
  for (const [key, entry] of feedPostsCache.entries()) {
    const filtered = entry.posts.filter((p) => p.id !== postId && p._id !== postId);
    if (filtered.length !== entry.posts.length) {
      feedPostsCache.set(key, { ...entry, posts: filtered });
    }
  }
  if (typeof window === 'undefined') return;
  try {
    const keysToUpdate: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(FEED_STORAGE_PREFIX)) keysToUpdate.push(k);
    }
    for (const storageKey of keysToUpdate) {
      const raw = window.sessionStorage.getItem(storageKey);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as FeedCacheEntry;
      if (parsed && Array.isArray(parsed.posts)) {
        const filtered = parsed.posts.filter((p) => p.id !== postId && p._id !== postId);
        if (filtered.length !== parsed.posts.length) {
          window.sessionStorage.setItem(storageKey, JSON.stringify({ ...parsed, posts: filtered }));
        }
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function updatePostInAllFeedCaches(postId: string, patch: Partial<SerializedPost>): void {
  if (!postId) return;
  for (const [key, entry] of feedPostsCache.entries()) {
    let changed = false;
    const updated = entry.posts.map((p) => {
      if (p.id === postId || p._id === postId) {
        changed = true;
        return { ...p, ...patch };
      }
      return p;
    });
    if (changed) {
      feedPostsCache.set(key, { ...entry, posts: updated });
    }
  }
  if (typeof window === 'undefined') return;
  try {
    const keysToUpdate: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(FEED_STORAGE_PREFIX)) keysToUpdate.push(k);
    }
    for (const storageKey of keysToUpdate) {
      const raw = window.sessionStorage.getItem(storageKey);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as FeedCacheEntry;
      if (parsed && Array.isArray(parsed.posts)) {
        let changed = false;
        const updated = parsed.posts.map((p) => {
          if (p.id === postId || p._id === postId) {
            changed = true;
            return { ...p, ...patch };
          }
          return p;
        });
        if (changed) {
          window.sessionStorage.setItem(storageKey, JSON.stringify({ ...parsed, posts: updated }));
        }
      }
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Merges incoming feed posts with existing in-memory posts so that:
 * 1. Already-decoded media arrays and quotePostId media are preserved if a transient response omits them.
 * 2. On silent refreshes, posts the user already scrolled past (pages 2+) are retained instead of unmounted.
 */
function mergeFeedPostsPreservingMedia(
  prev: SerializedPost[],
  incoming: SerializedPost[],
  keepTrailingPrev: boolean
): SerializedPost[] {
  if (prev.length === 0) return incoming;
  const prevById = new Map(prev.map((p) => [p.id, p]));
  const mergedTop = incoming.map((nextPost) => {
    const existing = prevById.get(nextPost.id);
    if (!existing) return nextPost;
    return {
      ...nextPost,
      media:
        Array.isArray(nextPost.media) && nextPost.media.length > 0
          ? nextPost.media
          : existing.media,
      gifUrl: nextPost.gifUrl || existing.gifUrl,
      quotePostId:
        nextPost.quotePostId && typeof nextPost.quotePostId === 'object'
          ? {
            ...nextPost.quotePostId,
            media:
              Array.isArray(nextPost.quotePostId.media) && nextPost.quotePostId.media.length > 0
                ? nextPost.quotePostId.media
                : existing.quotePostId?.media,
          }
          : existing.quotePostId || nextPost.quotePostId,
    };
  });

  if (!keepTrailingPrev) return mergedTop;
  const seenIds = new Set(mergedTop.map((p) => p.id));
  const trailing = prev.filter((p) => !seenIds.has(p.id));
  return [...mergedTop, ...trailing];
}

export function FeedList({
  mode = 'feed',
  username,
  hashtag,
  query,
  composerEnabled = false,
}: {
  mode?: 'feed' | 'explore' | 'trending' | 'bookmarks' | 'user' | 'user_media';
  username?: string;
  hashtag?: string;
  query?: string;
  composerEnabled?: boolean;
}) {
  const { user, loading: authLoading } = useApp();
  const currentUserId = user?.id;
  const cacheKey = `${mode}:${username || ''}:${hashtag || ''}:${query || ''}`;
  // Instant X.com-style synchronous hydration from memory cache (0ms back-navigation render)
  const initialMemory = feedPostsCache.get(cacheKey);
  const [posts, setPosts] = useState<SerializedPost[]>(() => initialMemory?.posts || []);
  const [composerOpen, setComposerOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(() => initialMemory?.hasMore || false);
  const [loading, setLoading] = useState(() => !(initialMemory && initialMemory.posts.length > 0));
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasNewPosts, setHasNewPosts] = useState(false);
  const [quotePost, setQuotePost] = useState<SerializedPost | null>(null);
  const [feedAdSeed] = useState(() => Math.floor(Math.random() * 1000) + 1);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const adSlotSet =
    mode === 'feed' || mode === 'explore' || mode === 'trending' || mode === 'bookmarks'
      ? computeFeedAdSlotIndices(posts.length, mode, feedAdSeed)
      : null;

  const loadPosts = useCallback(
    async (pageNum: number, append: boolean, silent = false) => {
      if (append) {
        setLoadingMore(true);
      } else if (!silent) {
        setPosts((prev) => {
          if (prev.length === 0) setLoading(true);
          return prev;
        });
      }

      try {
        const qs = new URLSearchParams({ mode, page: String(pageNum), limit: '15' });
        if (username) qs.set('username', username);
        if (hashtag) qs.set('hashtag', hashtag);
        if (query) qs.set('q', query);

        const res = await apiFetchWithMeta<SerializedPost[]>(`/posts?${qs.toString()}`);
        const rows = Array.isArray(res.data) ? res.data : [];
        const metaObj = (res.meta || {}) as { total?: number; hasMore?: boolean };
        let mergedRows = rows;
        setPosts((prev) => {
          if (!append) {
            if (rows.length === 0 && prev.length > 0 && silent) {
              mergedRows = prev;
              return prev;
            }
            mergedRows = mergeFeedPostsPreservingMedia(prev, rows, silent);
            return mergedRows;
          }
          const seen = new Set(prev.map((p) => p.id));
          mergedRows = [...prev, ...rows.filter((p) => !seen.has(p.id))];
          return mergedRows;
        });
        const nextHasMore =
          typeof metaObj.hasMore === 'boolean'
            ? metaObj.hasMore
            : mergedRows.length < Number(metaObj.total || rows.length);
        setHasMore(nextHasMore);
        if (!append && mergedRows.length > 0) {
          writeFeedCache(cacheKey, {
            posts: mergedRows,
            hasMore: nextHasMore,
            ts: Date.now(),
            userId: currentUserId,
          });
        }
      } catch {
        // Facebook / Instagram resilience: never clear already-loaded posts & media on network glitch
        if (!append) {
          setPosts((prev) => (prev.length > 0 ? prev : []));
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [mode, username, hashtag, query, cacheKey, currentUserId]
  );

  useEffect(() => {
    const cached = readFeedCache(cacheKey);
    const id = setTimeout(() => {
      if (cached && cached.posts.length > 0) {
        setPosts(cached.posts);
        setHasMore(cached.hasMore);
        setLoading(false);
      }
      const isFresh =
        cached &&
        Date.now() - cached.ts < FEED_CACHE_TTL_MS &&
        (authLoading || cached.userId === currentUserId);
      if (!isFresh) {
        setPage(1);
        void loadPosts(1, false, Boolean(cached && cached.posts.length > 0));
      }
    }, 0);
    return () => clearTimeout(id);
  }, [loadPosts, cacheKey, authLoading, currentUserId]);

  // Save & restore timeline scroll position per feed key (X.com instant back-scroll feel)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedY = feedScrollCache.get(cacheKey);
    if (savedY && savedY > 0) {
      requestAnimationFrame(() => window.scrollTo(0, savedY));
    }
    const onScroll = () => {
      feedScrollCache.set(cacheKey, window.scrollY);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, [cacheKey]);

  // X.com-style early infinite-scroll prefetch (900px ahead of viewport bottom)
  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || loading || loadingMore || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingMore && hasMore) {
          const next = page + 1;
          setPage(next);
          void loadPosts(next, true);
        }
      },
      { rootMargin: '900px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, loadingMore, hasMore, page, loadPosts]);

  function handleCreated() {
    setHasNewPosts(false);
    setPage(1);
    void loadPosts(1, false, true);
  }

  useEffect(() => {
    const onRestored = () => {
      void loadPosts(1, false, true);
    };
    window.addEventListener('weto:network-restored', onRestored);
    return () => window.removeEventListener('weto:network-restored', onRestored);
  }, [loadPosts]);

  // Live feed updates from Firestore system_realtime/feed
  useEffect(() => {
    if (mode !== 'feed' && mode !== 'explore') return;
    if (!isFirebaseClientConfigured()) return;
    const db = getFirebaseClientFirestore();
    if (!db) return;

    let firstSnapshot = true;
    const unsub = onSnapshot(
      doc(db, 'system_realtime', 'feed'),
      (snap) => {
        if (firstSnapshot) {
          firstSnapshot = false;
          return;
        }
        if (!snap.exists()) return;
        const data = snap.data() as Record<string, unknown>;
        if (data.actorId && user?.id && String(data.actorId) === user.id) {
          return;
        }
        if (data.eventType === 'post_created') {
          setHasNewPosts(true);
        } else if (
          (data.eventType === 'post_deleted' || data.eventType === 'post:deleted') &&
          data.postId
        ) {
          const pid = String(data.postId);
          removePostFromAllFeedCaches(pid);
          setPosts((prev) => prev.filter((p) => p.id !== pid && p._id !== pid));
        }
      },
      () => {
        markFirestoreDisabled();
      }
    );
    return () => unsub();
  }, [mode, user?.id]);

  return (
    <div>
      {hasNewPosts && (
        <div className="sticky top-14 z-20 flex justify-center py-2 pointer-events-none">
          <button
            type="button"
            onClick={() => {
              setHasNewPosts(false);
              setPage(1);
              window.scrollTo({ top: 0, behavior: 'smooth' });
              void loadPosts(1, false, false);
            }}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-brand-900 text-white px-4 py-1.5 text-cap-l font-semibold shadow-lg hover:opacity-95 transition-opacity cursor-pointer"
          >
            <RefreshCw className="size-3.5" />
            Show new posts
          </button>
        </div>
      )}
      {composerEnabled && (
        <>
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="hidden md:flex w-full cursor-pointer text-lab-pr2 items-center py-3.5 justify-center gap-2 hover:bg-fill-fv/60 transition-colors"
          >
            <span className="text-par-l">What&apos;s new?</span>
            <PencilLine className="size-4" />
          </button>
          <Link
            href="/new/post"
            className="flex md:hidden w-full cursor-pointer text-lab-pr2 items-center py-3.5 justify-center gap-2 hover:bg-fill-fv/60 transition-colors"
          >
            <span className="text-par-l">What&apos;s new?</span>
            <PencilLine className="size-4" />
          </Link>
          <div className="h-2 bg-fill-fv/40 border-y border-bord-tr/60" />
          <Modal
            open={composerOpen}
            onClose={() => setComposerOpen(false)}
            title="New publication"
            maxWidthClass="max-w-xl"
          >
            <PostComposer
              onCreated={() => {
                setComposerOpen(false);
                handleCreated();
              }}
            />
          </Modal>
        </>
      )}

      {loading ? (
        <FeedSkeleton />
      ) : posts.length === 0 ? (
        <div className={mode === 'user' || mode === 'user_media' ? 'py-24 px-6' : 'p-6'}>
          <EmptyState
            icon={mode === 'bookmarks' ? Bookmark : MessageSquareDashed}
            title={
              mode === 'user_media'
                ? 'No media yet.'
                : mode === 'user'
                  ? 'No posts yet.'
                  : mode === 'bookmarks'
                    ? 'No bookmarks yet'
                    : 'No publications yet'
            }
            description={
              mode === 'user_media'
                ? 'Photos, videos, GIFs, audio, documents, and polls shared here will appear in this tab.'
                : mode === 'bookmarks'
                  ? 'Publications you bookmark using the bookmark button will appear here.'
                  : 'When people share posts matching this feed, they will show up here.'
            }
          />
        </div>
      ) : (
        <>
          {(() => {
            const feedVideoPosts = posts.filter((p) =>
              p.media?.some((m) => m.type === 'video' && (m.publicUrl || m.url))
            );
            return posts.map((post, idx) => (
              <div
                key={post.id}
                style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 380px' }}
              >
                <PostCard
                  post={post}
                  reelSource={mode === 'feed' ? 'feed' : 'for_you'}
                  reelQueuePosts={feedVideoPosts}
                  onDeleted={(id) => {
                    removePostFromAllFeedCaches(id);
                    setPosts((prev) => prev.filter((p) => p.id !== id && p._id !== id));
                  }}
                  onUpdated={(id, patch) => {
                    updatePostInAllFeedCaches(id, patch);
                    setPosts((prev) =>
                      prev.map((p) => (p.id === id || p._id === id ? { ...p, ...patch } : p))
                    );
                  }}
                  onQuote={(target) => setQuotePost(target)}
                />
                {adSlotSet?.has(idx) && <FeedAdCard slotIndex={idx} />}
              </div>
            ));
          })()}

          {hasMore && (
            <div ref={loadMoreRef}>
              {loadingMore ? (
                <FeedSkeleton count={1} />
              ) : (
                <div className="p-4 flex justify-center">
                  <Button
                    variant="outline"
                    onClick={() => {
                      const next = page + 1;
                      setPage(next);
                      loadPosts(next, true);
                    }}
                  >
                    Load more publications
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <Modal
        open={Boolean(quotePost)}
        onClose={() => setQuotePost(null)}
        title="Quote Publication"
      >
        {quotePost && (
          <div className="space-y-3">
            <PostComposer
              quotePostId={quotePost.id}
              placeholder="Add your thoughts..."
              onCreated={() => {
                setQuotePost(null);
                handleCreated();
              }}
            />
            <div className="rounded-2xl border border-bord-pr bg-fill-pr/40 p-3">
              <p className="text-cap-l font-semibold text-lab-sc">
                @{quotePost.author?.username}
              </p>
              <p className="text-par-n text-lab-pr mt-1 line-clamp-4">{quotePost.content}</p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
