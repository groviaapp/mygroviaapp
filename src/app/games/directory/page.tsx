'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Gamepad2, Play, Plus, Search, Trash2 } from 'lucide-react';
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

interface GameItem {
  id: string;
  title: string;
  slug: string;
  category: string;
  description: string;
  thumbnailUrl: string;
  embedUrl: string;
  isInternalRoute: boolean;
  playsCount: number;
  isFeatured: boolean;
}

export default function GamesDirectoryPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();
  const isAdmin = user?.role === 'root' || user?.role === 'admin';

  const [query, setQuery] = useState('');
  const [games, setGames] = useState<GameItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [playingGame, setPlayingGame] = useState<GameItem | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Arcade');
  const [embedUrl, setEmbedUrl] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadGames = useCallback(async () => {
    setLoading(true);
    try {
      const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
      const res = await apiFetch<GameItem[]>(`/games/directory${qs}`);
      setGames(Array.isArray(res) ? res : []);
    } catch {
      setGames([]);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const timer = setTimeout(() => void loadGames(), 150);
    return () => clearTimeout(timer);
  }, [loadGames]);

  async function handleLaunchGame(game: GameItem) {
    apiFetch('/games/directory', {
      method: 'POST',
      json: { action: 'play', gameId: game.id },
    }).catch(() => undefined);

    if (game.isInternalRoute || game.embedUrl.startsWith('/')) {
      router.push(game.embedUrl);
      return;
    }
    setPlayingGame(game);
  }

  async function handleAddGame(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch('/games/directory', {
        method: 'POST',
        json: {
          action: 'create',
          title: title.trim(),
          category,
          embedUrl: embedUrl.trim(),
          description: description.trim(),
        },
      });
      success('Game added to directory');
      setAddOpen(false);
      setTitle('');
      setEmbedUrl('');
      setDescription('');
      await loadGames();
    } catch (err) {
      error('Could not add game', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm('Remove this game?')) return;
    try {
      await apiFetch('/games/directory', {
        method: 'POST',
        json: { action: 'delete', gameId: id },
      });
      success('Game removed');
      await loadGames();
    } catch (err) {
      error('Could not remove game', err instanceof Error ? err.message : undefined);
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
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Games Arcade</h1>
            </div>
            {isAdmin && (
              <Button size="sm" variant="primary" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" />
                <span>Add Game</span>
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
                placeholder="Search games..."
                className="w-full h-10 rounded-full bg-transparent pl-10 pr-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
              />
            </div>
          </div>
        </div>

        <div className="p-4 space-y-4">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-pulse">
              {[1, 2].map((n) => (
                <div key={n} className="h-52 rounded-2xl bg-fill-qt" />
              ))}
            </div>
          ) : games.length === 0 ? (
            <EmptyState icon={Gamepad2} title="No games found" description="Try another search." />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {games.map((g) => (
                <div
                  key={g.id}
                  className="rounded-2xl border border-bord-pr bg-bg-pr overflow-hidden flex flex-col"
                >
                  <div className="relative h-32 bg-fill-qt overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolveMediaUrl(g.thumbnailUrl) || '/assets/covers/default-cover.png'}
                      alt={g.title}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      {g.isFeatured && <Badge variant="brand">Featured</Badge>}
                      <Badge variant="default">{g.category}</Badge>
                    </div>
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-par-l font-bold text-lab-pr">{g.title}</h2>
                        {isAdmin && g.slug !== 'tic-tac-toe-arena' && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(g.id)}
                            className="text-lab-tr hover:text-red-900 cursor-pointer"
                            aria-label="Remove game"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      <p className="text-par-s text-lab-sc line-clamp-2 mt-1">{g.description}</p>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-cap-s text-lab-sc">{g.playsCount} plays</span>
                      <Button size="sm" variant="primary" onClick={() => void handleLaunchGame(g)}>
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>Play</span>
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Inline HTML5 Game Player Modal */}
      <Modal
        open={Boolean(playingGame)}
        onClose={() => setPlayingGame(null)}
        title={playingGame?.title || 'Game'}
        maxWidthClass="max-w-4xl"
        bodyClassName="p-0"
      >
        {playingGame && (
          <div className="w-full aspect-video bg-black">
            <iframe
              src={playingGame.embedUrl}
              title={playingGame.title}
              className="w-full h-full border-0"
              allowFullScreen
            />
          </div>
        )}
      </Modal>

      {/* Admin Add Game Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add HTML5 / Embed Game">
        <form onSubmit={handleAddGame} className="space-y-4">
          <Input
            label="Game title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
          <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="Arcade">Arcade</option>
            <option value="Puzzle">Puzzle</option>
            <option value="Multiplayer">Multiplayer</option>
            <option value="Strategy">Strategy</option>
            <option value="Sports">Sports</option>
          </Select>
          <Input
            label="Embed URL"
            value={embedUrl}
            onChange={(e) => setEmbedUrl(e.target.value)}
            placeholder="https://..."
            required
          />
          <Textarea
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Add Game
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
