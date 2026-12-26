'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  EyeOff,
  Globe,
  ImagePlus,
  Lock,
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

interface GroupSummary {
  id: string;
  name: string;
  slug: string;
  category: string;
  description: string;
  avatar: string;
  cover: string;
  privacy: 'public' | 'closed' | 'secret';
  location?: string;
  verified: boolean;
  membersCount: number;
  postsCount: number;
  membershipStatus: 'active' | 'pending' | 'banned' | null;
  membershipRole: string | null;
  isOwner: boolean;
}

const GROUP_CATEGORIES = [
  'All',
  'General',
  'Technology',
  'Business',
  'Design & Art',
  'Gaming',
  'Fitness & Health',
  'Travel',
  'Music',
  'Local Community',
];

function PrivacyBadge({ privacy }: { privacy: GroupSummary['privacy'] }) {
  if (privacy === 'secret') {
    return (
      <Badge variant="warning">
        <EyeOff className="h-3 w-3" />
        Secret
      </Badge>
    );
  }
  if (privacy === 'closed') {
    return (
      <Badge variant="default">
        <Lock className="h-3 w-3" />
        Private
      </Badge>
    );
  }
  return (
    <Badge variant="outline">
      <Globe className="h-3 w-3" />
      Public
    </Badge>
  );
}

