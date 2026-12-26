'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Loader2, Smile, UserCheck, UserPlus, X } from 'lucide-react';
import { useBottomSheetDrag } from '@/components/mobile/useBottomSheetDrag';
import { Avatar, VerifiedBadge } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  NOVA_REACTIONS,
  NovaReactionIcon,
} from '@/components/ui/reaction-picker';
import { apiFetch } from '@/lib/api-client';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { cn, formatCompactNumber } from '@/lib/utils';

interface ReactorItem {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  avatar: string;
  verified: boolean;
  bio?: string;
  unifiedId: string;
  nativeSymbol: string;
  isFollowing: boolean;
  isSelf: boolean;
}

interface WhoReactedResponse {
  counts: {
    all: number;
    byUnifiedId: Record<string, number>;
  };
  users: ReactorItem[];
  page: number;
  hasMore: boolean;
}

/**
 * Exact Social-Node Nova "Who Reacted" modal (`ajax.who_reacts.ejs`)
 * styled with Grovia design tokens.
 */
export function WhoReactedModal({
  open,
  onClose,
  postId,
  targetType = 'post',
  commentId,
  initialFilter = 'all',
}: {
  open: boolean;
  onClose: () => void;
  postId: string;
  targetType?: 'post' | 'comment';
  commentId?: string;
  initialFilter?: string;
}) {
  const { user } = useApp();
  const { error } = useToast();

  const [activeTab, setActiveTab] = useState<string>(initialFilter);
  const [counts, setCounts] = useState<{ all: number; byUnifiedId: Record<string, number> }>({
    all: 0,
    byUnifiedId: {},
  });
  const [users, setUsers] = useState<ReactorItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [followingBusy, setFollowingBusy] = useState<Record<string, boolean>>({});

  const { sheetRef, scrollRef, sheetStyle, backdropStyle, handleProps, bodyProps } =
    useBottomSheetDrag({
      open,
      onClose,
      maxViewportWidth: 640, // Facebook-style draggable bottom sheet on mobile, centered dialog on desktop
    });

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const fetchReactors = useCallback(
    async (filter: string, pageNum: number, append: boolean) => {
      if (!postId) return;
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const qs = new URLSearchParams({
          targetType,
          reaction: filter,
          page: String(pageNum),
          limit: '25',
        });
        if (targetType === 'comment' && commentId) {
          qs.set('commentId', commentId);
        }
        const res = await apiFetch<WhoReactedResponse>(`/posts/${postId}/react?${qs.toString()}`);
        setCounts(res.counts || { all: 0, byUnifiedId: {} });
        setHasMore(Boolean(res.hasMore));
        setPage(pageNum);
        setUsers((prev) => (append ? [...prev, ...(res.users || [])] : res.users || []));
      } catch {
        if (!append) setUsers([]);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [postId, targetType, commentId]
  );

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialFilter);
    void fetchReactors(initialFilter, 1, false);
  }, [open, initialFilter, fetchReactors]);

  function handleSelectTab(nextTab: string) {
    setActiveTab(nextTab);
    void fetchReactors(nextTab, 1, false);
  }

  async function handleToggleFollow(reactor: ReactorItem) {
    if (!user) {
      error('Please sign in to follow users');
      return;
    }
    if (followingBusy[reactor.id]) return;
    setFollowingBusy((prev) => ({ ...prev, [reactor.id]: true }));
    const prevFollowing = reactor.isFollowing;
    setUsers((prev) =>
      prev.map((u) => (u.id === reactor.id ? { ...u, isFollowing: !prevFollowing } : u))
    );
    try {
      const res = await apiFetch<{ status?: string }>('/relations', {
        method: 'POST',
        json: { action: 'follow', targetUserId: reactor.id },
      });
      const nowFollowing = res.status === 'following' || res.status === 'requested';
      setUsers((prev) =>
        prev.map((u) => (u.id === reactor.id ? { ...u, isFollowing: nowFollowing } : u))
      );
    } catch {
      setUsers((prev) =>
        prev.map((u) => (u.id === reactor.id ? { ...u, isFollowing: prevFollowing } : u))
      );
    } finally {
      setFollowingBusy((prev) => ({ ...prev, [reactor.id]: false }));
    }
  }

  const visibleReactionTabs = NOVA_REACTIONS.filter(
    (r) => (counts.byUnifiedId[r.unifiedId] || 0) > 0 || activeTab === r.unifiedId
  );

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center sm:p-4 overflow-hidden animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="People who reacted"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
        style={backdropStyle}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={sheetRef}
        style={sheetStyle}
        className="relative z-10 w-full sm:max-w-md h-[76dvh] sm:h-auto sm:max-h-[80dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border-t sm:border border-bord-pr bg-bg-pr shadow-2xl animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
      >
        {/* Mobile bottom-sheet drag zone (handle + header) */}
        <div {...handleProps} className="shrink-0 touch-none sm:touch-auto select-none">
          <div className="flex justify-center pt-2.5 pb-1 sm:hidden cursor-grab active:cursor-grabbing">
            <span className="h-1 w-10 rounded-full bg-bord-pr" aria-hidden="true" />
          </div>

          <div className="relative flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-bord-tr">
            <h2 className="text-par-l font-bold text-lab-pr truncate">
              People who reacted
              {counts.all > 0 && (
                <span className="ml-1.5 text-par-s font-medium text-lab-sc tabular-nums">
                  ({formatCompactNumber(counts.all)})
                </span>
              )}
            </h2>
            <button
              type="button"
              data-no-sheet-drag
              onClick={onClose}
              aria-label="Close reactions"
              className="size-8 rounded-full bg-fill-qt hover:bg-fill-tr text-lab-sc hover:text-lab-pr flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="size-4.5" />
            </button>
          </div>
        </div>

        {/* Facebook / Nova Horizontal Reaction Tab Strip (All + active reactions with colored indicators) */}
        <div className="shrink-0 border-b border-bord-pr px-3 overflow-x-auto hidden-scroll">
          <div className="flex items-center gap-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'all'}
              onClick={() => handleSelectTab('all')}
              className={cn(
                'relative h-11 shrink-0 inline-flex items-center gap-1.5 px-3 text-par-s font-semibold transition-colors cursor-pointer',
                activeTab === 'all' ? 'text-lab-pr' : 'text-lab-sc hover:text-lab-pr'
              )}
            >
              <span>All</span>
              <span className="text-cap-l text-lab-sc tabular-nums">
                {formatCompactNumber(counts.all)}
              </span>
              {activeTab === 'all' && (
                <span className="absolute inset-x-1.5 bottom-0 h-0.5 rounded-full bg-brand-900" />
              )}
            </button>

            {visibleReactionTabs.map((rx) => {
              const selected = activeTab === rx.unifiedId;
              const cnt = counts.byUnifiedId[rx.unifiedId] || 0;
              return (
                <button
                  key={rx.key}
                  type="button"
                  role="tab"
                  title={rx.title}
                  aria-selected={selected}
                  onClick={() => handleSelectTab(rx.unifiedId)}
                  className={cn(
                    'relative h-11 shrink-0 inline-flex items-center gap-1.5 px-3 text-par-s font-semibold transition-colors cursor-pointer',
                    selected ? 'text-lab-pr' : 'text-lab-sc hover:text-lab-pr'
                  )}
                >
                  <NovaReactionIcon unifiedId={rx.unifiedId} size={20} className="size-5" />
                  <span className="text-cap-l text-lab-sc tabular-nums">
                    {formatCompactNumber(cnt)}
                  </span>
                  {selected && (
                    <span
                      className="absolute inset-x-1.5 bottom-0 h-0.5 rounded-full"
                      style={{ backgroundColor: rx.color }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Reactors List (supports pull-down to dismiss when at top) */}
        <div
          ref={scrollRef}
          {...bodyProps}
          className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-3 py-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-3"
        >
          {loading ? (
            <div className="flex items-center justify-center py-12 text-lab-sc gap-2">
              <Loader2 className="size-5 animate-spin text-brand-900" />
              <span className="text-par-s">Loading reactions...</span>
            </div>
          ) : users.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-lab-sc gap-2">
              <span className="flex size-12 items-center justify-center rounded-full bg-fill-qt text-lab-tr">
                <Smile className="size-6" />
              </span>
              <p className="text-par-s font-medium">No reactions yet</p>
            </div>
          ) : (
            <ul className="m-0 list-none p-0 flex flex-col gap-0.5">
              {users.map((u) => {
                const fullName = `${u.firstName} ${u.lastName}`.trim() || `@${u.username}`;
                return (
                  <li
                    key={`${u.id}-${u.unifiedId}`}
                    className="flex items-center gap-3 rounded-2xl px-2 py-2 hover:bg-fill-qt/60 transition-colors"
                  >
                    <Link
                      href={`/@${encodeURIComponent(u.username)}`}
                      onClick={onClose}
                      className="relative shrink-0"
                    >
                      <Avatar src={u.avatar} alt={u.username} size="sm" className="!size-10" />
                      <span className="absolute -bottom-0.5 -right-0.5 flex size-[18px] items-center justify-center rounded-full bg-bg-pr p-0.5 ring-1 ring-bg-pr shadow-2xs">
                        <NovaReactionIcon
                          unifiedId={u.unifiedId}
                          nativeSymbol={u.nativeSymbol}
                          size={14}
                          className="size-3.5"
                        />
                      </span>
                    </Link>

                    <Link
                      href={`/@${encodeURIComponent(u.username)}`}
                      onClick={onClose}
                      className="min-w-0 flex-1"
                    >
                      <span className="flex items-center gap-1 text-par-s font-semibold text-lab-pr truncate">
                        <span className="truncate">{fullName}</span>
                        {u.verified && <VerifiedBadge />}
                      </span>
                      <span className="block text-cap-s text-lab-sc truncate">@{u.username}</span>
                    </Link>

                    {!u.isSelf && user && (
                      <Button
                        type="button"
                        size="sm"
                        variant={u.isFollowing ? 'outline' : 'primary'}
                        disabled={Boolean(followingBusy[u.id])}
                        onClick={() => void handleToggleFollow(u)}
                        className="shrink-0 h-8 px-3 text-cap-s"
                      >
                        {u.isFollowing ? (
                          <>
                            <UserCheck className="size-3.5" /> Following
                          </>
                        ) : (
                          <>
                            <UserPlus className="size-3.5" /> Follow
                          </>
                        )}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {hasMore && !loading && (
            <div className="pt-2 pb-1 flex justify-center">
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={loadingMore}
                onClick={() => void fetchReactors(activeTab, page + 1, true)}
              >
                Load more
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
