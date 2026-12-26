'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Award, Gift, Send, Trophy } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { BackButton } from '@/components/ui/back-button';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Tabs } from '@/components/ui/tabs';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';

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
  };
  totalPoints: number;
  awardsCount: number;
}

interface GiftsPayload {
  currency: string;
  gifts: GiftOption[];
  merits: MeritOption[];
  leaderboard: LeaderboardEntry[];
  recentGifts: Array<{
    id: string;
    giftName: string;
    giftEmoji: string;
    amount: number;
    currency: string;
    message: string;
    sender?: { username: string; firstName: string; lastName: string };
    recipient?: { username: string; firstName: string; lastName: string };
  }>;
  recentMerits: Array<{
    id: string;
    badgeName: string;
    badgeEmoji: string;
    points: number;
    note: string;
    sender?: { username: string; firstName: string; lastName: string };
    recipient?: { username: string; firstName: string; lastName: string };
  }>;
}

export default function GiftsAndMeritsPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'send' | 'leaderboard' | 'activity'>('send');
  const [data, setData] = useState<GiftsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [mode, setMode] = useState<'send_gift' | 'award_merit'>('send_gift');
  const [recipientUsername, setRecipientUsername] = useState('');
  const [selectedCode, setSelectedCode] = useState('coffee');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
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
      success(mode === 'send_gift' ? 'Gift sent!' : 'Merit awarded!');
      setMessage('');
      await loadData();
    } catch (err) {
      error('Could not complete action', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center gap-2.5">
            <BackButton fallbackHref="/" label="Back" />
            <h1 className="text-title-3 font-bold text-lab-pr truncate">Gifts & Merits</h1>
          </div>

          <Tabs
            value={tab}
            onChange={(k) => setTab(k as 'send' | 'leaderboard' | 'activity')}
            tabs={[
              { key: 'send', label: 'Send Gift / Merit' },
              { key: 'leaderboard', label: 'Leaderboard' },
              { key: 'activity', label: 'Recent' },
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
              icon={Gift}
              title="Could not load Gifts & Merits"
              description="Please check your connection and try again."
              action={
                <Button size="sm" variant="primary" onClick={() => void loadData()}>
                  Retry
                </Button>
              }
            />
          ) : tab === 'send' ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMode('send_gift');
                    setSelectedCode(data.gifts[0]?.code || 'coffee');
                  }}
                  className={`rounded-2xl border p-3.5 text-left cursor-pointer transition-colors ${
                    mode === 'send_gift'
                      ? 'border-brand-900 bg-brand-900/5'
                      : 'border-bord-pr bg-bg-pr hover:bg-fill-qt/40'
                  }`}
                >
                  <Gift className="h-5 w-5 text-brand-900 mb-1" />
                  <p className="text-par-n font-bold text-lab-pr">Virtual Gift</p>
                  <p className="text-cap-s text-lab-sc">Send Wallet gift to a creator</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('award_merit');
                    setSelectedCode(data.merits[0]?.code || 'helpful');
                  }}
                  className={`rounded-2xl border p-3.5 text-left cursor-pointer transition-colors ${
                    mode === 'award_merit'
                      ? 'border-brand-900 bg-brand-900/5'
                      : 'border-bord-pr bg-bg-pr hover:bg-fill-qt/40'
                  }`}
                >
                  <Award className="h-5 w-5 text-brand-900 mb-1" />
                  <p className="text-par-n font-bold text-lab-pr">Merit Badge</p>
                  <p className="text-cap-s text-lab-sc">Recognize helpful members (free)</p>
                </button>
              </div>

              <Input
                label="Recipient @username"
                value={recipientUsername}
                onChange={(e) => setRecipientUsername(e.target.value)}
                placeholder="@username"
                required
              />

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {mode === 'send_gift'
                  ? data.gifts.map((g) => (
                      <button
                        key={g.code}
                        type="button"
                        onClick={() => setSelectedCode(g.code)}
                        className={`rounded-2xl border p-3 text-center cursor-pointer transition-colors ${
                          selectedCode === g.code
                            ? 'border-brand-900 bg-brand-900/8'
                            : 'border-bord-pr bg-bg-pr hover:bg-fill-qt/40'
                        }`}
                      >
                        <div className="text-2xl mb-1">{g.emoji}</div>
                        <p className="text-par-s font-bold text-lab-pr">{g.name}</p>
                        <p className="text-cap-s font-semibold text-brand-900 mt-0.5">
                          {data.currency} {g.amount.toLocaleString()}
                        </p>
                      </button>
                    ))
                  : data.merits.map((m) => (
                      <button
                        key={m.code}
                        type="button"
                        onClick={() => setSelectedCode(m.code)}
                        className={`rounded-2xl border p-3 text-center cursor-pointer transition-colors ${
                          selectedCode === m.code
                            ? 'border-brand-900 bg-brand-900/8'
                            : 'border-bord-pr bg-bg-pr hover:bg-fill-qt/40'
                        }`}
                      >
                        <div className="text-2xl mb-1">{m.emoji}</div>
                        <p className="text-par-s font-bold text-lab-pr">{m.name}</p>
                        <p className="text-cap-s font-semibold text-green-900 mt-0.5">
                          +{m.points} pts
                        </p>
                      </button>
                    ))}
              </div>

              <Input
                label="Message (optional)"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Add a personal note..."
              />

              <Button type="submit" size="md" variant="primary" className="w-full" loading={submitting}>
                <Send className="h-4 w-4" />
                <span>{mode === 'send_gift' ? 'Send Gift via Wallet' : 'Award Merit Badge'}</span>
              </Button>
            </form>
          ) : tab === 'leaderboard' ? (
            data.leaderboard.length === 0 ? (
              <EmptyState
                icon={Trophy}
                title="Leaderboard is warming up"
                description="Award merit badges to top community contributors to see them ranked here."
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
                      <span className="w-6 text-center text-par-n font-bold text-lab-sc shrink-0">
                        #{idx + 1}
                      </span>
                      <Avatar
                        src={row.user.avatar}
                        alt={row.user.username}
                        verified={row.user.verified}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-par-n font-bold text-lab-pr truncate">
                          {row.user.firstName} {row.user.lastName}
                        </p>
                        <p className="text-cap-s text-lab-sc">
                          @{row.user.username} · {row.awardsCount} badges
                        </p>
                      </div>
                    </div>
                    <Badge variant="brand">{row.totalPoints} pts</Badge>
                  </Link>
                ))}
              </div>
            )
          ) : (
            <div className="space-y-4">
              {data.recentGifts.length === 0 && data.recentMerits.length === 0 ? (
                <EmptyState
                  icon={Gift}
                  title="No recent activity"
                  description="Gifts and merits exchanged across Grovia will appear here."
                />
              ) : (
                <div className="divide-y divide-bord-tr rounded-2xl border border-bord-pr overflow-hidden">
                  {data.recentGifts.map((g) => (
                    <div key={g.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-par-s text-lab-pr">
                          <strong>@{g.sender?.username}</strong> sent {g.giftEmoji}{' '}
                          <strong>{g.giftName}</strong> to <strong>@{g.recipient?.username}</strong>
                        </p>
                        {g.message && <p className="text-cap-s text-lab-sc mt-0.5">{g.message}</p>}
                      </div>
                      <Badge variant="brand" className="shrink-0">
                        {g.currency} {g.amount.toLocaleString()}
                      </Badge>
                    </div>
                  ))}
                  {data.recentMerits.map((m) => (
                    <div key={m.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-par-s text-lab-pr">
                          <strong>@{m.sender?.username}</strong> awarded {m.badgeEmoji}{' '}
                          <strong>{m.badgeName}</strong> to <strong>@{m.recipient?.username}</strong>
                        </p>
                        {m.note && <p className="text-cap-s text-lab-sc mt-0.5">{m.note}</p>}
                      </div>
                      <Badge variant="success" className="shrink-0">
                        +{m.points} pts
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