export default function GroupsDirectoryPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'discover' | 'joined' | 'mine'>('discover');
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busySlug, setBusySlug] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [groupCategory, setGroupCategory] = useState('General');
  const [privacy, setPrivacy] = useState<'public' | 'closed' | 'secret'>('public');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const loadGroups = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('tab', tab);
      if (category !== 'All') qs.set('category', category);
      if (query.trim()) qs.set('q', query.trim());
      const res = await apiFetch<GroupSummary[]>(`/groups?${qs.toString()}`);
      setGroups(Array.isArray(res) ? res : []);
    } catch (err) {
      error('Could not load groups', err instanceof Error ? err.message : undefined);
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, [tab, category, query, error]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadGroups();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadGroups]);

  async function handleJoinOrLeave(group: GroupSummary) {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (group.isOwner) {
      router.push(`/groups/${group.slug}`);
      return;
    }
    const action = group.membershipStatus === 'active' || group.membershipStatus === 'pending' ? 'leave' : 'join';
    setBusySlug(group.slug);
    try {
      const res = await apiFetch<{ status: GroupSummary['membershipStatus']; membersCount: number }>(
        `/groups/${encodeURIComponent(group.slug)}`,
        {
          method: 'POST',
          json: { action },
        }
      );
      setGroups((prev) =>
        prev.map((item) =>
          item.slug === group.slug
            ? { ...item, membershipStatus: res.status, membersCount: res.membersCount }
            : item
        )
      );
      if (res.status === 'active') success(`Joined ${group.name}`);
      else if (res.status === 'pending') success('Join request sent');
      else success(`Left ${group.name}`);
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
      success(kind === 'avatar' ? 'Group avatar uploaded' : 'Group cover uploaded');
    } catch (err) {
      error('Upload failed', err instanceof Error ? err.message : undefined);
    } finally {
      if (kind === 'avatar') setUploadingAvatar(false);
      else setUploadingCover(false);
    }
  }

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (name.trim().length < 3) {
      error('Group name must be at least 3 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await apiFetch<{ id: string; slug: string }>('/groups', {
        method: 'POST',
        json: {
          name: name.trim(),
          category: groupCategory,
          privacy,
          description: description.trim(),
          location: location.trim() || undefined,
          avatar: avatarUrl || undefined,
          cover: coverUrl || undefined,
        },
      });
      success('Group created');
      setCreateOpen(false);
      setName('');
      setDescription('');
      setLocation('');
      setAvatarUrl('');
      setCoverUrl('');
      router.push(`/groups/${created.slug}`);
    } catch (err) {
      error('Could not create group', err instanceof Error ? err.message : undefined);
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
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Groups</h1>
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
                placeholder="Search community groups..."
                className="w-full h-10 rounded-full bg-transparent pl-10 pr-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
              />
            </div>
          </div>

          <Tabs
            value={tab}
            onChange={(k) => setTab(k as 'discover' | 'joined' | 'mine')}
            tabs={[
              { key: 'discover', label: 'Discover' },
              { key: 'joined', label: 'Joined' },
              { key: 'mine', label: 'My Groups' },
            ]}
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto hidden-scroll px-4 py-3 border-b border-bord-tr">
          {GROUP_CATEGORIES.map((cat) => {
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
                    <div className="h-4 w-44 rounded bg-fill-qt" />
                    <div className="h-3 w-2/3 rounded bg-fill-qt" />
                  </div>
                </div>
              ))}
            </div>
          ) : groups.length === 0 ? (
            <EmptyState
              icon={Users}
              title={
                tab === 'mine'
                  ? 'You have not created a group yet'
                  : tab === 'joined'
                    ? 'You have not joined any groups yet'
                    : 'No groups found'
              }
              description="Bring people together around shared topics, interests, or local communities."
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
                  Create Group
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {groups.map((group) => {
                const buttonLabel = group.isOwner
                  ? 'Manage'
                  : group.membershipStatus === 'active'
                    ? 'Joined'
                    : group.membershipStatus === 'pending'
                      ? 'Requested'
                      : 'Join';
                return (
                  <div
                    key={group.id}
                    className="rounded-2xl border border-bord-pr bg-bg-pr overflow-hidden hover:border-bord-card transition-colors"
                  >
                    <Link
                      href={`/groups/${group.slug}`}
                      className="block relative h-28 bg-fill-qt overflow-hidden"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={resolveMediaUrl(group.cover) || '/assets/covers/default-cover.png'}
                        alt={group.name}
                        className="w-full h-full object-cover"
                      />
                    </Link>
                    <div className="px-4 pb-4">
                      <div className="flex items-end justify-between gap-3 -mt-8 mb-2.5">
                        <Link
                          href={`/groups/${group.slug}`}
                          className="relative z-10 rounded-full border-4 border-bg-pr bg-bg-pr shrink-0"
                        >
                          <Avatar
                            src={group.avatar}
                            alt={group.name}
                            size="lg"
                            verified={group.verified}
                          />
                        </Link>
                        <div className="pt-9">
                          <Button
                            size="sm"
                            variant={
                              group.isOwner || group.membershipStatus
                                ? 'secondary'
                                : 'primary'
                            }
                            loading={busySlug === group.slug}
                            onClick={() => handleJoinOrLeave(group)}
                          >
                            {buttonLabel}
                          </Button>
                        </div>
                      </div>

                      <Link href={`/groups/${group.slug}`} className="block group">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h2 className="text-par-l font-bold text-lab-pr group-hover:underline truncate">
                            {group.name}
                          </h2>
                          <PrivacyBadge privacy={group.privacy} />
                          <Badge variant="outline">{group.category}</Badge>
                        </div>
                        {group.description && (
                          <p className="text-par-s text-lab-sc line-clamp-2 mt-1">
                            {group.description}
                          </p>
                        )}
                      </Link>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 text-cap-l text-lab-sc">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          {group.membersCount.toLocaleString()} members
                        </span>
                        <span>{group.postsCount.toLocaleString()} posts</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a Group"
        description="Start a community space with discussions and member controls."
      >
        <form onSubmit={handleCreateGroup} className="space-y-4">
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
                    <span>{uploadingAvatar ? 'Uploading...' : 'Group avatar'}</span>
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
            label="Group name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Lagos Founders & Builders"
            required
            maxLength={140}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Category"
              value={groupCategory}
              onChange={(e) => setGroupCategory(e.target.value)}
            >
              {GROUP_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Select
              label="Privacy"
              value={privacy}
              onChange={(e) => setPrivacy(e.target.value as 'public' | 'closed' | 'secret')}
            >
              <option value="public">Public (anyone can see & join)</option>
              <option value="closed">Private (approval required)</option>
              <option value="secret">Secret (hidden from directory)</option>
            </Select>
          </div>
          <Textarea
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is this group about?"
            maxLength={2000}
          />
          <Input
            label="Location (optional)"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="City, Country or Global"
          />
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
              Create Group
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
