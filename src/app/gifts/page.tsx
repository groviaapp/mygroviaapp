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
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Tabs } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  MERIT_CATEGORY_CATALOG,
  SYSTEM_BADGE_CATALOG,
  SystemBadgeIcon,
  SystemBadgeKey,
  UserBadgesRow,
} from '@/components/ui/user-badges';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';
import { cn } from '@/lib/utils';

interface GiftOption {
  code: string;
  name: string;
  emoji: string;
  amount: number;
}

interface MeritOption {
  code: string;
  name: string;
  emoji: string;
  iconSrc: string;
  description: string;
  points: number;
}

interface LeaderboardEntry {
  user: {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified: boolean;
    role?: string;
    badges?: SystemBadgeKey[];
    proPackageName?: string | null;
  };
  totalPoints: number;
  awardsCount: number;
}

interface UserSearchCandidate {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  avatar: string;
  verified?: boolean;
}

interface GiftsPayload {
  currency: string;
  gifts: GiftOption[];
  merits: MeritOption[];
  cycle: {
    startDate: string;
    endDate: string;
  };
  meritsBalance: {
    max: number;
    sent: number;
    received: number;
    remaining: number;
  };
  viewerBadges: SystemBadgeKey[];
  viewerProPackage?: string | null;
  leaderboard: LeaderboardEntry[];
  recentGifts: Array<{
    id: string;
    giftName: string;
    giftEmoji: string;
    amount: number;
    currency: string;
    message: string;
    createdAt: string;
    sender?: { username: string; firstName: string; lastName: string; avatar?: string };
    recipient?: { username: string; firstName: string; lastName: string; avatar?: string };
  }>;
  recentMerits: Array<{
    id: string;
    badgeCode: string;
    badgeName: string;
    badgeEmoji: string;
    iconSrc: string;
    points: number;
    note: string;
    createdAt: string;
    sender?: { username: string; firstName: string; lastName: string; avatar?: string };
    recipient?: { username: string; firstName: string; lastName: string; avatar?: string };
  }>;
}

