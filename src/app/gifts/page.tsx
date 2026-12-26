'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Award,
  CheckCircle2,
  Gift,
  Lock,
  Medal,
  Search,
  Send,
  ShieldCheck,
  Trophy,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { BackButton } from '@/components/ui/back-button';
import { Avatar, VerifiedBadge } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Tabs } from '@/components/ui/tabs';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';
import { formatRelativeTime } from '@/lib/i18n';
import type {
  ComputedAchievementBadge,
  GiftCatalogItem,
  MeritCatalogItem,
  MeritLevelInfo,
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
  topEmojis: string[];
}

interface EarnedMeritGroup {
  code: string;
  name: string;
  emoji: string;
  pointsEach: number;
  count: number;
  totalPoints: number;
  latestNote: string;
  latestAt: string;
}

interface HistoryEntry {
  id: string;
  kind: 'merit' | 'gift';
  title: string;
  emoji: string;
  points?: number;
  amount?: number;
  currency?: string;
  note: string;
  sender?: UserStub;
  createdAt: string;
}

interface MySummaryPayload {
  user: UserStub;
  totalPoints: number;
  awardsCount: number;
  meritsGivenCount: number;
  giftsSentCount: number;
  giftsReceivedCount: number;
  dailyMeritLimit: number;
  dailyMeritRemaining: number;
  level: MeritLevelInfo;
  earnedMerits: EarnedMeritGroup[];
  badges: ComputedAchievementBadge[];
  unlockedBadgesCount: number;
  receivedHistory: HistoryEntry[];
}

interface GiftsPayload {
  currency: string;
  gifts: GiftCatalogItem[];
  merits: MeritCatalogItem[];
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
    badgeName: string;
    badgeEmoji: string;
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

