'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, MapPin, Search, UserPlus, Users } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Tabs } from '@/components/ui/tabs';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';

interface PersonCard {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  avatar: string;
  caption?: string;
  bio?: string;
  location?: string;
  verified: boolean;
  followersCount: number;
  publicationsCount: number;
  mutualCount: number;
  isFollowing: boolean;
}

export default function PeopleDiscoveryPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [filter, setFilter] = useState<'suggested' | 'verified' | 'all'>('suggested');
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<PersonCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadPeople = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('filter', filter);
      if (query.trim()) qs.set('q', query.trim());
      const res = await apiFetch<PersonCard[]>(`/people?${qs.toString()}`);
      setPeople(Array.isArray(res) ? res : []);
    } catch (err) {
      error('Could not load people', err instanceof Error ? err.message : undefined);
      setPeople([]);
    } finally {
      setLoading(false);
    }
  }, [filter, query, error]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPeople();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadPeople]);

  async function handleToggleFollow(person: PersonCard) {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    setBusyId(person.id);
    try {
      const res = await apiFetch<{ following: boolean }>('/relations', {
        method: 'POST',
        json: { action: 'follow', targetUserId: person.id },
      });
      setPeople((prev) =>
        prev.map((item) =>
          item.id === person.id
            ? {
                ...item,
                isFollowing: res.following,
                followersCount: Math.max(0, item.followersCount + (res.following ? 1 : -1)),
              }
            : item
        )
      );
      success(res.following ? `Following @${person.username}` : `Unfollowed @${person.username}`);
    } catch (err) {
      error('Action failed', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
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
              <h1 className="text-title-3 font-bold text-lab-pr truncate">People</h1>
            </div>
          </div>

          <div className="px-4 pb-3">
            <div className="relative rounded-full border border-bord-card/80 bg-bg-pr focus-within:border-brand-900/60 transition-colors">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-lab-sc" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find people by name, @username, or city..."
                className="w-full h-10 rounded-full bg-transparent pl-10 pr-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
              />
            </div>
          </div>

          <Tabs
            value={filter}
            onChange={(k) => setFilter(k as 'suggested' | 'verified' | 'all')}
            tabs={[
              { key: 'suggested', label: 'Suggested' },
              { key: 'verified', label: 'Verified' },
              { key: 'all', label: 'Everyone' },
            ]}
          />
        </div>

        <div className="divide-y divide-bord-tr">
          {loading ? (
            <div className="p-4 space-y-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="flex items-center justify-between gap-3 animate-pulse">
                  <div className="flex items-center gap-3">
                    <div className="size-12 rounded-full bg-fill-qt" />
                    <div className="space-y-2">
                      <div className="h-3.5 w-32 rounded bg-fill-qt" />
                      <div className="h-3 w-24 rounded bg-fill-qt" />
                    </div>
                  </div>
                  <div className="h-8 w-20 rounded-full bg-fill-qt" />
                </div>
              ))}
            </div>
          ) : people.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Users}
                title="No people found"
                description="Try another search term or switch tabs to discover more Grovia members."
              />
            </div>
          ) : (
            people.map((person) => (
              <div
                key={person.id}
                className="flex items-start justify-between gap-3 px-4 py-4 hover:bg-fill-qt/35 transition-colors"
              >
                <Link href={`/@${person.username}`} className="flex items-start gap-3 min-w-0 flex-1">
                  <Avatar
                    src={person.avatar}
                    alt={person.username}
                    verified={person.verified}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-par-n font-bold text-lab-pr truncate">
                        {person.firstName} {person.lastName}
                      </p>
                      {person.mutualCount > 0 && (
                        <Badge variant="brand">
                          {person.mutualCount} mutual
                        </Badge>
                      )}
                    </div>
                    <p className="text-cap-l text-lab-sc truncate">@{person.username}</p>
                    {(person.bio || person.caption) && (
                      <p className="text-par-s text-lab-pr2 line-clamp-2 mt-1">
                        {person.bio || person.caption}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-cap-s text-lab-sc">
                      <span>{person.followersCount.toLocaleString()} followers</span>
                      <span>{person.publicationsCount.toLocaleString()} posts</span>
                      {person.location && (
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="h-3 w-3 shrink-0" />
                          {person.location}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>

                <Button
                  size="sm"
                  variant={person.isFollowing ? 'secondary' : 'primary'}
                  loading={busyId === person.id}
                  onClick={() => handleToggleFollow(person)}
                >
                  {!person.isFollowing && <UserPlus className="h-3.5 w-3.5" />}
                  <span>{person.isFollowing ? 'Following' : 'Follow'}</span>
                </Button>
              </div>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
