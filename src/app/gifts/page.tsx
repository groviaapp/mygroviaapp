'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  CalendarClock,
  CheckCircle2,
  Crown,
  Filter,
  Gift,
  LayoutGrid,
  Lock,
  Search,
  Send,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { BackButton } from '@/components/ui/back-button';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Modal } from '@/components/ui/modal';
import { SystemEmblemBadge, SystemEmblemBadgeList } from '@/components/ui/emblem-badge';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';
import { formatLocalizedDate, formatRelativeTime } from '@/lib/i18n';
import type {
  ComputedAchievementBadge,
  GiftCatalogItem,
  MeritCatalogItem,
  MeritLevelInfo,
  SystemBadgeDef,
} from '@/lib/merits';

interface UserStub {
  id?: string;
  _id?: string;
  username: string;
  firstName: string;
  lastName: string;
  avatar?: string;
  verified?: boolean;
}

interface LeaderboardEntry {
  user: {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified: boolean;
  };
  totalPoints: number;
  awardsCount: number;
  level: MeritLevelInfo;
  systemBadges: SystemBadgeDef[];
  topMerits: MeritCatalogItem[];
}

interface EarnedMeritGroup {
  code: string;
  name: string;
  emoji: string;
  imageUrl?: string;
  pointsEach: number;
  count: number;
  totalPoints: number;
  latestNote: string;
  latestAt: string;
}

interface MySummaryPayload {
  user: UserStub;
  totalPoints: number;
  awardsCount: number;
  meritsGivenCount: number;
  giftsSentCount: number;
  giftsReceivedCount: number;
  balance: {
    max: number;
    remaining: number;
    sent: number;
    received: number;
    percent: number;
  };
  level: MeritLevelInfo;
  systemBadges: SystemBadgeDef[];
  earnedMerits: EarnedMeritGroup[];
  badges: ComputedAchievementBadge[];
  unlockedBadgesCount: number;
}

interface GiftsPayload {
  currency: string;
  cycle: { startDate: string; endDate: string };
  gifts: GiftCatalogItem[];
  merits: MeritCatalogItem[];
  allSystemBadges: SystemBadgeDef[];
  mySummary: MySummaryPayload | null;
  leaderboard: LeaderboardEntry[];
  recentGifts: Array<{
    id: string;
    giftName: string;
    giftEmoji: string;
    amount: number;
    currency: string;
    message: string;
    sender?: UserStub;
    recipient?: UserStub;
    createdAt: string;
  }>;
  recentMerits: Array<{
    id: string;
    badgeCode: string;
    badgeName: string;
    badgeEmoji: string;
    imageUrl?: string;
    points: number;
    note: string;
    sender?: UserStub;
    recipient?: UserStub;
    createdAt: string;
  }>;
}

