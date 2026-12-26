'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Heart, MapPin, MessageCircle, X } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Tabs } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface DatingCandidate {
  id: string;
  age: number;
  gender: string;
  city: string;
  bio: string;
  interests: string[];
  user: {
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    cover?: string;
    verified?: boolean;
  };
}

interface DatingMatch {
  id: string;
  chatId: string | null;
  matchedAt: string;
  user: {
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified?: boolean;
    city?: string;
  };
}

interface DatingPayload {
  profile: {
    enabled: boolean;
    age: number;
    gender: 'male' | 'female' | 'other';
    interestedIn: 'everyone' | 'male' | 'female';
    city: string;
    bio: string;
    interests: string[];
  } | null;
  candidates: DatingCandidate[];
  matches: DatingMatch[];
}

export default function DatingPage() {
  const { user } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'discover' | 'matches' | 'settings'>('discover');
  const [data, setData] = useState<DatingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [swiping, setSwiping] = useState(false);

  // Opt-in profile form
  const [age, setAge] = useState('24');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('other');
  const [interestedIn, setInterestedIn] = useState<'everyone' | 'male' | 'female'>('everyone');
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [interestsRaw, setInterestsRaw] = useState('');
  const [saving, setSaving] = useState(false);

  const loadDating = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<DatingPayload>('/dating');
      setData(res);
      if (res.profile) {
        setAge(String(res.profile.age));
        setGender(res.profile.gender);
        setInterestedIn(res.profile.interestedIn);
        setCity(res.profile.city || '');
        setBio(res.profile.bio || '');
        setInterestsRaw((res.profile.interests || []).join(', '));
      }
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadDating();
  }, [loadDating]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const interests = interestsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiFetch('/dating', {
        method: 'POST',
        json: {
          action: 'save_profile',
          age: Math.max(18, Math.min(99, Number(age || 21))),
          gender,
          interestedIn,
          city: city.trim(),
          bio: bio.trim(),
          interests,
        },
      });
      success('Dating profile activated');
      setTab('discover');
      await loadDating();
    } catch (err) {
      error('Could not save profile', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function handleSwipe(candidate: DatingCandidate, swipeAction: 'like' | 'pass') {
    setSwiping(true);
    try {
      const res = await apiFetch<{ matched: boolean; chatId: string | null }>('/dating', {
        method: 'POST',
        json: { action: 'swipe', targetUserId: candidate.id, swipeAction },
      });
      if (res.matched) {
        success(`It's a match with ${candidate.user.firstName}! Direct chat opened.`);
        await loadDating();
      } else {
        setData((prev) =>
          prev
            ? { ...prev, candidates: prev.candidates.filter((c) => c.id !== candidate.id) }
            : prev
        );
      }
    } catch (err) {
      error('Action failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSwiping(false);
    }
  }

  const currentCandidate = data?.candidates?.[0] || null;
  const isOptedIn = Boolean(data?.profile?.enabled);

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center gap-2.5">
            <Link
              href="/explore"
              className="p-1.5 -ml-1.5 rounded-full text-lab-pr hover:bg-fill-tr shrink-0"
              aria-label="Back to explore"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <h1 className="text-title-3 font-bold text-lab-pr truncate">Dating</h1>
          </div>

          {isOptedIn && (
            <Tabs
              value={tab}
              onChange={(k) => setTab(k as 'discover' | 'matches' | 'settings')}
              tabs={[
                { key: 'discover', label: 'Discover' },
                { key: 'matches', label: 'Matches', count: data?.matches?.length || 0 },
                { key: 'settings', label: 'Preferences' },
              ]}
            />
          )}
        </div>

        <div className="p-4">
          {!user ? (
            <EmptyState
              icon={Heart}
              title="Sign in for Grovia Dating"
              description="Opt in privately to discover matches and connect directly in Messenger."
              action={
                <Link href="/auth/login">
                  <Button size="sm" variant="primary">
                    Sign in
                  </Button>
                </Link>
              }
            />
          ) : loading ? (
            <div className="h-96 rounded-2xl bg-fill-qt animate-pulse" />
          ) : !isOptedIn || tab === 'settings' ? (
            <form
              onSubmit={handleSaveProfile}
              className="rounded-2xl border border-bord-pr bg-bg-pr p-5 space-y-4"
            >
              <div className="space-y-1">
                <h2 className="text-title-3 font-bold text-lab-pr">
                  {isOptedIn ? 'Dating Preferences' : 'Join Grovia Dating (Opt-In)'}
                </h2>
                <p className="text-par-s text-lab-sc">
                  Only members who opt in appear in Discover. Mutual likes open a direct chat automatically.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <Input
                  label="Age (18+)"
                  type="number"
                  min="18"
                  max="99"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  required
                />
                <Select
                  label="Gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'male' | 'female' | 'other')}
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </Select>
                <Select
                  label="Interested in"
                  value={interestedIn}
                  onChange={(e) =>
                    setInterestedIn(e.target.value as 'everyone' | 'male' | 'female')
                  }
                >
                  <option value="everyone">Everyone</option>
                  <option value="female">Women</option>
                  <option value="male">Men</option>
                </Select>
              </div>
              <Input
                label="City"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Lagos, London, New York"
              />
              <Textarea
                label="Short dating bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="What makes a great conversation with you?"
              />
              <Input
                label="Interests (comma separated)"
                value={interestsRaw}
                onChange={(e) => setInterestsRaw(e.target.value)}
                placeholder="music, travel, fitness, tech"
              />
              <div className="flex items-center justify-between gap-2 pt-2">
                {isOptedIn ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    onClick={async () => {
                      await apiFetch('/dating', { method: 'POST', json: { action: 'disable' } });
                      success('Dating profile paused');
                      await loadDating();
                    }}
                  >
                    Pause Dating Profile
                  </Button>
                ) : (
                  <span />
                )}
                <Button type="submit" size="md" variant="primary" loading={saving}>
                  {isOptedIn ? 'Save Preferences' : 'Activate Dating Profile'}
                </Button>
              </div>
            </form>
          ) : tab === 'matches' ? (
            data?.matches.length === 0 ? (
              <EmptyState
                icon={Heart}
                title="No matches yet"
                description="Keep exploring profiles — mutual likes will appear right here."
              />
            ) : (
              <div className="divide-y divide-bord-tr rounded-2xl border border-bord-pr overflow-hidden">
                {data?.matches.map((m) => (
                  <div
                    key={m.id}
                    className="px-4 py-3.5 flex items-center justify-between gap-3"
                  >
                    <Link
                      href={`/@${m.user.username}`}
                      className="flex items-center gap-3 min-w-0"
                    >
                      <Avatar
                        src={m.user.avatar}
                        alt={m.user.username}
                        verified={m.user.verified}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="text-par-n font-bold text-lab-pr truncate">
                          {m.user.firstName} {m.user.lastName}
                        </p>
                        <p className="text-cap-l text-lab-sc truncate">@{m.user.username}</p>
                      </div>
                    </Link>
                    <Link href={m.chatId ? `/messenger/c/${m.chatId}` : '/messenger'}>
                      <Button size="sm" variant="primary">
                        <MessageCircle className="h-4 w-4" />
                        <span>Message</span>
                      </Button>
                    </Link>
                  </div>
                ))}
              </div>
            )
          ) : !currentCandidate ? (
            <EmptyState
              icon={Heart}
              title="You've seen everyone for now"
              description="Check back soon as more members opt in to Grovia Dating."
            />
          ) : (
            <div className="max-w-md mx-auto rounded-3xl border border-bord-pr bg-bg-pr overflow-hidden shadow-sm">
              <div className="relative h-80 bg-fill-qt overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={
                    resolveMediaUrl(currentCandidate.user.avatar || currentCandidate.user.cover) ||
                    '/assets/avatars/default-avatar.png'
                  }
                  alt={currentCandidate.user.username}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-5 text-white">
                  <h2 className="text-title-2 font-bold">
                    {currentCandidate.user.firstName}, {currentCandidate.age}
                  </h2>
                  {currentCandidate.city && (
                    <p className="text-par-s text-white/90 inline-flex items-center gap-1 mt-0.5">
                      <MapPin className="h-3.5 w-3.5" /> {currentCandidate.city}
                    </p>
                  )}
                </div>
              </div>
              <div className="p-5 space-y-4">
                {currentCandidate.bio && (
                  <p className="text-par-n text-lab-pr2">{currentCandidate.bio}</p>
                )}
                {currentCandidate.interests.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {currentCandidate.interests.map((item) => (
                      <Badge key={item} variant="outline">
                        {item}
                      </Badge>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <Button
                    size="lg"
                    variant="secondary"
                    disabled={swiping}
                    onClick={() => void handleSwipe(currentCandidate, 'pass')}
                  >
                    <X className="h-5 w-5" />
                    <span>Pass</span>
                  </Button>
                  <Button
                    size="lg"
                    variant="primary"
                    disabled={swiping}
                    onClick={() => void handleSwipe(currentCandidate, 'like')}
                  >
                    <Heart className="h-5 w-5 fill-current" />
                    <span>Like</span>
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
