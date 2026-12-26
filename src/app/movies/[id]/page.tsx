'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Clapperboard, Clock, Eye, Lock, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface MovieDetail {
  id: string;
  title: string;
  genre: string;
  releaseYear: number;
  durationMinutes: number;
  description: string;
  posterUrl: string;
  streamUrl: string;
  price: number;
  currency: string;
  viewsCount: number;
  hasAccess: boolean;
  isAdmin: boolean;
}

export default function MovieDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [movie, setMovie] = useState<MovieDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [unlocking, setUnlocking] = useState(false);

  const loadMovie = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await apiFetch<MovieDetail>(`/movies/${params.id}`);
      setMovie(res);
    } catch {
      setMovie(null);
    } finally {
      setLoading(false);
    }
  }, [params?.id]);

  useEffect(() => {
    void loadMovie();
  }, [loadMovie]);

  async function handleUnlock() {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!movie) return;
    setUnlocking(true);
    try {
      await apiFetch(`/movies/${movie.id}`, { method: 'POST' });
      success('Movie unlocked! Enjoy watching.');
      await loadMovie();
    } catch (err) {
      error('Unlock failed', err instanceof Error ? err.message : undefined);
    } finally {
      setUnlocking(false);
    }
  }

  async function handleDelete() {
    if (!movie || !window.confirm('Delete this movie?')) return;
    try {
      await apiFetch(`/movies/${movie.id}`, { method: 'DELETE' });
      success('Movie removed');
      router.push('/movies');
    } catch (err) {
      error('Could not delete movie', err instanceof Error ? err.message : undefined);
    }
  }

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/movies"
                className="p-1.5 -ml-1.5 rounded-full text-lab-pr hover:bg-fill-tr shrink-0"
                aria-label="Back to movies"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-title-3 font-bold text-lab-pr truncate">
                {movie?.title || 'Movie'}
              </h1>
            </div>
            {movie?.isAdmin && (
              <Button size="icon" variant="danger" onClick={handleDelete} aria-label="Delete movie">
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-4 space-y-4 animate-pulse">
            <div className="aspect-video rounded-2xl bg-fill-qt" />
            <div className="h-6 w-2/3 rounded bg-fill-qt" />
          </div>
        ) : !movie ? (
          <div className="p-6">
            <EmptyState
              icon={Clapperboard}
              title="Movie not found"
              description="This title may have been removed."
              action={
                <Link href="/movies">
                  <Button size="sm" variant="primary">
                    Browse Movies
                  </Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div className="p-4 space-y-5">
            {movie.hasAccess && movie.streamUrl ? (
              <div className="rounded-2xl overflow-hidden bg-black border border-bord-pr aspect-video">
                <video
                  src={movie.streamUrl}
                  poster={resolveMediaUrl(movie.posterUrl) || undefined}
                  controls
                  playsInline
                  preload="none"
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div className="rounded-2xl border border-bord-pr bg-fill-qt/60 p-8 text-center space-y-3">
                <div className="size-12 rounded-full bg-brand-900/12 text-brand-900 flex items-center justify-center mx-auto">
                  <Lock className="h-6 w-6" />
                </div>
                <h2 className="text-title-3 font-bold text-lab-pr">Unlock to Watch</h2>
                <p className="text-par-s text-lab-sc">
                  Rent or unlock &ldquo;{movie.title}&rdquo; instantly using your Grovia Wallet.
                </p>
                <Button size="md" variant="primary" loading={unlocking} onClick={handleUnlock}>
                  <Lock className="h-4 w-4" />
                  <span>
                    Unlock for {movie.currency} {movie.price.toLocaleString()}
                  </span>
                </Button>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="brand">{movie.genre}</Badge>
                <Badge variant="outline">{movie.releaseYear}</Badge>
                <span className="inline-flex items-center gap-1 text-cap-l text-lab-sc">
                  <Clock className="h-3.5 w-3.5" /> {movie.durationMinutes} min
                </span>
                <span className="inline-flex items-center gap-1 text-cap-l text-lab-sc">
                  <Eye className="h-3.5 w-3.5" /> {movie.viewsCount} views
                </span>
              </div>
              <h2 className="text-title-2 font-bold text-lab-pr">{movie.title}</h2>
              {movie.description && (
                <p className="text-par-n text-lab-pr2 whitespace-pre-line leading-relaxed pt-1">
                  {movie.description}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