export default function GiftsAndMeritsPage() {
  const router = useRouter();
  const { user, locale } = useApp();
  const { success, error } = useToast();

  const [data, setData] = useState<GiftsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  // Social-Node merits.ejs filters
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [appliedFilters, setAppliedFilters] = useState({
    category: 'all',
    startDate: '',
    endDate: '',
  });

  // Lower feed section switcher
  const [sectionTab, setSectionTab] = useState<'recent' | 'badges' | 'gifts'>('recent');

  // Social-Node ajax.merits.publisher.ejs Send Merit / Gift Modal
  const [publisherOpen, setPublisherOpen] = useState(false);
  const [publisherMode, setPublisherMode] = useState<'award_merit' | 'send_gift'>('award_merit');
  const [selectedRecipients, setSelectedRecipients] = useState<UserStub[]>([]);
  const [recipientQuery, setRecipientQuery] = useState('');
  const [recipientResults, setRecipientResults] = useState<UserStub[]>([]);
  const [searchingRecipients, setSearchingRecipients] = useState(false);
  const [selectedCode, setSelectedCode] = useState('collaboration');
  const [noteText, setNoteText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Support deep links like /gifts?to=username&mode=award_merit
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const toParam = (sp.get('to') || '').trim().replace(/^@/, '');
    const modeParam = sp.get('mode');
    if (toParam) {
      setSelectedRecipients([
        { username: toParam, firstName: toParam, lastName: '' },
      ]);
      setPublisherOpen(true);
    }
    if (modeParam === 'send_gift') {
      setPublisherMode('send_gift');
      setSelectedCode('coffee');
    }
  }, []);

  const loadData = useCallback(
    async (filters = appliedFilters) => {
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (filters.category && filters.category !== 'all') qs.set('category', filters.category);
        if (filters.startDate) qs.set('startDate', filters.startDate);
        if (filters.endDate) qs.set('endDate', filters.endDate);
        const query = qs.toString();
        const res = await apiFetch<GiftsPayload>(`/gifts${query ? `?${query}` : ''}`);
        setData(res);
      } catch {
        setData(null);
      } finally {
        setLoading(false);
      }
    },
    [appliedFilters]
  );

  useEffect(() => {
    void loadData(appliedFilters);
  }, [appliedFilters, loadData]);

  // Live recipient search inside Send Merit modal
  useEffect(() => {
    const clean = recipientQuery.trim().replace(/^@/, '');
    if (!publisherOpen || clean.length < 2) {
      setRecipientResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingRecipients(true);
      try {
        const res = await apiFetch<{ users?: UserStub[] }>(
          `/search?type=users&q=${encodeURIComponent(clean)}&limit=6`
        );
        const already = new Set(selectedRecipients.map((r) => r.username.toLowerCase()));
        const list = (res?.users || []).filter(
          (u) => u.username !== user?.username && !already.has(u.username.toLowerCase())
        );
        setRecipientResults(list);
      } catch {
        setRecipientResults([]);
      } finally {
        setSearchingRecipients(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [recipientQuery, publisherOpen, selectedRecipients, user?.username]);

  function handleApplyFilter(e: React.FormEvent) {
    e.preventDefault();
    setAppliedFilters({ category: categoryFilter, startDate, endDate });
  }

  function handleResetFilter() {
    setCategoryFilter('all');
    setStartDate('');
    setEndDate('');
    setAppliedFilters({ category: 'all', startDate: '', endDate: '' });
  }

  function openPublisher(mode: 'award_merit' | 'send_gift') {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    setPublisherMode(mode);
    setSelectedCode(
      mode === 'send_gift'
        ? data?.gifts?.[0]?.code || 'coffee'
        : data?.merits?.[0]?.code || 'collaboration'
    );
    setPublisherOpen(true);
  }

  async function handlePublishSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    const targets =
      selectedRecipients.length > 0
        ? selectedRecipients.map((r) => r.username)
        : recipientQuery.trim()
          ? [recipientQuery.trim().replace(/^@/, '')]
          : [];
    if (targets.length === 0) {
      error('Please select at least one person');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/gifts', {
        method: 'POST',
        json: {
          action: publisherMode,
          recipientUsernames: publisherMode === 'award_merit' ? targets : [targets[0]],
          recipientUsername: targets[0],
          code: selectedCode,
          message: noteText.trim(),
        },
      });
      success(
        publisherMode === 'send_gift'
          ? `Virtual gift sent to @${targets[0]}!`
          : `Merit sent to ${targets.map((t) => `@${t}`).join(', ')}!`
      );
      setPublisherOpen(false);
      setSelectedRecipients([]);
      setRecipientQuery('');
      setNoteText('');
      await loadData(appliedFilters);
    } catch (err) {
      error('Could not send', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  }

  const hasActiveFilter =
    appliedFilters.category !== 'all' ||
    Boolean(appliedFilters.startDate) ||
    Boolean(appliedFilters.endDate);
  const summary = data?.mySummary || null;
  const rankedUsers = data?.leaderboard || [];
  const unlockedSystemCodes = new Set((summary?.systemBadges || []).map((b) => b.code));

  return (
    <AppShell hideRightRail hideMobileHeader>
      <div className="mx-auto w-full max-w-5xl pb-12">
        {/* Sticky Mobile/Desktop Subheader */}
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BackButton fallbackHref="/" label="Back" />
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Merits &amp; Badges</h1>
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={() => openPublisher('award_merit')}
              className="border-0 bg-gradient-to-r from-orange-500 to-amber-500 text-white hover:from-orange-600 hover:to-amber-500 shadow-sm shadow-orange-500/20"
            >
              <Star className="h-4 w-4" />
              <span>Send Merit</span>
            </Button>
          </div>
        </div>

        <div className="px-4 pt-5 space-y-6">
          {/* Social-Node Nova Page Heading Banner (__page_header.tpl) */}
          <div className="relative overflow-hidden rounded-3xl border border-bord-pr bg-gradient-to-br from-orange-500/12 via-bg-pr to-amber-400/10 px-5 py-5 sm:px-7 sm:py-6 flex items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <h2 className="text-title-2 sm:text-title-1 font-bold text-lab-pr tracking-tight">
                Merits
              </h2>
              <p className="text-par-s sm:text-par-m text-lab-sc max-w-lg">
                Celebrate the people who inspire our community
              </p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/merits/merits_header.svg"
              alt="Merits"
              className="h-16 w-16 sm:h-20 sm:w-20 shrink-0 object-contain"
            />
          </div>

          {/* Exact Social-Node 2-Column Layout (merits.ejs) */}
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
            {/* LEFT COLUMN: Filters + 3-Place Podium + Ranking List + Activity/Badges */}
            <div className="flex min-w-0 flex-col gap-6">
              {/* Filter Bar Card (merits.ejs:16-43) */}
              <form
                onSubmit={handleApplyFilter}
                className="rounded-3xl border border-bord-pr bg-bg-pr p-4 sm:p-5"
              >
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                  <div className="flex items-center gap-2 h-10 rounded-xl border border-bord-pr bg-input-pr px-3 min-w-0">
                    <LayoutGrid className="size-4 shrink-0 text-lab-tr" />
                    <select
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      aria-label="Category"
                      className="w-full min-w-0 bg-transparent text-par-s text-lab-pr outline-hidden cursor-pointer"
                    >
                      <option value="all">All Categories</option>
                      {(data?.merits || []).map((m) => (
                        <option key={m.code} value={m.code}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex items-center gap-2 h-10 rounded-xl border border-bord-pr bg-input-pr px-3 min-w-0">
                    <span className="shrink-0 text-cap-l text-lab-tr">From</span>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full min-w-0 bg-transparent text-par-s text-lab-pr outline-hidden"
                    />
                  </label>

                  <label className="flex items-center gap-2 h-10 rounded-xl border border-bord-pr bg-input-pr px-3 min-w-0">
                    <span className="shrink-0 text-cap-l text-lab-tr">To</span>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full min-w-0 bg-transparent text-par-s text-lab-pr outline-hidden"
                    />
                  </label>

                  <div className="flex gap-2">
                    <Button type="submit" size="md" variant="primary" className="grow rounded-xl h-10">
                      <Filter className="size-4" />
                      <span>Filter</span>
                    </Button>
                    {hasActiveFilter && (
                      <Button
                        type="button"
                        size="icon"
                        variant="secondary"
                        onClick={handleResetFilter}
                        aria-label="Reset filters"
                        title="Reset"
                        className="size-10 rounded-xl shrink-0"
                      >
                        <X className="size-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </form>

              {loading ? (
                <div className="space-y-4 animate-pulse">
                  <div className="grid grid-cols-3 items-end gap-3">
                    <div className="h-44 rounded-3xl bg-fill-qt" />
                    <div className="h-52 rounded-3xl bg-fill-qt" />
                    <div className="h-44 rounded-3xl bg-fill-qt" />
                  </div>
                  <div className="h-40 rounded-3xl bg-fill-qt" />
                </div>
              ) : rankedUsers.length > 0 ? (
                <>
                  {/* Exact Social-Node 3-Place Podium ([2, 1, 3] order, merits.ejs:47-88) */}
                  <div className="grid grid-cols-3 items-end gap-2 sm:gap-4">
                    {[2, 1, 3].map((place) => {
                      const ranked = rankedUsers[place - 1];
                      if (!ranked) return <span key={place} />;

                      const podiumTone =
                        place === 1
                          ? 'from-amber-300/45 via-amber-100/30 to-bg-pr dark:via-amber-300/10'
                          : place === 2
                            ? 'from-slate-300/50 via-slate-100/30 to-bg-pr dark:via-slate-300/10'
                            : 'from-orange-300/45 via-orange-100/30 to-bg-pr dark:via-orange-300/10';
                      const medalTone =
                        place === 1
                          ? 'from-amber-300 to-amber-500 text-amber-950'
                          : place === 2
                            ? 'from-slate-200 to-slate-400 text-slate-800'
                            : 'from-orange-300 to-orange-600 text-white';
                      const ringTone =
                        place === 1
                          ? 'ring-amber-400'
                          : place === 2
                            ? 'ring-slate-300'
                            : 'ring-orange-400';

                      const fullName =
                        `${ranked.user.firstName} ${ranked.user.lastName}`.trim() ||
                        `@${ranked.user.username}`;

                      return (
                        <Link
                          key={ranked.user.id}
                          href={`/@${ranked.user.username}`}
                          className={`group relative flex min-w-0 flex-col items-center rounded-3xl border border-bord-pr bg-gradient-to-b ${podiumTone} px-2 text-center transition-shadow hover:shadow-md sm:px-4 ${
                            place === 1 ? 'pb-6 pt-8 sm:pb-8 sm:pt-10' : 'pb-5 pt-6'
                          }`}
                        >
                          {place === 1 && (
                            <Crown className="absolute top-2 size-6 text-amber-500 sm:top-3 sm:size-7" />
                          )}

                          <span className="relative mt-2">
                            <Avatar
                              src={ranked.user.avatar}
                              alt={ranked.user.username}
                              size={place === 1 ? 'xl' : 'lg'}
                              className={`${
                                place === 1 ? '!size-16 sm:!size-24' : '!size-14 sm:!size-20'
                              } ring-4 ${ringTone} ring-offset-2 ring-offset-bg-pr`}
                            />
                            <span
                              className={`absolute -bottom-2 left-1/2 flex size-7 -translate-x-1/2 items-center justify-center rounded-full bg-gradient-to-br ${medalTone} text-xs font-bold tabular-nums ring-2 ring-bg-pr`}
                            >
                              {place}
                            </span>
                          </span>

                          <span className="mt-4 flex min-w-0 max-w-full items-center justify-center gap-1">
                            <span
                              className="truncate text-par-s font-semibold text-lab-pr group-hover:text-brand-900 sm:text-par-m"
                              title={fullName}
                            >
                              {fullName}
                            </span>
                            {ranked.systemBadges.length > 0 && (
                              <SystemEmblemBadgeList
                                badges={ranked.systemBadges}
                                size={15}
                                max={2}
                                className="max-sm:hidden"
                              />
                            )}
                          </span>

                          <span className="mt-2 inline-flex items-center gap-1 rounded-xl bg-bg-pr/85 px-2.5 py-1 text-cap-s font-semibold text-lab-pr tabular-nums shadow-xs border border-bord-tr/60">
                            <Award className="size-3.5 text-brand-900" />
                            <span>{ranked.awardsCount}</span>
                            <span className="hidden font-normal text-lab-sc sm:inline">Merits</span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>

                  {/* Ranking List (#4+, merits.ejs:91-116) */}
                  {rankedUsers.length > 3 && (
                    <ol className="flex flex-col gap-1.5 rounded-3xl border border-bord-pr bg-bg-pr p-2 sm:p-3">
                      {rankedUsers.slice(3).map((ranked, i) => {
                        const rankNum = i + 4;
                        const fullName =
                          `${ranked.user.firstName} ${ranked.user.lastName}`.trim() ||
                          `@${ranked.user.username}`;
                        return (
                          <li key={ranked.user.id}>
                            <Link
                              href={`/@${ranked.user.username}`}
                              className="group flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-fill-qt/60"
                            >
                              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-fill-qt text-par-s font-bold tabular-nums text-lab-sc group-hover:bg-bg-pr">
                                {rankNum}
                              </span>
                              <Avatar
                                src={ranked.user.avatar}
                                alt={ranked.user.username}
                                size="sm"
                                className="!size-11 shrink-0"
                              />
                              <span className="flex min-w-0 grow items-center gap-1.5">
                                <span className="truncate font-semibold text-par-n text-lab-pr group-hover:text-brand-900">
                                  {fullName}
                                </span>
                                <SystemEmblemBadgeList
                                  badges={ranked.systemBadges}
                                  size={16}
                                  max={3}
                                />
                              </span>
                              <span className="flex shrink-0 items-center gap-1 rounded-xl bg-brand-900/10 px-2.5 py-1 text-par-s font-semibold text-brand-900 tabular-nums">
                                <Award className="size-4" />
                                {ranked.awardsCount}
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </>
              ) : (
                <div className="rounded-3xl border border-bord-pr bg-bg-pr p-6">
                  <EmptyState
                    icon={Trophy}
                    title="No merits yet"
                    description="Be the first to appreciate someone who inspires you"
                    action={
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => openPublisher('award_merit')}
                      >
                        <Star className="size-4" /> Send First Merit
                      </Button>
                    }
                  />
                </div>
              )}

              {/* Community Merits Feed / System & Milestone Badges / Virtual Gifts */}
              <div className="rounded-3xl border border-bord-pr bg-bg-pr overflow-hidden">
                <div className="flex items-center gap-1 border-b border-bord-pr px-3 pt-2 overflow-x-auto hidden-scroll">
                  {[
                    { key: 'recent', label: 'Recent Merits' },
                    { key: 'badges', label: 'Badges & Achievements' },
                    { key: 'gifts', label: 'Virtual Gifts' },
                  ].map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setSectionTab(t.key as 'recent' | 'badges' | 'gifts')}
                      className={`relative px-3.5 py-2.5 text-par-s font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        sectionTab === t.key ? 'text-lab-pr' : 'text-lab-sc hover:text-lab-pr'
                      }`}
                    >
                      {t.label}
                      {sectionTab === t.key && (
                        <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-brand-900" />
                      )}
                    </button>
                  ))}
                </div>

                <div className="p-4">
                  {sectionTab === 'recent' ? (
                    (data?.recentMerits?.length || 0) === 0 ? (
                      <p className="py-8 text-center text-par-s text-lab-sc">
                        No recent merits awarded yet. Click &ldquo;Send Merit&rdquo; to celebrate a community member!
                      </p>
                    ) : (
                      <div className="divide-y divide-bord-tr">
                        {data?.recentMerits.map((m) => (
                          <div key={m.id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                            {m.imageUrl ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={m.imageUrl}
                                alt={m.badgeName}
                                className="size-11 rounded-xl object-contain shrink-0 bg-fill-qt/50 p-1"
                              />
                            ) : (
                              <span className="size-11 rounded-xl bg-fill-qt flex items-center justify-center text-2xl shrink-0">
                                {m.badgeEmoji}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-par-s text-lab-pr">
                                <Link
                                  href={`/@${m.sender?.username || ''}`}
                                  className="font-bold hover:underline"
                                >
                                  @{m.sender?.username || 'member'}
                                </Link>{' '}
                                sent <span className="font-semibold text-orange-600 dark:text-orange-400">{m.badgeName}</span>{' '}
                                to{' '}
                                <Link
                                  href={`/@${m.recipient?.username || ''}`}
                                  className="font-bold hover:underline"
                                >
                                  @{m.recipient?.username || 'member'}
                                </Link>
                              </p>
                              {m.note && (
                                <p className="text-cap-l text-lab-sc mt-1 rounded-xl bg-fill-qt/50 px-3 py-2">
                                  &ldquo;{m.note}&rdquo;
                                </p>
                              )}
                              <p className="text-cap-s text-lab-tr mt-1">
                                {formatRelativeTime(m.createdAt, locale)}
                              </p>
                            </div>
                            <Badge variant="brand" className="shrink-0">
                              +{m.points} pts
                            </Badge>
                          </div>
                        ))}
                      </div>
                    )
                  ) : sectionTab === 'badges' ? (
                    <div className="space-y-5">
                      {/* Official Social-Node System Emblem Badges */}
                      <div className="space-y-2.5">
                        <h3 className="text-par-s font-bold uppercase tracking-wider text-lab-sc">
                          System Emblem Badges
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {(data?.allSystemBadges || []).map((sb) => {
                            const unlocked = unlockedSystemCodes.has(sb.code);
                            return (
                              <div
                                key={sb.code}
                                className={`rounded-2xl border p-3 flex items-center gap-3 ${
                                  unlocked
                                    ? 'border-brand-900/35 bg-brand-900/5'
                                    : 'border-bord-pr bg-bg-pr opacity-70'
                                }`}
                              >
                                <div className="size-10 rounded-xl bg-fill-qt/60 flex items-center justify-center shrink-0">
                                  <SystemEmblemBadge
                                    badge={sb}
                                    size={24}
                                    className={unlocked ? '' : 'grayscale opacity-60'}
                                  />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="text-par-s font-bold text-lab-pr truncate">
                                      {sb.label}
                                    </p>
                                    {unlocked ? (
                                      <CheckCircle2 className="size-4 text-green-600 shrink-0" />
                                    ) : (
                                      <Lock className="size-3.5 text-lab-tr shrink-0" />
                                    )}
                                  </div>
                                  <p className="text-cap-s text-lab-sc truncate">
                                    {sb.description}
                                  </p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Core Social-Node Merit Category Badges */}
                      <div className="space-y-2.5">
                        <h3 className="text-par-s font-bold uppercase tracking-wider text-lab-sc">
                          Merit Categories
                        </h3>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          {(data?.merits || []).slice(0, 4).map((m) => {
                            const earned = summary?.earnedMerits.find((e) => e.code === m.code);
                            return (
                              <div
                                key={m.code}
                                className="rounded-2xl border border-bord-pr bg-bg-pr p-3 text-center flex flex-col items-center gap-1.5"
                              >
                                {m.imageUrl ? (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={m.imageUrl}
                                    alt={m.name}
                                    className="size-12 object-contain"
                                  />
                                ) : (
                                  <span className="text-3xl">{m.emoji}</span>
                                )}
                                <p className="text-par-s font-bold text-lab-pr">{m.name}</p>
                                <Badge variant={earned ? 'brand' : 'outline'}>
                                  {earned ? `×${earned.count} earned` : `+${m.points} pts`}
                                </Badge>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Milestone Achievement Badges */}
                      {summary && summary.badges.length > 0 && (
                        <div className="space-y-2.5">
                          <h3 className="text-par-s font-bold uppercase tracking-wider text-lab-sc">
                            Milestone Achievements ({summary.unlockedBadgesCount}/{summary.badges.length})
                          </h3>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {summary.badges.map((b) => (
                              <div
                                key={b.code}
                                className={`rounded-2xl border p-3 flex items-start gap-3 ${
                                  b.unlocked
                                    ? 'border-brand-900/35 bg-brand-900/5'
                                    : 'border-bord-pr bg-bg-pr opacity-75'
                                }`}
                              >
                                <div
                                  className={`size-10 rounded-xl flex items-center justify-center text-xl shrink-0 ${
                                    b.unlocked ? 'bg-bg-pr shadow-xs' : 'bg-fill-qt grayscale'
                                  }`}
                                >
                                  {b.emoji}
                                </div>
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="text-par-s font-bold text-lab-pr truncate">
                                      {b.name}
                                    </p>
                                    {b.unlocked ? (
                                      <CheckCircle2 className="size-4 text-green-600 shrink-0" />
                                    ) : (
                                      <Lock className="size-3.5 text-lab-tr shrink-0" />
                                    )}
                                  </div>
                                  <p className="text-cap-s text-lab-sc">{b.description}</p>
                                  <div className="h-1.5 w-full rounded-full bg-fill-qt overflow-hidden">
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        width: `${b.progressPct}%`,
                                        backgroundColor: b.unlocked ? b.accentColor : 'var(--lab-tr)',
                                      }}
                                    />
                                  </div>
                                  <p className="text-[11px] text-lab-tr">{b.progressLabel}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-par-s text-lab-sc">
                          Support creators directly with Wallet Virtual Gifts.
                        </p>
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => openPublisher('send_gift')}
                        >
                          <Gift className="size-4" /> Send Gift
                        </Button>
                      </div>
                      {(data?.recentGifts?.length || 0) === 0 ? (
                        <p className="py-6 text-center text-par-s text-lab-sc">
                          No virtual gifts sent yet.
                        </p>
                      ) : (
                        <div className="divide-y divide-bord-tr">
                          {data?.recentGifts.map((g) => (
                            <div key={g.id} className="py-3 flex items-start gap-3">
                              <span className="size-10 rounded-xl bg-fill-qt flex items-center justify-center text-2xl shrink-0">
                                {g.giftEmoji}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-par-s text-lab-pr">
                                  <Link
                                    href={`/@${g.sender?.username || ''}`}
                                    className="font-bold hover:underline"
                                  >
                                    @{g.sender?.username || 'member'}
                                  </Link>{' '}
                                  sent <span className="font-semibold">{g.giftName}</span> to{' '}
                                  <Link
                                    href={`/@${g.recipient?.username || ''}`}
                                    className="font-bold hover:underline"
                                  >
                                    @{g.recipient?.username || 'member'}
                                  </Link>
                                </p>
                                {g.message && (
                                  <p className="text-cap-l text-lab-sc mt-0.5">&ldquo;{g.message}&rdquo;</p>
                                )}
                              </div>
                              <Badge variant="outline" className="shrink-0">
                                {g.currency} {g.amount.toLocaleString()}
                              </Badge>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT STICKY ASIDE: Exact Social-Node Nova Merits Balance + Current Cycle + Your Badges */}
            <aside className="flex flex-col gap-5 lg:sticky lg:top-20 lg:self-start">
              {/* Orange/Amber Merits Balance Card (__merits_balance.ejs) */}
              <div className="relative overflow-hidden rounded-3xl border border-bord-pr bg-gradient-to-br from-orange-500/15 via-bg-pr to-amber-400/15 p-5">
                <span
                  className="pointer-events-none absolute -right-14 -top-14 size-44 rounded-full bg-orange-400/25 blur-3xl"
                  aria-hidden="true"
                />
                <span
                  className="pointer-events-none absolute -bottom-16 -left-12 size-40 rounded-full bg-amber-300/20 blur-3xl"
                  aria-hidden="true"
                />

                <div className="relative flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/merits/merits_module.svg"
                    alt="Merits"
                    className="size-12 shrink-0 object-contain"
                  />
                  <div className="min-w-0">
                    <h2 className="text-par-l font-bold text-lab-pr">Merits</h2>
                    <p className="text-cap-s text-lab-sc">Reward people who inspire you</p>
                  </div>
                </div>

                {summary ? (
                  <>
                    <div className="relative mt-4 rounded-2xl bg-bg-pr/80 p-4 shadow-xs backdrop-blur-sm border border-bord-tr/60">
                      <div className="flex items-end justify-between gap-3">
                        <div className="min-w-0">
                          <span className="block text-cap-s text-lab-sc">Merits left</span>
                          <span className="mt-0.5 block text-title-1 font-bold leading-none text-lab-pr tabular-nums">
                            {summary.balance.remaining}
                            <span className="text-par-s font-medium text-lab-tr">
                              {' '}
                              / {summary.balance.max}
                            </span>
                          </span>
                        </div>
                        <Award className="size-6 shrink-0 text-orange-500" />
                      </div>

                      <div
                        className="mt-3 h-2 w-full rounded-full bg-orange-500/15 overflow-hidden"
                        role="progressbar"
                        aria-valuenow={summary.balance.percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-300"
                          style={{ width: `${summary.balance.percent}%` }}
                        />
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 text-cap-s">
                        <div className="flex items-center gap-1.5 text-lab-sc">
                          <ArrowUpRight className="size-4 text-orange-500 shrink-0" />
                          <span>Sent</span>
                          <span className="ml-auto font-bold text-lab-pr tabular-nums">
                            {summary.balance.sent}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 border-l border-bord-pr pl-2 text-lab-sc">
                          <ArrowDownLeft className="size-4 text-green-600 shrink-0" />
                          <span>Received</span>
                          <span className="ml-auto font-bold text-lab-pr tabular-nums">
                            {summary.balance.received}
                          </span>
                        </div>
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="md"
                      disabled={summary.balance.remaining <= 0}
                      onClick={() => openPublisher('award_merit')}
                      className="relative mt-4 w-full rounded-xl border-0 bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-md shadow-orange-500/25 hover:from-orange-600 hover:to-amber-500"
                    >
                      <Star className="size-4.5" />
                      <span>Send Merit</span>
                    </Button>
                  </>
                ) : (
                  <div className="relative mt-4 space-y-3">
                    <p className="text-par-s text-lab-sc">
                      Sign in to check your monthly merit balance and award merits to others.
                    </p>
                    <Link href="/auth/login" className="block">
                      <Button size="md" variant="primary" className="w-full rounded-xl">
                        Sign in
                      </Button>
                    </Link>
                  </div>
                )}
              </div>

              {/* Current Cycle Card (merits.ejs:134-152) */}
              {data?.cycle && (
                <div className="rounded-3xl border border-bord-pr bg-bg-pr p-5">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-fill-qt text-lab-pr">
                      <CalendarClock className="size-5" />
                    </span>
                    <h2 className="text-par-l font-bold text-lab-pr">Current Cycle</h2>
                  </div>
                  <dl className="mt-4 flex flex-col gap-2 text-par-s">
                    <div className="flex items-center justify-between gap-3 rounded-2xl bg-fill-qt/60 px-4 py-3">
                      <dt className="text-lab-sc">Started</dt>
                      <dd className="font-semibold text-lab-pr tabular-nums">
                        {formatLocalizedDate(data.cycle.startDate, locale)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-2xl bg-fill-qt/60 px-4 py-3">
                      <dt className="text-lab-sc">Resets</dt>
                      <dd className="font-semibold text-lab-pr tabular-nums">
                        {formatLocalizedDate(data.cycle.endDate, locale)}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              {/* Compact Your System Badges Card */}
              {summary && (
                <div className="rounded-3xl border border-bord-pr bg-bg-pr p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-par-l font-bold text-lab-pr">Your Badges</h2>
                    <Badge variant="brand">Lv.{summary.level.tier} {summary.level.name}</Badge>
                  </div>
                  {summary.systemBadges.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {summary.systemBadges.map((b) => (
                        <div
                          key={b.code}
                          className="inline-flex items-center gap-1.5 rounded-full border border-bord-pr bg-fill-qt/50 px-2.5 py-1 text-cap-s font-semibold text-lab-pr"
                        >
                          <SystemEmblemBadge badge={b} size={16} />
                          <span>{b.label}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-cap-l text-lab-sc">
                      Earn merits or verify your account to unlock official Grovia badges.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => setSectionTab('badges')}
                    className="text-cap-l font-semibold text-brand-900 hover:underline cursor-pointer"
                  >
                    View all badges &amp; progress →
                  </button>
                </div>
              )}
            </aside>
          </div>
        </div>
      </div>

      {/* Exact Social-Node Nova Send Merit / Gift Modal (ajax.merits.publisher.ejs) */}
      <Modal
        open={publisherOpen}
        onClose={() => setPublisherOpen(false)}
        title={publisherMode === 'award_merit' ? 'Send Merit' : 'Send Virtual Gift'}
        description="Celebrate the people who inspire our community"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handlePublishSubmit} className="space-y-4">
          {/* Switch between Send Merit (free) & Virtual Gift (Wallet) */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setPublisherMode('award_merit');
                setSelectedCode(data?.merits?.[0]?.code || 'collaboration');
              }}
              className={`rounded-xl border px-3 py-2 text-par-s font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                publisherMode === 'award_merit'
                  ? 'border-orange-500 bg-orange-500/10 text-orange-600 dark:text-orange-400'
                  : 'border-bord-pr text-lab-sc hover:bg-fill-qt'
              }`}
            >
              <Award className="size-4" />
              <span>Send Merit</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPublisherMode('send_gift');
                setSelectedCode(data?.gifts?.[0]?.code || 'coffee');
              }}
              className={`rounded-xl border px-3 py-2 text-par-s font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                publisherMode === 'send_gift'
                  ? 'border-brand-900 bg-brand-900/10 text-brand-900'
                  : 'border-bord-pr text-lab-sc hover:bg-fill-qt'
              }`}
            >
              <Gift className="size-4" />
              <span>Virtual Gift</span>
            </button>
          </div>

          {/* Orange Balance Strip (ajax.merits.publisher.ejs:4-10) */}
          {publisherMode === 'award_merit' && summary && (
            <div className="flex items-center gap-3 rounded-2xl border border-orange-500/20 bg-orange-500/5 p-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-title-2 font-bold tabular-nums text-orange-600 dark:text-orange-400">
                {summary.balance.remaining}
              </span>
              <div className="min-w-0 grow">
                <p className="text-par-s font-bold text-lab-pr">Merits Balance</p>
                <p className="text-cap-s text-lab-sc">
                  {summary.balance.remaining} of {summary.balance.max} merits left this cycle
                </p>
              </div>
            </div>
          )}

          {/* People Tag Picker (ajax.merits.publisher.ejs:12-16) */}
          <div className="space-y-1.5">
            <label className="block text-cap-l font-semibold text-lab-pr">People</label>
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-bord-pr bg-input-pr px-2.5 py-2 focus-within:border-brand-900/60">
              {selectedRecipients.map((r) => (
                <span
                  key={r.username}
                  className="inline-flex items-center gap-1.5 rounded-full bg-fill-sc px-2.5 py-1 text-cap-l font-semibold text-lab-pr"
                >
                  <span>@{r.username}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedRecipients((prev) =>
                        prev.filter((p) => p.username !== r.username)
                      )
                    }
                    className="text-lab-tr hover:text-lab-pr cursor-pointer"
                    aria-label={`Remove ${r.username}`}
                  >
                    <X className="size-3.5" />
                  </button>
                </span>
              ))}
              <input
                type="text"
                value={recipientQuery}
                onChange={(e) => setRecipientQuery(e.target.value)}
                placeholder={
                  selectedRecipients.length === 0 ? 'Search people by name or @username...' : 'Add another...'
                }
                className="flex-1 min-w-[140px] bg-transparent text-par-s text-lab-pr placeholder:text-lab-tr outline-hidden"
              />
            </div>
            <p className="text-cap-s text-lab-sc">
              Select the users to whom you want to send the{' '}
              {publisherMode === 'award_merit' ? 'merit' : 'gift'}
            </p>

            {recipientResults.length > 0 && (
              <div className="rounded-xl border border-bord-pr bg-bg-pr shadow-lg overflow-hidden divide-y divide-bord-tr max-h-44 overflow-y-auto">
                {recipientResults.map((u) => (
                  <button
                    key={u.username}
                    type="button"
                    onClick={() => {
                      setSelectedRecipients((prev) =>
                        publisherMode === 'send_gift' ? [u] : [...prev.slice(0, 4), u]
                      );
                      setRecipientQuery('');
                      setRecipientResults([]);
                    }}
                    className="w-full px-3 py-2 flex items-center gap-2.5 hover:bg-fill-qt/60 text-left cursor-pointer"
                  >
                    <Avatar src={u.avatar} alt={u.username} size="xs" className="!size-8" />
                    <div className="min-w-0 flex-1">
                      <p className="text-par-s font-semibold text-lab-pr truncate">
                        {u.firstName} {u.lastName}
                      </p>
                      <p className="text-cap-s text-lab-sc truncate">@{u.username}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
            {searchingRecipients && (
              <p className="text-cap-s text-lab-tr flex items-center gap-1">
                <Search className="size-3" /> Searching...
              </p>
            )}
          </div>

          {/* Category Visual Picker with Official Social-Node PNG Artwork */}
          <div className="space-y-1.5">
            <label className="block text-cap-l font-semibold text-lab-pr">
              {publisherMode === 'award_merit' ? 'Category' : 'Select Gift'}
            </label>
            <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-0.5">
              {publisherMode === 'award_merit'
                ? (data?.merits || []).map((m) => (
                    <button
                      key={m.code}
                      type="button"
                      onClick={() => setSelectedCode(m.code)}
                      className={`rounded-2xl border p-2.5 text-left flex items-center gap-2.5 cursor-pointer transition-colors ${
                        selectedCode === m.code
                          ? 'border-orange-500 bg-orange-500/8 ring-1 ring-orange-500/20'
                          : 'border-bord-pr bg-bg-pr hover:bg-fill-qt/40'
                      }`}
                    >
                      {m.imageUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={m.imageUrl}
                          alt={m.name}
                          className="size-9 shrink-0 object-contain"
                        />
                      ) : (
                        <span className="text-2xl shrink-0">{m.emoji}</span>
                      )}
                      <div className="min-w-0">
                        <p className="text-par-s font-bold text-lab-pr truncate">{m.name}</p>
                        <p className="text-[11px] font-semibold text-orange-600 dark:text-orange-400">
                          +{m.points} pts
                        </p>
                      </div>
                    </button>
                  ))
                : (data?.gifts || []).map((g) => (
                    <button
                      key={g.code}
                      type="button"
                      onClick={() => setSelectedCode(g.code)}
                      className={`rounded-2xl border p-2.5 text-left flex items-center gap-2.5 cursor-pointer transition-colors ${
                        selectedCode === g.code
                          ? 'border-brand-900 bg-brand-900/8 ring-1 ring-brand-900/20'
                          : 'border-bord-pr bg-bg-pr hover:bg-fill-qt/40'
                      }`}
                    >
                      <span className="text-2xl shrink-0">{g.emoji}</span>
                      <div className="min-w-0">
                        <p className="text-par-s font-bold text-lab-pr truncate">{g.name}</p>
                        <p className="text-[11px] font-semibold text-brand-900">
                          {data?.currency} {g.amount.toLocaleString()}
                        </p>
                      </div>
                    </button>
                  ))}
            </div>
          </div>

          {/* Message (Optional) */}
          <div className="space-y-1.5">
            <label className="block text-cap-l font-semibold text-lab-pr" htmlFor="merit-note">
              Message <span className="font-normal text-lab-tr ml-1">Optional</span>
            </label>
            <textarea
              id="merit-note"
              rows={3}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Write a message..."
              className="w-full rounded-xl border border-bord-pr bg-input-pr px-3 py-2 text-par-s text-lab-pr placeholder:text-lab-tr outline-hidden focus:border-brand-900/60"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-bord-pr pt-4">
            <Button type="button" variant="ghost" onClick={() => setPublisherOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={publisherMode === 'award_merit' && summary?.balance.remaining === 0}
              className={
                publisherMode === 'award_merit'
                  ? 'border-0 bg-gradient-to-r from-orange-500 to-amber-500 text-white hover:from-orange-600 hover:to-amber-500'
                  : ''
              }
            >
              <Send className="size-4" />
              <span>{publisherMode === 'award_merit' ? 'Send Merit' : 'Send Gift'}</span>
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
