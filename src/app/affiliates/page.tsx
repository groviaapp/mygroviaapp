'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Copy, Share2, Users, Wallet } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { BackButton } from '@/components/ui/back-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';

interface AffiliateData {
  code: string;
  rewardPerReferral: number;
  currency: string;
  totalReferrals: number;
  totalEarned: number;
  alreadyClaimedReferral: boolean;
  referrals: Array<{
    id: string;
    referredLabel: string;
    commissionAmount: number;
    currency: string;
    status: string;
    createdAt: string;
  }>;
}

export default function AffiliatesPage() {
  const { user } = useApp();
  const { success, error } = useToast();

  const [data, setData] = useState<AffiliateData | null>(null);
  const [loading, setLoading] = useState(true);
  const [claimCode, setClaimCode] = useState('');
  const [claiming, setClaiming] = useState(false);

  const loadAffiliates = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<AffiliateData>('/affiliates');
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadAffiliates();
  }, [loadAffiliates]);

  const referralUrl =
    typeof window !== 'undefined' && data?.code
      ? `${window.location.origin}/auth/signup?ref=${encodeURIComponent(data.code)}`
      : '';

  async function handleClaim(e: React.FormEvent) {
    e.preventDefault();
    if (!claimCode.trim()) return;
    setClaiming(true);
    try {
      await apiFetch('/affiliates', {
        method: 'POST',
        json: { code: claimCode.trim() },
      });
      success('Referral code applied!');
      setClaimCode('');
      await loadAffiliates();
    } catch (err) {
      error('Could not apply code', err instanceof Error ? err.message : undefined);
    } finally {
      setClaiming(false);
    }
  }

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BackButton fallbackHref="/" label="Back" />
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Affiliates & Referrals</h1>
            </div>
            <Link href="/wallet">
              <Button size="sm" variant="secondary">
                <Wallet className="h-4 w-4" />
                <span>Wallet</span>
              </Button>
            </Link>
          </div>
        </div>

        <div className="p-4 space-y-5">
          {!user ? (
            <EmptyState
              icon={Share2}
              title="Sign in to access your referral link"
              description="Invite friends to Grovia and earn automatic Wallet credits."
              action={
                <Link href="/auth/login">
                  <Button size="sm" variant="primary">
                    Sign in
                  </Button>
                </Link>
              }
            />
          ) : loading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-32 rounded-2xl bg-fill-qt" />
              <div className="h-24 rounded-2xl bg-fill-qt" />
            </div>
          ) : !data ? (
            <EmptyState
              icon={Share2}
              title="Could not load referral details"
              description="Please check your connection and try again."
              action={
                <Button size="sm" variant="primary" onClick={() => void loadAffiliates()}>
                  Retry
                </Button>
              }
            />
          ) : (
            <>
              <div className="rounded-2xl border border-bord-pr bg-fill-qt/50 p-5 space-y-3">
                <h2 className="text-title-3 font-bold text-lab-pr">
                  Earn {data.currency} {data.rewardPerReferral.toLocaleString()} per invite
                </h2>
                <p className="text-par-s text-lab-sc">
                  Share your personal referral link or username code (`{data.code}`). Rewards are
                  credited automatically to your Grovia Wallet.
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={referralUrl || `@${data.code}`}
                    className="flex-1 h-11 rounded-xl bg-bg-pr border border-bord-pr px-3.5 text-par-s text-lab-pr truncate"
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      navigator.clipboard.writeText(referralUrl || data.code);
                      success('Referral link copied');
                    }}
                  >
                    <Copy className="h-4 w-4" />
                    <span>Copy</span>
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-bord-pr p-4">
                  <p className="text-cap-l text-lab-sc">Total Referrals</p>
                  <p className="text-title-2 font-bold text-lab-pr mt-1">{data.totalReferrals}</p>
                </div>
                <div className="rounded-2xl border border-bord-pr p-4">
                  <p className="text-cap-l text-lab-sc">Total Earned</p>
                  <p className="text-title-2 font-bold text-green-900 mt-1">
                    {data.currency} {data.totalEarned.toLocaleString()}
                  </p>
                </div>
              </div>

              {!data.alreadyClaimedReferral && (
                <form
                  onSubmit={handleClaim}
                  className="rounded-2xl border border-bord-pr p-4 space-y-3"
                >
                  <p className="text-par-n font-bold text-lab-pr">Invited by a friend?</p>
                  <div className="flex items-center gap-2">
                    <Input
                      value={claimCode}
                      onChange={(e) => setClaimCode(e.target.value)}
                      placeholder="Enter their @username code"
                    />
                    <Button type="submit" size="sm" variant="secondary" loading={claiming}>
                      Apply
                    </Button>
                  </div>
                </form>
              )}

              <div className="space-y-2.5">
                <h3 className="text-par-l font-bold text-lab-pr">Referral History</h3>
                {data.referrals.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="No referrals yet"
                    description="Share your invite link to start earning affiliate commissions."
                  />
                ) : (
                  <div className="divide-y divide-bord-tr rounded-2xl border border-bord-pr overflow-hidden">
                    {data.referrals.map((r) => (
                      <div key={r.id} className="px-4 py-3 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-par-s font-semibold text-lab-pr">{r.referredLabel}</p>
                          <p className="text-cap-s text-lab-sc">
                            {new Date(r.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <Badge variant="success">
                          +{r.currency} {r.commissionAmount.toLocaleString()}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
