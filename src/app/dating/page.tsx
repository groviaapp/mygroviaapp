'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Briefcase,
  Heart,
  ImagePlus,
  MapPin,
  MessageCircle,
  RotateCcw,
  Star,
  UserX,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { BackButton } from '@/components/ui/back-button';
import { Avatar, VerifiedBadge, normalizeAvatarSrc } from '@/components/ui/avatar';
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

const LOOKING_FOR_LABELS: Record<string, string> = {
  relationship: 'Long-term relationship',
  casual: 'Something casual',
  friends: 'New friends',
  networking: 'Social & networking',
  open: 'Open to seeing where it goes',
};

const QUICK_INTERESTS = [
  'Music',
  'Travel',
  'Fitness',
  'Tech',
  'Foodie',
  'Movies',
  'Art',
  'Gaming',
  'Photography',
  'Books',
  'Fashion',
  'Entrepreneurship',
];

interface DatingCandidate {
  id: string;
  age: number;
  gender: string;
  lookingFor: string;
  occupation: string;
  city: string;
  country: string;
  bio: string;
  interests: string[];
  sharedInterests: string[];
  photos: string[];
  superLikedYou: boolean;
  likedYou: boolean;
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
  targetUserId: string;
  chatId: string | null;
  isSuperLike?: boolean;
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
    lookingFor: 'relationship' | 'casual' | 'friends' | 'networking' | 'open';
    occupation: string;
    minAge: number;
    maxAge: number;
    city: string;
    country: string;
    bio: string;
    interests: string[];
    photos: string[];
  } | null;
  candidates: DatingCandidate[];
  likesReceived: DatingCandidate[];
  matches: DatingMatch[];
  canRewind: boolean;
}

