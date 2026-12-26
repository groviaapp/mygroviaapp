'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ImagePlus, Images, Pencil, Trash2, X } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { BackButton } from '@/components/ui/back-button';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch, uploadFileToR2 } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface AlbumPhoto {
  id?: string;
  _id?: string;
  publicUrl?: string;
  url?: string;
  filename?: string;
}

interface AlbumDetailResponse {
  album: {
    id: string;
    title: string;
    description: string;
    privacy: 'public' | 'followers' | 'only_me';
    photosCount: number;
    isOwner: boolean;
    owner?: {
      username: string;
      firstName: string;
      lastName: string;
      avatar: string;
      verified?: boolean;
    };
    createdAt: string;
  };
  photos: AlbumPhoto[];
}

export default function AlbumDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { success, error } = useToast();

  const [data, setData] = useState<AlbumDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadAlbum = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await apiFetch<AlbumDetailResponse>(`/albums/${params.id}`);
      setData(res);
    } catch (err) {
      error('Album unavailable', err instanceof Error ? err.message : undefined);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [params?.id, error]);

  useEffect(() => {
    void loadAlbum();
  }, [loadAlbum]);

  async function handleAddPhotos(files: FileList | null) {
    if (!files || files.length === 0 || !data) return;
    setUploading(true);
    try {
      const mediaIds: string[] = [];
      for (const file of Array.from(files).slice(0, 15)) {
        const up = await uploadFileToR2(file, 'posts', 'post');
        mediaIds.push(up.mediaId);
      }
      await apiFetch(`/albums/${data.album.id}`, {
        method: 'POST',
        json: { addMediaIds: mediaIds },
      });
      success(`Added ${mediaIds.length} ${mediaIds.length === 1 ? 'photo' : 'photos'}`);
      await loadAlbum();
    } catch (err) {
      error('Could not add photos', err instanceof Error ? err.message : undefined);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleRemovePhoto(mediaId: string) {
    if (!data) return;
    try {
      await apiFetch(`/albums/${data.album.id}`, {
        method: 'POST',
        json: { removeMediaId: mediaId },
      });
      success('Photo removed from album');
      await loadAlbum();
    } catch (err) {
      error('Could not remove photo', err instanceof Error ? err.message : undefined);
    }
  }

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPrivacy, setEditPrivacy] = useState<'public' | 'followers' | 'only_me'>('public');
  const [savingEdit, setSavingEdit] = useState(false);

  function openEditAlbum() {
    if (!data) return;
    setEditTitle(data.album.title);
    setEditDescription(data.album.description || '');
    setEditPrivacy(data.album.privacy);
    setEditOpen(true);
  }

  async function handleSaveAlbum(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/albums/${data.album.id}`, {
        method: 'PATCH',
        json: {
          title: editTitle.trim(),
          description: editDescription.trim(),
          privacy: editPrivacy,
        },
      });
      success('Album updated');
      setEditOpen(false);
      await loadAlbum();
    } catch (err) {
      error('Could not update album', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteAlbum() {
    if (!data || !window.confirm(`Delete "${data.album.title}" permanently?`)) return;
    setDeleting(true);
    try {
      await apiFetch(`/albums/${data.album.id}`, { method: 'DELETE' });
      success('Album deleted');
      router.push('/albums');
    } catch (err) {
      error('Could not delete album', err instanceof Error ? err.message : undefined);
      setDeleting(false);
    }
  }

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BackButton fallbackHref="/albums" label="Back to albums" />
              <div className="min-w-0">
                <h1 className="text-title-3 font-bold text-lab-pr truncate">
                  {data?.album.title || 'Album'}
                </h1>
                {data && (
                  <p className="text-cap-s text-lab-sc">
                    {data.album.photosCount} {data.album.photosCount === 1 ? 'photo' : 'photos'}
                  </p>
                )}
              </div>
            </div>
            {data?.album.isOwner && (
              <div className="flex items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleAddPhotos(e.target.files)}
                />
                <Button
                  size="sm"
                  variant="primary"
                  loading={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus className="h-4 w-4" />
                  <span className="hidden sm:inline">Add Photos</span>
                </Button>
                <Button
                  size="icon"
                  variant="secondary"
                  onClick={openEditAlbum}
                  aria-label="Edit album"
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="danger"
                  loading={deleting}
                  onClick={handleDeleteAlbum}
                  aria-label="Delete album"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-4 grid grid-cols-3 gap-2 animate-pulse">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="aspect-square rounded-xl bg-fill-qt" />
            ))}
          </div>
        ) : !data ? (
          <div className="p-6">
            <EmptyState
              icon={Images}
              title="Album not found"
              description="This album may be private or deleted."
              action={
                <Link href="/albums">
                  <Button size="sm" variant="primary">
                    Browse Albums
                  </Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div className="p-4 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              {data.album.owner && (
                <Link
                  href={`/@${data.album.owner.username}`}
                  className="flex items-center gap-2.5 hover:underline"
                >
                  <Avatar
                    src={data.album.owner.avatar}
                    alt={data.album.owner.username}
                    verified={data.album.owner.verified}
                    size="sm"
                  />
                  <div>
                    <p className="text-par-n font-semibold text-lab-pr">
                      {data.album.owner.firstName} {data.album.owner.lastName}
                    </p>
                    <p className="text-cap-s text-lab-sc">@{data.album.owner.username}</p>
                  </div>
                </Link>
              )}
              <Badge variant="outline" className="capitalize">
                {data.album.privacy.replace('_', ' ')}
              </Badge>
            </div>

            {data.album.description && (
              <p className="text-par-n text-lab-pr2 whitespace-pre-line">{data.album.description}</p>
            )}

            {data.photos.length === 0 ? (
              <EmptyState
                icon={Images}
                title="No photos in this album yet"
                description={
                  data.album.isOwner
                    ? 'Tap Add Photos above to upload images into this collection.'
                    : 'This album does not have any photos yet.'
                }
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {data.photos.map((photo, idx) => {
                  const mediaId = String(photo.id || photo._id || idx);
                  const src = resolveMediaUrl(photo.publicUrl || photo.url) || '';
                  return (
                    <div
                      key={mediaId}
                      className="relative aspect-square rounded-xl overflow-hidden border border-bord-tr bg-fill-qt group"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewUrl(src)}
                        className="w-full h-full block cursor-pointer"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={src}
                          alt={photo.filename || 'Album photo'}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                        />
                      </button>
                      {data.album.isOwner && (
                        <button
                          type="button"
                          onClick={() => void handleRemovePhoto(mediaId)}
                          className="absolute top-1.5 right-1.5 size-6 rounded-full bg-black/70 text-white flex items-center justify-center opacity-90 hover:opacity-100 cursor-pointer"
                          aria-label="Remove photo"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {previewUrl && (
        <div
          className="fixed inset-0 z-[120] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setPreviewUrl(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewUrl(null)}
            className="absolute top-4 right-4 size-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
            aria-label="Close preview"
          >
            <X className="h-5 w-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewUrl}
            alt="Full preview"
            className="max-w-full max-h-[90dvh] object-contain rounded-xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Album">
        <form onSubmit={handleSaveAlbum} className="space-y-4">
          <Input
            label="Album title"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            required
            maxLength={140}
          />
          <Select
            label="Privacy"
            value={editPrivacy}
            onChange={(e) => setEditPrivacy(e.target.value as 'public' | 'followers' | 'only_me')}
          >
            <option value="public">Public</option>
            <option value="followers">Followers only</option>
            <option value="only_me">Only me</option>
          </Select>
          <Textarea
            label="Description"
            value={editDescription}
            onChange={(e) => setEditDescription(e.target.value)}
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
