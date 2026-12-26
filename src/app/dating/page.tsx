'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Ban,
  Cake,
  CheckCircle2,
  Compass,
  Flag,
  Heart,
  HeartHandshake,
  HeartOff,
  ImagePlus,
  LayoutGrid,
  Loader2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Search,
  Send,
  Star,
  User as UserIcon,
  UserCheck,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { BackButton } from '@/components/ui/back-button';
import { Avatar, VerifiedBadge } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ReportModal } from '@/components/modals/ReportModal';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch, uploadFileToR2 } from '@/lib/api-client';
import { formatRelativeTime } from '@/lib/i18n';
import { resolveMediaUrl } from '@/lib/media-url';
import { cn } from '@/lib/utils';

interface InterestOption {
  id: string;
  title: string;
  icon: string;
}

interface DatingCandidate {
  id: string;
  age: number | null;
  gender: string;
  city: string;
  bio: string;
  interests: string[];
  sharedInterests: string[];
  matchScore: number;
  photos: string[];
  online: boolean;
  superLikedMe: boolean;
  incomingMessage?: string;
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
  userId: string;
  chatId: string | null;
  matchedAt: string;
  age: number | null;
  city: string;
  matchScore: number;
  online: boolean;
  photo: string;
  user: {
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified?: boolean;
    city?: string;
  };
}

interface DatingProfileState {
  enabled: boolean;
  age: number;
  gender: 'male' | 'female' | 'other';
  interestedIn: 'everyone' | 'male' | 'female';
  minAge: number;
  maxAge: number;
  maxDistanceKm: number;
  city: string;
  bio: string;
  interests: string[];
  photos: string[];
  hideAge: boolean;
  hideFromFriends: boolean;
  incognito: boolean;
}

interface DatingPayload {
  profile: DatingProfileState | null;
  interestsCatalog: InterestOption[];
  candidates: DatingCandidate[];
  browseMembers: DatingCandidate[];
  likesReceived: DatingCandidate[];
  likesCount: number;
  matches: DatingMatch[];
  canRewind: boolean;
}

function MatchScoreBadge({ score, size = 'sm' }: { score: number; size?: 'sm' | 'lg' }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const deg = Math.round((clamped / 100) * 360);
  return (
    <div
      title="Match score based on shared interests, age, city, and preferences"
      className={cn(
        'inline-flex items-center rounded-full border border-white/25 bg-black/40 font-semibold text-white shadow-md backdrop-blur-md',
        size === 'lg' ? 'gap-2 py-1.5 pl-2 pr-3 text-par-s' : 'gap-1.5 py-1 pl-1.5 pr-2.5 text-cap-s'
      )}
    >
      <span
        className={cn(
          'relative inline-flex rounded-full shrink-0 items-center justify-center',
          size === 'lg' ? 'size-5' : 'size-4'
        )}
        style={{
          background: `conic-gradient(#ec4899 0deg, #ef4444 ${deg}deg, rgba(255,255,255,0.22) ${deg}deg)`,
        }}
      >
        <span className="size-[62%] rounded-full bg-black/80" />
      </span>
      <span className="tabular-nums">{clamped}%</span>
    </div>
  );
}

