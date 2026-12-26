'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  CheckCircle2,
  Eye,
  Lock,
  MessageSquare,
  Pencil,
  Pin,
  Send,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { BackButton } from '@/components/ui/back-button';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Textarea } from '@/components/ui/textarea';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';

interface ThreadUser {
  username: string;
  firstName: string;
  lastName: string;
  avatar: string;
  verified?: boolean;
}

interface ThreadDetailResponse {
  thread: {
    id: string;
    title: string;
    slug: string;
    category: string;
    content: string;
    tags: string[];
    isPinned: boolean;
    isLocked: boolean;
    viewsCount: number;
    repliesCount: number;
    author: ThreadUser;
    isAuthor: boolean;
    isAdmin: boolean;
    createdAt: string;
  };
  replies: Array<{
    id: string;
    content: string;
    isAccepted: boolean;
    author: ThreadUser;
    createdAt: string;
  }>;
}

export default function ForumThreadPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [data, setData] = useState<ThreadDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadThread = useCallback(async () => {
    if (!params?.slug) return;
    setLoading(true);
    try {
      const res = await apiFetch<ThreadDetailResponse>(
        `/forums/${encodeURIComponent(params.slug)}`
      );
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [params?.slug]);

  useEffect(() => {
    void loadThread();
  }, [loadThread]);

  async function handleAction(action: 'toggle_pin' | 'toggle_lock' | 'accept_reply', replyId?: string) {
    if (!data) return;
    try {
      await apiFetch(`/forums/${encodeURIComponent(data.thread.slug)}`, {
        method: 'POST',
        json: { action, replyId },
      });
      success('Updated');
      await loadThread();
    } catch (err) {
      error('Action failed', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleReply(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!data || !replyText.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch(`/forums/${encodeURIComponent(data.thread.slug)}`, {
        method: 'POST',
        json: { action: 'reply', content: replyText.trim() },
      });
      setReplyText('');
      success('Reply posted');
      await loadThread();
    } catch (err) {
      error('Could not post reply', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  }

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  function openEditTopic() {
    if (!data) return;
    setEditTitle(data.thread.title);
    setEditContent(data.thread.content);
    setEditOpen(true);
  }

  async function handleSaveTopic(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/forums/${encodeURIComponent(data.thread.slug)}`, {
        method: 'PATCH',
        json: {
          title: editTitle.trim(),
          content: editContent.trim(),
        },
      });
      success('Topic updated');
      setEditOpen(false);
      await loadThread();
    } catch (err) {
      error('Could not update topic', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete() {
    if (!data || !window.confirm('Delete this topic permanently?')) return;
    try {
      await apiFetch(`/forums/${encodeURIComponent(data.thread.slug)}`, { method: 'DELETE' });
      success('Topic deleted');
      router.push('/forums');
    } catch (err) {
      error('Could not delete topic', err instanceof Error ? err.message : undefined);
    }
  }

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BackButton fallbackHref="/forums" label="Back to forums" />
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Discussion</h1>
            </div>
            {data && (data.thread.isAuthor || data.thread.isAdmin) && (
              <div className="flex items-center gap-1.5">
                {data.thread.isAdmin && (
                  <Button
                    size="icon"
                    variant="secondary"
                    onClick={() => void handleAction('toggle_pin')}
                    aria-label="Toggle pin"
                  >
                    <Pin className="h-4 w-4" />
                  </Button>
                )}
                <Button
                  size="icon"
                  variant="secondary"
                  onClick={() => void handleAction('toggle_lock')}
                  aria-label="Toggle lock"
                >
                  <Lock className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="secondary" onClick={openEditTopic} aria-label="Edit topic">
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="danger" onClick={handleDelete} aria-label="Delete topic">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-4 space-y-4 animate-pulse">
            <div className="h-6 w-3/4 rounded bg-fill-qt" />
            <div className="h-24 rounded-xl bg-fill-qt" />
          </div>
        ) : !data ? (
          <div className="p-6">
            <EmptyState
              icon={MessageSquare}
              title="Topic not found"
              description="This discussion may have been removed."
              action={
                <Link href="/forums">
                  <Button size="sm" variant="primary">
                    Back to Forums
                  </Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div className="p-4 space-y-5">
            <div className="rounded-2xl border border-bord-pr p-4 space-y-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {data.thread.isPinned && (
                  <Badge variant="brand">
                    <Pin className="h-3 w-3" /> Pinned
                  </Badge>
                )}
                {data.thread.isLocked && (
                  <Badge variant="default">
                    <Lock className="h-3 w-3" /> Locked
                  </Badge>
                )}
                <Badge variant="outline">{data.thread.category}</Badge>
              </div>

              <h2 className="text-title-2 font-bold text-lab-pr">{data.thread.title}</h2>

              {data.thread.author && (
                <Link
                  href={`/@${data.thread.author.username}`}
                  className="inline-flex items-center gap-2 hover:underline"
                >
                  <Avatar
                    src={data.thread.author.avatar}
                    alt={data.thread.author.username}
                    verified={data.thread.author.verified}
                    size="xs"
                  />
                  <span className="text-par-s font-semibold text-lab-pr">
                    {data.thread.author.firstName} {data.thread.author.lastName}
                  </span>
                  <span className="text-cap-s text-lab-sc">
                    &middot; {new Date(data.thread.createdAt).toLocaleDateString()}
                  </span>
                </Link>
              )}

              <p className="text-par-m text-lab-pr2 whitespace-pre-wrap leading-relaxed">
                {data.thread.content}
              </p>

              <div className="flex items-center gap-4 text-cap-s text-lab-sc pt-1">
                <span className="inline-flex items-center gap-1">
                  <MessageSquare className="h-3.5 w-3.5" /> {data.thread.repliesCount} replies
                </span>
                <span className="inline-flex items-center gap-1">
                  <Eye className="h-3.5 w-3.5" /> {data.thread.viewsCount} views
                </span>
              </div>
            </div>

            {/* Replies */}
            <div className="space-y-3">
              <h3 className="text-par-l font-bold text-lab-pr">
                Replies ({data.replies.length})
              </h3>

              {data.replies.length === 0 ? (
                <p className="text-par-s text-lab-sc">No replies yet. Be the first to respond.</p>
              ) : (
                data.replies.map((reply) => (
                  <div
                    key={reply.id}
                    className={`rounded-2xl border p-4 space-y-2 ${
                      reply.isAccepted
                        ? 'border-green-900/40 bg-green-900/5'
                        : 'border-bord-pr bg-bg-pr'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={reply.author?.username ? `/@${reply.author.username}` : '#'}
                        className="inline-flex items-center gap-2 hover:underline min-w-0"
                      >
                        <Avatar
                          src={reply.author?.avatar}
                          alt={reply.author?.username || 'user'}
                          verified={reply.author?.verified}
                          size="xs"
                        />
                        <span className="text-par-s font-semibold text-lab-pr truncate">
                          {reply.author?.firstName} {reply.author?.lastName}
                        </span>
                      </Link>
                      <div className="flex items-center gap-2 shrink-0">
                        {reply.isAccepted && (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3 w-3" /> Solution
                          </Badge>
                        )}
                        {(data.thread.isAuthor || data.thread.isAdmin) && !reply.isAccepted && (
                          <button
                            type="button"
                            onClick={() => void handleAction('accept_reply', reply.id)}
                            className="text-cap-s font-semibold text-brand-900 hover:underline cursor-pointer"
                          >
                            Mark solution
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-par-n text-lab-pr2 whitespace-pre-wrap">{reply.content}</p>
                  </div>
                ))
              )}

              {!data.thread.isLocked && user && (
                <form onSubmit={handleReply} className="space-y-2.5 pt-2">
                  <textarea
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write your reply..."
                    rows={3}
                    className="w-full rounded-2xl bg-input-pr border border-transparent focus:border-bord-pr px-4 py-3 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden resize-none"
                  />
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" variant="primary" loading={submitting}>
                      <Send className="h-3.5 w-3.5" />
                      <span>Post Reply</span>
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Topic">
        <form onSubmit={handleSaveTopic} className="space-y-4">
          <Input
            label="Topic title"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            required
            maxLength={200}
          />
          <Textarea
            label="Details"
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            rows={6}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={savingEdit}>
              Save changes
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