export default function DatingPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'discover' | 'likes' | 'matches' | 'settings'>('discover');
  const [data, setData] = useState<DatingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [swiping, setSwiping] = useState(false);
  const [rewinding, setRewinding] = useState(false);

  // Card photo carousel & drag-swipe state
  const [photoIdx, setPhotoIdx] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [draggingCard, setDraggingCard] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  // Celebration modal on mutual match
  const [matchModal, setMatchModal] = useState<{
    candidate: DatingCandidate;
    chatId: string | null;
  } | null>(null);

  // Opt-in profile form
  const [age, setAge] = useState('24');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('other');
  const [interestedIn, setInterestedIn] = useState<'everyone' | 'male' | 'female'>('everyone');
  const [lookingFor, setLookingFor] = useState<
    'relationship' | 'casual' | 'friends' | 'networking' | 'open'
  >('open');
  const [occupation, setOccupation] = useState('');
  const [minAge, setMinAge] = useState('18');
  const [maxAge, setMaxAge] = useState('50');
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [customInterest, setCustomInterest] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const loadDating = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<DatingPayload>('/dating');
      setData(res);
      setPhotoIdx(0);
      if (res.profile) {
        setAge(String(res.profile.age));
        setGender(res.profile.gender);
        setInterestedIn(res.profile.interestedIn);
        setLookingFor(res.profile.lookingFor || 'open');
        setOccupation(res.profile.occupation || '');
        setMinAge(String(res.profile.minAge ?? 18));
        setMaxAge(String(res.profile.maxAge ?? 50));
        setCity(res.profile.city || '');
        setBio(res.profile.bio || '');
        setInterests(res.profile.interests || []);
        setPhotos(res.profile.photos || []);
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

  async function handlePhotoUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    const remaining = Math.max(0, 6 - photos.length);
    const list = Array.from(files).slice(0, remaining);
    if (photoInputRef.current) photoInputRef.current.value = '';
    if (list.length === 0) {
      error('Maximum 6 dating photos allowed');
      return;
    }
    setUploadingPhoto(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of list) {
        const res = await uploadFileToR2(file, 'posts', 'post');
        if (res.publicUrl) uploadedUrls.push(res.publicUrl);
      }
      if (uploadedUrls.length > 0) {
        setPhotos((prev) => [...prev, ...uploadedUrls].slice(0, 6));
        success('Photo added to your dating profile');
      }
    } catch (err) {
      error('Could not upload photo', err instanceof Error ? err.message : undefined);
    } finally {
      setUploadingPhoto(false);
    }
  }

  function toggleInterest(tag: string) {
    setInterests((prev) => {
      if (prev.some((p) => p.toLowerCase() === tag.toLowerCase())) {
        return prev.filter((p) => p.toLowerCase() !== tag.toLowerCase());
      }
      if (prev.length >= 12) return prev;
      return [...prev, tag];
    });
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const parsedMin = Math.max(18, Math.min(99, Number(minAge || 18)));
      const parsedMax = Math.max(parsedMin, Math.min(99, Number(maxAge || 50)));
      await apiFetch('/dating', {
        method: 'POST',
        json: {
          action: 'save_profile',
          age: Math.max(18, Math.min(99, Number(age || 21))),
          gender,
          interestedIn,
          lookingFor,
          occupation: occupation.trim(),
          minAge: parsedMin,
          maxAge: parsedMax,
          city: city.trim(),
          bio: bio.trim(),
          interests,
          photos,
        },
      });
      success(data?.profile?.enabled ? 'Dating profile updated' : 'Dating profile activated');
      setTab('discover');
      await loadDating();
    } catch (err) {
      error('Could not save profile', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function handleSwipe(
    candidate: DatingCandidate,
    swipeAction: 'like' | 'pass' | 'superlike'
  ) {
    if (swiping) return;
    setSwiping(true);
    setDragX(0);
    setDraggingCard(false);
    try {
      const res = await apiFetch<{ matched: boolean; chatId: string | null }>('/dating', {
        method: 'POST',
        json: { action: 'swipe', targetUserId: candidate.id, swipeAction },
      });
      setPhotoIdx(0);
      if (res.matched) {
        setMatchModal({ candidate, chatId: res.chatId });
        await loadDating();
      } else {
        if (swipeAction === 'superlike') {
          success(`Super Like sent to ${candidate.user.firstName}!`);
        }
        setData((prev) =>
          prev
            ? {
                ...prev,
                candidates: prev.candidates.filter((c) => c.id !== candidate.id),
                likesReceived: prev.likesReceived.filter((c) => c.id !== candidate.id),
                canRewind: true,
              }
            : prev
        );
      }
    } catch (err) {
      error('Action failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSwiping(false);
    }
  }

  async function handleRewind() {
    if (rewinding) return;
    setRewinding(true);
    try {
      await apiFetch('/dating', { method: 'POST', json: { action: 'rewind' } });
      success('Previous profile restored');
      await loadDating();
    } catch (err) {
      error('Cannot rewind', err instanceof Error ? err.message : undefined);
    } finally {
      setRewinding(false);
    }
  }

  async function handleUnmatch(match: DatingMatch) {
    if (!window.confirm(`Unmatch with ${match.user.firstName || match.user.username}?`)) return;
    try {
      await apiFetch('/dating', {
        method: 'POST',
        json: { action: 'unmatch', targetUserId: match.targetUserId },
      });
      success('Unmatched');
      setData((prev) =>
        prev ? { ...prev, matches: prev.matches.filter((m) => m.id !== match.id) } : prev
      );
    } catch (err) {
      error('Could not unmatch', err instanceof Error ? err.message : undefined);
    }
  }

  const currentCandidate = data?.candidates?.[0] || null;
  const isOptedIn = Boolean(data?.profile?.enabled);

  const candidatePhotos = currentCandidate
    ? [
        ...(currentCandidate.photos || []).map((p) => resolveMediaUrl(p) || p),
        normalizeAvatarSrc(currentCandidate.user.avatar),
        ...(currentCandidate.user.cover ? [resolveMediaUrl(currentCandidate.user.cover) || ''] : []),
      ].filter((u, i, arr) => Boolean(u) && arr.indexOf(u) === i)
    : [];
  const activePhotoUrl = candidatePhotos[photoIdx] || candidatePhotos[0] || '';

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BackButton fallbackHref="/" label="Back" />
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Dating</h1>
            </div>
            {isOptedIn && (
              <Badge variant="outline" className="shrink-0">
                Active
              </Badge>
            )}
          </div>

          {isOptedIn && (
            <Tabs
              value={tab}
              onChange={(k) => setTab(k as 'discover' | 'likes' | 'matches' | 'settings')}
              tabs={[
                { key: 'discover', label: 'Discover' },
                { key: 'likes', label: 'Likes You', count: data?.likesReceived?.length || 0 },
                { key: 'matches', label: 'Matches', count: data?.matches?.length || 0 },
                { key: 'settings', label: 'Profile' },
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
            <div className="h-[520px] rounded-3xl bg-fill-qt animate-pulse" />
          ) : !isOptedIn || tab === 'settings' ? (
            <form
              onSubmit={handleSaveProfile}
              className="rounded-2xl border border-bord-pr bg-bg-pr p-5 space-y-5"
            >
              <div className="space-y-1">
                <h2 className="text-title-3 font-bold text-lab-pr">
                  {isOptedIn ? 'Dating Profile & Preferences' : 'Join Grovia Dating (Opt-In)'}
                </h2>
                <p className="text-par-s text-lab-sc">
                  Only members who opt in appear in Discover. Mutual likes open a direct chat automatically.
                </p>
              </div>

              {/* Multi-photo uploader (up to 6 photos) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-cap-l font-semibold text-lab-pr">
                    Dating Photos ({photos.length}/6)
                  </label>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => void handlePhotoUpload(e.target.files)}
                  />
                  {photos.length < 6 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      loading={uploadingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                    >
                      <ImagePlus className="h-4 w-4" />
                      <span>Add Photos</span>
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {photos.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className="relative aspect-[3/4] rounded-xl overflow-hidden border border-bord-pr bg-fill-qt"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={resolveMediaUrl(url) || url}
                        alt={`Dating photo ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1.5 right-1.5 size-6 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                        aria-label="Remove photo"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {photos.length === 0 && (
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="col-span-3 py-6 rounded-xl border border-dashed border-bord-pr hover:bg-fill-qt/40 flex flex-col items-center justify-center gap-1.5 text-lab-sc cursor-pointer transition-colors"
                    >
                      <ImagePlus className="h-6 w-6 text-lab-tr" />
                      <span className="text-cap-l font-medium">
                        Upload photos (or we&apos;ll use your profile avatar)
                      </span>
                    </button>
                  )}
                </div>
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

              <div className="grid grid-cols-2 gap-3">
                <Select
                  label="Looking for"
                  value={lookingFor}
                  onChange={(e) =>
                    setLookingFor(
                      e.target.value as
                        | 'relationship'
                        | 'casual'
                        | 'friends'
                        | 'networking'
                        | 'open'
                    )
                  }
                >
                  {Object.entries(LOOKING_FOR_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </Select>
                <Input
                  label="Occupation"
                  value={occupation}
                  onChange={(e) => setOccupation(e.target.value)}
                  placeholder="e.g. Designer, Engineer"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <Input
                  label="Min age"
                  type="number"
                  min="18"
                  max="99"
                  value={minAge}
                  onChange={(e) => setMinAge(e.target.value)}
                />
                <Input
                  label="Max age"
                  type="number"
                  min="18"
                  max="99"
                  value={maxAge}
                  onChange={(e) => setMaxAge(e.target.value)}
                />
                <Input
                  label="City"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Lagos"
                />
              </div>

              <Textarea
                label="Dating bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="What makes a great conversation with you?"
              />

              {/* Clickable Interest Chips + Custom Interest */}
              <div className="space-y-2">
                <label className="text-cap-l font-semibold text-lab-pr block">
                  Interests ({interests.length}/12)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_INTERESTS.map((tag) => {
                    const selected = interests.some((i) => i.toLowerCase() === tag.toLowerCase());
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleInterest(tag)}
                        className={`rounded-full px-3 py-1 text-cap-s font-semibold cursor-pointer transition-colors ${
                          selected
                            ? 'bg-brand-900 text-white'
                            : 'border border-bord-pr bg-fill-qt/40 text-lab-pr2 hover:bg-fill-qt'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <Input
                    value={customInterest}
                    onChange={(e) => setCustomInterest(e.target.value)}
                    placeholder="Add custom interest..."
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && customInterest.trim()) {
                        e.preventDefault();
                        toggleInterest(customInterest.trim());
                        setCustomInterest('');
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      if (!customInterest.trim()) return;
                      toggleInterest(customInterest.trim());
                      setCustomInterest('');
                    }}
                  >
                    Add
                  </Button>
                </div>
              </div>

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
                  {isOptedIn ? 'Save Profile' : 'Activate Dating Profile'}
                </Button>
              </div>
            </form>
          ) : tab === 'likes' ? (
            (data?.likesReceived?.length || 0) === 0 ? (
              <EmptyState
                icon={Star}
                title="No pending likes yet"
                description="When someone likes or Super Likes your dating profile, they'll appear here so you can match instantly."
                action={
                  <Button size="sm" variant="primary" onClick={() => setTab('discover')}>
                    Back to Discover
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data?.likesReceived.map((c) => {
                  const thumb =
                    (c.photos?.[0] && (resolveMediaUrl(c.photos[0]) || c.photos[0])) ||
                    normalizeAvatarSrc(c.user.avatar);
                  return (
                    <div
                      key={c.id}
                      className="rounded-2xl border border-bord-pr bg-bg-pr overflow-hidden flex flex-col"
                    >
                      <div className="relative aspect-[4/5] bg-fill-qt">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={thumb}
                          alt={c.user.username}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/80 to-transparent" />
                        {c.superLikedYou && (
                          <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-sky-500 px-2.5 py-1 text-[11px] font-bold text-white shadow">
                            <Star className="h-3 w-3 fill-white" /> Super Liked You
                          </span>
                        )}
                        <div className="absolute inset-x-3 bottom-3 text-white">
                          <p className="text-par-l font-bold flex items-center gap-1 truncate">
                            <span className="truncate">
                              {c.user.firstName}, {c.age}
                            </span>
                            {c.user.verified && <VerifiedBadge />}
                          </p>
                          {c.city && (
                            <p className="text-cap-s text-white/80 flex items-center gap-1">
                              <MapPin className="h-3 w-3" /> {c.city}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="p-2.5 grid grid-cols-2 gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={swiping}
                          onClick={() => void handleSwipe(c, 'pass')}
                        >
                          <X className="h-4 w-4 text-red-600" /> Pass
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={swiping}
                          onClick={() => void handleSwipe(c, 'like')}
                        >
                          <Heart className="h-4 w-4 fill-current" /> Match
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : tab === 'matches' ? (
            data?.matches.length === 0 ? (
              <EmptyState
                icon={Heart}
                title="No matches yet"
                description="Keep exploring profiles — mutual likes will appear right here with direct Messenger chat."
                action={
                  <Button size="sm" variant="primary" onClick={() => setTab('discover')}>
                    Explore Discover
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-bord-tr rounded-2xl border border-bord-pr overflow-hidden">
                {data?.matches.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-fill-qt/30 transition-colors"
                  >
                    <Link
                      href={`/@${m.user.username}`}
                      className="flex items-center gap-3 min-w-0 flex-1"
                    >
                      <Avatar src={m.user.avatar} alt={m.user.username} size="md" className="!size-12" />
                      <div className="min-w-0">
                        <p className="text-par-n font-bold text-lab-pr truncate flex items-center gap-1">
                          <span className="truncate">
                            {m.user.firstName} {m.user.lastName}
                          </span>
                          {m.user.verified && <VerifiedBadge />}
                          {m.isSuperLike && <Star className="h-3.5 w-3.5 fill-sky-500 text-sky-500 shrink-0" />}
                        </p>
                        <p className="text-cap-s text-lab-sc truncate">
                          @{m.user.username}
                          {m.user.city ? ` · ${m.user.city}` : ''}
                        </p>
                      </div>
                    </Link>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Link href={m.chatId ? `/messenger/c/${m.chatId}` : '/messenger'}>
                        <Button size="sm" variant="primary">
                          <MessageCircle className="h-4 w-4" />
                          <span>Message</span>
                        </Button>
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleUnmatch(m)}
                        title="Unmatch"
                        aria-label="Unmatch"
                        className="size-8 rounded-full text-lab-tr hover:text-red-900 hover:bg-fill-qt flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <UserX className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : !currentCandidate ? (
            <EmptyState
              icon={Heart}
              title="You've seen everyone for now"
              description="Check back later, widen your age or gender preferences, or rewind your last pass."
              action={
                <div className="flex items-center gap-2">
                  {data?.canRewind && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={rewinding}
                      onClick={() => void handleRewind()}
                    >
                      <RotateCcw className="h-4 w-4" /> Rewind Last
                    </Button>
                  )}
                  <Button size="sm" variant="primary" onClick={() => setTab('settings')}>
                    Adjust Preferences
                  </Button>
                </div>
              }
            />
          ) : (
            <div className="max-w-md mx-auto space-y-4">
              {/* Interactive Swipeable Dating Card */}
              <div
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('button, a')) return;
                  dragStartRef.current = { x: e.clientX, y: e.clientY };
                  setDraggingCard(true);
                }}
                onPointerMove={(e) => {
                  if (!dragStartRef.current) return;
                  const dx = e.clientX - dragStartRef.current.x;
                  setDragX(dx);
                }}
                onPointerUp={() => {
                  if (!dragStartRef.current) return;
                  dragStartRef.current = null;
                  if (dragX > 95) {
                    void handleSwipe(currentCandidate, 'like');
                  } else if (dragX < -95) {
                    void handleSwipe(currentCandidate, 'pass');
                  } else {
                    setDragX(0);
                    setDraggingCard(false);
                  }
                }}
                onPointerCancel={() => {
                  dragStartRef.current = null;
                  setDragX(0);
                  setDraggingCard(false);
                }}
                style={{
                  transform: dragX
                    ? `translate3d(${dragX}px, 0, 0) rotate(${dragX * 0.04}deg)`
                    : undefined,
                  transition: draggingCard ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="relative rounded-3xl border border-bord-pr bg-bg-pr overflow-hidden shadow-lg select-none touch-pan-y"
              >
                {/* Photo Stage with Left/Right Tap Carousel */}
                <div className="relative aspect-[3/4] max-h-[520px] w-full bg-black overflow-hidden">
                  {/* Top Photo Progress Bars */}
                  {candidatePhotos.length > 1 && (
                    <div className="absolute inset-x-3 top-3 z-20 flex gap-1">
                      {candidatePhotos.map((_, idx) => (
                        <span
                          key={idx}
                          className={`h-1 flex-1 rounded-full transition-colors ${
                            idx === photoIdx ? 'bg-white' : 'bg-white/35'
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activePhotoUrl}
                    alt={currentCandidate.user.username}
                    className="w-full h-full object-cover pointer-events-none"
                  />

                  {/* Left/Right Tap Zones for cycling photos */}
                  {candidatePhotos.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="Previous photo"
                        onClick={() =>
                          setPhotoIdx((i) => (i > 0 ? i - 1 : candidatePhotos.length - 1))
                        }
                        className="absolute inset-y-0 left-0 w-1/3 z-10 cursor-pointer"
                      />
                      <button
                        type="button"
                        aria-label="Next photo"
                        onClick={() =>
                          setPhotoIdx((i) => (i < candidatePhotos.length - 1 ? i + 1 : 0))
                        }
                        className="absolute inset-y-0 right-0 w-1/3 z-10 cursor-pointer"
                      />
                    </>
                  )}

                  {/* Swipe Direction Stamps */}
                  {dragX > 30 && (
                    <div
                      style={{ opacity: Math.min(1, dragX / 95) }}
                      className="pointer-events-none absolute top-10 left-5 z-20 rounded-xl border-4 border-green-500 px-3 py-1 text-title-3 font-extrabold uppercase tracking-wider text-green-400 -rotate-12 bg-black/30"
                    >
                      LIKE
                    </div>
                  )}
                  {dragX < -30 && (
                    <div
                      style={{ opacity: Math.min(1, Math.abs(dragX) / 95) }}
                      className="pointer-events-none absolute top-10 right-5 z-20 rounded-xl border-4 border-red-500 px-3 py-1 text-title-3 font-extrabold uppercase tracking-wider text-red-400 rotate-12 bg-black/30"
                    >
                      PASS
                    </div>
                  )}

                  {currentCandidate.superLikedYou && (
                    <span className="absolute top-6 left-3 z-20 inline-flex items-center gap-1 rounded-full bg-sky-500 px-3 py-1 text-cap-s font-bold text-white shadow">
                      <Star className="h-3.5 w-3.5 fill-white" /> Super Liked You
                    </span>
                  )}

                  {/* Bottom Gradient Details */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 z-20 p-4 text-white space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/@${currentCandidate.user.username}`}
                        className="text-title-2 font-bold hover:underline flex items-center gap-1.5 min-w-0"
                      >
                        <span className="truncate">
                          {currentCandidate.user.firstName} {currentCandidate.user.lastName},{' '}
                          {currentCandidate.age}
                        </span>
                        {currentCandidate.user.verified && <VerifiedBadge />}
                      </Link>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-cap-l text-white/85">
                      {currentCandidate.occupation && (
                        <span className="inline-flex items-center gap-1">
                          <Briefcase className="h-3.5 w-3.5" /> {currentCandidate.occupation}
                        </span>
                      )}
                      {currentCandidate.city && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" /> {currentCandidate.city}
                        </span>
                      )}
                    </div>
                    {currentCandidate.lookingFor && (
                      <p className="text-cap-s text-white/75">
                        {LOOKING_FOR_LABELS[currentCandidate.lookingFor] ||
                          currentCandidate.lookingFor}
                      </p>
                    )}
                  </div>
                </div>

                {/* Bio & Interests Panel */}
                {(currentCandidate.bio || currentCandidate.interests.length > 0) && (
                  <div className="p-4 space-y-3">
                    {currentCandidate.bio && (
                      <p className="text-par-s text-lab-pr2 leading-relaxed">
                        {currentCandidate.bio}
                      </p>
                    )}
                    {currentCandidate.interests.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {currentCandidate.interests.map((tag) => {
                          const isShared = currentCandidate.sharedInterests?.some(
                            (s) => s.toLowerCase() === tag.toLowerCase()
                          );
                          return (
                            <Badge key={tag} variant={isShared ? 'brand' : 'outline'}>
                              {tag}
                            </Badge>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Action Controls: Rewind / Pass / Super Like / Like */}
              <div className="flex items-center justify-center gap-4 pt-1">
                <button
                  type="button"
                  disabled={!data?.canRewind || rewinding || swiping}
                  onClick={() => void handleRewind()}
                  aria-label="Rewind last swipe"
                  title="Rewind"
                  className="size-11 rounded-full border border-bord-pr bg-bg-pr text-amber-500 hover:bg-fill-qt flex items-center justify-center shadow-xs disabled:opacity-35 cursor-pointer transition-transform active:scale-95"
                >
                  <RotateCcw className="size-5" />
                </button>
                <button
                  type="button"
                  disabled={swiping}
                  onClick={() => void handleSwipe(currentCandidate, 'pass')}
                  aria-label="Pass"
                  title="Pass"
                  className="size-14 rounded-full border border-bord-pr bg-bg-pr text-red-600 hover:bg-red-500/10 flex items-center justify-center shadow-md disabled:opacity-50 cursor-pointer transition-transform active:scale-95"
                >
                  <X className="size-7" />
                </button>
                <button
                  type="button"
                  disabled={swiping}
                  onClick={() => void handleSwipe(currentCandidate, 'superlike')}
                  aria-label="Super Like"
                  title="Super Like"
                  className="size-12 rounded-full border border-sky-500/40 bg-sky-500/10 text-sky-500 hover:bg-sky-500/20 flex items-center justify-center shadow-sm disabled:opacity-50 cursor-pointer transition-transform active:scale-95"
                >
                  <Star className="size-5 fill-current" />
                </button>
                <button
                  type="button"
                  disabled={swiping}
                  onClick={() => void handleSwipe(currentCandidate, 'like')}
                  aria-label="Like"
                  title="Like"
                  className="size-14 rounded-full bg-brand-900 text-white hover:opacity-95 flex items-center justify-center shadow-md disabled:opacity-50 cursor-pointer transition-transform active:scale-95"
                >
                  <Heart className="size-7 fill-current" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Match Celebration Modal */}
      <Modal
        open={Boolean(matchModal)}
        onClose={() => setMatchModal(null)}
        title="It's a Match!"
      >
        {matchModal && (
          <div className="py-3 text-center space-y-5">
            <div className="flex items-center justify-center gap-4">
              <Avatar src={user?.avatar} alt={user?.username || 'You'} size="xl" className="!size-20 ring-2 ring-brand-900" />
              <div className="size-10 rounded-full bg-brand-900 text-white flex items-center justify-center shadow">
                <Heart className="size-5 fill-current" />
              </div>
              <Avatar
                src={matchModal.candidate.user.avatar}
                alt={matchModal.candidate.user.username}
                size="xl"
                className="!size-20 ring-2 ring-brand-900"
              />
            </div>
            <div className="space-y-1">
              <h3 className="text-title-3 font-bold text-lab-pr">
                You and {matchModal.candidate.user.firstName} liked each other!
              </h3>
              <p className="text-par-s text-lab-sc">
                A direct conversation has been opened in Messenger.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 justify-center">
              <Button
                variant="outline"
                size="md"
                onClick={() => setMatchModal(null)}
              >
                Keep Discovering
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={() => {
                  const target = matchModal.chatId
                    ? `/messenger/c/${matchModal.chatId}`
                    : '/messenger';
                  setMatchModal(null);
                  router.push(target);
                }}
              >
                <MessageCircle className="h-4 w-4" />
                <span>Send a Message</span>
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
