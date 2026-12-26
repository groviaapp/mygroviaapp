'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Calendar,
  Check,
  ImagePlus,
  MapPin,
  Plus,
  Search,
  Star,
  Video,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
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

interface EventItem {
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
  myRsvp: 'going' | 'interested' | null;
  isHost: boolean;
}

const EVENT_CATEGORIES = [
  'General',
  'Networking',
  'Tech & Startups',
  'Music & Nightlife',
  'Sports & Fitness',
  'Workshop & Learning',
  'Community',
  'Art & Culture',
];

function formatEventDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { month: '', day: '', full: '' };
  return {
    month: d.toLocaleDateString(undefined, { month: 'short' }).toUpperCase(),
    day: String(d.getDate()),
    full: d.toLocaleString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }),
  };
}

export default function EventsDirectoryPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'upcoming' | 'going' | 'interested' | 'mine'>('upcoming');
  const [query, setQuery] = useState('');
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Community');
  const [eventType, setEventType] = useState<'in_person' | 'online'>('in_person');
  const [location, setLocation] = useState('');
  const [onlineUrl, setOnlineUrl] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('tab', tab);
      if (query.trim()) qs.set('q', query.trim());
      const res = await apiFetch<EventItem[]>(`/events?${qs.toString()}`);
      setEvents(Array.isArray(res) ? res : []);
    } catch (err) {
      error('Could not load events', err instanceof Error ? err.message : undefined);
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }, [tab, query, error]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadEvents();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadEvents]);

  async function handleRsvp(ev: EventItem, target: 'going' | 'interested') {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    const nextStatus = ev.myRsvp === target ? 'not_going' : target;
    setBusyId(ev.id);
    try {
      const res = await apiFetch<{
        myRsvp: 'going' | 'interested' | null;
        goingCount: number;
        interestedCount: number;
      }>(`/events/${ev.id}`, {
        method: 'POST',
        json: { status: nextStatus },
      });
      setEvents((prev) =>
        prev.map((item) =>
          item.id === ev.id
            ? {
                ...item,
                myRsvp: res.myRsvp,
                goingCount: res.goingCount,
                interestedCount: res.interestedCount,
              }
            : item
        )
      );
      if (res.myRsvp === 'going') success('RSVP updated: Going');
      else if (res.myRsvp === 'interested') success('RSVP updated: Interested');
      else success('RSVP removed');
    } catch (err) {
      error('Could not update RSVP', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  }

  async function handleUploadCover(file: File) {
    setUploadingCover(true);
    try {
      const uploaded = await uploadFileToR2(file, 'covers', 'user_cover');
      setCoverUrl(uploaded.publicUrl);
      success('Event cover uploaded');
    } catch (err) {
      error('Upload failed', err instanceof Error ? err.message : undefined);
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (title.trim().length < 3 || !startsAt) {
      error('Please provide an event title and start date.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await apiFetch<{ id: string }>('/events', {
        method: 'POST',
        json: {
          title: title.trim(),
          category,
          eventType,
          location: location.trim(),
          onlineUrl: onlineUrl.trim(),
          startsAt: new Date(startsAt).toISOString(),
          endsAt: endsAt ? new Date(endsAt).toISOString() : undefined,
          description: description.trim(),
          cover: coverUrl || undefined,
        },
      });
      success('Event created');
      setCreateOpen(false);
      setTitle('');
      setLocation('');
      setOnlineUrl('');
      setStartsAt('');
      setEndsAt('');
      setDescription('');
      setCoverUrl('');
      router.push(`/events/${created.id}`);
    } catch (err) {
      error('Could not create event', err instanceof Error ? err.message : undefined);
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
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Events</h1>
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
              <span>Host Event</span>
            </Button>
          </div>

          <div className="px-4 pb-3">
            <div className="relative rounded-full border border-bord-card/80 bg-bg-pr focus-within:border-brand-900/60 transition-colors">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-lab-sc" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search upcoming events or locations..."
                className="w-full h-10 rounded-full bg-transparent pl-10 pr-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
              />
            </div>
          </div>

          <Tabs
            value={tab}
            onChange={(k) => setTab(k as 'upcoming' | 'going' | 'interested' | 'mine')}
            tabs={[
              { key: 'upcoming', label: 'Upcoming' },
              { key: 'going', label: 'Going' },
              { key: 'interested', label: 'Interested' },
              { key: 'mine', label: 'Hosting' },
            ]}
          />
        </div>

        <div className="p-4 space-y-4">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="rounded-2xl border border-bord-pr overflow-hidden animate-pulse bg-bg-pr"
                >
                  <div className="h-32 bg-fill-qt" />
                  <div className="p-4 space-y-2">
                    <div className="h-4 w-48 rounded bg-fill-qt" />
                    <div className="h-3 w-2/3 rounded bg-fill-qt" />
                  </div>
                </div>
              ))}
            </div>
          ) : events.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title={
                tab === 'mine'
                  ? 'You are not hosting any events yet'
                  : tab === 'going'
                    ? 'No events in your Going list'
                    : tab === 'interested'
                      ? 'No saved Interested events'
                      : 'No upcoming events yet'
              }
              description="Host an in-person meetup or online session and invite your Grovia community."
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
                  Host Event
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {events.map((ev) => {
                const dt = formatEventDate(ev.startsAt);
                return (
                  <div
                    key={ev.id}
                    className="rounded-2xl border border-bord-pr bg-bg-pr overflow-hidden hover:border-bord-card transition-colors"
                  >
                    <Link
                      href={`/events/${ev.id}`}
                      className="block relative h-36 bg-fill-qt overflow-hidden"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={resolveMediaUrl(ev.cover) || '/assets/covers/default-cover.png'}
                        alt={ev.title}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute top-3 left-3 rounded-xl bg-bg-pr/95 backdrop-blur-xs border border-bord-pr px-2.5 py-1.5 text-center leading-tight shadow-sm">
                        <div className="text-[10px] font-bold text-brand-900 tracking-wider">
                          {dt.month}
                        </div>
                        <div className="text-par-l font-bold text-lab-pr">{dt.day}</div>
                      </div>
                      <div className="absolute top-3 right-3">
                        <Badge variant={ev.eventType === 'online' ? 'brand' : 'default'}>
                          {ev.eventType === 'online' ? (
                            <>
                              <Video className="h-3 w-3" />
                              Online
                            </>
                          ) : (
                            <>
                              <MapPin className="h-3 w-3" />
                              In person
                            </>
                          )}
                        </Badge>
                      </div>
                    </Link>

                    <div className="p-4 space-y-2.5">
                      <Link href={`/events/${ev.id}`} className="block group">
                        <p className="text-cap-l font-semibold text-brand-900">{dt.full}</p>
                        <h2 className="text-par-l font-bold text-lab-pr group-hover:underline mt-0.5">
                          {ev.title}
                        </h2>
                        {ev.location && (
                          <p className="text-cap-l text-lab-sc inline-flex items-center gap-1 mt-1">
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{ev.location}</span>
                          </p>
                        )}
                      </Link>

                      <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                        <p className="text-cap-l text-lab-sc">
                          {ev.goingCount} going &middot; {ev.interestedCount} interested
                        </p>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant={ev.myRsvp === 'interested' ? 'brand' : 'secondary'}
                            disabled={busyId === ev.id}
                            onClick={() => handleRsvp(ev, 'interested')}
                          >
                            <Star className="h-3.5 w-3.5" />
                            <span>Interested</span>
                          </Button>
                          <Button
                            size="sm"
                            variant={ev.myRsvp === 'going' ? 'primary' : 'outline'}
                            disabled={busyId === ev.id}
                            onClick={() => handleRsvp(ev, 'going')}
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>{ev.myRsvp === 'going' ? 'Going' : 'RSVP'}</span>
                          </Button>
                        </div>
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
        title="Host an Event"
        description="Schedule an online or in-person event for your audience."
      >
        <form onSubmit={handleCreateEvent} className="space-y-4">
          <div>
            <input
              ref={coverInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadCover(file);
              }}
            />
            <button
              type="button"
              disabled={uploadingCover}
              onClick={() => coverInputRef.current?.click()}
              className="w-full h-28 rounded-xl border border-dashed border-bord-pr bg-fill-qt/50 hover:bg-fill-qt flex flex-col items-center justify-center gap-1.5 text-cap-l text-lab-sc cursor-pointer overflow-hidden"
            >
              {coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={resolveMediaUrl(coverUrl) || coverUrl}
                  alt="Event cover preview"
                  className="w-full h-full object-cover"
                />
              ) : (
                <>
                  <ImagePlus className="h-5 w-5" />
                  <span>{uploadingCover ? 'Uploading cover...' : 'Upload event cover'}</span>
                </>
              )}
            </button>
          </div>

          <Input
            label="Event title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Grovia Creator Meetup"
            required
            maxLength={160}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Select
              label="Format"
              value={eventType}
              onChange={(e) => setEventType(e.target.value as 'in_person' | 'online')}
            >
              <option value="in_person">In person</option>
              <option value="online">Online</option>
            </Select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Starts at"
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              required
            />
            <Input
              label="Ends at (optional)"
              type="datetime-local"
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
            />
          </div>
          <Input
            label={eventType === 'online' ? 'Platform / Location label' : 'Venue / Address'}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder={eventType === 'online' ? 'e.g. Grovia Live / Zoom' : 'e.g. Victoria Island, Lagos'}
          />
          {eventType === 'online' && (
            <Input
              label="Meeting / Stream link (optional)"
              value={onlineUrl}
              onChange={(e) => setOnlineUrl(e.target.value)}
              placeholder="https://..."
            />
          )}
          <Textarea
            label="Details"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Agenda, speakers, what to bring..."
            maxLength={3000}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting} disabled={uploadingCover}>
              Publish Event
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