export default function DatingPage() {
  const router = useRouter();
  const { user, locale } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'discover' | 'browse' | 'likes' | 'matches' | 'profile'>('discover');
  const [data, setData] = useState<DatingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [swiping, setSwiping] = useState(false);

  // Discover deck photo index + drag physics
  const [photoIdx, setPhotoIdx] = useState(0);
  const [dragPos, setDragPos] = useState({ x: 0, y: 0 });
  const [draggingCard, setDraggingCard] = useState(false);
  const [flyOutDir, setFlyOutDir] = useState<'left' | 'right' | 'up' | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; active: boolean } | null>(null);

  // Card dropdown menu / report / direct icebreaker / match celebration modal
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [icebreakerTarget, setIcebreakerTarget] = useState<DatingCandidate | null>(null);
  const [icebreakerText, setIcebreakerText] = useState('');
  const [matchCelebration, setMatchCelebration] = useState<{
    name: string;
    photo: string;
    chatId: string | null;
  } | null>(null);

  // Browse filters
  const [filterGender, setFilterGender] = useState('');
  const [filterMinAge, setFilterMinAge] = useState('18');
  const [filterMaxAge, setFilterMaxAge] = useState('55');
  const [filterCity, setFilterCity] = useState('');
  const [filterInterest, setFilterInterest] = useState('');

  // Profile editor state
  const [age, setAge] = useState('24');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('other');
  const [interestedIn, setInterestedIn] = useState<'everyone' | 'male' | 'female'>('everyone');
  const [minAge, setMinAge] = useState('18');
  const [maxAge, setMaxAge] = useState('50');
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [photos, setPhotos] = useState<string[]>([]);
  const [hideAge, setHideAge] = useState(false);
  const [hideFromFriends, setHideFromFriends] = useState(false);
  const [incognito, setIncognito] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const loadDating = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!user) {
        setLoading(false);
        return;
      }
      if (!opts?.silent) setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (filterGender) qs.set('gender', filterGender);
        if (filterMinAge) qs.set('minAge', filterMinAge);
        if (filterMaxAge) qs.set('maxAge', filterMaxAge);
        if (filterCity.trim()) qs.set('city', filterCity.trim());
        if (filterInterest) qs.set('interest', filterInterest);
        const res = await apiFetch<DatingPayload>(
          qs.toString() ? `/dating?${qs.toString()}` : '/dating'
        );
        setData(res);
        if (res.profile) {
          setAge(String(res.profile.age));
          setGender(res.profile.gender);
          setInterestedIn(res.profile.interestedIn);
          setMinAge(String(res.profile.minAge ?? 18));
          setMaxAge(String(res.profile.maxAge ?? 55));
          setCity(res.profile.city || '');
          setBio(res.profile.bio || '');
          setSelectedInterests(res.profile.interests || []);
          setPhotos(res.profile.photos || []);
          setHideAge(Boolean(res.profile.hideAge));
          setHideFromFriends(Boolean(res.profile.hideFromFriends));
          setIncognito(Boolean(res.profile.incognito));
        }
      } catch {
        if (!opts?.silent) setData(null);
      } finally {
        setLoading(false);
      }
    },
    [user, filterGender, filterMinAge, filterMaxAge, filterCity, filterInterest]
  );

  useEffect(() => {
    void loadDating();
  }, [loadDating]);

  const activeCandidate = data?.candidates?.[0] || null;
  const activeCandidateId = activeCandidate?.id || null;

  useEffect(() => {
    setPhotoIdx(0);
    setDragPos({ x: 0, y: 0 });
    setFlyOutDir(null);
    setOpenMenuId(null);
  }, [activeCandidateId]);

  const performSwipe = useCallback(
    async (
      candidate: DatingCandidate,
      swipeAction: 'like' | 'pass' | 'super',
      note?: string
    ) => {
      if (swiping) return;
      setSwiping(true);
      setFlyOutDir(swipeAction === 'pass' ? 'left' : swipeAction === 'super' ? 'up' : 'right');

      // Remove optimistically after brief fly-out animation
      setTimeout(() => {
        setData((prev) =>
          prev
            ? {
                ...prev,
                candidates: prev.candidates.filter((c) => c.id !== candidate.id),
                browseMembers: prev.browseMembers.filter((c) => c.id !== candidate.id),
                likesReceived: prev.likesReceived.filter((c) => c.id !== candidate.id),
                likesCount: Math.max(
                  0,
                  prev.likesReceived.filter((c) => c.id !== candidate.id).length
                ),
                canRewind: swipeAction === 'pass' ? true : prev.canRewind,
              }
            : prev
        );
        setFlyOutDir(null);
        setDragPos({ x: 0, y: 0 });
      }, 210);

      try {
        const res = await apiFetch<{ matched: boolean; chatId: string | null }>('/dating', {
          method: 'POST',
          json: {
            action: 'swipe',
            targetUserId: candidate.id,
            swipeAction,
            ...(note ? { message: note } : {}),
          },
        });
        if (res.matched) {
          const name =
            `${candidate.user.firstName} ${candidate.user.lastName}`.trim() ||
            candidate.user.username;
          setMatchCelebration({
            name,
            photo: candidate.photos[0] || candidate.user.avatar,
            chatId: res.chatId,
          });
          void loadDating({ silent: true });
        } else if (swipeAction === 'super') {
          success(`Super Liked ${candidate.user.firstName || candidate.user.username}!`);
        } else if (note) {
          success(`Like & note sent to ${candidate.user.firstName || candidate.user.username}`);
        }
      } catch (err) {
        error('Action failed', err instanceof Error ? err.message : undefined);
        void loadDating({ silent: true });
      } finally {
        setSwiping(false);
      }
    },
    [swiping, loadDating, success, error]
  );

  // Desktop keyboard shortcuts on Discover tab (Left = Pass, Up = Super Like, Right = Like)
  useEffect(() => {
    if (tab !== 'discover' || !activeCandidate || !data?.profile?.enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || icebreakerTarget || matchCelebration) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        void performSwipe(activeCandidate, 'pass');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        void performSwipe(activeCandidate, 'like');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        void performSwipe(activeCandidate, 'super');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, activeCandidate, data?.profile?.enabled, icebreakerTarget, matchCelebration, performSwipe]);

  async function handleRewind() {
    if (swiping) return;
    setSwiping(true);
    try {
      const res = await apiFetch<{ rewound: boolean }>('/dating', {
        method: 'POST',
        json: { action: 'rewind' },
      });
      if (res.rewound) {
        success('Last pass undone');
        await loadDating({ silent: true });
      } else {
        error('Nothing to undo');
      }
    } catch (err) {
      error('Could not undo', err instanceof Error ? err.message : undefined);
    } finally {
      setSwiping(false);
    }
  }

  async function handleUnmatch(targetUserId: string, block = false) {
    setOpenMenuId(null);
    try {
      await apiFetch('/dating', {
        method: 'POST',
        json: { action: 'unmatch', targetUserId, block },
      });
      success(block ? 'Unmatched and blocked' : 'Unmatched');
      setData((prev) =>
        prev
          ? { ...prev, matches: prev.matches.filter((m) => m.userId !== targetUserId) }
          : prev
      );
    } catch (err) {
      error('Could not unmatch', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleBlockUser(targetUserId: string) {
    setOpenMenuId(null);
    try {
      await apiFetch('/relations', {
        method: 'POST',
        json: { action: 'block', targetUserId },
      });
      success('Member blocked');
      setData((prev) =>
        prev
          ? {
              ...prev,
              candidates: prev.candidates.filter((c) => c.id !== targetUserId),
              browseMembers: prev.browseMembers.filter((c) => c.id !== targetUserId),
              likesReceived: prev.likesReceived.filter((c) => c.id !== targetUserId),
            }
          : prev
      );
    } catch (err) {
      error('Could not block member', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleUploadDatingPhotos(files: FileList | null) {
    if (!files || files.length === 0) return;
    const remaining = Math.max(0, 6 - photos.length);
    const batch = Array.from(files).slice(0, remaining);
    if (photoInputRef.current) photoInputRef.current.value = '';
    if (batch.length === 0) {
      error('Maximum 6 photos allowed');
      return;
    }
    setUploadingPhoto(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of batch) {
        const res = await uploadFileToR2(file, 'posts', 'post');
        if (res.publicUrl) uploadedUrls.push(res.publicUrl);
      }
      if (uploadedUrls.length > 0) {
        setPhotos((prev) => [...prev, ...uploadedUrls].slice(0, 6));
        success('Photo added to your dating profile');
      }
    } catch (err) {
      error('Photo upload failed', err instanceof Error ? err.message : undefined);
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/dating', {
        method: 'POST',
        json: {
          action: 'save_profile',
          age: Math.max(18, Math.min(99, Number(age || 24))),
          gender,
          interestedIn,
          minAge: Math.max(18, Math.min(99, Number(minAge || 18))),
          maxAge: Math.max(18, Math.min(99, Number(maxAge || 55))),
          city: city.trim(),
          bio: bio.trim(),
          interests: selectedInterests,
          photos,
          hideAge,
          hideFromFriends,
          incognito,
        },
      });
      success('Dating profile saved');
      setTab('discover');
      await loadDating();
    } catch (err) {
      error('Could not save profile', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function handleTogglePause() {
    if (!data?.profile) return;
    const nextAction = data.profile.enabled ? 'disable' : 'enable';
    try {
      await apiFetch('/dating', { method: 'POST', json: { action: nextAction } });
      success(nextAction === 'disable' ? 'Dating profile paused' : 'Dating profile resumed');
      await loadDating();
    } catch (err) {
      error('Action failed', err instanceof Error ? err.message : undefined);
    }
  }

  // Card pointer drag handlers (works smoothly with both touch and desktop mouse drag!)
  function handleCardPointerDown(e: React.PointerEvent) {
    if ((e.target as HTMLElement)?.closest('button, a')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, active: true };
    setDraggingCard(true);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }

  function handleCardPointerMove(e: React.PointerEvent) {
    const start = dragStartRef.current;
    if (!start?.active) return;
    setDragPos({ x: e.clientX - start.x, y: e.clientY - start.y });
  }

  function handleCardPointerUp(e: React.PointerEvent) {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    setDraggingCard(false);
    if (!start?.active || !activeCandidate) {
      setDragPos({ x: 0, y: 0 });
      return;
    }
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (dx > 95) {
      void performSwipe(activeCandidate, 'like');
    } else if (dx < -95) {
      void performSwipe(activeCandidate, 'pass');
    } else if (dy < -95 && Math.abs(dx) < 80) {
      void performSwipe(activeCandidate, 'super');
    } else {
      setDragPos({ x: 0, y: 0 });
    }
  }

  const interestsCatalog = data?.interestsCatalog || [];
  const sharedSet = new Set(
    (activeCandidate?.sharedInterests || []).map((s) => s.toLowerCase())
  );
  const likeStampOpacity = Math.max(0, Math.min(1, (dragPos.x - 25) / 80));
  const passStampOpacity = Math.max(0, Math.min(1, (-dragPos.x - 25) / 80));
  const superStampOpacity = Math.max(
    0,
    Math.min(1, (-dragPos.y - 35) / 75) * (1 - Math.min(1, Math.abs(dragPos.x) / 90))
  );

  function renderProfileForm(isOnboarding = false) {
    return (
      <form
        onSubmit={handleSaveProfile}
        className="rounded-3xl border border-bord-pr bg-bg-pr p-5 space-y-5 max-w-2xl mx-auto"
      >
        {isOnboarding && (
          <div className="text-center space-y-2 pb-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/dating/module_dating.svg"
              alt="Grovia Dating"
              className="size-16 mx-auto object-contain"
            />
            <h2 className="text-title-2 font-bold text-lab-pr">Welcome to Grovia Dating</h2>
            <p className="text-par-s text-lab-sc max-w-md mx-auto">
              Create your opt-in dating profile to discover compatible people, send Super Likes, and
              match directly into Messenger.
            </p>
          </div>
        )}

        {/* Photos Grid (up to 6 photos matching Social-Node __dating_photos.ejs) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-par-s font-bold text-lab-pr">Dating Photos ({photos.length}/6)</label>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => void handleUploadDatingPhotos(e.target.files)}
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={uploadingPhoto}
              disabled={photos.length >= 6}
              onClick={() => photoInputRef.current?.click()}
            >
              <ImagePlus className="size-4" /> Add Photos
            </Button>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {photos.map((url, idx) => (
              <div
                key={`${url}-${idx}`}
                className="relative aspect-[3/4] rounded-2xl overflow-hidden border border-bord-pr bg-fill-qt group"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolveMediaUrl(url) || url}
                  alt={`Dating photo ${idx + 1}`}
                  className="size-full object-cover"
                />
                {idx === 0 && (
                  <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white">
                    Main
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Remove photo"
                  className="absolute top-1.5 right-1.5 size-6 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer hover:bg-red-600 transition-colors"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
            {photos.length < 6 && (
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="aspect-[3/4] rounded-2xl border-2 border-dashed border-bord-pr hover:border-brand-900/60 bg-fill-qt/40 hover:bg-fill-qt flex flex-col items-center justify-center gap-1.5 text-lab-sc transition-colors cursor-pointer"
              >
                <ImagePlus className="size-6" />
                <span className="text-cap-s font-medium">Upload</span>
              </button>
            )}
          </div>
        </div>

        {/* Core Profile & Match Preferences */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Input
            label="Your Age"
            type="number"
            min={18}
            max={99}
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
            label="Looking For"
            value={interestedIn}
            onChange={(e) => setInterestedIn(e.target.value as 'everyone' | 'male' | 'female')}
          >
            <option value="everyone">Everyone</option>
            <option value="female">Women</option>
            <option value="male">Men</option>
          </Select>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Input
            label="Preferred Min Age"
            type="number"
            min={18}
            max={99}
            value={minAge}
            onChange={(e) => setMinAge(e.target.value)}
          />
          <Input
            label="Preferred Max Age"
            type="number"
            min={18}
            max={99}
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
          label="About You"
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="Tell potential matches what you love doing..."
          maxLength={600}
          rows={3}
        />

        {/* Curated Interest Chips */}
        <div className="space-y-2">
          <label className="block text-par-s font-bold text-lab-pr">
            Interests ({selectedInterests.length}/10)
          </label>
          <div className="flex flex-wrap gap-2">
            {interestsCatalog.map((item) => {
              const active = selectedInterests.some(
                (i) => i.toLowerCase() === item.title.toLowerCase()
              );
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedInterests((prev) => {
                      if (active) {
                        return prev.filter((i) => i.toLowerCase() !== item.title.toLowerCase());
                      }
                      if (prev.length >= 10) return prev;
                      return [...prev, item.title];
                    });
                  }}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-cap-l font-semibold border transition-all cursor-pointer',
                    active
                      ? 'border-brand-900 bg-brand-900/12 text-brand-900'
                      : 'border-bord-pr bg-fill-qt/50 text-lab-pr2 hover:bg-fill-qt'
                  )}
                >
                  <span>{item.icon}</span>
                  <span>{item.title}</span>
                  {active && <CheckCircle2 className="size-3.5" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Privacy Controls */}
        <div className="rounded-2xl border border-bord-pr bg-fill-qt/35 p-3.5 space-y-2.5">
          <p className="text-cap-l font-bold text-lab-pr">Privacy Controls</p>
          <label className="flex items-center justify-between gap-3 text-par-s text-lab-pr2 cursor-pointer">
            <span>Hide my age on my card</span>
            <input
              type="checkbox"
              checked={hideAge}
              onChange={(e) => setHideAge(e.target.checked)}
              className="size-4 accent-brand-900"
            />
          </label>
          <label className="flex items-center justify-between gap-3 text-par-s text-lab-pr2 cursor-pointer">
            <span>Hide from people I already follow</span>
            <input
              type="checkbox"
              checked={hideFromFriends}
              onChange={(e) => setHideFromFriends(e.target.checked)}
              className="size-4 accent-brand-900"
            />
          </label>
          <label className="flex items-center justify-between gap-3 text-par-s text-lab-pr2 cursor-pointer">
            <span>Incognito mode (don&apos;t appear in Discover/Browse)</span>
            <input
              type="checkbox"
              checked={incognito}
              onChange={(e) => setIncognito(e.target.checked)}
              className="size-4 accent-brand-900"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          {!isOnboarding && data?.profile && (
            <Button type="button" variant="outline" onClick={handleTogglePause}>
              {data.profile.enabled ? (
                <>
                  <PauseCircle className="size-4" /> Pause Profile
                </>
              ) : (
                <>
                  <PlayCircle className="size-4" /> Resume Profile
                </>
              )}
            </Button>
          )}
          <Button type="submit" variant="primary" loading={saving} className="ml-auto">
            {isOnboarding ? 'Activate Dating Profile' : 'Save Dating Profile'}
          </Button>
        </div>
      </form>
    );
  }

  function renderGridCard(card: DatingCandidate, isLikesTab = false) {
    const name = `${card.user.firstName} ${card.user.lastName}`.trim() || card.user.username;
    const isMenuOpen = openMenuId === card.id;
    return (
      <li
        key={card.id}
        className="group relative aspect-[3/4] rounded-3xl overflow-hidden text-white shadow-md bg-neutral-900"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={card.photos[0] || card.user.avatar}
          alt={name}
          loading="lazy"
          className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <span className="pointer-events-none absolute inset-x-0 top-0 h-1/4 bg-gradient-to-b from-black/50 to-transparent" />
        <span className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

        {/* Score + Super Like Pill */}
        <div className="absolute left-3 top-3 z-10 flex items-center gap-1.5">
          <MatchScoreBadge score={card.matchScore} />
          {card.superLikedMe && (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-black/40 px-2 py-0.5 text-[11px] font-semibold text-sky-300 backdrop-blur-md">
              <Star className="size-3 fill-current" /> Super
            </span>
          )}
        </div>

        {/* 3-Dot Menu */}
        <div className="absolute right-3 top-3 z-20">
          <button
            type="button"
            onClick={() => setOpenMenuId(isMenuOpen ? null : card.id)}
            aria-label="More options"
            className="size-7.5 rounded-full border border-white/25 bg-black/40 text-white hover:bg-black/60 backdrop-blur-md flex items-center justify-center cursor-pointer"
          >
            <MoreHorizontal className="size-4" />
          </button>
          {isMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-44 rounded-2xl border border-bord-pr bg-bg-pr py-1 shadow-xl text-lab-pr z-30">
              <Link
                href={`/@${card.user.username}`}
                className="flex items-center gap-2 px-3 py-2 text-cap-l hover:bg-fill-qt"
              >
                <UserIcon className="size-3.5" /> View profile
              </Link>
              <button
                type="button"
                onClick={() => {
                  setOpenMenuId(null);
                  setReportTargetId(card.id);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-cap-l hover:bg-fill-qt cursor-pointer"
              >
                <Flag className="size-3.5" /> Report
              </button>
              <button
                type="button"
                onClick={() => void handleBlockUser(card.id)}
                className="w-full flex items-center gap-2 px-3 py-2 text-cap-l text-red-900 hover:bg-fill-qt cursor-pointer"
              >
                <Ban className="size-3.5" /> Block
              </button>
            </div>
          )}
        </div>

        {/* Bottom Info & Quick Swipe Buttons */}
        <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col p-3.5">
          <p className="flex items-center gap-1.5 text-[11px] text-white/85">
            <span
              className={cn(
                'size-1.5 rounded-full shrink-0',
                card.online ? 'bg-emerald-400' : 'bg-white/40'
              )}
            />
            {card.online ? 'Active' : 'Offline'}
          </p>
          <div className="mt-0.5 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1">
              <h3 className="truncate text-par-m font-bold">
                {name}
                {card.age ? <span className="font-normal">, {card.age}</span> : null}
              </h3>
              {card.user.verified && <VerifiedBadge size={15} />}
            </div>
            {card.city && (
              <span className="inline-flex max-w-[44%] shrink-0 items-center gap-0.5 rounded-full border border-white/20 bg-white/15 px-2 py-0.5 text-[10px] backdrop-blur-md">
                <MapPin className="size-2.5 shrink-0" />
                <span className="truncate">{card.city}</span>
              </span>
            )}
          </div>

          {isLikesTab && card.incomingMessage ? (
            <p className="mt-1.5 line-clamp-2 rounded-xl bg-white/15 px-2.5 py-1 text-cap-s backdrop-blur-xs">
              &ldquo;{card.incomingMessage}&rdquo;
            </p>
          ) : card.sharedInterests.length > 0 ? (
            <p className="mt-0.5 truncate text-[11px] text-white/75">
              {card.sharedInterests.length}{' '}
              {card.sharedInterests.length === 1 ? 'interest' : 'interests'} in common
            </p>
          ) : null}

          <div className="mt-3 flex items-center justify-center gap-2.5">
            <button
              type="button"
              disabled={swiping}
              onClick={() => void performSwipe(card, 'pass')}
              aria-label="Pass"
              className="size-10 rounded-full bg-gradient-to-b from-sky-400 to-blue-500 text-white shadow-lg flex items-center justify-center hover:scale-110 active:scale-95 transition-transform cursor-pointer"
            >
              <X className="size-5" />
            </button>
            <button
              type="button"
              disabled={swiping}
              onClick={() => void performSwipe(card, 'like')}
              aria-label="Like"
              className="size-10 rounded-full bg-gradient-to-b from-rose-400 to-red-500 text-white shadow-lg flex items-center justify-center hover:scale-110 active:scale-95 transition-transform cursor-pointer"
            >
              <Heart className="size-5 fill-current" />
            </button>
            <button
              type="button"
              disabled={swiping}
              onClick={() => void performSwipe(card, 'super')}
              aria-label="Super Like"
              className="size-10 rounded-full bg-gradient-to-b from-amber-300 to-orange-400 text-white shadow-lg flex items-center justify-center hover:scale-110 active:scale-95 transition-transform cursor-pointer"
            >
              <Star className="size-5 fill-current" />
            </button>
          </div>
        </div>
      </li>
    );
  }

  return (
    <AppShell hideMobileHeader hideRightRail>
      <div className="pb-12">
        {/* Sticky Top Header matching Grovia UI + Social-Node 5-tab bar */}
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BackButton fallbackHref="/" label="Back" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/assets/dating/module_dating.svg"
                alt=""
                className="size-7 shrink-0 object-contain"
              />
              <div className="min-w-0">
                <h1 className="text-title-3 font-bold text-lab-pr truncate">Dating</h1>
                <p className="text-cap-s text-lab-sc truncate">
                  {tab === 'browse'
                    ? 'Browse members matching your filters'
                    : tab === 'likes'
                      ? 'See members who liked you'
                      : tab === 'matches'
                        ? 'Start a conversation with your matches'
                        : tab === 'profile'
                          ? 'Manage your dating profile and preferences'
                          : 'Meet new people and find your match'}
                </p>
              </div>
            </div>
          </div>

          {user && data?.profile?.enabled && (
            <nav className="flex items-center px-2 sm:px-4 gap-1 sm:gap-4 overflow-x-auto hidden-scroll">
              {(
                [
                  { key: 'discover', label: 'Discover', icon: Compass },
                  { key: 'browse', label: 'Browse', icon: LayoutGrid },
                  { key: 'likes', label: 'Likes', icon: Heart, badge: data.likesCount },
                  { key: 'matches', label: 'Matches', icon: HeartHandshake, badge: data.matches.length },
                  { key: 'profile', label: 'My Profile', icon: UserCheck },
                ] as Array<{
                  key: typeof tab;
                  label: string;
                  icon: React.ComponentType<{ className?: string }>;
                  badge?: number;
                }>
              ).map((t) => {
                const Icon = t.icon;
                const active = tab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setTab(t.key)}
                    className={cn(
                      'relative flex-1 sm:flex-none flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2.5 px-2 sm:px-3 text-[11px] sm:text-par-s font-semibold border-b-2 transition-colors cursor-pointer shrink-0',
                      active
                        ? 'border-brand-900 text-brand-900'
                        : 'border-transparent text-lab-sc hover:text-lab-pr'
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="truncate">{t.label}</span>
                    {t.badge !== undefined && t.badge > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] rounded-full bg-brand-900 text-white text-[10px] font-bold px-1 leading-none">
                        {t.badge > 99 ? '99+' : t.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}
        </div>

        <div className="p-4 sm:p-6">
          {!user ? (
            <EmptyState
              icon={Heart}
              title="Sign in to explore Grovia Dating"
              description="Grovia Dating is 100% opt-in and private to members who activate a dating profile."
              action={
                <Link href="/auth/login">
                  <Button variant="primary">Sign in</Button>
                </Link>
              }
            />
          ) : loading ? (
            <div className="max-w-md mx-auto aspect-[3/4] rounded-3xl bg-fill-qt animate-pulse" />
          ) : !data?.profile?.enabled ? (
            renderProfileForm(true)
          ) : tab === 'discover' ? (
            /* ================================================================
             * DISCOVER TAB (Social-Node 2-column Deck + Detail Panel)
             * ================================================================ */
            <div className="grid gap-6 lg:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] lg:items-start max-w-5xl mx-auto">
              {/* Stacked Interactive Card Deck */}
              <div className="mx-auto flex w-full max-w-md flex-col gap-4">
                <div className="relative isolate mb-10 mt-2 aspect-[3/4] w-full">
                  {data.candidates.length === 0 ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center rounded-3xl border border-dashed border-bord-pr bg-bg-pr p-6 text-center space-y-3">
                      <Compass className="size-10 text-lab-tr" />
                      <div>
                        <h2 className="text-par-l font-bold text-lab-pr">
                          You&apos;ve seen everyone for now
                        </h2>
                        <p className="text-par-s text-lab-sc mt-1">
                          Widen your preferences or check Browse for more members.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {data.canRewind && (
                          <Button size="sm" variant="outline" onClick={handleRewind}>
                            <RotateCcw className="size-3.5" /> Undo Last Pass
                          </Button>
                        )}
                        <Button size="sm" variant="primary" onClick={() => setTab('profile')}>
                          Edit Preferences
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Render up to 3 stacked cards for native depth */}
                      {data.candidates
                        .slice(0, 3)
                        .reverse()
                        .map((cand, revIdx, arr) => {
                          const stackIndex = arr.length - 1 - revIdx;
                          const isTop = stackIndex === 0;
                          const cardName =
                            `${cand.user.firstName} ${cand.user.lastName}`.trim() ||
                            cand.user.username;
                          const activePhoto =
                            cand.photos[isTop ? Math.min(photoIdx, cand.photos.length - 1) : 0] ||
                            cand.user.avatar;

                          const topTransform = flyOutDir
                            ? flyOutDir === 'left'
                              ? 'translate3d(-135%, 24px, 0) rotate(-18deg)'
                              : flyOutDir === 'right'
                                ? 'translate3d(135%, 24px, 0) rotate(18deg)'
                                : 'translate3d(0, -135%, 0) scale(0.95)'
                            : `translate3d(${dragPos.x}px, ${dragPos.y}px, 0) rotate(${dragPos.x * 0.04}deg)`;

                          return (
                            <article
                              key={cand.id}
                              onPointerDown={isTop ? handleCardPointerDown : undefined}
                              onPointerMove={isTop ? handleCardPointerMove : undefined}
                              onPointerUp={isTop ? handleCardPointerUp : undefined}
                              onPointerCancel={isTop ? handleCardPointerUp : undefined}
                              style={
                                isTop
                                  ? {
                                      transform: topTransform,
                                      transition: draggingCard
                                        ? 'none'
                                        : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
                                      zIndex: 20,
                                    }
                                  : stackIndex === 1
                                    ? {
                                        transform: 'translateY(-12px) scale(0.94)',
                                        filter: 'brightness(0.75)',
                                        zIndex: 10,
                                      }
                                    : {
                                        transform: 'translateY(-24px) scale(0.88)',
                                        filter: 'brightness(0.5)',
                                        zIndex: 0,
                                      }
                              }
                              className={cn(
                                'absolute inset-0 rounded-3xl text-white shadow-xl select-none will-change-transform',
                                isTop ? 'touch-none cursor-grab active:cursor-grabbing' : 'pointer-events-none'
                              )}
                            >
                              <div className="absolute inset-0 overflow-hidden rounded-3xl bg-neutral-900">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={activePhoto}
                                  alt={cardName}
                                  draggable={false}
                                  className="pointer-events-none absolute inset-0 size-full object-cover"
                                />
                                <span className="pointer-events-none absolute inset-x-0 top-0 z-10 h-1/4 bg-gradient-to-b from-black/50 to-transparent" />
                                <span className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-1/2 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

                                {/* Multi-Photo Progress Bars & Tap Zones */}
                                {isTop && cand.photos.length > 1 && (
                                  <>
                                    <div className="absolute inset-x-5 top-3.5 z-20 flex gap-1 pointer-events-none">
                                      {cand.photos.map((_, pIdx) => (
                                        <span
                                          key={pIdx}
                                          className={cn(
                                            'h-1 flex-1 rounded-full transition-colors',
                                            pIdx === photoIdx ? 'bg-white' : 'bg-white/40'
                                          )}
                                        />
                                      ))}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPhotoIdx((p) => (p > 0 ? p - 1 : cand.photos.length - 1));
                                      }}
                                      aria-label="Previous photo"
                                      className="absolute inset-y-12 left-0 z-10 w-1/3 cursor-pointer"
                                    />
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPhotoIdx((p) => (p + 1) % cand.photos.length);
                                      }}
                                      aria-label="Next photo"
                                      className="absolute inset-y-12 right-0 z-10 w-1/3 cursor-pointer"
                                    />
                                  </>
                                )}

                                {/* Drag Stamps: LIKE / NOPE / SUPER LIKE */}
                                {isTop && (
                                  <>
                                    <span
                                      style={{ opacity: likeStampOpacity }}
                                      className="pointer-events-none absolute left-5 top-20 z-20 -rotate-12 rounded-xl border-4 border-emerald-400 px-3 py-1 text-title-2 font-black uppercase tracking-wider text-emerald-400"
                                    >
                                      Like
                                    </span>
                                    <span
                                      style={{ opacity: passStampOpacity }}
                                      className="pointer-events-none absolute right-5 top-20 z-20 rotate-12 rounded-xl border-4 border-rose-500 px-3 py-1 text-title-2 font-black uppercase tracking-wider text-rose-500"
                                    >
                                      Nope
                                    </span>
                                    <span
                                      style={{ opacity: superStampOpacity }}
                                      className="pointer-events-none absolute inset-x-0 bottom-36 z-20 mx-auto w-fit -rotate-6 rounded-xl border-4 border-sky-400 px-3 py-1 text-title-2 font-black uppercase tracking-wider text-sky-400"
                                    >
                                      Super Like
                                    </span>
                                  </>
                                )}

                                {/* Card Bottom Info Overlay */}
                                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-5 pb-14 pt-20">
                                  <p className="flex items-center gap-1.5 text-cap-l font-medium text-white/90">
                                    <span
                                      className={cn(
                                        'size-2 rounded-full shrink-0',
                                        cand.online ? 'bg-emerald-400' : 'bg-white/40'
                                      )}
                                    />
                                    {cand.online ? 'Active' : 'Offline'}
                                    {cand.user.verified && <VerifiedBadge size={16} />}
                                  </p>
                                  <div className="mt-1 flex items-center justify-between gap-2">
                                    <h3 className="min-w-0 truncate text-title-2 font-bold tracking-tight">
                                      {cardName}
                                      {cand.age ? (
                                        <span className="font-normal">, {cand.age}</span>
                                      ) : null}
                                    </h3>
                                    {cand.city && (
                                      <span className="inline-flex max-w-[44%] shrink-0 items-center gap-1 rounded-full border border-white/20 bg-white/15 px-2.5 py-0.5 text-[11px] backdrop-blur-md">
                                        <MapPin className="size-3 shrink-0" />
                                        <span className="truncate">{cand.city}</span>
                                      </span>
                                    )}
                                  </div>
                                  {cand.sharedInterests.length > 0 && (
                                    <p className="mt-1 text-cap-s text-white/80">
                                      {cand.sharedInterests.length}{' '}
                                      {cand.sharedInterests.length === 1
                                        ? 'interest in common'
                                        : 'interests in common'}
                                    </p>
                                  )}
                                </div>
                              </div>

                              {/* Match Score Pill + Super Liked You Pill */}
                              <div className="pointer-events-none absolute left-4 top-8 z-20 flex items-center gap-2">
                                <MatchScoreBadge score={cand.matchScore} size="lg" />
                                {cand.superLikedMe && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-black/40 px-2.5 py-1 text-cap-s font-semibold text-sky-300 backdrop-blur-md">
                                    <Star className="size-3.5 fill-current" /> Super liked you
                                  </span>
                                )}
                              </div>

                              {/* 3-Dot Report / Block Menu */}
                              {isTop && (
                                <div className="absolute right-4 top-8 z-30">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenMenuId(openMenuId === cand.id ? null : cand.id);
                                    }}
                                    aria-label="More options"
                                    className="size-8 rounded-full border border-white/25 bg-black/40 text-white hover:bg-black/60 backdrop-blur-md flex items-center justify-center cursor-pointer"
                                  >
                                    <MoreHorizontal className="size-4" />
                                  </button>
                                  {openMenuId === cand.id && (
                                    <div className="absolute right-0 mt-1.5 w-44 rounded-2xl border border-bord-pr bg-bg-pr py-1 shadow-xl text-lab-pr">
                                      <Link
                                        href={`/@${cand.user.username}`}
                                        className="flex items-center gap-2 px-3 py-2 text-cap-l hover:bg-fill-qt"
                                      >
                                        <UserIcon className="size-3.5" /> View profile
                                      </Link>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuId(null);
                                          setReportTargetId(cand.id);
                                        }}
                                        className="w-full flex items-center gap-2 px-3 py-2 text-cap-l hover:bg-fill-qt cursor-pointer"
                                      >
                                        <Flag className="size-3.5" /> Report
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleBlockUser(cand.id)}
                                        className="w-full flex items-center gap-2 px-3 py-2 text-cap-l text-red-900 hover:bg-fill-qt cursor-pointer"
                                      >
                                        <Ban className="size-3.5" /> Block
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </article>
                          );
                        })}

                      {/* Floating 5-Action Controls Bar matching Social-Node dating.ejs */}
                      {activeCandidate && (
                        <div className="absolute inset-x-0 -bottom-8 z-30 flex items-center justify-center gap-3">
                          <button
                            type="button"
                            disabled={!data.canRewind || swiping}
                            onClick={handleRewind}
                            title="Undo last pass"
                            aria-label="Undo"
                            className="size-11 rounded-full bg-gradient-to-b from-slate-500 to-slate-700 text-white shadow-lg flex items-center justify-center transition-transform hover:scale-110 active:scale-95 disabled:opacity-40 cursor-pointer"
                          >
                            <RotateCcw className="size-5" />
                          </button>
                          <button
                            type="button"
                            disabled={swiping}
                            onClick={() => void performSwipe(activeCandidate, 'pass')}
                            title="Pass"
                            aria-label="Pass"
                            className="size-15 rounded-full bg-gradient-to-b from-sky-400 to-blue-500 text-white shadow-lg shadow-blue-500/35 flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer"
                          >
                            <X className="size-7 stroke-[2.5]" />
                          </button>
                          <button
                            type="button"
                            disabled={swiping}
                            onClick={() => void performSwipe(activeCandidate, 'like')}
                            title="Like"
                            aria-label="Like"
                            className="size-15 rounded-full bg-gradient-to-b from-rose-400 to-red-500 text-white shadow-lg shadow-red-500/35 flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer"
                          >
                            <Heart className="size-7 fill-current" />
                          </button>
                          <button
                            type="button"
                            disabled={swiping}
                            onClick={() => void performSwipe(activeCandidate, 'super')}
                            title="Super Like"
                            aria-label="Super Like"
                            className="size-11 rounded-full bg-gradient-to-b from-amber-300 to-orange-400 text-white shadow-lg shadow-orange-400/35 flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer"
                          >
                            <Star className="size-5 fill-current" />
                          </button>
                          <button
                            type="button"
                            disabled={swiping}
                            onClick={() => {
                              setIcebreakerTarget(activeCandidate);
                              setIcebreakerText('');
                            }}
                            title="Send a note with Like"
                            aria-label="Send a note"
                            className="size-11 rounded-full bg-gradient-to-b from-fuchsia-400 to-violet-600 text-white shadow-lg shadow-violet-600/35 flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer"
                          >
                            <MessageCircle className="size-5 fill-current" />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Desktop Keyboard Hint */}
                {activeCandidate && (
                  <div className="hidden lg:flex items-center justify-center gap-4 text-cap-s text-lab-tr">
                    <span className="inline-flex items-center gap-1">
                      <kbd className="rounded border border-bord-pr bg-fill-qt px-1.5 py-0.5 font-mono text-[11px]">
                        ←
                      </kbd>
                      Pass
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="rounded border border-bord-pr bg-fill-qt px-1.5 py-0.5 font-mono text-[11px]">
                        ↑
                      </kbd>
                      Super Like
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="rounded border border-bord-pr bg-fill-qt px-1.5 py-0.5 font-mono text-[11px]">
                        →
                      </kbd>
                      Like
                    </span>
                  </div>
                )}
              </div>

              {/* Desktop Right Side Detail Panel (Social-Node __dating_card.ejs details) */}
              {activeCandidate && (
                <aside className="relative overflow-hidden rounded-3xl border border-bord-pr bg-bg-pr p-5 sm:p-6 space-y-5">
                  <div className="flex items-center gap-4">
                    <div className="relative shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={activeCandidate.photos[0] || activeCandidate.user.avatar}
                        alt={activeCandidate.user.username}
                        className="size-20 rounded-2xl object-cover shadow-md border border-bord-pr"
                      />
                      {activeCandidate.online && (
                        <span
                          title="Active"
                          className="absolute -bottom-1 -right-1 size-4 rounded-full border-2 border-bg-pr bg-emerald-500"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h2 className="text-title-3 font-bold text-lab-pr truncate">
                          {activeCandidate.user.firstName} {activeCandidate.user.lastName}
                        </h2>
                        {activeCandidate.user.verified && <VerifiedBadge size={18} />}
                      </div>
                      <ul className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-cap-l text-lab-sc">
                        {activeCandidate.age && (
                          <li className="inline-flex items-center gap-1">
                            <Cake className="size-3.5 shrink-0" /> {activeCandidate.age} years old
                          </li>
                        )}
                        <li className="inline-flex items-center gap-1 capitalize">
                          <UserIcon className="size-3.5 shrink-0" /> {activeCandidate.gender}
                        </li>
                        {activeCandidate.city && (
                          <li className="inline-flex items-center gap-1">
                            <MapPin className="size-3.5 shrink-0" /> {activeCandidate.city}
                          </li>
                        )}
                      </ul>
                    </div>
                  </div>

                  {activeCandidate.bio && (
                    <div className="space-y-1.5">
                      <h3 className="text-par-n font-bold text-lab-pr">About</h3>
                      <p className="text-par-s text-lab-pr2 whitespace-pre-line leading-relaxed">
                        {activeCandidate.bio}
                      </p>
                    </div>
                  )}

                  {activeCandidate.interests.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-par-n font-bold text-lab-pr">Interests</h3>
                      <div className="flex flex-wrap gap-2">
                        {activeCandidate.interests.map((interest) => {
                          const isShared = sharedSet.has(interest.toLowerCase());
                          const matchedCat = interestsCatalog.find(
                            (c) => c.title.toLowerCase() === interest.toLowerCase()
                          );
                          return (
                            <span
                              key={interest}
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-cap-l font-semibold',
                                isShared
                                  ? 'bg-brand-900/15 text-brand-900'
                                  : 'bg-fill-qt text-lab-pr2'
                              )}
                            >
                              {matchedCat?.icon && <span>{matchedCat.icon}</span>}
                              <span>{interest}</span>
                              {isShared && <CheckCircle2 className="size-3.5" />}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </aside>
              )}
            </div>
          ) : tab === 'browse' ? (
            /* ================================================================
             * BROWSE TAB (Social-Node Filter Sidebar + 3-col Grid)
             * ================================================================ */
            <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadDating();
                }}
                className="rounded-3xl border border-bord-pr bg-bg-pr p-4 space-y-3.5 lg:sticky lg:top-32"
              >
                <div>
                  <h2 className="text-par-m font-bold text-lab-pr">Find Your Match</h2>
                  <p className="text-cap-s text-lab-sc">Search by what matters to you</p>
                </div>

                <Select
                  label="Looking For"
                  value={filterGender}
                  onChange={(e) => setFilterGender(e.target.value)}
                >
                  <option value="">My Preference</option>
                  <option value="female">Women</option>
                  <option value="male">Men</option>
                  <option value="other">Other</option>
                </Select>

                <div className="grid grid-cols-2 gap-2.5">
                  <Input
                    label="Min Age"
                    type="number"
                    min={18}
                    max={99}
                    value={filterMinAge}
                    onChange={(e) => setFilterMinAge(e.target.value)}
                  />
                  <Input
                    label="Max Age"
                    type="number"
                    min={18}
                    max={99}
                    value={filterMaxAge}
                    onChange={(e) => setFilterMaxAge(e.target.value)}
                  />
                </div>

                <Input
                  label="City"
                  value={filterCity}
                  onChange={(e) => setFilterCity(e.target.value)}
                  placeholder="Any city"
                />

                <Select
                  label="Interest"
                  value={filterInterest}
                  onChange={(e) => setFilterInterest(e.target.value)}
                >
                  <option value="">Any</option>
                  {interestsCatalog.map((it) => (
                    <option key={it.id} value={it.title}>
                      {it.icon} {it.title}
                    </option>
                  ))}
                </Select>

                <Button type="submit" variant="primary" className="w-full">
                  <Search className="size-4" /> Search
                </Button>
              </form>

              <div className="min-w-0">
                {data.browseMembers.length === 0 ? (
                  <div className="rounded-3xl border border-bord-pr bg-bg-pr p-6">
                    <EmptyState
                      icon={Search}
                      title="No members match your search"
                      description="Try widening your age, city, or interest filters."
                    />
                  </div>
                ) : (
                  <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {data.browseMembers.map((card) => renderGridCard(card, false))}
                  </ul>
                )}
              </div>
            </div>
          ) : tab === 'likes' ? (
            /* ================================================================
             * LIKES TAB (Members who liked / super-liked you)
             * ================================================================ */
            data.likesReceived.length === 0 ? (
              <div className="rounded-3xl border border-bord-pr bg-bg-pr p-8 max-w-xl mx-auto">
                <EmptyState
                  icon={Heart}
                  title="No likes yet"
                  description="When members like or Super Like your dating card, they'll appear right here so you can match instantly."
                  action={
                    <Button size="sm" variant="primary" onClick={() => setTab('discover')}>
                      Discover People
                    </Button>
                  }
                />
              </div>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {data.likesReceived.map((card) => renderGridCard(card, true))}
              </ul>
            )
          ) : tab === 'matches' ? (
            /* ================================================================
             * MATCHES TAB (Mutual matches grid + Message & Unmatch)
             * ================================================================ */
            data.matches.length === 0 ? (
              <div className="rounded-3xl border border-bord-pr bg-bg-pr p-8 max-w-xl mx-auto">
                <EmptyState
                  icon={HeartHandshake}
                  title="No matches yet"
                  description="Swipe right on people in Discover or like back members in your Likes tab."
                  action={
                    <Button size="sm" variant="primary" onClick={() => setTab('discover')}>
                      Start Discovering
                    </Button>
                  }
                />
              </div>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {data.matches.map((m) => {
                  const fullName =
                    `${m.user.firstName} ${m.user.lastName}`.trim() || m.user.username;
                  const isMenuOpen = openMenuId === m.id;
                  return (
                    <li
                      key={m.id}
                      className="group relative aspect-[3/4] rounded-3xl overflow-hidden text-white shadow-md bg-neutral-900"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={m.photo || m.user.avatar}
                        alt={fullName}
                        loading="lazy"
                        className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <span className="pointer-events-none absolute inset-x-0 top-0 h-1/4 bg-gradient-to-b from-black/50 to-transparent" />
                      <span className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

                      <div className="absolute left-3 top-3 z-10">
                        <MatchScoreBadge score={m.matchScore} />
                      </div>

                      <div className="absolute right-3 top-3 z-20">
                        <button
                          type="button"
                          onClick={() => setOpenMenuId(isMenuOpen ? null : m.id)}
                          aria-label="More options"
                          className="size-7.5 rounded-full border border-white/25 bg-black/40 text-white hover:bg-black/60 backdrop-blur-md flex items-center justify-center cursor-pointer"
                        >
                          <MoreHorizontal className="size-4" />
                        </button>
                        {isMenuOpen && (
                          <div className="absolute right-0 mt-1.5 w-48 rounded-2xl border border-bord-pr bg-bg-pr py-1 shadow-xl text-lab-pr z-30">
                            <Link
                              href={`/@${m.user.username}`}
                              className="flex items-center gap-2 px-3 py-2 text-cap-l hover:bg-fill-qt"
                            >
                              <UserIcon className="size-3.5" /> View profile
                            </Link>
                            <button
                              type="button"
                              onClick={() => void handleUnmatch(m.userId, false)}
                              className="w-full flex items-center gap-2 px-3 py-2 text-cap-l hover:bg-fill-qt cursor-pointer"
                            >
                              <HeartOff className="size-3.5" /> Unmatch
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleUnmatch(m.userId, true)}
                              className="w-full flex items-center gap-2 px-3 py-2 text-cap-l text-red-900 hover:bg-fill-qt cursor-pointer"
                            >
                              <Ban className="size-3.5" /> Unmatch &amp; Block
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col p-3.5">
                        <p className="flex items-center gap-1.5 text-[11px] text-white/85">
                          <span
                            className={cn(
                              'size-1.5 rounded-full shrink-0',
                              m.online ? 'bg-emerald-400' : 'bg-white/40'
                            )}
                          />
                          {m.online ? 'Active' : 'Offline'}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1 min-w-0">
                          <Link
                            href={`/@${m.user.username}`}
                            className="truncate text-par-m font-bold text-white hover:underline"
                          >
                            {fullName}
                            {m.age ? <span className="font-normal">, {m.age}</span> : null}
                          </Link>
                          {m.user.verified && <VerifiedBadge size={15} />}
                        </div>
                        <p className="text-[11px] text-white/75 truncate">
                          Matched {formatRelativeTime(m.matchedAt, locale)}
                        </p>
                        {m.city && (
                          <span className="mt-1.5 inline-flex self-start items-center gap-1 rounded-full border border-white/20 bg-white/15 px-2 py-0.5 text-[10px] backdrop-blur-md">
                            <MapPin className="size-2.5 shrink-0" />
                            <span className="truncate">{m.city}</span>
                          </span>
                        )}
                        <div className="mt-3 flex justify-center">
                          <Link
                            href={m.chatId ? `/messenger/c/${m.chatId}` : `/@${m.user.username}`}
                            aria-label={`Message ${fullName}`}
                            className="size-11 rounded-full bg-gradient-to-b from-fuchsia-400 to-violet-600 text-white shadow-lg shadow-violet-600/40 flex items-center justify-center hover:scale-110 transition-transform"
                          >
                            <MessageCircle className="size-5 fill-current" />
                          </Link>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )
          ) : (
            /* MY PROFILE TAB */
            renderProfileForm(false)
          )}
        </div>
      </div>

      {/* Direct Icebreaker Note Modal */}
      <Modal
        open={Boolean(icebreakerTarget)}
        onClose={() => setIcebreakerTarget(null)}
        title={`Send a note to ${icebreakerTarget?.user.firstName || ''}`}
        description="Your note will be delivered alongside your Like."
        maxWidthClass="max-w-md"
      >
        {icebreakerTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const target = icebreakerTarget;
              const msg = icebreakerText.trim();
              setIcebreakerTarget(null);
              await performSwipe(target, 'like', msg);
            }}
            className="space-y-4"
          >
            <div className="flex items-center gap-3 rounded-2xl bg-fill-qt/60 p-3">
              <Avatar
                src={icebreakerTarget.photos[0] || icebreakerTarget.user.avatar}
                alt={icebreakerTarget.user.username}
                size="sm"
              />
              <div className="min-w-0">
                <p className="text-par-s font-bold text-lab-pr truncate">
                  {icebreakerTarget.user.firstName} {icebreakerTarget.user.lastName}
                </p>
                <p className="text-cap-s text-lab-sc truncate">@{icebreakerTarget.user.username}</p>
              </div>
            </div>
            <Textarea
              label="Your icebreaker message"
              value={icebreakerText}
              onChange={(e) => setIcebreakerText(e.target.value)}
              placeholder="Say something memorable..."
              rows={3}
              maxLength={350}
              required
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setIcebreakerTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={!icebreakerText.trim()}>
                <Send className="size-4" /> Send Like &amp; Note
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* "It's a Match!" Celebration Modal (Social-Node ajax.dating.match.ejs parity) */}
      <Modal
        open={Boolean(matchCelebration)}
        onClose={() => setMatchCelebration(null)}
        maxWidthClass="max-w-sm"
      >
        {matchCelebration && (
          <div className="flex flex-col items-center text-center gap-5 py-3">
            <div className="flex items-center justify-center">
              <Avatar
                src={user?.avatar}
                alt={user?.username || 'You'}
                size="xl"
                className="!size-22 ring-4 ring-bg-pr shadow-lg"
              />
              <Avatar
                src={matchCelebration.photo}
                alt={matchCelebration.name}
                size="xl"
                className="-ml-5 !size-22 ring-4 ring-bg-pr shadow-lg"
              />
            </div>
            <div>
              <h2 className="text-title-2 font-bold text-brand-900">It&apos;s a Match!</h2>
              <p className="mt-1 text-par-s text-lab-sc">
                You and <strong className="text-lab-pr">{matchCelebration.name}</strong> liked each
                other.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5 w-full">
              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                onClick={() => setMatchCelebration(null)}
              >
                Keep Swiping
              </Button>
              <Button
                type="button"
                variant="primary"
                className="flex-1"
                onClick={() => {
                  const cid = matchCelebration.chatId;
                  setMatchCelebration(null);
                  if (cid) router.push(`/messenger/c/${cid}`);
                  else setTab('matches');
                }}
              >
                <MessageCircle className="size-4" /> Message
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {reportTargetId && (
        <ReportModal
          open={Boolean(reportTargetId)}
          onClose={() => setReportTargetId(null)}
          targetType="user"
          targetId={reportTargetId}
        />
      )}
    </AppShell>
  );
}
