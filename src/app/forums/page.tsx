'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Eye,
  Lock,
  MessageSquare,
  Pin,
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
import { apiFetch } from '@/lib/api-client';

interface ThreadSummary {
  id: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  tags: string[];
  isPinned: boolean;
  isLocked: boolean;
  viewsCount: number;
  repliesCount: number;
  lastReplyAt: string;
  author?: {
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified?: boolean;
  };
}

const FORUM_CATEGORIES = [
  'All',
  'General',
  'Questions & Help',
  'Tech & Dev',
  'Business & Monetization',
  'Creators',
  'Feedback',
];

export default function ForumsDirectoryPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'latest' | 'popular' | 'mine'>('latest');
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [threadCat, setThreadCat] = useState('General');
  const [content, setContent] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadThreads = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ tab });
      if (category !== 'All') qs.set('category', category);
      if (query.trim()) qs.set('q', query.trim());
      const res = await apiFetch<ThreadSummary[]>(`/forums?${qs.toString()}`);
      setThreads(Array.isArray(res) ? res : []);
    } catch {
      setThreads([]);
    } finally {
      setLoading(false);
    }
  }, [tab, category, query]);

  useEffect(() => {
    const timer = setTimeout(() => void loadThreads(), 150);
    return () => clearTimeout(timer);
  }, [loadThreads]);

  async function handleCreate(e: React.FormEvent) {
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
      const created = await apiFetch<{ id: string; slug: string }>('/forums', {
        method: 'POST',
        json: {
          title: title.trim(),
          category: threadCat,
          content: content.trim(),
          tags,
        },
      });
      success('Topic created');
      setCreateOpen(false);
      setTitle('');
      setContent('');
      setTagsRaw('');
      router.push(`/forums/${created.slug}`);
    } catch (err) {
      error('Could not start topic', err instanceof Error ? err.message : undefined);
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
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Forums</h1>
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
              <span>New Topic</span>
            </Button>
          </div>

          <div className="px-4 pb-3">
            <div className="relative rounded-full border border-bord-card/80 bg-bg-pr focus-within:border-brand-900/60 transition-colors">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-lab-sc" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search forum discussions & Q&A..."
                className="w-full h-10 rounded-full bg-transparent pl-10 pr-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
              />
            </div>
          </div>

          <Tabs
            value={tab}
            onChange={(k) => setTab(k as 'latest' | 'popular' | 'mine')}
            tabs={[
              { key: 'latest', label: 'Latest' },
              { key: 'popular', label: 'Popular' },
              { key: 'mine', label: 'My Topics' },
            ]}
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto hidden-scroll px-4 py-3 border-b border-bord-tr">
          {FORUM_CATEGORIES.map((cat) => (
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

        <div className="divide-y divide-bord-tr">
          {loading ? (
            <div className="p-4 space-y-3 animate-pulse">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-20 rounded-xl bg-fill-qt" />
              ))}
            </div>
          ) : threads.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={MessageSquare}
                title="No forum topics yet"
                description="Ask a question, share advice, or start a community discussion."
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
                    Start Topic
                  </Button>
                }
              />
            </div>
          ) : (
            threads.map((t) => (
              <Link
                key={t.id}
                href={`/forums/${t.slug}`}
                className="block px-4 py-4 hover:bg-fill-qt/35 transition-colors space-y-2"
              >
                <div className="flex items-center gap-1.5 flex-wrap">
                  {t.isPinned && (
                    <Badge variant="brand">
                      <Pin className="h-3 w-3" /> Pinned
                    </Badge>
                  )}
                  {t.isLocked && (
                    <Badge variant="default">
                      <Lock className="h-3 w-3" /> Locked
                    </Badge>
                  )}
                  <Badge variant="outline">{t.category}</Badge>
                </div>
                <h2 className="text-par-l font-bold text-lab-pr">{t.title}</h2>
                <p className="text-par-s text-lab-sc line-clamp-2">{t.excerpt}</p>
                <div className="flex items-center justify-between gap-2 pt-1 text-cap-s text-lab-sc">
                  {t.author ? (
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar src={t.author.avatar} alt={t.author.username} size="xs" />
                      <span className="truncate font-medium text-lab-pr2">
                        {t.author.firstName} {t.author.lastName}
                      </span>
                    </div>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="h-3.5 w-3.5" /> {t.repliesCount}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3.5 w-3.5" /> {t.viewsCount}
                    </span>
                  </div>
                </div>
              </Link>
            ))
          )}
        </div>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Start a Forum Topic">
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Topic title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What would you like to ask or discuss?"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Category"
              value={threadCat}
              onChange={(e) => setThreadCat(e.target.value)}
            >
              {FORUM_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Input
              label="Tags (optional)"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="help, tips"
            />
          </div>
          <Textarea
            label="Details"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Share context so members can give helpful replies..."
            className="min-h-36"
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Post Topic
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
