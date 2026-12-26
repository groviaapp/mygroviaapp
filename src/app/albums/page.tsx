'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Globe, ImagePlus, Images, Lock, Plus, Users, X } from 'lucide-react';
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

export interface AlbumSummary {
  id: string;
  title: string;
  description: string;
  coverUrl: string;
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
}

export default function AlbumsDirectoryPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'all' | 'mine'>('all');
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Create Album modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [privacy, setPrivacy] = useState<'public' | 'followers' | 'only_me'>('public');
  const [uploads, setUploads] = useState<Array<{ mediaId: string; publicUrl: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadAlbums = useCallback(async () => {
    setLoading(true);
    try {
      const qs = tab === 'mine' ? '?mine=1' : '';
      const res = await apiFetch<AlbumSummary[]>(`/albums${qs}`);
      setAlbums(Array.isArray(res) ? res : []);
    } catch {
      setAlbums([]);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void loadAlbums();
  }, [loadAlbums]);

  async function handleSelectPhotos(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const batch = Array.from(files).slice(0, 20 - uploads.length);
      for (const file of batch) {
        const res = await uploadFileToR2(file, 'posts', 'post');
        setUploads((prev) => [...prev, { mediaId: res.mediaId, publicUrl: res.publicUrl }]);
      }
    } catch (err) {
      error('Upload failed', err instanceof Error ? err.message : undefined);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (title.trim().length < 2) {
      error('Album title is required');
      return;
    }
    setSubmitting(true);
    try {
      const created = await apiFetch<{ id: string }>('/albums', {
        method: 'POST',
        json: {
          title: title.trim(),
          description: description.trim(),
          privacy,
          mediaIds: uploads.map((u) => u.mediaId),
        },
      });
      success('Album created');
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setUploads([]);
      router.push(`/albums/${created.id}`);
    } catch (err) {
      error('Could not create album', err instanceof Error ? err.message : undefined);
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
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Photo Albums</h1>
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
              <span>New Album</span>
            </Button>
          </div>

          <Tabs
            value={tab}
            onChange={(k) => setTab(k as 'all' | 'mine')}
            tabs={[
              { key: 'all', label: 'Discover' },
              { key: 'mine', label: 'My Albums' },
            ]}
          />
        </div>

        <div className="p-4">
          {loading ? (
            <div className="grid grid-cols-2 gap-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="rounded-2xl border border-bord-pr overflow-hidden animate-pulse">
                  <div className="aspect-square bg-fill-qt" />
                  <div className="p-3 space-y-1.5">
                    <div className="h-4 w-28 rounded bg-fill-qt" />
                    <div className="h-3 w-16 rounded bg-fill-qt" />
                  </div>
                </div>
              ))}
            </div>
          ) : albums.length === 0 ? (
            <EmptyState
              icon={Images}
              title={tab === 'mine' ? 'No albums yet' : 'No public photo albums yet'}
              description="Organize your favorite moments into shareable photo collections."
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
                  Create Album
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-2 gap-3.5">
              {albums.map((album) => (
                <Link
                  key={album.id}
                  href={`/albums/${album.id}`}
                  className="rounded-2xl border border-bord-pr bg-bg-pr overflow-hidden hover:border-bord-card transition-colors group block"
                >
                  <div className="relative aspect-square bg-fill-qt overflow-hidden flex items-center justify-center">
                    {album.coverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={resolveMediaUrl(album.coverUrl) || album.coverUrl}
                        alt={album.title}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                      />
                    ) : (
                      <Images className="h-10 w-10 text-lab-tr" />
                    )}
                    <span className="absolute bottom-2 right-2 rounded-full bg-black/65 text-white px-2.5 py-0.5 text-cap-s font-semibold backdrop-blur-xs">
                      {album.photosCount} {album.photosCount === 1 ? 'photo' : 'photos'}
                    </span>
                  </div>
                  <div className="p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <h2 className="text-par-n font-bold text-lab-pr truncate group-hover:underline">
                        {album.title}
                      </h2>
                      <Badge variant="outline" className="shrink-0">
                        {album.privacy === 'only_me' ? (
                          <Lock className="h-3 w-3" />
                        ) : album.privacy === 'followers' ? (
                          <Users className="h-3 w-3" />
                        ) : (
                          <Globe className="h-3 w-3" />
                        )}
                      </Badge>
                    </div>
                    {album.owner && (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Avatar src={album.owner.avatar} alt={album.owner.username} size="xs" />
                        <span className="text-cap-s text-lab-sc truncate">
                          @{album.owner.username}
                        </span>
                      </div>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Photo Album"
        description="Upload photos to Cloudflare R2 and group them in one collection."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Album title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Weekend Highlights"
            required
            maxLength={140}
          />
          <Select
            label="Privacy"
            value={privacy}
            onChange={(e) => setPrivacy(e.target.value as 'public' | 'followers' | 'only_me')}
          >
            <option value="public">Public</option>
            <option value="followers">Followers only</option>
            <option value="only_me">Only me</option>
          </Select>
          <Textarea
            label="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Add context about this album..."
            maxLength={1500}
          />

          <div className="space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => void handleSelectPhotos(e.target.files)}
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus className="h-4 w-4" />
              <span>Add photos ({uploads.length})</span>
            </Button>

            {uploads.length > 0 && (
              <div className="grid grid-cols-4 gap-2 pt-1">
                {uploads.map((u) => (
                  <div
                    key={u.mediaId}
                    className="relative aspect-square rounded-xl overflow-hidden border border-bord-pr"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolveMediaUrl(u.publicUrl) || u.publicUrl}
                      alt="Photo"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setUploads((prev) => prev.filter((item) => item.mediaId !== u.mediaId))
                      }
                      className="absolute top-1 right-1 size-5 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting} disabled={uploading}>
              Create Album
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
