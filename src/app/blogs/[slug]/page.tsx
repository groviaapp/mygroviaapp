'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  BookOpen,
  Clock,
  Eye,
  Heart,
  MessageCircle,
  Pencil,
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
import { resolveMediaUrl } from '@/lib/media-url';

interface ArticleUser {
  username: string;
  firstName: string;
  lastName: string;
  avatar: string;
  verified?: boolean;
  bio?: string;
}

interface ArticleDetailResponse {
  article: {
    id: string;
    title: string;
    slug: string;
    excerpt: string;
    content: string;
    coverUrl: string;
    category: string;
    tags: string[];
    readingMinutes: number;
    viewsCount: number;
    likesCount: number;
    commentsCount: number;
    author: ArticleUser;
    isAuthor: boolean;
    likedByMe: boolean;
    createdAt: string;
  };
  comments: Array<{
    id: string;
    content: string;
    user: ArticleUser;
    createdAt: string;
  }>;
}

export default function BlogDetailPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [data, setData] = useState<ArticleDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadArticle = useCallback(async () => {
    if (!params?.slug) return;
    setLoading(true);
    try {
      const res = await apiFetch<ArticleDetailResponse>(
        `/blogs/${encodeURIComponent(params.slug)}`
      );
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [params?.slug]);

  useEffect(() => {
    void loadArticle();
  }, [loadArticle]);

  async function handleLike() {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!data) return;
    try {
      const res = await apiFetch<{ liked: boolean; likesCount: number }>(
        `/blogs/${encodeURIComponent(data.article.slug)}`,
        { method: 'POST', json: { action: 'toggle_like' } }
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              article: { ...prev.article, likedByMe: res.liked, likesCount: res.likesCount },
            }
          : prev
      );
    } catch (err) {
      error('Could not react', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleComment(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!data || !commentText.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch(`/blogs/${encodeURIComponent(data.article.slug)}`, {
        method: 'POST',
        json: { action: 'comment', content: commentText.trim() },
      });
      setCommentText('');
      success('Comment added');
      await loadArticle();
    } catch (err) {
      error('Could not add comment', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  }

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editContent, setEditContent] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  function openEditArticle() {
    if (!data) return;
    setEditTitle(data.article.title);
    setEditCategory(data.article.category || 'General');
    setEditContent(data.article.content);
    setEditOpen(true);
  }

  async function handleSaveArticle(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/blogs/${encodeURIComponent(data.article.slug)}`, {
        method: 'PATCH',
        json: {
          title: editTitle.trim(),
          category: editCategory.trim() || 'General',
          content: editContent.trim(),
        },
      });
      success('Article updated');
      setEditOpen(false);
      await loadArticle();
    } catch (err) {
      error('Could not update article', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete() {
    if (!data || !window.confirm('Delete this article permanently?')) return;
    setDeleting(true);
    try {
      await apiFetch(`/blogs/${encodeURIComponent(data.article.slug)}`, { method: 'DELETE' });
      success('Article deleted');
      router.push('/blogs');
    } catch (err) {
      error('Could not delete article', err instanceof Error ? err.message : undefined);
      setDeleting(false);
    }
  }

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BackButton fallbackHref="/blogs" label="Back to blogs" />
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Article</h1>
            </div>
            {data?.article.isAuthor && (
              <div className="flex items-center gap-1.5">
                <Button size="icon" variant="secondary" onClick={openEditArticle} aria-label="Edit article">
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="danger" loading={deleting} onClick={handleDelete} aria-label="Delete article">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-4 space-y-4 animate-pulse">
            <div className="h-48 rounded-2xl bg-fill-qt" />
            <div className="h-7 w-3/4 rounded bg-fill-qt" />
            <div className="h-4 w-full rounded bg-fill-qt" />
          </div>
        ) : !data ? (
          <div className="p-6">
            <EmptyState
              icon={BookOpen}
              title="Article not found"
              description="This article may have been deleted."
              action={
                <Link href="/blogs">
                  <Button size="sm" variant="primary">
                    Browse Blogs
                  </Button>
                </Link>
              }
            />
          </div>
        ) : (
          <article className="p-4 space-y-5">
            {data.article.coverUrl && (
              <div className="rounded-2xl overflow-hidden bg-fill-qt border border-bord-tr max-h-72">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolveMediaUrl(data.article.coverUrl) || data.article.coverUrl}
                  alt={data.article.title}
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="brand">{data.article.category}</Badge>
                <span className="inline-flex items-center gap-1 text-cap-l text-lab-sc">
                  <Clock className="h-3.5 w-3.5" /> {data.article.readingMinutes} min read
                </span>
                <span className="inline-flex items-center gap-1 text-cap-l text-lab-sc">
                  <Eye className="h-3.5 w-3.5" /> {data.article.viewsCount} views
                </span>
              </div>

              <h2 className="text-title-1 font-bold text-lab-pr leading-tight">
                {data.article.title}
              </h2>

              {data.article.author && (
                <Link
                  href={`/@${data.article.author.username}`}
                  className="inline-flex items-center gap-2.5 hover:underline"
                >
                  <Avatar
                    src={data.article.author.avatar}
                    alt={data.article.author.username}
                    verified={data.article.author.verified}
                    size="sm"
                  />
                  <div>
                    <p className="text-par-n font-semibold text-lab-pr">
                      {data.article.author.firstName} {data.article.author.lastName}
                    </p>
                    <p className="text-cap-s text-lab-sc">
                      {new Date(data.article.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </Link>
              )}
            </div>

            <div className="text-par-m text-lab-pr2 whitespace-pre-wrap leading-relaxed border-t border-bord-tr pt-4">
              {data.article.content}
            </div>

            {data.article.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-2">
                {data.article.tags.map((tag) => (
                  <Badge key={tag} variant="outline">
                    #{tag}
                  </Badge>
                ))}
              </div>
            )}

            <div className="flex items-center gap-3 py-3 border-y border-bord-tr">
              <Button
                size="sm"
                variant={data.article.likedByMe ? 'brand' : 'secondary'}
                onClick={handleLike}
              >
                <Heart
                  className={`h-4 w-4 ${data.article.likedByMe ? 'fill-current' : ''}`}
                />
                <span>{data.article.likesCount} Likes</span>
              </Button>
              <span className="inline-flex items-center gap-1.5 text-par-s text-lab-sc">
                <MessageCircle className="h-4 w-4" />
                {data.article.commentsCount} Comments
              </span>
            </div>

            {/* Comments */}
            <div className="space-y-4">
              <h3 className="text-par-l font-bold text-lab-pr">Discussion</h3>
              {user && (
                <form onSubmit={handleComment} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Share your thoughts..."
                    className="flex-1 h-11 rounded-full bg-input-pr border border-transparent focus:border-bord-pr px-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
                  />
                  <Button type="submit" size="sm" variant="primary" loading={submitting}>
                    <Send className="h-3.5 w-3.5" />
                  </Button>
                </form>
              )}

              <div className="divide-y divide-bord-tr">
                {data.comments.map((c) => (
                  <div key={c.id} className="py-3 flex items-start gap-2.5">
                    <Avatar
                      src={c.user?.avatar}
                      alt={c.user?.username || 'user'}
                      verified={c.user?.verified}
                      size="xs"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Link
                          href={c.user?.username ? `/@${c.user.username}` : '#'}
                          className="text-par-s font-bold text-lab-pr hover:underline"
                        >
                          {c.user?.firstName} {c.user?.lastName}
                        </Link>
                        <span className="text-cap-s text-lab-sc">
                          {new Date(c.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-par-n text-lab-pr2 mt-0.5 whitespace-pre-wrap">
                        {c.content}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </article>
        )}
      </div>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Article" maxWidthClass="max-w-xl">
        <form onSubmit={handleSaveArticle} className="space-y-4">
          <Input
            label="Title"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            required
            maxLength={200}
          />
          <Input
            label="Category"
            value={editCategory}
            onChange={(e) => setEditCategory(e.target.value)}
            maxLength={60}
          />
          <Textarea
            label="Article content"
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            rows={8}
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