function formatCycleDate(iso?: string) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function GiftsAndMeritsPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'merits' | 'badges' | 'gifts'>('merits');
  const [data, setData] = useState<GiftsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters matching Social-Node merits.ejs
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');

  // Send Merit modal state (matching Social-Node ajax.merits.publisher.ejs)
  const [meritModalOpen, setMeritModalOpen] = useState(false);
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]);
  const [recipientQuery, setRecipientQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserSearchCandidate[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [selectedMeritCode, setSelectedMeritCode] = useState('collaboration');
  const [meritMessage, setMeritMessage] = useState('');
  const [sendingMerit, setSendingMerit] = useState(false);

  // Virtual Gift form state
  const [giftRecipient, setGiftRecipient] = useState('');
  const [selectedGiftCode, setSelectedGiftCode] = useState('coffee');
  const [giftMessage, setGiftMessage] = useState('');
  const [sendingGift, setSendingGift] = useState(false);

  const loadData = useCallback(
    async (cat = filterCategory, start = filterStartDate, end = filterEndDate) => {
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (cat && cat !== 'all') qs.set('category', cat);
        if (start) qs.set('startDate', start);
        if (end) qs.set('endDate', end);
        const url = qs.toString() ? `/gifts?${qs.toString()}` : '/gifts';
        const res = await apiFetch<GiftsPayload>(url);
        setData(res);
      } catch {
        setData(null);
      } finally {
        setLoading(false);
      }
    },
    [filterCategory, filterStartDate, filterEndDate]
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Pre-open Award Merit modal if navigated with ?award=@username
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const awardTarget = (sp.get('award') || '').replace(/^@/, '').trim().toLowerCase();
    if (awardTarget) {
      setSelectedRecipients([awardTarget]);
      setMeritModalOpen(true);
    }
  }, []);

  // Debounced user search inside Send Merit modal
  useEffect(() => {
    const q = recipientQuery.replace(/^@/, '').trim();
    if (!meritModalOpen || q.length < 1) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingUsers(true);
      try {
        const res = await apiFetch<{ users?: UserSearchCandidate[] }>(
          `/search?type=users&q=${encodeURIComponent(q)}&limit=6`
        );
        const list = Array.isArray(res?.users) ? res.users : [];
        setSearchResults(
          list.filter(
            (u) =>
              u.username !== user?.username &&
              !selectedRecipients.includes(u.username.toLowerCase())
          )
        );
      } catch {
        setSearchResults([]);
      } finally {
        setSearchingUsers(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [recipientQuery, meritModalOpen, selectedRecipients, user?.username]);

  function addRecipient(uname: string) {
    const clean = uname.replace(/^@/, '').trim().toLowerCase();
    if (!clean) return;
    setSelectedRecipients((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    setRecipientQuery('');
    setSearchResults([]);
  }

  function removeRecipient(uname: string) {
    setSelectedRecipients((prev) => prev.filter((u) => u !== uname));
  }

  async function handleSendMerit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    const finalRecipients = [...selectedRecipients];
    if (recipientQuery.trim()) {
      const typed = recipientQuery.replace(/^@/, '').trim().toLowerCase();
      if (typed && !finalRecipients.includes(typed)) finalRecipients.push(typed);
    }
    if (finalRecipients.length === 0) {
      error('Select at least one person to recognize');
      return;
    }

    setSendingMerit(true);
    try {
      await apiFetch('/gifts', {
        method: 'POST',
        json: {
          action: 'award_merit',
          recipientUsernames: finalRecipients,
          code: selectedMeritCode,
          message: meritMessage.trim(),
        },
      });
      success(
        finalRecipients.length > 1
          ? `Merits awarded to ${finalRecipients.length} members!`
          : `Merit awarded to @${finalRecipients[0]}!`
      );
      setMeritModalOpen(false);
      setSelectedRecipients([]);
      setRecipientQuery('');
      setMeritMessage('');
      await loadData();
    } catch (err) {
      error('Could not send merit', err instanceof Error ? err.message : undefined);
    } finally {
      setSendingMerit(false);
    }
  }

  async function handleSendGift(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!giftRecipient.trim()) {
      error('Enter recipient username');
      return;
    }
    setSendingGift(true);
    try {
      await apiFetch('/gifts', {
        method: 'POST',
        json: {
          action: 'send_gift',
          recipientUsername: giftRecipient.trim(),
          code: selectedGiftCode,
          message: giftMessage.trim(),
        },
      });
      success('Virtual gift sent!');
      setGiftMessage('');
      setGiftRecipient('');
      await loadData();
    } catch (err) {
      error('Could not send gift', err instanceof Error ? err.message : undefined);
    } finally {
      setSendingGift(false);
    }
  }

  const meritsList = data?.merits || MERIT_CATEGORY_CATALOG;
  const balance = data?.meritsBalance || { max: 10, sent: 0, received: 0, remaining: 10 };
  const balancePercent =
    balance.max > 0 ? Math.min(100, Math.round((balance.remaining / balance.max) * 100)) : 0;
  const leaderboard = data?.leaderboard || [];
  const hasFilters = Boolean(filterCategory !== 'all' || filterStartDate || filterEndDate);
  const viewerBadgesSet = new Set<SystemBadgeKey>(data?.viewerBadges || []);

  return (
    <AppShell hideMobileHeader>
      <div className="pb-10">
        {/* Sticky Top Header */}
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BackButton fallbackHref="/" label="Back" />
              <div className="flex items-center gap-2.5 min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/assets/merits/merits.svg"
                  alt=""
                  className="size-7 shrink-0 object-contain"
                />
                <div className="min-w-0">
                  <h1 className="text-title-3 font-bold text-lab-pr truncate">Merits &amp; Badges</h1>
                  <p className="text-cap-s text-lab-sc truncate">
                    Celebrate the people who inspire our community
                  </p>
                </div>
              </div>
            </div>

            {user && (
              <Button
                size="sm"
                variant="primary"
                onClick={() => setMeritModalOpen(true)}
                disabled={balance.remaining <= 0}
                className="shrink-0"
              >
                <Star className="size-3.5" />
                <span>Send Merit</span>
              </Button>
            )}
          </div>

          <Tabs
            value={tab}
            onChange={(k) => setTab(k as 'merits' | 'badges' | 'gifts')}
            tabs={[
              { key: 'merits', label: 'Merits' },
              { key: 'badges', label: 'Badges' },
              { key: 'gifts', label: 'Gifts & Activity' },
            ]}
          />
        </div>

        <div className="p-4 space-y-5">
          {tab === 'merits' && (
            <>
              {/* Social-Node Merits Balance Card (__merits_balance.ejs) styled with Grovia tokens */}
              <div className="relative overflow-hidden rounded-3xl border border-bord-pr bg-gradient-to-br from-orange-500/12 via-bg-pr to-amber-400/12 p-4 sm:p-5">
                <div className="relative flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/assets/merits/module_merits.svg"
                      alt="Merits"
                      className="size-12 shrink-0 object-contain"
                    />
                    <div className="min-w-0">
                      <h2 className="text-par-l font-bold text-lab-pr">Merits Balance</h2>
                      <p className="text-cap-l text-lab-sc">
                        Reward people who inspire you each monthly cycle
                      </p>
                    </div>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/merits/merits_trophy.svg"
                    alt=""
                    className="hidden sm:block size-12 shrink-0 object-contain opacity-90"
                  />
                </div>

                <div className="mt-4 rounded-2xl border border-bord-tr bg-bg-pr/85 p-4 backdrop-blur-xs">
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <span className="block text-cap-s text-lab-sc">Merits left this cycle</span>
                      <span className="mt-0.5 block text-title-2 font-bold text-lab-pr tabular-nums leading-none">
                        {balance.remaining}
                        <span className="text-par-s font-medium text-lab-tr"> / {balance.max}</span>
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-cap-l">
                      <span className="inline-flex items-center gap-1 text-lab-sc">
                        <ArrowUpRight className="size-3.5 text-orange-500" />
                        Sent <strong className="text-lab-pr tabular-nums">{balance.sent}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1 text-lab-sc border-l border-bord-pr pl-3">
                        <ArrowDownLeft className="size-3.5 text-emerald-500" />
                        Received{' '}
                        <strong className="text-lab-pr tabular-nums">{balance.received}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-orange-500/15">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-300"
                      style={{ width: `${balancePercent}%` }}
                    />
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-bord-tr/60 text-cap-s text-lab-sc">
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarClock className="size-3.5 text-lab-tr" />
                      Cycle: <strong className="text-lab-pr">{formatCycleDate(data?.cycle?.startDate)}</strong> –{' '}
                      <strong className="text-lab-pr">{formatCycleDate(data?.cycle?.endDate)}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!user) {
                          router.push('/auth/login');
                          return;
                        }
                        setMeritModalOpen(true);
                      }}
                      disabled={Boolean(user && balance.remaining <= 0)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-500 text-white font-semibold px-3.5 py-1.5 text-cap-l shadow-xs transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Star className="size-3.5 fill-current" />
                      <span>Send Merit</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Official Social-Node Merit Categories Strip (Collaboration, Integrity, Quality, Respect) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {meritsList.map((m) => {
                  const selected = filterCategory === m.code;
                  return (
                    <button
                      key={m.code}
                      type="button"
                      onClick={() => {
                        const next = selected ? 'all' : m.code;
                        setFilterCategory(next);
                        void loadData(next, filterStartDate, filterEndDate);
                      }}
                      className={cn(
                        'flex flex-col items-center text-center rounded-2xl border p-3 transition-all cursor-pointer',
                        selected
                          ? 'border-brand-900 bg-brand-900/6 ring-1 ring-brand-900/25'
                          : 'border-bord-pr bg-bg-pr hover:bg-fill-qt/50'
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={m.iconSrc}
                        alt={m.name}
                        className="size-11 object-contain mb-1.5"
                      />
                      <span className="text-par-s font-bold text-lab-pr">{m.name}</span>
                      <span className="text-cap-s text-lab-sc">+{m.points} pts</span>
                    </button>
                  );
                })}
              </div>

              {/* Filter Bar matching Social-Node merits.ejs */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadData(filterCategory, filterStartDate, filterEndDate);
                }}
                className="rounded-2xl border border-bord-pr bg-bg-pr p-3.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2.5 items-end">
                  <div>
                    <label className="block text-cap-s text-lab-sc mb-1">From</label>
                    <input
                      type="date"
                      value={filterStartDate}
                      onChange={(e) => setFilterStartDate(e.target.value)}
                      className="w-full h-9 rounded-xl border border-bord-pr bg-input-pr px-3 text-cap-l text-lab-pr outline-hidden focus:border-brand-900"
                    />
                  </div>
                  <div>
                    <label className="block text-cap-s text-lab-sc mb-1">To</label>
                    <input
                      type="date"
                      value={filterEndDate}
                      onChange={(e) => setFilterEndDate(e.target.value)}
                      className="w-full h-9 rounded-xl border border-bord-pr bg-input-pr px-3 text-cap-l text-lab-pr outline-hidden focus:border-brand-900"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Button type="submit" size="sm" variant="primary" className="flex-1 sm:flex-none h-9">
                      <Filter className="size-3.5" /> Filter
                    </Button>
                    {hasFilters && (
                      <Button
                        type="button"
                        size="icon"
                        variant="secondary"
                        className="h-9 w-9"
                        aria-label="Reset filters"
                        onClick={() => {
                          setFilterCategory('all');
                          setFilterStartDate('');
                          setFilterEndDate('');
                          void loadData('all', '', '');
                        }}
                      >
                        <X className="size-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </form>

              {/* Top-3 Podium & Leaderboard matching Social-Node merits.ejs */}
              {loading ? (
                <div className="space-y-3 animate-pulse">
                  <div className="grid grid-cols-3 gap-3 items-end">
                    <div className="h-44 rounded-3xl bg-fill-qt" />
                    <div className="h-52 rounded-3xl bg-fill-qt" />
                    <div className="h-44 rounded-3xl bg-fill-qt" />
                  </div>
                  <div className="h-28 rounded-3xl bg-fill-qt" />
                </div>
              ) : leaderboard.length === 0 ? (
                <div className="rounded-3xl border border-bord-pr bg-bg-pr p-6">
                  <EmptyState
                    icon={Trophy}
                    title="No merits yet"
                    description="Be the first to recognize someone who inspires our community."
                    action={
                      user ? (
                        <Button size="sm" variant="primary" onClick={() => setMeritModalOpen(true)}>
                          <Star className="size-3.5" /> Send First Merit
                        </Button>
                      ) : undefined
                    }
                  />
                </div>
              ) : (
                <>
                  {/* Podium: #2 | #1 | #3 */}
                  <div className="grid grid-cols-3 items-end gap-2 sm:gap-3.5">
                    {[2, 1, 3].map((place) => {
                      const entry = leaderboard[place - 1];
                      if (!entry) return <div key={place} />;
                      const tone =
                        place === 1
                          ? 'from-amber-400/25 via-amber-200/10 to-bg-pr border-amber-400/40 pt-8 pb-5'
                          : place === 2
                            ? 'from-slate-400/20 via-slate-200/10 to-bg-pr border-bord-pr pt-6 pb-4'
                            : 'from-orange-400/20 via-orange-200/10 to-bg-pr border-bord-pr pt-6 pb-4';
                      const medal =
                        place === 1
                          ? 'from-amber-300 to-amber-500 text-amber-950'
                          : place === 2
                            ? 'from-slate-200 to-slate-400 text-slate-800'
                            : 'from-orange-300 to-orange-600 text-white';
                      const ring =
                        place === 1
                          ? 'ring-amber-400'
                          : place === 2
                            ? 'ring-slate-300'
                            : 'ring-orange-400';
                      const displayName =
                        `${entry.user.firstName} ${entry.user.lastName}`.trim() ||
                        entry.user.username;

                      return (
                        <Link
                          key={entry.user.id}
                          href={`/@${entry.user.username}`}
                          className={cn(
                            'group relative flex min-w-0 flex-col items-center rounded-3xl border bg-gradient-to-b px-2 sm:px-3 text-center transition-shadow hover:shadow-md',
                            tone
                          )}
                        >
                          {place === 1 && (
                            <Crown className="absolute top-2.5 size-5 sm:size-6 text-amber-500" />
                          )}
                          <div className="relative mt-2">
                            <Avatar
                              src={entry.user.avatar}
                              alt={entry.user.username}
                              size={place === 1 ? 'lg' : 'md'}
                              className={cn(
                                'ring-3 ring-offset-2 ring-offset-bg-pr',
                                ring,
                                place === 1 ? '!size-16 sm:!size-20' : '!size-14 sm:!size-16'
                              )}
                            />
                            <span
                              className={cn(
                                'absolute -bottom-2 left-1/2 -translate-x-1/2 flex size-6 items-center justify-center rounded-full bg-gradient-to-br text-[11px] font-bold tabular-nums ring-2 ring-bg-pr',
                                medal
                              )}
                            >
                              {place}
                            </span>
                          </div>
                          <div className="mt-3.5 flex min-w-0 max-w-full items-center justify-center gap-1">
                            <span className="truncate text-cap-l sm:text-par-s font-bold text-lab-pr group-hover:text-brand-900">
                              {displayName}
                            </span>
                            <UserBadgesRow
                              badges={entry.user.badges?.slice(0, 2)}
                              verified={entry.user.verified}
                              size={15}
                            />
                          </div>
                          <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-bg-pr/90 border border-bord-tr px-2.5 py-0.5 text-cap-s font-semibold text-brand-900 tabular-nums">
                            <Award className="size-3.5" />
                            {entry.awardsCount}{' '}
                            <span className="hidden sm:inline font-normal text-lab-sc">
                              ({entry.totalPoints} pts)
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>

                  {/* Ranks #4+ */}
                  {leaderboard.length > 3 && (
                    <ol className="flex flex-col gap-1.5 rounded-3xl border border-bord-pr bg-bg-pr p-2.5">
                      {leaderboard.slice(3).map((entry, idx) => {
                        const rank = idx + 4;
                        const displayName =
                          `${entry.user.firstName} ${entry.user.lastName}`.trim() ||
                          entry.user.username;
                        return (
                          <li key={entry.user.id}>
                            <Link
                              href={`/@${entry.user.username}`}
                              className="group flex items-center gap-3 rounded-2xl px-3 py-2 hover:bg-fill-qt transition-colors"
                            >
                              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-fill-qt text-par-s font-bold text-lab-sc tabular-nums">
                                {rank}
                              </span>
                              <Avatar
                                src={entry.user.avatar}
                                alt={entry.user.username}
                                size="sm"
                                className="!size-10 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="truncate text-par-n font-semibold text-lab-pr group-hover:text-brand-900">
                                    {displayName}
                                  </span>
                                  <UserBadgesRow
                                    badges={entry.user.badges}
                                    verified={entry.user.verified}
                                    size={15}
                                  />
                                </div>
                                <p className="text-cap-s text-lab-sc truncate">
                                  @{entry.user.username}
                                </p>
                              </div>
                              <span className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-brand-900/10 px-2.5 py-1 text-cap-l font-bold text-brand-900 tabular-nums">
                                <Award className="size-3.5" />
                                {entry.awardsCount}
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </>
              )}

              {/* Recent Merit Recognitions */}
              {(data?.recentMerits?.length || 0) > 0 && (
                <div className="space-y-2.5">
                  <h2 className="text-par-m font-bold text-lab-pr px-1">Recent Recognitions</h2>
                  <div className="space-y-2">
                    {data!.recentMerits.slice(0, 10).map((m) => (
                      <div
                        key={m.id}
                        className="rounded-2xl border border-bord-pr bg-bg-pr p-3.5 flex items-start gap-3"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={m.iconSrc}
                          alt={m.badgeName}
                          className="size-10 shrink-0 object-contain"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-par-s text-lab-pr leading-snug">
                            <Link
                              href={m.sender?.username ? `/@${m.sender.username}` : '#'}
                              className="font-bold hover:underline"
                            >
                              @{m.sender?.username || 'member'}
                            </Link>{' '}
                            awarded{' '}
                            <strong className="text-brand-900">{m.badgeName}</strong> to{' '}
                            <Link
                              href={m.recipient?.username ? `/@${m.recipient.username}` : '#'}
                              className="font-bold hover:underline"
                            >
                              @{m.recipient?.username || 'member'}
                            </Link>
                          </p>
                          {m.note && (
                            <p className="text-cap-l text-lab-sc mt-1 break-words">{m.note}</p>
                          )}
                        </div>
                        <Badge variant="brand" className="shrink-0">
                          +{m.points} pts
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'badges' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-bord-pr bg-fill-qt/40 p-4 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-par-l font-bold text-lab-pr">Community Badges</h2>
                  <p className="text-cap-l text-lab-sc mt-0.5">
                    Official recognition emblems displayed next to your name across Grovia.
                  </p>
                </div>
                {user && (
                  <Badge variant="brand" className="shrink-0">
                    {viewerBadgesSet.size} / {SYSTEM_BADGE_CATALOG.length} unlocked
                  </Badge>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SYSTEM_BADGE_CATALOG.map((badgeDef) => {
                  const unlocked = viewerBadgesSet.has(badgeDef.key);
                  return (
                    <div
                      key={badgeDef.key}
                      className={cn(
                        'rounded-2xl border p-4 flex items-start gap-3.5 transition-colors',
                        unlocked
                          ? 'border-brand-900/40 bg-brand-900/5'
                          : 'border-bord-pr bg-bg-pr opacity-85'
                      )}
                    >
                      <div className="size-12 rounded-2xl bg-fill-qt flex items-center justify-center shrink-0">
                        <SystemBadgeIcon badge={badgeDef.key} size={30} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="text-par-n font-bold text-lab-pr truncate">
                            {badgeDef.label}
                          </h3>
                          {unlocked && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                              <CheckCircle2 className="size-3" /> Earned
                            </span>
                          )}
                        </div>
                        <p className="text-cap-l text-lab-sc mt-1 leading-snug">
                          {badgeDef.description}
                        </p>
                        {!unlocked && badgeDef.key === 'pro' && (
                          <Link
                            href="/pro"
                            className="inline-block mt-2 text-cap-l font-semibold text-brand-900 hover:underline"
                          >
                            Upgrade to Grovia Pro →
                          </Link>
                        )}
                        {!unlocked && badgeDef.key === 'verified' && (
                          <Link
                            href="/settings"
                            className="inline-block mt-2 text-cap-l font-semibold text-brand-900 hover:underline"
                          >
                            Request verification →
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'gifts' && (
            <div className="space-y-5">
              <form
                onSubmit={handleSendGift}
                className="rounded-2xl border border-bord-pr bg-bg-pr p-4 space-y-4"
              >
                <div className="flex items-center gap-2.5">
                  <div className="size-10 rounded-xl bg-brand-900/10 text-brand-900 flex items-center justify-center shrink-0">
                    <Gift className="size-5" />
                  </div>
                  <div>
                    <h2 className="text-par-l font-bold text-lab-pr">Send a Virtual Gift</h2>
                    <p className="text-cap-l text-lab-sc">
                      Support creators directly from your Grovia wallet.
                    </p>
                  </div>
                </div>

                <Input
                  label="Recipient username"
                  value={giftRecipient}
                  onChange={(e) => setGiftRecipient(e.target.value)}
                  placeholder="@username"
                  required
                />

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(data?.gifts || []).map((g) => (
                    <button
                      key={g.code}
                      type="button"
                      onClick={() => setSelectedGiftCode(g.code)}
                      className={cn(
                        'rounded-2xl border p-3 text-left transition-all cursor-pointer',
                        selectedGiftCode === g.code
                          ? 'border-brand-900 bg-brand-900/10'
                          : 'border-bord-pr hover:bg-fill-qt'
                      )}
                    >
                      <span className="text-2xl">{g.emoji}</span>
                      <p className="text-par-s font-bold text-lab-pr mt-1">{g.name}</p>
                      <p className="text-cap-s text-lab-sc">
                        {data?.currency || 'NGN'} {g.amount.toLocaleString()}
                      </p>
                    </button>
                  ))}
                </div>

                <Input
                  label="Message (optional)"
                  value={giftMessage}
                  onChange={(e) => setGiftMessage(e.target.value)}
                  placeholder="Add an appreciation note..."
                  maxLength={250}
                />

                <Button type="submit" variant="primary" loading={sendingGift} className="w-full">
                  <Send className="h-4 w-4" /> Send Virtual Gift
                </Button>
              </form>

              <div className="space-y-2.5">
                <h2 className="text-par-m font-bold text-lab-pr px-1">Recent Gifts</h2>
                {(data?.recentGifts?.length || 0) === 0 ? (
                  <p className="text-cap-l text-lab-sc px-1">No gifts sent yet.</p>
                ) : (
                  data!.recentGifts.map((g) => (
                    <div
                      key={g.id}
                      className="rounded-2xl border border-bord-pr bg-bg-pr p-3 flex items-center gap-3"
                    >
                      <span className="text-2xl shrink-0">{g.giftEmoji}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-par-s text-lab-pr">
                          <strong>@{g.sender?.username}</strong> gifted{' '}
                          <strong>{g.giftName}</strong> to{' '}
                          <strong>@{g.recipient?.username}</strong>
                        </p>
                        {g.message && <p className="text-cap-s text-lab-sc mt-0.5">{g.message}</p>}
                      </div>
                      <Badge variant="outline" className="shrink-0">
                        {g.currency} {g.amount.toLocaleString()}
                      </Badge>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Send Merit Modal matching Social-Node ajax.merits.publisher.ejs */}
      <Modal
        open={meritModalOpen}
        onClose={() => setMeritModalOpen(false)}
        title="Send Merit"
        description="Celebrate the people who inspire our community"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSendMerit} className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl border border-orange-500/20 bg-orange-500/8 p-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-title-3 font-bold tabular-nums text-orange-600 dark:text-orange-400">
              {balance.remaining}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-par-s font-bold text-lab-pr">Merits Balance</p>
              <p className="text-cap-s text-lab-sc">
                {balance.remaining} of {balance.max} merits remaining this cycle
              </p>
            </div>
          </div>

          {/* Multi-recipient Tag Search */}
          <div className="space-y-1.5">
            <label className="block text-par-s font-semibold text-lab-pr">People</label>
            <div className="rounded-xl border border-bord-pr bg-input-pr px-2.5 py-2 flex flex-wrap items-center gap-1.5 focus-within:border-brand-900">
              {selectedRecipients.map((uname) => (
                <span
                  key={uname}
                  className="inline-flex items-center gap-1 rounded-full bg-brand-900/12 text-brand-900 px-2.5 py-0.5 text-cap-l font-semibold"
                >
                  @{uname}
                  <button
                    type="button"
                    onClick={() => removeRecipient(uname)}
                    aria-label={`Remove @${uname}`}
                    className="hover:opacity-75 cursor-pointer"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              <div className="relative flex-1 min-w-[140px] flex items-center gap-1.5">
                <Search className="size-3.5 text-lab-tr shrink-0" />
                <input
                  type="text"
                  value={recipientQuery}
                  onChange={(e) => setRecipientQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && recipientQuery.trim()) {
                      e.preventDefault();
                      addRecipient(recipientQuery);
                    }
                  }}
                  placeholder="Search @username..."
                  className="w-full bg-transparent text-par-s text-lab-pr placeholder:text-lab-tr outline-hidden"
                />
              </div>
            </div>

            {searchingUsers && (
              <p className="text-cap-s text-lab-sc">Searching members...</p>
            )}
            {searchResults.length > 0 && (
              <div className="rounded-xl border border-bord-pr bg-bg-pr divide-y divide-bord-tr max-h-40 overflow-y-auto shadow-md">
                {searchResults.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => addRecipient(u.username)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-fill-qt cursor-pointer"
                  >
                    <Avatar src={u.avatar} alt={u.username} size="xs" className="!size-7" />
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
          </div>

          {/* Merit Category Selector with Social-Node PNG Icons */}
          <div className="space-y-1.5">
            <label className="block text-par-s font-semibold text-lab-pr">Category</label>
            <div className="grid grid-cols-2 gap-2">
              {meritsList.map((m) => (
                <button
                  key={m.code}
                  type="button"
                  onClick={() => setSelectedMeritCode(m.code)}
                  className={cn(
                    'flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition-all cursor-pointer',
                    selectedMeritCode === m.code
                      ? 'border-brand-900 bg-brand-900/10 ring-1 ring-brand-900/20'
                      : 'border-bord-pr hover:bg-fill-qt'
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.iconSrc} alt={m.name} className="size-9 shrink-0 object-contain" />
                  <div className="min-w-0">
                    <p className="text-par-s font-bold text-lab-pr truncate">{m.name}</p>
                    <p className="text-cap-s text-lab-sc">+{m.points} pts</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <Textarea
            label="Message (optional)"
            value={meritMessage}
            onChange={(e) => setMeritMessage(e.target.value)}
            placeholder="Write a short appreciation note..."
            rows={3}
            maxLength={300}
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-bord-tr">
            <Button type="button" variant="ghost" onClick={() => setMeritModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={sendingMerit}
              disabled={balance.remaining <= 0}
            >
              <Star className="size-4" /> Send Merit
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
