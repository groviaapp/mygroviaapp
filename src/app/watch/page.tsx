'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Film, Plus, Search, Tv } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { PostCard, SerializedPost } from '@/components/feed/PostCard';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { apiFetchWithMeta } from '@/lib/api-client';

export default function WatchFeedPage() {
  const [query, setQuery] = useState('');
  const [posts, setPosts] = useState<SerializedPost[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadVideos = useCallback(async (pageNum: number, search: string, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const qs = new URLSearchParams({ mode: 'watch', page: String(pageNum), limit: '12' });
      if (search.trim()) qs.set('q', search.trim());
      const { data, meta } = await apiFetchWithMeta<SerializedPost[]>(`/posts?${qs.toString()}`);
      const list = Array.isArray(data) ? data : [];
      setPosts((prev) => (append ? [...prev, ...list] : list));
      setHasMore(Boolean(meta?.hasMore));
      setPage(pageNum);
    } catch {
      if (!append) setPosts([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadVideos(1, query, false);
    }, 150);
    return () => clearTimeout(timer);
  }, [query, loadVideos]);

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
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Watch</h1>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/reels">
                <Button size="sm" variant="secondary">
                  <Film className="h-4 w-4" />
                  <span>Reels</span>
                </Button>
              </Link>
              <Link href="/new/post">
                <Button size="sm" variant="primary">
                  <Plus className="h-4 w-4" />
                  <span>Post Video</span>
                </Button>
              </Link>
            </div>
          </div>

          <div className="px-4 pb-3">
            <div className="relative rounded-full border border-bord-card/80 bg-bg-pr focus-within:border-brand-900/60 transition-colors">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-lab-sc" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search videos on Grovia..."
                className="w-full h-10 rounded-full bg-transparent pl-10 pr-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-4 space-y-4">
            {[1, 2].map((n) => (
              <div key={n} className="rounded-2xl border border-bord-pr p-4 space-y-3 animate-pulse">
                <div className="h-4 w-40 rounded bg-fill-qt" />
                <div className="h-56 rounded-xl bg-fill-qt" />
              </div>
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Tv}
              title="No videos found"
              description="Share a video publication to start building the Grovia Watch feed."
              action={
                <Link href="/new/post">
                  <Button size="sm" variant="primary">
                    Upload Video
                  </Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div>
            {posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                onDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
              />
            ))}
            {hasMore && (
              <div className="p-4 text-center">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={loadingMore}
                  onClick={() => void loadVideos(page + 1, query, true)}
                >
                  Load more videos
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
