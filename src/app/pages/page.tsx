'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BadgeCheck,
  Flag,
  ImagePlus,
  MapPin,
  Plus,
  Search,
  Users,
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

interface PageSummary {
  id: string;
  name: string;
  slug: string;
  category: string;
  description: string;
  avatar: string;
  cover: string;
  website?: string;
  location?: string;
  verified: boolean;
  followersCount: number;
  postsCount: number;
  isFollowing: boolean;
  isOwner: boolean;
}

const PAGE_CATEGORIES = [
  'All',
  'General',
  'Brand & Business',
  'Creator',
  'News & Media',
  'Technology',
  'Music & Arts',
  'Sports',
  'Education',
  'Community',
];

export default function PagesDirectoryPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'discover' | 'following' | 'mine'>('discover');
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [pages, setPages] = useState<PageSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busySlug, setBusySlug] = useState<string | null>(null);

  // Create Page modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [pageCategory, setPageCategory] = useState('Brand & Business');
  const [description, setDescription] = useState('');
  const [website, setWebsite] = useState('');
  const [location, setLocation] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const loadPages = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('tab', tab);
      if (category !== 'All') qs.set('category', category);
      if (query.trim()) qs.set('q', query.trim());
      const res = await apiFetch<PageSummary[]>(`/pages?${qs.toString()}`);
      setPages(Array.isArray(res) ? res : []);
    } catch (err) {
      error('Could not load pages', err instanceof Error ? err.message : undefined);
      setPages([]);
    } finally {
      setLoading(false);
    }
  }, [tab, category, query, error]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPages();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadPages]);

  async function handleToggleFollow(page: PageSummary) {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    setBusySlug(page.slug);
    try {
      const res = await apiFetch<{ following: boolean; followersCount: number }>(
        `/pages/${encodeURIComponent(page.slug)}`,
        {
          method: 'POST',
          json: { action: 'toggle_follow' },
        }
      );
      setPages((prev) =>
        prev.map((item) =>
          item.slug === page.slug
            ? { ...item, isFollowing: res.following, followersCount: res.followersCount }
            : item
        )
      );
      success(res.following ? `Following ${page.name}` : `Unfollowed ${page.name}`);
    } catch (err) {
      error('Action failed', err instanceof Error ? err.message : undefined);
    } finally {
      setBusySlug(null);
    }
  }

  async function handleUploadImage(file: File, kind: 'avatar' | 'cover') {
    if (kind === 'avatar') setUploadingAvatar(true);
    else setUploadingCover(true);
    try {
      const uploaded = await uploadFileToR2(
        file,
        kind === 'avatar' ? 'avatars' : 'covers',
        kind === 'avatar' ? 'user_avatar' : 'user_cover'
      );
      if (kind === 'avatar') setAvatarUrl(uploaded.publicUrl);
      else setCoverUrl(uploaded.publicUrl);
      success(kind === 'avatar' ? 'Page avatar uploaded' : 'Page cover uploaded');
    } catch (err) {
      error('Upload failed', err instanceof Error ? err.message : undefined);
    } finally {
      if (kind === 'avatar') setUploadingAvatar(false);
      else setUploadingCover(false);
    }
  }

  async function handleCreatePage(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (name.trim().length < 3) {
      error('Page name must be at least 3 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await apiFetch<{ id: string; slug: string }>('/pages', {
        method: 'POST',
        json: {
          name: name.trim(),
          category: pageCategory,
          description: description.trim(),
          website: website.trim() || undefined,
          location: location.trim() || undefined,
          avatar: avatarUrl || undefined,
          cover: coverUrl || undefined,
        },
      });
      success('Page created');
      setCreateOpen(false);
      setName('');
      setDescription('');
      setWebsite('');
      setLocation('');
      setAvatarUrl('');
      setCoverUrl('');
      router.push(`/pages/${created.slug}`);
    } catch (err) {
      error('Could not create page', err instanceof Error ? err.message : undefined);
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
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Pages</h1>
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
              <span>Create</span>
            </Button>
          </div>

          <div className="px-4 pb-3">
            <div className="relative rounded-full border border-bord-card/80 bg-bg-pr focus-within:border-brand-900/60 transition-colors">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-lab-sc" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search pages, brands, or creators..."
                className="w-full h-10 rounded-full bg-transparent pl-10 pr-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
              />
            </div>
          </div>

          <Tabs
            value={tab}
            onChange={(k) => setTab(k as 'discover' | 'following' | 'mine')}
            tabs={[
              { key: 'discover', label: 'Discover' },
              { key: 'following', label: 'Following' },
              { key: 'mine', label: 'My Pages' },
            ]}
          />
        </div>

        {/* Category filter chips */}
        <div className="flex items-center gap-2 overflow-x-auto hidden-scroll px-4 py-3 border-b border-bord-tr">
          {PAGE_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-cap-l font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-lab-pr2 text-bg-pr'
                    : 'bg-fill-qt text-lab-pr2 hover:bg-fill-tr'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="p-4 space-y-4">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="rounded-2xl border border-bord-pr overflow-hidden animate-pulse bg-bg-pr"
                >
                  <div className="h-24 bg-fill-qt" />
                  <div className="p-4 space-y-2">
                    <div className="h-4 w-40 rounded bg-fill-qt" />
                    <div className="h-3 w-2/3 rounded bg-fill-qt" />
                  </div>
                </div>
              ))}
            </div>
          ) : pages.length === 0 ? (
            <EmptyState
              icon={Flag}
              title={
                tab === 'mine'
                  ? 'You have not created a page yet'
                  : tab === 'following'
                    ? 'Not following any pages yet'
                    : 'No pages found'
              }
              description={
                tab === 'mine'
                  ? 'Launch a dedicated Grovia page for your brand, community, or creator profile.'
                  : 'Try another category or create the first page in this space.'
              }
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
                  Create Page
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {pages.map((page) => (
                <div
                  key={page.id}
                  className="rounded-2xl border border-bord-pr bg-bg-pr overflow-hidden hover:border-bord-card transition-colors"
                >
                  <Link href={`/pages/${page.slug}`} className="block relative h-28 bg-fill-qt overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolveMediaUrl(page.cover) || '/assets/covers/default-cover.png'}
                      alt={page.name}
                      className="w-full h-full object-cover"
                    />
                  </Link>
                  <div className="px-4 pb-4">
                    <div className="flex items-end justify-between gap-3 -mt-8 mb-2.5">
                      <Link
                        href={`/pages/${page.slug}`}
                        className="relative z-10 rounded-full border-4 border-bg-pr bg-bg-pr shrink-0"
                      >
                        <Avatar
                          src={page.avatar}
                          alt={page.name}
                          size="lg"
                          verified={page.verified}
                        />
                      </Link>
                      <div className="pt-9">
                        <Button
                          size="sm"
                          variant={page.isFollowing ? 'secondary' : 'primary'}
                          loading={busySlug === page.slug}
                          onClick={() => handleToggleFollow(page)}
                        >
                          {page.isFollowing ? 'Following' : 'Follow'}
                        </Button>
                      </div>
                    </div>

                    <Link href={`/pages/${page.slug}`} className="block group">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h2 className="text-par-l font-bold text-lab-pr group-hover:underline truncate">
                          {page.name}
                        </h2>
                        {page.verified && (
                          <BadgeCheck className="h-4 w-4 text-brand-900 shrink-0" />
                        )}
                        <Badge variant="outline">{page.category}</Badge>
                      </div>
                      {page.description && (
                        <p className="text-par-s text-lab-sc line-clamp-2 mt-1">
                          {page.description}
                        </p>
                      )}
                    </Link>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 text-cap-l text-lab-sc">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        {page.followersCount.toLocaleString()} followers
                      </span>
                      <span>{page.postsCount.toLocaleString()} posts</span>
                      {page.location && (
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          {page.location}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a Page"
        description="Build a public home for your brand, business, or community."
      >
        <form onSubmit={handleCreatePage} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadImage(file, 'avatar');
                }}
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                className="w-full h-24 rounded-xl border border-dashed border-bord-pr bg-fill-qt/50 hover:bg-fill-qt flex flex-col items-center justify-center gap-1.5 text-cap-l text-lab-sc cursor-pointer overflow-hidden"
              >
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolveMediaUrl(avatarUrl) || avatarUrl}
                    alt="Avatar preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <>
                    <ImagePlus className="h-5 w-5" />
                    <span>{uploadingAvatar ? 'Uploading...' : 'Page avatar'}</span>
                  </>
                )}
              </button>
            </div>
            <div>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadImage(file, 'cover');
                }}
              />
              <button
                type="button"
                disabled={uploadingCover}
                onClick={() => coverInputRef.current?.click()}
                className="w-full h-24 rounded-xl border border-dashed border-bord-pr bg-fill-qt/50 hover:bg-fill-qt flex flex-col items-center justify-center gap-1.5 text-cap-l text-lab-sc cursor-pointer overflow-hidden"
              >
                {coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolveMediaUrl(coverUrl) || coverUrl}
                    alt="Cover preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <>
                    <ImagePlus className="h-5 w-5" />
                    <span>{uploadingCover ? 'Uploading...' : 'Cover banner'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <Input
            label="Page name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Grovia Creators Hub"
            required
            maxLength={120}
          />
          <Select
            label="Category"
            value={pageCategory}
            onChange={(e) => setPageCategory(e.target.value)}
          >
            {PAGE_CATEGORIES.filter((c) => c !== 'All').map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Textarea
            label="About"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Tell people what your page is about..."
            maxLength={2000}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Location (optional)"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="City, Country"
            />
            <Input
              label="Website (optional)"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://example.com"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={uploadingAvatar || uploadingCover}
            >
              Create Page
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
