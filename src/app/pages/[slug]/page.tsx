'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BadgeCheck,
  Edit3,
  ExternalLink,
  Flag,
  ImagePlus,
  MapPin,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { PostCard, SerializedPost } from '@/components/feed/PostCard';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Textarea } from '@/components/ui/textarea';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch, uploadFileToR2 } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface PageDetail {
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
  isAdmin: boolean;
  owner?: {
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified?: boolean;
  };
}

interface PageDetailResponse {
  page: PageDetail;
  posts: SerializedPost[];
}

export default function PageDetailView() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [page, setPage] = useState<PageDetail | null>(null);
  const [posts, setPosts] = useState<SerializedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [followBusy, setFollowBusy] = useState(false);

  // Composer for admins
  const [postText, setPostText] = useState('');
  const [attachedMedia, setAttachedMedia] = useState<Array<{ mediaId: string; publicUrl: string }>>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const postFileInputRef = useRef<HTMLInputElement>(null);

  // Edit modal
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editWebsite, setEditWebsite] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadPage = useCallback(async () => {
    if (!params?.slug) return;
    setLoading(true);
    try {
      const res = await apiFetch<PageDetailResponse>(
        `/pages/${encodeURIComponent(params.slug)}`
      );
      setPage(res.page);
      setPosts(Array.isArray(res.posts) ? res.posts : []);
    } catch (err) {
      error('Page not found', err instanceof Error ? err.message : undefined);
      setPage(null);
    } finally {
      setLoading(false);
    }
  }, [params?.slug, error]);

  useEffect(() => {
    void loadPage();
  }, [loadPage]);

  function openEditModal() {
    if (!page) return;
    setEditName(page.name);
    setEditCategory(page.category);
    setEditDescription(page.description || '');
    setEditLocation(page.location || '');
    setEditWebsite(page.website || '');
    setEditOpen(true);
  }

  async function handleToggleFollow() {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!page) return;
    setFollowBusy(true);
    try {
      const res = await apiFetch<{ following: boolean; followersCount: number }>(
        `/pages/${encodeURIComponent(page.slug)}`,
        {
          method: 'POST',
          json: { action: 'toggle_follow' },
        }
      );
      setPage((prev) =>
        prev ? { ...prev, isFollowing: res.following, followersCount: res.followersCount } : prev
      );
      success(res.following ? `Following ${page.name}` : `Unfollowed ${page.name}`);
    } catch (err) {
      error('Action failed', err instanceof Error ? err.message : undefined);
    } finally {
      setFollowBusy(false);
    }
  }

  async function handleAttachImage(file: File) {
    setUploadingMedia(true);
    try {
      const uploaded = await uploadFileToR2(file, 'posts', 'post');
      setAttachedMedia((prev) => [
        ...prev,
        { mediaId: uploaded.mediaId, publicUrl: uploaded.publicUrl },
      ]);
    } catch (err) {
      error('Image upload failed', err instanceof Error ? err.message : undefined);
    } finally {
      setUploadingMedia(false);
    }
  }

  async function handlePublishPost(e: React.FormEvent) {
    e.preventDefault();
    if (!page) return;
    if (!postText.trim() && attachedMedia.length === 0) return;
    setPublishing(true);
    try {
      await apiFetch(`/pages/${encodeURIComponent(page.slug)}`, {
        method: 'POST',
        json: {
          action: 'publish_post',
          content: postText.trim(),
          mediaIds: attachedMedia.map((m) => m.mediaId),
        },
      });
      setPostText('');
      setAttachedMedia([]);
      success('Post published to page');
      await loadPage();
    } catch (err) {
      error('Could not publish post', err instanceof Error ? err.message : undefined);
    } finally {
      setPublishing(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!page) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/pages/${encodeURIComponent(page.slug)}`, {
        method: 'PATCH',
        json: {
          name: editName.trim(),
          category: editCategory.trim() || 'General',
          description: editDescription.trim(),
          location: editLocation.trim(),
          website: editWebsite.trim(),
        },
      });
      success('Page updated');
      setEditOpen(false);
      await loadPage();
    } catch (err) {
      error('Could not save changes', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeletePage() {
    if (!page || !window.confirm(`Delete "${page.name}" permanently?`)) return;
    setDeleting(true);
    try {
      await apiFetch(`/pages/${encodeURIComponent(page.slug)}`, { method: 'DELETE' });
      success('Page deleted');
      router.push('/pages');
    } catch (err) {
      error('Could not delete page', err instanceof Error ? err.message : undefined);
      setDeleting(false);
    }
  }

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/pages"
                className="p-1.5 -ml-1.5 rounded-full text-lab-pr hover:bg-fill-tr shrink-0"
                aria-label="Back to pages"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <div className="min-w-0">
                <h1 className="text-title-3 font-bold text-lab-pr truncate">
                  {page?.name || 'Page'}
                </h1>
                {page && (
                  <p className="text-cap-s text-lab-sc truncate">
                    {page.followersCount.toLocaleString()} followers &middot; {page.postsCount}{' '}
                    posts
                  </p>
                )}
              </div>
            </div>
            {page?.isAdmin && (
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="secondary" onClick={openEditModal}>
                  <Edit3 className="h-4 w-4" />
                  <span className="hidden sm:inline">Edit</span>
                </Button>
                {page.isOwner && (
                  <Button size="icon" variant="danger" loading={deleting} onClick={handleDeletePage} aria-label="Delete page">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-4 space-y-4 animate-pulse">
            <div className="h-40 rounded-2xl bg-fill-qt" />
            <div className="h-6 w-48 rounded bg-fill-qt" />
            <div className="h-4 w-2/3 rounded bg-fill-qt" />
          </div>
        ) : !page ? (
          <div className="p-6">
            <EmptyState
              icon={Flag}
              title="Page not found"
              description="This page may have been removed or renamed."
              action={
                <Link href="/pages">
                  <Button size="sm" variant="primary">
                    Explore Pages
                  </Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div>
            {/* Cover + overlapping avatar (matching Grovia Profile Header) */}
            <div className="relative h-40 sm:h-52 bg-fill-qt overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolveMediaUrl(page.cover) || '/assets/covers/default-cover.png'}
                alt={page.name}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="px-4 pb-4 border-b border-bord-pr">
              <div className="flex items-end justify-between gap-3 -mt-12 sm:-mt-16 mb-3">
                <div className="relative z-10 rounded-full border-4 border-bg-pr bg-bg-pr shrink-0">
                  <Avatar
                    src={page.avatar}
                    alt={page.name}
                    size="xl"
                    verified={page.verified}
                  />
                </div>
                <div className="pt-14 sm:pt-18 flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={page.isFollowing ? 'secondary' : 'primary'}
                    loading={followBusy}
                    onClick={handleToggleFollow}
                  >
                    {page.isFollowing ? 'Following' : 'Follow'}
                  </Button>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-title-2 font-bold text-lab-pr">{page.name}</h2>
                {page.verified && <BadgeCheck className="h-5 w-5 text-brand-900 shrink-0" />}
                <Badge variant="outline">{page.category}</Badge>
              </div>

              {page.description && (
                <p className="text-par-n text-lab-pr2 mt-2 whitespace-pre-line">
                  {page.description}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 text-cap-l text-lab-sc">
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" />
                  <strong className="text-lab-pr">{page.followersCount.toLocaleString()}</strong>{' '}
                  followers
                </span>
                {page.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {page.location}
                  </span>
                )}
                {page.website && (
                  <a
                    href={page.website.startsWith('http') ? page.website : `https://${page.website}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-brand-900 hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {page.website.replace(/^https?:\/\//, '')}
                  </a>
                )}
              </div>
            </div>

            {/* Admin Composer */}
            {page.isAdmin && (
              <form onSubmit={handlePublishPost} className="p-4 border-b border-bord-pr space-y-3">
                <textarea
                  value={postText}
                  onChange={(e) => setPostText(e.target.value)}
                  placeholder={`Share an update as ${page.name}...`}
                  rows={3}
                  className="w-full rounded-2xl bg-input-pr border border-transparent focus:border-bord-pr px-4 py-3 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden resize-none"
                />
                {attachedMedia.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {attachedMedia.map((m) => (
                      <div key={m.mediaId} className="relative size-20 rounded-xl overflow-hidden border border-bord-pr">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={resolveMediaUrl(m.publicUrl) || m.publicUrl}
                          alt="Attachment"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setAttachedMedia((prev) => prev.filter((item) => item.mediaId !== m.mediaId))
                          }
                          className="absolute top-1 right-1 size-5 rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer"
                          aria-label="Remove image"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <input
                      ref={postFileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleAttachImage(file);
                        e.target.value = '';
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      loading={uploadingMedia}
                      onClick={() => postFileInputRef.current?.click()}
                    >
                      <ImagePlus className="h-4 w-4" />
                      <span>Photo</span>
                    </Button>
                  </div>
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    loading={publishing}
                    disabled={uploadingMedia || (!postText.trim() && attachedMedia.length === 0)}
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Publish</span>
                  </Button>
                </div>
              </form>
            )}

            {/* Page Feed */}
            <div>
              {posts.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={Flag}
                    title="No updates yet"
                    description={
                      page.isAdmin
                        ? 'Publish the first update above for your followers.'
                        : 'Check back soon for new updates from this page.'
                    }
                  />
                </div>
              ) : (
                posts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    onDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
                  />
                ))
              )}
            </div>
          </div>
        )}
      </div>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Page">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <Input
            label="Page name"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            required
          />
          <Input
            label="Category"
            value={editCategory}
            onChange={(e) => setEditCategory(e.target.value)}
          />
          <Textarea
            label="About"
            value={editDescription}
            onChange={(e) => setEditDescription(e.target.value)}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Location"
              value={editLocation}
              onChange={(e) => setEditLocation(e.target.value)}
            />
            <Input
              label="Website"
              value={editWebsite}
              onChange={(e) => setEditWebsite(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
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
