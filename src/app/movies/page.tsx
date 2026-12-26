'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Clapperboard, Clock, Eye, Plus, Search } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface MovieSummary {
  id: string;
  title: string;
  genre: string;
  releaseYear: number;
  durationMinutes: number;
  description: string;
  posterUrl: string;
  price: number;
  currency: string;
  viewsCount: number;
  hasAccess: boolean;
}

const GENRES = ['All', 'Drama', 'Action', 'Comedy', 'Documentary', 'Sci-Fi', 'Animation', 'Thriller'];

export default function MoviesDirectoryPage() {
  const { user, bootstrap } = useApp();
  const { success, error } = useToast();
  const isAdmin = user?.role === 'root' || user?.role === 'admin';
  const currency = bootstrap?.config?.defaultCurrency || 'NGN';

  const [genre, setGenre] = useState('All');
  const [query, setQuery] = useState('');
  const [movies, setMovies] = useState<MovieSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [movieGenre, setMovieGenre] = useState('Drama');
  const [releaseYear, setReleaseYear] = useState(String(new Date().getFullYear()));
  const [durationMinutes, setDurationMinutes] = useState('90');
  const [streamUrl, setStreamUrl] = useState('');
  const [price, setPrice] = useState('0');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadMovies = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (genre !== 'All') qs.set('genre', genre);
      if (query.trim()) qs.set('q', query.trim());
      const res = await apiFetch<MovieSummary[]>(`/movies?${qs.toString()}`);
      setMovies(Array.isArray(res) ? res : []);
    } catch {
      setMovies([]);
    } finally {
      setLoading(false);
    }
  }, [genre, query]);

  useEffect(() => {
    const timer = setTimeout(() => void loadMovies(), 150);
    return () => clearTimeout(timer);
  }, [loadMovies]);

  async function handleAddMovie(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch('/movies', {
        method: 'POST',
        json: {
          title: title.trim(),
          genre: movieGenre,
          releaseYear: Number(releaseYear),
          durationMinutes: Number(durationMinutes),
          streamUrl: streamUrl.trim(),
          price: Math.max(0, Number(price || 0)),
          description: description.trim(),
        },
      });
      success('Movie added');
      setAddOpen(false);
      setTitle('');
      setStreamUrl('');
      setDescription('');
      await loadMovies();
    } catch (err) {
      error('Could not add movie', err instanceof Error ? err.message : undefined);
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
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Movies</h1>
            </div>
            {isAdmin && (
              <Button size="sm" variant="primary" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" />
                <span>Add Movie</span>
              </Button>
            )}
          </div>

          <div className="px-4 pb-3">
            <div className="relative rounded-full border border-bord-card/80 bg-bg-pr focus-within:border-brand-900/60 transition-colors">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-lab-sc" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search movies & short films..."
                className="w-full h-10 rounded-full bg-transparent pl-10 pr-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto hidden-scroll px-4 py-3 border-b border-bord-tr">
          {GENRES.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGenre(g)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-cap-l font-semibold transition-colors cursor-pointer ${
                genre === g
                  ? 'bg-lab-pr2 text-bg-pr'
                  : 'bg-fill-qt text-lab-pr2 hover:bg-fill-tr'
              }`}
            >
              {g}
            </button>
          ))}
        </div>

        <div className="p-4">
          {loading ? (
            <div className="grid grid-cols-2 gap-3.5 animate-pulse">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="aspect-[2/3] rounded-2xl bg-fill-qt" />
              ))}
            </div>
          ) : movies.length === 0 ? (
            <EmptyState
              icon={Clapperboard}
              title="No movies in the catalog yet"
              description="Admins can publish free or Wallet-unlockable films and documentaries here."
              action={
                isAdmin ? (
                  <Button size="sm" variant="primary" onClick={() => setAddOpen(true)}>
                    Add First Movie
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-2 gap-3.5">
              {movies.map((m) => (
                <Link
                  key={m.id}
                  href={`/movies/${m.id}`}
                  className="rounded-2xl border border-bord-pr bg-bg-pr overflow-hidden hover:border-bord-card transition-colors group block"
                >
                  <div className="relative aspect-[3/4] bg-fill-qt overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolveMediaUrl(m.posterUrl) || '/assets/covers/default-cover.png'}
                      alt={m.title}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                    />
                    <div className="absolute top-2.5 right-2.5">
                      <Badge variant={m.price > 0 ? 'brand' : 'success'}>
                        {m.price > 0 ? `${m.currency} ${m.price.toLocaleString()}` : 'Free'}
                      </Badge>
                    </div>
                  </div>
                  <div className="p-3 space-y-1">
                    <h2 className="text-par-n font-bold text-lab-pr truncate group-hover:underline">
                      {m.title}
                    </h2>
                    <div className="flex items-center justify-between text-cap-s text-lab-sc">
                      <span>
                        {m.genre} · {m.releaseYear}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {m.durationMinutes}m
                      </span>
                    </div>
                    <p className="text-cap-s text-lab-tr inline-flex items-center gap-1">
                      <Eye className="h-3 w-3" /> {m.viewsCount} views
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Movie to Catalog">
        <form onSubmit={handleAddMovie} className="space-y-4">
          <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <div className="grid grid-cols-3 gap-3">
            <Select label="Genre" value={movieGenre} onChange={(e) => setMovieGenre(e.target.value)}>
              {GENRES.filter((g) => g !== 'All').map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </Select>
            <Input
              label="Year"
              type="number"
              value={releaseYear}
              onChange={(e) => setReleaseYear(e.target.value)}
            />
            <Input
              label="Minutes"
              type="number"
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
            />
          </div>
          <Input
            label="Stream / MP4 Video URL"
            value={streamUrl}
            onChange={(e) => setStreamUrl(e.target.value)}
            placeholder="https://..."
            required
          />
          <Input
            label={`Unlock price (${currency}, 0 for free)`}
            type="number"
            min="0"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
          <Textarea
            label="Synopsis"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Publish Movie
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
