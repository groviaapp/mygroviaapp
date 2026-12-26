'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Images, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { apiFetch } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface UserAlbumItem {
  id: string;
  title: string;
  coverUrl: string;
  photosCount: number;
}

export function ProfileAlbumsTab({
  username,
  isSelf,
}: {
  username: string;
  isSelf: boolean;
}) {
  const [albums, setAlbums] = useState<UserAlbumItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiFetch<UserAlbumItem[]>(`/albums?username=${encodeURIComponent(username)}`)
      .then((res) => {
        if (!cancelled) setAlbums(Array.isArray(res) ? res : []);
      })
      .catch(() => {
        if (!cancelled) setAlbums([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [username]);

  if (loading) {
    return (
      <div className="p-4 grid grid-cols-2 gap-3 animate-pulse">
        {[1, 2].map((n) => (
          <div key={n} className="aspect-square rounded-2xl bg-fill-qt" />
        ))}
      </div>
    );
  }

  if (albums.length === 0) {
    return (
      <div className="p-6">
        <EmptyState
          icon={Images}
          title="No photo albums yet"
          description={
            isSelf
              ? 'Create a photo album to showcase collections on your profile.'
              : `@${username} has not shared any photo albums yet.`
          }
          action={
            isSelf ? (
              <Link href="/albums">
                <Button size="sm" variant="primary">
                  <Plus className="h-4 w-4" />
                  <span>Create Album</span>
                </Button>
              </Link>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="p-4 space-y-3">
      {isSelf && (
        <div className="flex justify-end">
          <Link href="/albums">
            <Button size="sm" variant="secondary">
              <Plus className="h-4 w-4" />
              <span>Manage Albums</span>
            </Button>
          </Link>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        {albums.map((album) => (
          <Link
            key={album.id}
            href={`/albums/${album.id}`}
            className="rounded-2xl border border-bord-pr overflow-hidden bg-bg-pr hover:border-bord-card transition-colors group"
          >
            <div className="relative aspect-square bg-fill-qt flex items-center justify-center overflow-hidden">
              {album.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={resolveMediaUrl(album.coverUrl) || album.coverUrl}
                  alt={album.title}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                />
              ) : (
                <Images className="h-8 w-8 text-lab-tr" />
              )}
              <span className="absolute bottom-2 right-2 rounded-full bg-black/65 text-white px-2 py-0.5 text-cap-s font-semibold">
                {album.photosCount}
              </span>
            </div>
            <div className="p-2.5">
              <p className="text-par-s font-bold text-lab-pr truncate group-hover:underline">
                {album.title}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
