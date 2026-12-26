'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { doc, onSnapshot } from 'firebase/firestore';
import { ArrowLeft, CornerDownRight, Languages, Pencil, Send, Smile, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { BackButton } from '@/components/ui/back-button';
import { PostCard, SerializedPost } from '@/components/feed/PostCard';
import { removePostFromAllFeedCaches, updatePostInAllFeedCaches } from '@/components/feed/FeedList';
import { WhoReactedModal } from '@/components/feed/WhoReactedModal';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  FloatingReactionBar,
  getNovaReactionById,
  NOVA_REACTIONS,
  NovaReactionIcon,
} from '@/components/ui/reaction-picker';
import { FeedAdCard } from '@/components/ads/FeedAdCard';
import { FeedSkeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api-client';
import { formatRelativeTime } from '@/lib/i18n';
import {
  getFirebaseClientFirestore,
  isFirebaseClientConfigured,
  markFirestoreDisabled,
} from '@/lib/firebase/client';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';

interface CommentNode {
  id: string;
  _id?: string;
  parentId?: string | null;
  hasParent?: boolean;
  content: string;
  createdAt: string;
  reactionSummary?: Array<{ unifiedId: string; nativeSymbol: string; count: number }>;
  viewerReactions?: string[];
  author: {
    _id?: string;
    id?: string;
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified?: boolean;
  };
  replies?: CommentNode[];
}

export default function PublicationDetailPage() {
  const params = useParams<{ hashId: string }>();
  const router = useRouter();
  const { user, locale, socket } = useApp();
  const { error, success } = useToast();

  const [post, setPost] = useState<SerializedPost | null>(null);
  const [comments, setComments] = useState<CommentNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<CommentNode | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [commentTranslations, setCommentTranslations] = useState<Record<string, string | null>>({});
  const [translatingCommentId, setTranslatingCommentId] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [savingCommentEdit, setSavingCommentEdit] = useState(false);
  const [commentReactionOpenId, setCommentReactionOpenId] = useState<string | null>(null);
  const [commentWhoReactedId, setCommentWhoReactedId] = useState<string | null>(null);

  useEffect(() => {
    if (!commentReactionOpenId) return;
    const close = () => setCommentReactionOpenId(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [commentReactionOpenId]);

  async function handleReactComment(commentId: string, unifiedId: string, nativeSymbol: string) {
    if (!user) {
      error('Please sign in to react');
      return;
    }
    setCommentReactionOpenId(null);
    try {
      const res = await apiFetch<{
        reactionSummary?: Array<{ unifiedId: string; nativeSymbol: string; count: number }>;
        viewerReactions?: string[];
      }>(`/posts/${params.hashId}/react`, {
        method: 'POST',
        json: { action: 'react', targetType: 'comment', commentId, unifiedId, nativeSymbol },
      });
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? {
                ...c,
                reactionSummary: res.reactionSummary || c.reactionSummary,
                viewerReactions: res.viewerReactions || [],
              }
            : c
        )
      );
    } catch {
      error('Could not react to comment');
    }
  }

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) {
        setPost((prev) => {
          if (!prev) setLoading(true);
          return prev;
        });
      }
      try {
        const [postRes, commentRes] = await Promise.allSettled([
          apiFetch<SerializedPost>(`/posts/${params.hashId}`),
          apiFetch<CommentNode[]>(`/posts/${params.hashId}/comments`),
        ]);
        if (postRes.status === 'fulfilled' && postRes.value) {
          const nextPost = postRes.value;
          setPost((prev) => {
            if (!prev) return nextPost;
            return {
              ...nextPost,
              media:
                Array.isArray(nextPost.media) && nextPost.media.length > 0
                  ? nextPost.media
                  : prev.media,
              gifUrl: nextPost.gifUrl || prev.gifUrl,
              quotePostId:
                nextPost.quotePostId && typeof nextPost.quotePostId === 'object'
                  ? {
                      ...nextPost.quotePostId,
                      media:
                        Array.isArray(nextPost.quotePostId.media) &&
                        nextPost.quotePostId.media.length > 0
                          ? nextPost.quotePostId.media
                          : prev.quotePostId?.media,
                    }
                  : prev.quotePostId || nextPost.quotePostId,
            };
          });
        } else if (!silent) {
          setPost((prev) => prev ?? null);
        }

        if (commentRes.status === 'fulfilled' && Array.isArray(commentRes.value)) {
          setComments(commentRes.value);
        }
      } catch {
        if (!silent) setPost((prev) => prev ?? null);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [params.hashId]
  );

  useEffect(() => {
    const id = setTimeout(() => {
      void loadData(false);
    }, 0);
    return () => clearTimeout(id);
  }, [loadData]);

  // Live publication sync: Socket.IO room + Firestore posts_realtime + lightweight active-tab fallback
  const livePostId = post?.id;
  useEffect(() => {
    if (!livePostId) return;

    const refreshQuietly = () => {
      void loadData(true);
    };

    if (socket) {
      socket.emit('join:post', { postId: livePostId });
      socket.on('post:comment:new', refreshQuietly);
      socket.on('post:comment:deleted', refreshQuietly);
      socket.on('post:reaction:update', refreshQuietly);
    }

    let unsubFirestore: (() => void) | undefined;
    if (isFirebaseClientConfigured()) {
      const db = getFirebaseClientFirestore();
      if (db) {
        let firstSnapshot = true;
        unsubFirestore = onSnapshot(
          doc(db, 'posts_realtime', livePostId),
          (snap) => {
            if (firstSnapshot) {
              firstSnapshot = false;
              return;
            }
            if (snap.exists()) {
              refreshQuietly();
            }
          },
          () => {
            markFirestoreDisabled();
          }
        );
      }
    }

    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        refreshQuietly();
      }
    }, 8000);

    return () => {
      clearInterval(timer);
      unsubFirestore?.();
      if (socket) {
        socket.emit('leave:post', { postId: livePostId });
        socket.off('post:comment:new', refreshQuietly);
        socket.off('post:comment:deleted', refreshQuietly);
        socket.off('post:reaction:update', refreshQuietly);
      }
    };
  }, [livePostId, socket, loadData]);

  async function handleCommentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch(`/posts/${params.hashId}/comments`, {
        method: 'POST',
        json: {
          content: commentText.trim(),
          ...(replyTo ? { parentId: replyTo.id } : {}),
        },
      });
      setCommentText('');
      setReplyTo(null);
      success('Comment added');
      setPost((prev) => (prev ? { ...prev, commentsCount: (prev.commentsCount || 0) + 1 } : prev));
      void loadData(true);
    } catch (err) {
      error('Could not add comment', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveCommentEdit(commentId: string) {
    if (!editingCommentText.trim() || savingCommentEdit) return;
    setSavingCommentEdit(true);
    try {
      const res = await apiFetch<{ content: string }>(`/posts/${params.hashId}/comments`, {
        method: 'PATCH',
        json: { commentId, content: editingCommentText.trim() },
      });
      setComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, content: res.content || editingCommentText.trim() } : c))
      );
      setEditingCommentId(null);
      setEditingCommentText('');
      success('Comment updated');
      void loadData(true);
    } catch (err) {
      error('Could not update comment', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingCommentEdit(false);
    }
  }

  async function handleDeleteComment(commentId: string) {
    try {
      await apiFetch(`/posts/${params.hashId}/comments?commentId=${commentId}`, {
        method: 'DELETE',
      });
      success('Comment removed');
      setPost((prev) =>
        prev ? { ...prev, commentsCount: Math.max(0, (prev.commentsCount || 1) - 1) } : prev
      );
      void loadData(true);
    } catch (err) {
      error('Delete failed', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleTranslateComment(id: string, text: string) {
    if (commentTranslations[id]) {
      setCommentTranslations((prev) => ({ ...prev, [id]: null }));
      return;
    }
    setTranslatingCommentId(id);
    try {
      const res = await apiFetch<{ translatedText: string }>('/translate', {
        method: 'POST',
        json: { text, targetLang: locale || 'en' },
      });
      setCommentTranslations((prev) => ({ ...prev, [id]: res.translatedText }));
    } catch (err) {
      error('Translation unavailable', err instanceof Error ? err.message : undefined);
    } finally {
      setTranslatingCommentId(null);
    }
  }

  const rootComments = useMemo(() => {
    const replyMap = new Map<string, CommentNode[]>();

    for (const c of comments) {
      const pId = c.parentId ? String(c.parentId) : null;
      if (pId) {
        const arr = replyMap.get(pId) || [];
        arr.push(c);
        replyMap.set(pId, arr);
      }
    }

    const roots: CommentNode[] = [];
    for (const c of comments) {
      const pId = c.parentId ? String(c.parentId) : null;
      if (!pId && !c.hasParent) {
        const existingReplies = Array.isArray(c.replies) ? c.replies : [];
        const extraReplies = replyMap.get(c.id) || replyMap.get(String(c._id)) || [];
        const mergedRepliesMap = new Map<string, CommentNode>();
        for (const r of [...existingReplies, ...extraReplies]) {
          mergedRepliesMap.set(r.id || String(r._id), r);
        }
        roots.push({
          ...c,
          replies: Array.from(mergedRepliesMap.values()),
        });
      }
    }
    return roots;
  }, [comments]);

  const isPostOwner = Boolean(
    user && post && (String(post.author?._id) === user.id || String(post.author?.id) === user.id)
  );
  const isAdmin = Boolean(user && (user.role === 'admin' || user.role === 'root'));

  return (
    <AppShell hideMobileHeader>
      <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
        <div className="px-4 py-3 flex items-center gap-2">
          <BackButton fallbackHref="/" />
          <h1 className="text-title-3 font-bold text-lab-pr truncate">Publication</h1>
        </div>
      </div>

      {loading ? (
        <FeedSkeleton />
      ) : !post ? (
        <div className="p-8 text-center text-lab-sc">Publication not found or removed.</div>
      ) : (
        <>
          <PostCard
            post={post}
            isDetailView
            onDeleted={(deletedId) => {
              removePostFromAllFeedCaches(deletedId);
              router.replace('/');
            }}
            onUpdated={(updatedId, patch) => {
              updatePostInAllFeedCaches(updatedId, patch);
              setPost((prev) => (prev ? { ...prev, ...patch } : prev));
            }}
          />

          {/* Comment Composer */}
          {user && (
            <form onSubmit={handleCommentSubmit} className="border-b border-bord-pr p-4 space-y-2">
              {replyTo && (
                <div className="flex items-center justify-between rounded-xl bg-fill-pr px-3 py-1.5 text-cap-l text-lab-sc">
                  <span>Replying to @{replyTo.author?.username}</span>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="text-brand-900 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
              <div className="flex items-center gap-2.5">
                <Avatar src={user.avatar} alt={user.username} size="sm" />
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Write a comment..."
                  className="flex-1 h-10 rounded-full bg-input-pr border border-bord-card px-4 text-par-n text-lab-pr placeholder:text-lab-tr focus:outline-none focus:border-bord-pr"
                />
                <Button type="submit" variant="primary" size="sm" loading={submitting}>
                  <Send className="h-3.5 w-3.5" /> Reply
                </Button>
              </div>
            </form>
          )}

          {/* Comment Tree */}
          <div className="divide-y divide-bord-pr">
            {rootComments.length === 0 ? (
              <p className="p-6 text-center text-par-n text-lab-sc">
                No comments yet. Start the conversation!
              </p>
            ) : (
              rootComments.map((c) => {
                const canDeleteC = Boolean(
                  user &&
                    (String(c.author?._id) === user.id ||
                      String(c.author?.id) === user.id ||
                      isPostOwner ||
                      isAdmin)
                );
                return (
                  <div key={c.id} className="p-4 space-y-3">
                    <div className="flex gap-3">
                      <Avatar
                        src={c.author?.avatar}
                        alt={c.author?.username}
                        size="sm"
                        verified={c.author?.verified}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-cap-l">
                            <Link
                              href={`/@${c.author?.username}`}
                              className="font-bold text-lab-pr hover:underline"
                            >
                              {c.author?.firstName} {c.author?.lastName}
                            </Link>
                            <span className="text-lab-tr">
                              · {formatRelativeTime(c.createdAt, locale)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            {Boolean(
                              user &&
                                (String(c.author?._id) === user.id ||
                                  String(c.author?.id) === user.id)
                            ) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCommentId(c.id);
                                  setEditingCommentText(c.content);
                                }}
                                className="text-lab-tr hover:text-lab-pr p-1 cursor-pointer"
                                aria-label="Edit comment"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canDeleteC && (
                              <button
                                type="button"
                                onClick={() => handleDeleteComment(c.id)}
                                className="text-lab-tr hover:text-red-900 p-1 cursor-pointer"
                                aria-label="Delete comment"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        {editingCommentId === c.id ? (
                          <div className="mt-2 space-y-2">
                            <input
                              type="text"
                              value={editingCommentText}
                              onChange={(e) => setEditingCommentText(e.target.value)}
                              className="w-full h-9 rounded-xl bg-input-pr border border-bord-pr px-3 text-par-s text-lab-pr outline-hidden"
                            />
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="primary"
                                loading={savingCommentEdit}
                                onClick={() => void handleSaveCommentEdit(c.id)}
                              >
                                Save
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setEditingCommentId(null);
                                  setEditingCommentText('');
                                }}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-par-n text-lab-pr mt-1 whitespace-pre-wrap">
                            {commentTranslations[c.id] || c.content}
                          </p>
                        )}
                        {commentTranslations[c.id] && (
                          <p className="text-[11px] text-lab-tr mt-0.5">
                            Translated to {(locale || 'en').toUpperCase()}
                          </p>
                        )}
                        <div className="mt-1.5 flex items-center gap-3 flex-wrap">
                          {user && (() => {
                            const activeCommentRx =
                              c.viewerReactions && c.viewerReactions.length > 0
                                ? getNovaReactionById(c.viewerReactions[0]) || NOVA_REACTIONS[0]
                                : null;
                            return (
                              <div className="relative inline-flex items-center">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCommentReactionOpenId((prev) => (prev === c.id ? null : c.id));
                                  }}
                                  style={activeCommentRx ? { color: activeCommentRx.color } : undefined}
                                  className="inline-flex items-center gap-1 text-cap-s text-lab-sc hover:text-brand-900 font-semibold cursor-pointer"
                                >
                                  {activeCommentRx ? (
                                    <NovaReactionIcon unifiedId={activeCommentRx.unifiedId} size={14} className="size-3.5" />
                                  ) : (
                                    <Smile className="h-3.5 w-3.5" />
                                  )}
                                  <span>{activeCommentRx ? activeCommentRx.title : 'React'}</span>
                                </button>
                                {commentReactionOpenId === c.id && (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="absolute bottom-full left-0 pb-1.5 z-40"
                                  >
                                    <FloatingReactionBar
                                      compact
                                      activeId={activeCommentRx?.unifiedId || null}
                                      onSelect={(r) => void handleReactComment(c.id, r.unifiedId, r.nativeSymbol)}
                                    />
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                          {user && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyTo(c);
                                  const input = document.querySelector<HTMLInputElement>(
                                    'input[placeholder="Write a comment..."]'
                                  );
                                  input?.focus();
                                }}
                                className="inline-flex items-center gap-1 text-cap-s text-lab-sc hover:text-brand-900 font-semibold cursor-pointer"
                              >
                                <CornerDownRight className="h-3 w-3" /> Reply
                              </button>
                              <button
                                type="button"
                                disabled={translatingCommentId === c.id}
                                onClick={() => void handleTranslateComment(c.id, c.content)}
                                className="inline-flex items-center gap-1 text-cap-s text-lab-sc hover:text-brand-900 font-semibold cursor-pointer"
                              >
                                <Languages className="h-3 w-3" />
                                {translatingCommentId === c.id
                                  ? 'Translating...'
                                  : commentTranslations[c.id]
                                    ? 'Show original'
                                    : 'Translate'}
                              </button>
                            </>
                          )}
                          {Array.isArray(c.reactionSummary) && c.reactionSummary.length > 0 && (() => {
                            const totalCommentRx = c.reactionSummary.reduce((sum, item) => sum + (item.count || 0), 0);
                            if (totalCommentRx <= 0) return null;
                            return (
                              <button
                                type="button"
                                onClick={() => setCommentWhoReactedId(c.id)}
                                className="ml-auto inline-flex items-center gap-1 rounded-full bg-fill-qt/80 hover:bg-fill-qt px-2 py-0.5 text-[11px] font-semibold text-lab-sc cursor-pointer transition-colors"
                              >
                                <span className="inline-flex items-center">
                                  {c.reactionSummary.slice(0, 3).map((rs, idx) => (
                                    <span
                                      key={rs.unifiedId}
                                      style={{ zIndex: 10 - idx }}
                                      className="relative -ml-1 first:ml-0 inline-flex size-4 items-center justify-center rounded-full bg-bg-pr p-px ring-1 ring-bg-pr"
                                    >
                                      <NovaReactionIcon unifiedId={rs.unifiedId} nativeSymbol={rs.nativeSymbol} size={13} className="size-3.5" />
                                    </span>
                                  ))}
                                </span>
                                <span className="tabular-nums">{totalCommentRx}</span>
                              </button>
                            );
                          })()}
                        </div>
                      </div>
                    </div>

                    {/* Nested replies */}
                    {c.replies && c.replies.length > 0 && (
                      <div className="ml-9 pl-4 border-l-2 border-bord-pr space-y-3">
                        {c.replies.map((r) => {
                          const canDeleteR = Boolean(
                            user &&
                              (String(r.author?._id) === user.id ||
                                String(r.author?.id) === user.id ||
                                isPostOwner ||
                                isAdmin)
                          );
                          return (
                            <div key={r.id} className="flex gap-2.5">
                              <Avatar src={r.author?.avatar} alt={r.author?.username} size="xs" />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between">
                                  <Link
                                    href={`/@${r.author?.username}`}
                                    className="text-cap-l font-bold text-lab-pr hover:underline"
                                  >
                                    {r.author?.firstName} {r.author?.lastName}
                                  </Link>
                                  {canDeleteR && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteComment(r.id)}
                                      className="text-lab-tr hover:text-red-900 cursor-pointer p-1"
                                      aria-label="Delete reply"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                                <p className="text-par-n text-lab-pr mt-0.5">
                                  {commentTranslations[r.id] || r.content}
                                </p>
                                {commentTranslations[r.id] && (
                                  <p className="text-[11px] text-lab-tr mt-0.5">
                                    Translated to {(locale || 'en').toUpperCase()}
                                  </p>
                                )}
                                {user && (
                                  <button
                                    type="button"
                                    disabled={translatingCommentId === r.id}
                                    onClick={() => void handleTranslateComment(r.id, r.content)}
                                    className="mt-1 inline-flex items-center gap-1 text-[11px] text-lab-sc hover:text-brand-900 font-semibold cursor-pointer"
                                  >
                                    <Languages className="h-3 w-3" />
                                    {translatingCommentId === r.id
                                      ? 'Translating...'
                                      : commentTranslations[r.id]
                                        ? 'Show original'
                                        : 'Translate'}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <FeedAdCard slotIndex={601} />

          <WhoReactedModal
            open={Boolean(commentWhoReactedId)}
            onClose={() => setCommentWhoReactedId(null)}
            postId={post.id || params.hashId}
            targetType="comment"
            commentId={commentWhoReactedId || undefined}
          />
        </>
      )}
    </AppShell>
  );
}
