'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  ExternalLink,
  MapPin,
  Star,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface EventUser {
  _id?: string;
  username: string;
  firstName: string;
  lastName: string;
  avatar: string;
  verified?: boolean;
  caption?: string;
}

interface EventDetailResponse {
  event: {
    id: string;
    title: string;
    description: string;
    category: string;
    cover: string;
    eventType: 'in_person' | 'online';
    location: string;
    onlineUrl?: string;
    startsAt: string;
    endsAt?: string | null;
    privacy: 'public' | 'private';
    goingCount: number;
    interestedCount: number;
    host: EventUser;
    myRsvp: 'going' | 'interested' | null;
    isHost: boolean;
  };
  attendees: Array<{ status: 'going' | 'interested'; user: EventUser }>;
}

export default function EventDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [data, setData] = useState<EventDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [rsvpBusy, setRsvpBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadEvent = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await apiFetch<EventDetailResponse>(`/events/${params.id}`);
      setData(res);
    } catch (err) {
      error('Event not found', err instanceof Error ? err.message : undefined);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [params?.id, error]);

  useEffect(() => {
    void loadEvent();
  }, [loadEvent]);

  async function handleRsvp(status: 'going' | 'interested' | 'not_going') {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!data) return;
    setRsvpBusy(true);
    try {
      const target = data.event.myRsvp === status ? 'not_going' : status;
      await apiFetch(`/events/${data.event.id}`, {
        method: 'POST',
        json: { status: target },
      });
      success(
        target === 'going'
          ? 'You are marked as Going'
          : target === 'interested'
            ? 'Marked as Interested'
            : 'RSVP cleared'
      );
      await loadEvent();
    } catch (err) {
      error('Could not update RSVP', err instanceof Error ? err.message : undefined);
    } finally {
      setRsvpBusy(false);
    }
  }

  async function handleDelete() {
    if (!data || !window.confirm('Delete this event permanently?')) return;
    setDeleting(true);
    try {
      await apiFetch(`/events/${data.event.id}`, { method: 'DELETE' });
      success('Event deleted');
      router.push('/events');
    } catch (err) {
      error('Could not delete event', err instanceof Error ? err.message : undefined);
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
                href="/events"
                className="p-1.5 -ml-1.5 rounded-full text-lab-pr hover:bg-fill-tr shrink-0"
                aria-label="Back to events"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-title-3 font-bold text-lab-pr truncate">
                {data?.event.title || 'Event'}
              </h1>
            </div>
            {data?.event.isHost && (
              <Button size="sm" variant="danger" loading={deleting} onClick={handleDelete}>
                <Trash2 className="h-4 w-4" />
                <span>Delete</span>
              </Button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-4 space-y-4 animate-pulse">
            <div className="h-48 rounded-2xl bg-fill-qt" />
            <div className="h-6 w-2/3 rounded bg-fill-qt" />
            <div className="h-4 w-1/2 rounded bg-fill-qt" />
          </div>
        ) : !data ? (
          <div className="p-6">
            <EmptyState
              icon={Calendar}
              title="Event unavailable"
              description="This event may have been removed."
              action={
                <Link href="/events">
                  <Button size="sm" variant="primary">
                    Browse Events
                  </Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div>
            <div className="relative h-52 sm:h-60 bg-fill-qt overflow-hidden border-b border-bord-tr">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolveMediaUrl(data.event.cover) || '/assets/covers/default-cover.png'}
                alt={data.event.title}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="p-4 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant={data.event.eventType === 'online' ? 'brand' : 'default'}>
                    {data.event.eventType === 'online' ? (
                      <>
                        <Video className="h-3 w-3" />
                        Online event
                      </>
                    ) : (
                      <>
                        <MapPin className="h-3 w-3" />
                        In person
                      </>
                    )}
                  </Badge>
                  <Badge variant="outline">{data.event.category}</Badge>
                </div>
                <h2 className="text-title-2 font-bold text-lab-pr">{data.event.title}</h2>
              </div>

              {/* RSVP bar */}
              <div className="flex items-center gap-2.5 flex-wrap">
                <Button
                  size="sm"
                  variant={data.event.myRsvp === 'going' ? 'primary' : 'outline'}
                  loading={rsvpBusy}
                  onClick={() => handleRsvp('going')}
                >
                  <Check className="h-4 w-4" />
                  <span>{data.event.myRsvp === 'going' ? 'Going' : 'Going'}</span>
                </Button>
                <Button
                  size="sm"
                  variant={data.event.myRsvp === 'interested' ? 'brand' : 'secondary'}
                  disabled={rsvpBusy}
                  onClick={() => handleRsvp('interested')}
                >
                  <Star className="h-4 w-4" />
                  <span>Interested</span>
                </Button>
                {data.event.onlineUrl && (
                  <a
                    href={data.event.onlineUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-par-s font-semibold bg-fill-qt text-brand-900 hover:bg-fill-tr transition-colors"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>Join link</span>
                  </a>
                )}
              </div>

              {/* Schedule & venue card */}
              <div className="rounded-2xl border border-bord-pr bg-bg-pr p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <Clock className="h-4 w-4 text-brand-900 mt-0.5 shrink-0" />
                  <div className="text-par-n text-lab-pr">
                    <p className="font-semibold">
                      {new Date(data.event.startsAt).toLocaleString(undefined, {
                        weekday: 'long',
                        month: 'long',
                        day: 'numeric',
                        year: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </p>
                    {data.event.endsAt && (
                      <p className="text-cap-l text-lab-sc mt-0.5">
                        Ends{' '}
                        {new Date(data.event.endsAt).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </p>
                    )}
                  </div>
                </div>

                {data.event.location && (
                  <div className="flex items-start gap-3">
                    <MapPin className="h-4 w-4 text-lab-sc mt-0.5 shrink-0" />
                    <p className="text-par-n text-lab-pr">{data.event.location}</p>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <Users className="h-4 w-4 text-lab-sc shrink-0" />
                  <p className="text-par-s text-lab-sc">
                    <strong className="text-lab-pr">{data.event.goingCount}</strong> going &middot;{' '}
                    <strong className="text-lab-pr">{data.event.interestedCount}</strong> interested
                  </p>
                </div>
              </div>

              {/* Description */}
              {data.event.description && (
                <div className="space-y-1.5">
                  <h3 className="text-par-l font-bold text-lab-pr">About this event</h3>
                  <p className="text-par-n text-lab-pr2 whitespace-pre-line leading-relaxed">
                    {data.event.description}
                  </p>
                </div>
              )}

              {/* Host */}
              {data.event.host && (
                <div className="space-y-2">
                  <h3 className="text-par-l font-bold text-lab-pr">Hosted by</h3>
                  <Link
                    href={`/@${data.event.host.username}`}
                    className="flex items-center gap-3 p-3 rounded-2xl border border-bord-pr hover:bg-fill-qt/40 transition-colors"
                  >
                    <Avatar
                      src={data.event.host.avatar}
                      alt={data.event.host.username}
                      verified={data.event.host.verified}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="text-par-n font-bold text-lab-pr truncate">
                        {data.event.host.firstName} {data.event.host.lastName}
                      </p>
                      <p className="text-cap-l text-lab-sc truncate">@{data.event.host.username}</p>
                    </div>
                  </Link>
                </div>
              )}

              {/* Attendees */}
              {data.attendees.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-par-l font-bold text-lab-pr">Attendees</h3>
                  <div className="divide-y divide-bord-tr rounded-2xl border border-bord-pr overflow-hidden">
                    {data.attendees.map((row, idx) => (
                      <Link
                        key={`${row.user?.username || idx}-${row.status}`}
                        href={row.user?.username ? `/@${row.user.username}` : '#'}
                        className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-fill-qt/40 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar
                            src={row.user?.avatar}
                            alt={row.user?.username || 'member'}
                            verified={row.user?.verified}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-par-n font-semibold text-lab-pr truncate">
                              {row.user?.firstName} {row.user?.lastName}
                            </p>
                            <p className="text-cap-l text-lab-sc truncate">@{row.user?.username}</p>
                          </div>
                        </div>
                        <Badge variant={row.status === 'going' ? 'success' : 'brand'}>
                          {row.status === 'going' ? 'Going' : 'Interested'}
                        </Badge>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