  const [tab, setTab] = useState<'badges' | 'send' | 'leaderboard' | 'activity'>('badges');
  const [data, setData] = useState<GiftsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [mode, setMode] = useState<'award_merit' | 'send_gift'>('award_merit');
  const [recipientUsername, setRecipientUsername] = useState('');
  const [recipientResults, setRecipientResults] = useState<UserStub[]>([]);
  const [searchingRecipients, setSearchingRecipients] = useState(false);
  const [selectedCode, setSelectedCode] = useState('helpful');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Support deep links like /gifts?to=username&mode=award_merit
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const toParam = (sp.get('to') || '').trim().replace(/^@/, '');
    const modeParam = sp.get('mode');
    if (toParam) {
      setRecipientUsername(toParam);
      setTab('send');
    }
    if (modeParam === 'send_gift') {
      setMode('send_gift');
      setSelectedCode('coffee');
    } else if (modeParam === 'award_merit') {
      setMode('award_merit');
      setSelectedCode('helpful');
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<GiftsPayload>('/gifts');
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Live recipient search suggestions when typing a username or name
  useEffect(() => {
    const clean = recipientUsername.trim().replace(/^@/, '');
    if (tab !== 'send' || clean.length < 2) {
      setRecipientResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingRecipients(true);
      try {
        const res = await apiFetch<{ users?: UserStub[] }>(
          `/search?type=users&q=${encodeURIComponent(clean)}&limit=6`
        );
        const list = (res?.users || []).filter((u) => u.username !== user?.username);
        setRecipientResults(list);
      } catch {
        setRecipientResults([]);
      } finally {
        setSearchingRecipients(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [recipientUsername, tab, user?.username]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!recipientUsername.trim()) {
      error('Please enter a recipient @username');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/gifts', {
        method: 'POST',
        json: {
          action: mode,
          recipientUsername: recipientUsername.trim(),
          code: selectedCode,
          message: message.trim(),
        },
      });
      success(
        mode === 'send_gift'
          ? `Virtual gift sent to @${recipientUsername.replace(/^@/, '')}!`
          : `Merit badge awarded to @${recipientUsername.replace(/^@/, '')}!`
      );
      setMessage('');
      setRecipientResults([]);
      await loadData();
    } catch (err) {
      error('Could not complete action', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  }

  const summary = data?.mySummary || null;

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BackButton fallbackHref="/" label="Back" />
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Merits, Badges &amp; Gifts</h1>
            </div>
            {summary && (
              <Badge variant="brand" className="shrink-0">
                Lv.{summary.level.tier} · {summary.totalPoints} pts
              </Badge>
            )}
          </div>

          <Tabs
            value={tab}
            onChange={(k) => setTab(k as 'badges' | 'send' | 'leaderboard' | 'activity')}
            tabs={[
              { key: 'badges', label: 'Badges' },
              { key: 'send', label: 'Award / Gift' },
              { key: 'leaderboard', label: 'Leaderboard' },
              { key: 'activity', label: 'Activity' },
            ]}
          />
        </div>

        <div className="p-4 space-y-5">
          {loading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-24 rounded-2xl bg-fill-qt" />
              ))}
            </div>
          ) : !data ? (
            <EmptyState
              icon={Award}
              title="Could not load Merits & Badges"
              description="Please check your connection and try again."
              action={
                <Button size="sm" variant="primary" onClick={() => void loadData()}>
                  Retry
                </Button>
              }
            />
          ) : tab === 'badges' ? (
            <div className="space-y-5">
              {/* Rank & Level Progress Card */}
              {summary ? (
                <div className="rounded-2xl border border-bord-pr bg-gradient-to-br from-brand-900/10 via-bg-pr to-bg-pr p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={summary.user.avatar}
                        alt={summary.user.username}
                        size="md"
                        className="!size-12 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h2 className="text-par-l font-bold text-lab-pr truncate">
                            {summary.level.name}
                          </h2>
                          <Badge variant="brand">Level {summary.level.tier}</Badge>
                        </div>
                        <p className="text-cap-l text-lab-sc">
                          {summary.totalPoints} merit pts · {summary.awardsCount} merits ·{' '}
                          {summary.unlockedBadgesCount}/{summary.badges.length} badges unlocked
                        </p>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        setMode('award_merit');
                        setSelectedCode('helpful');
                        setTab('send');
                      }}
                    >
                      <Award className="h-4 w-4" />
                      <span>Award Someone</span>
                    </Button>
                  </div>

                  {/* Level progress bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-cap-s text-lab-sc">
                      <span>Progress to next rank</span>
                      <span className="font-semibold text-lab-pr">
                        {summary.level.nextTierPoints
                          ? `${summary.totalPoints} / ${summary.level.nextTierPoints} pts`
                          : 'Max Rank Reached'}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-fill-qt overflow-hidden">
                      <div
                        className="h-full rounded-full bg-brand-900 transition-all duration-300"
                        style={{ width: `${summary.level.progressPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="rounded-xl bg-fill-qt/60 px-3 py-2 text-center">
                      <p className="text-par-l font-bold text-lab-pr">{summary.awardsCount}</p>
                      <p className="text-cap-s text-lab-sc">Merits Earned</p>
                    </div>
                    <div className="rounded-xl bg-fill-qt/60 px-3 py-2 text-center">
                      <p className="text-par-l font-bold text-lab-pr">{summary.meritsGivenCount}</p>
                      <p className="text-cap-s text-lab-sc">Merits Given</p>
                    </div>
                    <div className="rounded-xl bg-fill-qt/60 px-3 py-2 text-center">
                      <p className="text-par-l font-bold text-lab-pr">
                        {summary.dailyMeritRemaining}/{summary.dailyMeritLimit}
                      </p>
                      <p className="text-cap-s text-lab-sc">Awards Left Today</p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-bord-pr bg-fill-qt/40 p-5 flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h2 className="text-par-l font-bold text-lab-pr">Earn Merits &amp; Milestone Badges</h2>
                    <p className="text-par-s text-lab-sc">
                      Sign in to track your rank, unlock achievement badges, and award merits to peers.
                    </p>
                  </div>
                  <Link href="/auth/login">
                    <Button size="sm" variant="primary">
                      Sign in
                    </Button>
                  </Link>
                </div>
              )}

              {/* Peer Merits Received */}
              {summary && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-par-m font-bold text-lab-pr flex items-center gap-2">
                      <Medal className="h-4.5 w-4.5 text-brand-900" />
                      <span>Peer Merits Earned</span>
                    </h3>
                    <span className="text-cap-s text-lab-sc">
                      {summary.earnedMerits.length} types earned
                    </span>
                  </div>
                  {summary.earnedMerits.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-bord-pr p-5 text-center space-y-1">
                      <p className="text-par-s font-semibold text-lab-pr">No peer merits yet</p>
                      <p className="text-cap-l text-lab-sc">
                        Share great posts, help others, and contribute to earn peer recognition.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {summary.earnedMerits.map((em) => (
                        <div
                          key={em.code}
                          className="rounded-2xl border border-bord-pr bg-bg-pr p-3.5 flex flex-col gap-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-2xl">{em.emoji}</span>
                            <Badge variant="brand">×{em.count}</Badge>
                          </div>
                          <p className="text-par-s font-bold text-lab-pr mt-1">{em.name}</p>
                          <p className="text-cap-s text-green-900 font-semibold">
                            +{em.totalPoints} pts
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Achievement Milestone Badges */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-par-m font-bold text-lab-pr flex items-center gap-2">
                    <ShieldCheck className="h-4.5 w-4.5 text-brand-900" />
                    <span>Achievement Badges</span>
                  </h3>
                  {summary && (
                    <span className="text-cap-s text-lab-sc">
                      {summary.unlockedBadgesCount} of {summary.badges.length} unlocked
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(summary?.badges || []).map((b) => (
                    <div
                      key={b.code}
                      className={`rounded-2xl border p-3.5 flex items-start gap-3 transition-colors ${
                        b.unlocked
                          ? 'border-brand-900/40 bg-brand-900/5'
                          : 'border-bord-pr bg-bg-pr opacity-80'
                      }`}
                    >
                      <div
                        className={`size-11 rounded-xl flex items-center justify-center text-xl shrink-0 ${
                          b.unlocked ? 'bg-bg-pr shadow-xs' : 'bg-fill-qt grayscale'
                        }`}
                      >
                        {b.emoji}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-par-s font-bold text-lab-pr truncate">{b.name}</p>
                          {b.unlocked ? (
                            <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                          ) : (
                            <Lock className="h-3.5 w-3.5 text-lab-tr shrink-0" />
                          )}
                        </div>
                        <p className="text-cap-s text-lab-sc leading-snug">{b.description}</p>
                        <div className="pt-1 space-y-1">
                          <div className="h-1.5 w-full rounded-full bg-fill-qt overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${b.progressPct}%`,
                                backgroundColor: b.unlocked ? b.accentColor : 'var(--lab-tr)',
                              }}
                            />
                          </div>
                          <p className="text-[11px] font-medium text-lab-tr">{b.progressLabel}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Personal Received History */}
              {summary && summary.receivedHistory.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-par-m font-bold text-lab-pr">Your Recent Awards &amp; Gifts</h3>
                  <div className="divide-y divide-bord-tr rounded-2xl border border-bord-pr overflow-hidden">
                    {summary.receivedHistory.slice(0, 10).map((item) => (
                      <div key={`${item.kind}-${item.id}`} className="px-4 py-3 flex items-start gap-3">
                        <span className="text-xl shrink-0 mt-0.5">{item.emoji}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-par-s text-lab-pr">
                            <span className="font-bold">
                              @{item.sender?.username || 'member'}
                            </span>{' '}
                            {item.kind === 'merit' ? 'awarded you' : 'sent you'}{' '}
                            <span className="font-semibold">{item.title}</span>
                          </p>
                          {item.note && (
                            <p className="text-cap-l text-lab-sc mt-0.5">&ldquo;{item.note}&rdquo;</p>
                          )}
                          <p className="text-cap-s text-lab-tr mt-0.5">
                            {formatRelativeTime(item.createdAt, locale)}
                          </p>
                        </div>
                        <Badge variant={item.kind === 'merit' ? 'brand' : 'outline'} className="shrink-0">
                          {item.kind === 'merit'
                            ? `+${item.points} pts`
                            : `${item.currency} ${Number(item.amount || 0).toLocaleString()}`}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : tab === 'send' ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('award_merit');
                    setSelectedCode(data.merits[0]?.code || 'helpful');
                  }}
                  className={`rounded-2xl border p-3.5 text-left cursor-pointer transition-colors ${
                    mode === 'award_merit'
                      ? 'border-brand-900 bg-brand-900/5 ring-1 ring-brand-900/20'
                      : 'border-bord-pr bg-bg-pr hover:bg-fill-qt/40'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <Award className="h-5 w-5 text-brand-900" />
                    {summary && (
                      <Badge variant="outline" className="text-[11px]">
                        {summary.dailyMeritRemaining} left today
                      </Badge>
                    )}
                  </div>
                  <p className="text-par-n font-bold text-lab-pr">Merit Badge</p>
                  <p className="text-cap-s text-lab-sc">Recognize great members (free)</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('send_gift');
                    setSelectedCode(data.gifts[0]?.code || 'coffee');
                  }}
                  className={`rounded-2xl border p-3.5 text-left cursor-pointer transition-colors ${
                    mode === 'send_gift'
                      ? 'border-brand-900 bg-brand-900/5 ring-1 ring-brand-900/20'
                      : 'border-bord-pr bg-bg-pr hover:bg-fill-qt/40'
                  }`}
                >
                  <Gift className="h-5 w-5 text-brand-900 mb-1" />
                  <p className="text-par-n font-bold text-lab-pr">Virtual Gift</p>
                  <p className="text-cap-s text-lab-sc">Send Wallet gift to a creator</p>
                </button>
              </div>

              {/* Recipient input with live search picker */}
              <div className="relative space-y-1.5">
                <div className="relative">
                  <Input
                    label="Recipient @username"
                    value={recipientUsername}
                    onChange={(e) => setRecipientUsername(e.target.value)}
                    placeholder="Search name or @username"
                    required
                  />
                  {recipientUsername && (
                    <button
                      type="button"
                      onClick={() => {
                        setRecipientUsername('');
                        setRecipientResults([]);
                      }}
                      className="absolute right-3 bottom-2.5 text-lab-tr hover:text-lab-pr cursor-pointer"
                      aria-label="Clear recipient"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {recipientResults.length > 0 && (
                  <div className="rounded-2xl border border-bord-pr bg-bg-pr shadow-lg overflow-hidden divide-y divide-bord-tr">
                    {recipientResults.map((u) => (
                      <button
                        key={u.username}
                        type="button"
                        onClick={() => {
                          setRecipientUsername(u.username);
                          setRecipientResults([]);
                        }}
                        className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-fill-qt/60 text-left cursor-pointer transition-colors"
                      >
                        <Avatar src={u.avatar} alt={u.username} size="xs" className="!size-8" />
                        <div className="min-w-0 flex-1">
                          <p className="text-par-s font-semibold text-lab-pr truncate flex items-center gap-1">
                            <span>
                              {u.firstName} {u.lastName}
                            </span>
                            {u.verified && <VerifiedBadge />}
                          </p>
                          <p className="text-cap-s text-lab-sc truncate">@{u.username}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
                {searchingRecipients && (
                  <p className="text-cap-s text-lab-tr flex items-center gap-1 px-1">
                    <Search className="h-3 w-3" /> Searching members...
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {mode === 'send_gift'
                  ? data.gifts.map((g) => (
                      <button
                        key={g.code}
                        type="button"
                        onClick={() => setSelectedCode(g.code)}
                        className={`rounded-2xl border p-3.5 text-left cursor-pointer transition-colors ${
                          selectedCode === g.code
                            ? 'border-brand-900 bg-brand-900/8 ring-1 ring-brand-900/20'
                            : 'border-bord-pr bg-bg-pr hover:bg-fill-qt/40'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-2xl">{g.emoji}</span>
                          <span className="text-cap-s font-bold text-brand-900">
                            {data.currency} {g.amount.toLocaleString()}
                          </span>
                        </div>
                        <p className="text-par-s font-bold text-lab-pr">{g.name}</p>
                        <p className="text-[11px] text-lab-sc mt-0.5 line-clamp-1">{g.description}</p>
                      </button>
                    ))
                  : data.merits.map((m) => (
                      <button
                        key={m.code}
                        type="button"
                        onClick={() => setSelectedCode(m.code)}
                        className={`rounded-2xl border p-3.5 text-left cursor-pointer transition-colors ${
                          selectedCode === m.code
                            ? 'border-brand-900 bg-brand-900/8 ring-1 ring-brand-900/20'
                            : 'border-bord-pr bg-bg-pr hover:bg-fill-qt/40'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-2xl">{m.emoji}</span>
                          <span className="text-cap-s font-bold text-green-900">+{m.points} pts</span>
                        </div>
                        <p className="text-par-s font-bold text-lab-pr">{m.name}</p>
                        <p className="text-[11px] text-lab-sc mt-0.5 line-clamp-2 leading-snug">
                          {m.description}
                        </p>
                      </button>
                    ))}
              </div>

              <Input
                label="Personal appreciation note (optional)"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Say why you're recognizing them..."
              />

              <Button
                type="submit"
                size="md"
                variant="primary"
                className="w-full"
                loading={submitting}
                disabled={mode === 'award_merit' && summary?.dailyMeritRemaining === 0}
              >
                <Send className="h-4 w-4" />
                <span>
                  {mode === 'send_gift'
                    ? 'Send Virtual Gift via Wallet'
                    : summary?.dailyMeritRemaining === 0
                      ? 'Daily Merit Limit Reached'
                      : 'Award Merit Badge'}
                </span>
              </Button>
            </form>
          ) : tab === 'leaderboard' ? (
            data.leaderboard.length === 0 ? (
              <EmptyState
                icon={Trophy}
                title="Leaderboard is warming up"
                description="Award merit badges to top community contributors to see them ranked here."
                action={
                  <Button size="sm" variant="primary" onClick={() => setTab('send')}>
                    Award First Merit
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-bord-tr rounded-2xl border border-bord-pr overflow-hidden">
                {data.leaderboard.map((row, idx) => (
                  <Link
                    key={row.user.id}
                    href={`/@${row.user.username}`}
                    className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-fill-qt/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 text-center text-par-n font-bold shrink-0">
                        {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                      </span>
                      <Avatar src={row.user.avatar} alt={row.user.username} size="sm" />
                      <div className="min-w-0">
                        <p className="text-par-n font-bold text-lab-pr truncate flex items-center gap-1">
                          <span className="truncate">
                            {row.user.firstName} {row.user.lastName}
                          </span>
                          {row.user.verified && <VerifiedBadge />}
                        </p>
                        <p className="text-cap-s text-lab-sc truncate">
                          @{row.user.username} · {row.level.name} · {row.awardsCount}{' '}
                          {row.awardsCount === 1 ? 'merit' : 'merits'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {row.topEmojis?.length > 0 && (
                        <span className="hidden sm:inline-flex items-center gap-0.5 text-sm">
                          {row.topEmojis.map((e, i) => (
                            <span key={i}>{e}</span>
                          ))}
                        </span>
                      )}
                      <Badge variant="brand">{row.totalPoints} pts</Badge>
                    </div>
                  </Link>
                ))}
              </div>
            )
          ) : (
            <div className="space-y-4">
              {data.recentMerits.length === 0 && data.recentGifts.length === 0 ? (
                <EmptyState
                  icon={Gift}
                  title="No community awards yet"
                  description="Be the first to recognize a helpful member with a merit badge or gift."
                  action={
                    <Button size="sm" variant="primary" onClick={() => setTab('send')}>
                      Send First Award
                    </Button>
                  }
                />
              ) : (
                <>
                  {data.recentMerits.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-par-m font-bold text-lab-pr">Recent Merits Awarded</h3>
                      <div className="divide-y divide-bord-tr rounded-2xl border border-bord-pr overflow-hidden">
                        {data.recentMerits.map((m) => (
                          <div key={m.id} className="px-4 py-3 flex items-start gap-3">
                            <span className="text-2xl shrink-0">{m.badgeEmoji}</span>
                            <div className="min-w-0 flex-1">
                              <p className="text-par-s text-lab-pr">
                                <Link
                                  href={`/@${m.sender?.username || ''}`}
                                  className="font-bold hover:underline"
                                >
                                  @{m.sender?.username || 'member'}
                                </Link>{' '}
                                awarded <span className="font-semibold">{m.badgeName}</span> to{' '}
                                <Link
                                  href={`/@${m.recipient?.username || ''}`}
                                  className="font-bold hover:underline"
                                >
                                  @{m.recipient?.username || 'member'}
                                </Link>
                              </p>
                              {m.note && (
                                <p className="text-cap-l text-lab-sc mt-0.5">&ldquo;{m.note}&rdquo;</p>
                              )}
                              <p className="text-cap-s text-lab-tr mt-0.5">
                                {formatRelativeTime(m.createdAt, locale)}
                              </p>
                            </div>
                            <Badge variant="brand" className="shrink-0">
                              +{m.points} pts
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {data.recentGifts.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-par-m font-bold text-lab-pr">Recent Virtual Gifts</h3>
                      <div className="divide-y divide-bord-tr rounded-2xl border border-bord-pr overflow-hidden">
                        {data.recentGifts.map((g) => (
                          <div key={g.id} className="px-4 py-3 flex items-start gap-3">
                            <span className="text-2xl shrink-0">{g.giftEmoji}</span>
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
                              <p className="text-cap-s text-lab-tr mt-0.5">
                                {formatRelativeTime(g.createdAt, locale)}
                              </p>
                            </div>
                            <Badge variant="outline" className="shrink-0">
                              {g.currency} {g.amount.toLocaleString()}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
