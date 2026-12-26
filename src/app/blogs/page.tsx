'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Clock,
  Eye,
  Heart,
  ImagePlus,
  MessageCircle,
  Plus,
  Search,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Tabs } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch, uploadFileToR2 } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface BlogSummary {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  coverUrl: string;
  category: string;
  tags: string[];
  readingMinutes: number;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  status: string;
  author?: {
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified?: boolean;
  };
  createdAt: string;
}

const BLOG_CATEGORIES = [
  'All',
  'General',
  'Technology',
  'Business',
  'Culture',
  'Lifestyle',
  'Finance',
  'Design',
  'Tutorials',
];

export default function BlogsDirectoryPage() {
  const router = useRouter();
  const { user, bootstrap, locale } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'all' | 'mine'>('all');
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [articles, setArticles] = useState<BlogSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [blogCategory, setBlogCategory] = useState('General');
  const [excerpt, setExcerpt] = useState('');
  const [content, setContent] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [aiDrafting, setAiDrafting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const loadArticles = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ tab });
      if (category !== 'All') qs.set('category', category);
      if (query.trim()) qs.set('q', query.trim());
      const res = await apiFetch<BlogSummary[]>(`/blogs?${qs.toString()}`);
      setArticles(Array.isArray(res) ? res : []);
    } catch {
      setArticles([]);
    } finally {
      setLoading(false);
    }
  }, [tab, category, query]);

  useEffect(() => {
    const timer = setTimeout(() => void loadArticles(), 150);
    return () => clearTimeout(timer);
  }, [loadArticles]);

  async function handleUploadCover(file: File) {
    setUploadingCover(true);
    try {
      const uploaded = await uploadFileToR2(file, 'covers', 'user_cover');
      setCoverUrl(uploaded.publicUrl);
      success('Cover image uploaded');
    } catch (err) {
      error('Upload failed', err instanceof Error ? err.message : undefined);
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleAiDraft() {
    if (!title.trim()) {
      error('Enter an article title first so AI knows what to draft.');
      return;
    }
    setAiDrafting(true);
    try {
      const res = await apiFetch<{ content?: string }>('/ai/compose', {
        method: 'POST',
        json: {
          mode: 'draft',
          prompt: `Write a structured blog article titled: ${title.trim()}`,
          locale,
        },
      });
      if (res.content) {
        setContent(res.content.trim());
        success('AI draft generated');
      }
    } catch (err) {
      error('AI draft unavailable', err instanceof Error ? err.message : undefined);
    } finally {
      setAiDrafting(false);
    }
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    setSubmitting(true);
    try {
      const tags = tagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const created = await apiFetch<{ id: string; slug: string }>('/blogs', {
        method: 'POST',
        json: {
          title: title.trim(),
          category: blogCategory,
          excerpt: excerpt.trim() || undefined,
          content: content.trim(),
          tags,
          coverUrl: coverUrl || undefined,
        },
      });
      success('Article published');
      setCreateOpen(false);
      setTitle('');
      setExcerpt('');
      setContent('');
      setTagsRaw('');
      setCoverUrl('');
      router.push(`/blogs/${created.slug}`);
    } catch (err) {
      error('Could not publish article', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  }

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
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Blogs</h1>
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                if (!user) {
                  router.push('/auth/login');
                  return;
                }
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              <span>Write</span>
            </Button>
          </div>

          <div className="px-4 pb-3">
            <div className="relative rounded-full border border-bord-card/80 bg-bg-pr focus-within:border-brand-900/60 transition-colors">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-lab-sc" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search articles, stories, or guides..."
                className="w-full h-10 rounded-full bg-transparent pl-10 pr-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
              />
            </div>
          </div>

          <Tabs
            value={tab}
            onChange={(k) => setTab(k as 'all' | 'mine')}
            tabs={[
              { key: 'all', label: 'Latest' },
              { key: 'mine', label: 'My Articles' },
            ]}
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto hidden-scroll px-4 py-3 border-b border-bord-tr">
          {BLOG_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-cap-l font-semibold transition-colors cursor-pointer ${
                category === cat
                  ? 'bg-lab-pr2 text-bg-pr'
                  : 'bg-fill-qt text-lab-pr2 hover:bg-fill-tr'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="p-4 space-y-4">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="rounded-2xl border border-bord-pr p-4 space-y-2.5 animate-pulse">
                  <div className="h-32 rounded-xl bg-fill-qt" />
                  <div className="h-4 w-2/3 rounded bg-fill-qt" />
                  <div className="h-3 w-full rounded bg-fill-qt" />
                </div>
              ))}
            </div>
          ) : articles.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title={tab === 'mine' ? 'No articles published yet' : 'No articles found'}
              description="Share long-form guides, insights, and stories with the Grovia community."
              action={
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    if (!user) {
                      router.push('/auth/login');
                      return;
                    }
                    setCreateOpen(true);
                  }}
                >
                  Write Article
                </Button>
              }
            />
          ) : (
            articles.map((article) => (
              <Link
                key={article.id}
                href={`/blogs/${article.slug}`}
                className="block rounded-2xl border border-bord-pr bg-bg-pr overflow-hidden hover:border-bord-card transition-colors group"
              >
                {article.coverUrl && (
                  <div className="h-44 bg-fill-qt overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolveMediaUrl(article.coverUrl) || article.coverUrl}
                      alt={article.title}
                      className="w-full h-full object-cover group-hover:scale-[1.01] transition-transform"
                    />
                  </div>
                )}
                <div className="p-4 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="brand">{article.category}</Badge>
                    <span className="inline-flex items-center gap-1 text-cap-s text-lab-sc">
                      <Clock className="h-3 w-3" /> {article.readingMinutes} min read
                    </span>
                  </div>
                  <h2 className="text-title-3 font-bold text-lab-pr group-hover:underline">
                    {article.title}
                  </h2>
                  {article.excerpt && (
                    <p className="text-par-s text-lab-sc line-clamp-2">{article.excerpt}</p>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-2">
                    {article.author ? (
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar
                          src={article.author.avatar}
                          alt={article.author.username}
                          verified={article.author.verified}
                          size="xs"
                        />
                        <span className="text-cap-l font-semibold text-lab-pr truncate">
                          {article.author.firstName} {article.author.lastName}
                        </span>
                      </div>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-3 text-cap-s text-lab-sc shrink-0">
                      <span className="inline-flex items-center gap-1">
                        <Heart className="h-3.5 w-3.5" /> {article.likesCount}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MessageCircle className="h-3.5 w-3.5" /> {article.commentsCount}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Eye className="h-3.5 w-3.5" /> {article.viewsCount}
                      </span>
                    </div>
                  </div>
                </div>
              </Link>
            ))
          )}
        </div>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Write an Article"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handlePublish} className="space-y-4">
          <div>
            <input
              ref={coverInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadCover(file);
              }}
            />
            <button
              type="button"
              disabled={uploadingCover}
              onClick={() => coverInputRef.current?.click()}
              className="w-full h-28 rounded-xl border border-dashed border-bord-pr bg-fill-qt/50 hover:bg-fill-qt flex flex-col items-center justify-center gap-1.5 text-cap-l text-lab-sc cursor-pointer overflow-hidden"
            >
              {coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={resolveMediaUrl(coverUrl) || coverUrl}
                  alt="Cover"
                  className="w-full h-full object-cover"
                />
              ) : (
                <>
                  <ImagePlus className="h-5 w-5" />
                  <span>{uploadingCover ? 'Uploading cover...' : 'Add cover image (optional)'}</span>
                </>
              )}
            </button>
          </div>

          <Input
            label="Headline"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. How to Grow Your Community on Grovia"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Category"
              value={blogCategory}
              onChange={(e) => setBlogCategory(e.target.value)}
            >
              {BLOG_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Input
              label="Tags (comma separated)"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="growth, creators, tips"
            />
          </div>
          <Input
            label="Short summary (optional)"
            value={excerpt}
            onChange={(e) => setExcerpt(e.target.value)}
            placeholder="A brief preview shown in the blog directory..."
          />
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-cap-l font-semibold text-lab-pr">Article body</label>
              {bootstrap?.config?.features?.aiComposeEnabled && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  loading={aiDrafting}
                  onClick={handleAiDraft}
                >
                  <Bot className="h-3.5 w-3.5" />
                  <span>AI Draft</span>
                </Button>
              )}
            </div>
            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your full article..."
              className="min-h-48"
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting} disabled={uploadingCover}>
              Publish Article
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
