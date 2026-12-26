'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, HeartHandshake, Trash2, Users } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface CampaignUser {
  username: string;
  firstName: string;
  lastName: string;
  avatar: string;
  verified?: boolean;
}

interface CampaignDetailResponse {
  campaign: {
    id: string;
    title: string;
    description: string;
    category: string;
    coverUrl: string;
    goalAmount: number;
    raisedAmount: number;
    progressPct: number;
    currency: string;
    donorsCount: number;
    status: string;
    creator: CampaignUser;
    isCreator: boolean;
  };
  donations: Array<{
    id: string;
    amount: number;
    currency: string;
    message: string;
    isAnonymous: boolean;
    donor: CampaignUser | null;
    createdAt: string;
  }>;
}

export default function FundingDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [data, setData] = useState<CampaignDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState('1000');
  const [message, setMessage] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [donating, setDonating] = useState(false);

  const loadCampaign = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await apiFetch<CampaignDetailResponse>(`/funding/${params.id}`);
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [params?.id]);

  useEffect(() => {
    void loadCampaign();
  }, [loadCampaign]);

  async function handleDonate(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!data) return;
    setDonating(true);
    try {
      await apiFetch(`/funding/${data.campaign.id}`, {
        method: 'POST',
        json: { amount: Number(amount), message: message.trim(), isAnonymous },
      });
      success('Thank you for your donation!');
      setMessage('');
      await loadCampaign();
    } catch (err) {
      error('Donation failed', err instanceof Error ? err.message : undefined);
    } finally {
      setDonating(false);
    }
  }

  async function handleDelete() {
    if (!data || !window.confirm('Delete this campaign permanently?')) return;
    try {
      await apiFetch(`/funding/${data.campaign.id}`, { method: 'DELETE' });
      success('Campaign deleted');
      router.push('/funding');
    } catch (err) {
      error('Could not delete campaign', err instanceof Error ? err.message : undefined);
    }
  }

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/funding"
                className="p-1.5 -ml-1.5 rounded-full text-lab-pr hover:bg-fill-tr shrink-0"
                aria-label="Back to funding"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Campaign</h1>
            </div>
            {data?.campaign.isCreator && (
              <Button size="icon" variant="danger" onClick={handleDelete} aria-label="Delete campaign">
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-4 space-y-4 animate-pulse">
            <div className="h-44 rounded-2xl bg-fill-qt" />
            <div className="h-6 w-2/3 rounded bg-fill-qt" />
          </div>
        ) : !data ? (
          <div className="p-6">
            <EmptyState
              icon={HeartHandshake}
              title="Campaign not found"
              description="This campaign may have been removed."
              action={
                <Link href="/funding">
                  <Button size="sm" variant="primary">
                    Browse Campaigns
                  </Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div>
            <div className="h-48 bg-fill-qt overflow-hidden border-b border-bord-tr">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolveMediaUrl(data.campaign.coverUrl) || '/assets/covers/default-cover.png'}
                alt={data.campaign.title}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="p-4 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <Badge variant="brand">{data.campaign.category}</Badge>
                  <Badge variant={data.campaign.status === 'completed' ? 'success' : 'outline'}>
                    {data.campaign.status}
                  </Badge>
                </div>
                <h2 className="text-title-2 font-bold text-lab-pr">{data.campaign.title}</h2>
              </div>

              <div className="rounded-2xl border border-bord-pr p-4 space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-title-3 font-bold text-lab-pr">
                    {data.campaign.currency} {data.campaign.raisedAmount.toLocaleString()}
                  </span>
                  <span className="text-cap-l text-lab-sc">
                    goal {data.campaign.currency} {data.campaign.goalAmount.toLocaleString()} (
                    {data.campaign.progressPct}%)
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-fill-qt overflow-hidden">
                  <div
                    className="h-full bg-brand-900 rounded-full"
                    style={{ width: `${data.campaign.progressPct}%` }}
                  />
                </div>
                <p className="text-cap-l text-lab-sc inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" /> {data.campaign.donorsCount} supporters
                </p>
              </div>

              {!data.campaign.isCreator && (
                <form
                  onSubmit={handleDonate}
                  className="rounded-2xl border border-bord-pr bg-fill-qt/40 p-4 space-y-3"
                >
                  <h3 className="text-par-l font-bold text-lab-pr">Support this campaign</h3>
                  <div className="flex flex-wrap gap-2">
                    {[500, 1000, 2500, 5000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAmount(String(preset))}
                        className={`rounded-full px-3 py-1 text-cap-l font-semibold cursor-pointer ${
                          amount === String(preset)
                            ? 'bg-lab-pr2 text-bg-pr'
                            : 'bg-bg-pr border border-bord-pr text-lab-pr2'
                        }`}
                      >
                        {data.campaign.currency} {preset.toLocaleString()}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label={`Amount (${data.campaign.currency})`}
                      type="number"
                      min="1"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      required
                    />
                    <Input
                      label="Note (optional)"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Words of encouragement..."
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="inline-flex items-center gap-2 text-cap-l text-lab-sc cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isAnonymous}
                        onChange={(e) => setIsAnonymous(e.target.checked)}
                      />
                      Donate anonymously
                    </label>
                    <Button type="submit" size="sm" variant="primary" loading={donating}>
                      <HeartHandshake className="h-4 w-4" />
                      <span>Donate via Wallet</span>
                    </Button>
                  </div>
                </form>
              )}

              <div className="space-y-1.5">
                <h3 className="text-par-l font-bold text-lab-pr">About</h3>
                <p className="text-par-n text-lab-pr2 whitespace-pre-line leading-relaxed">
                  {data.campaign.description}
                </p>
              </div>

              {data.donations.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-par-l font-bold text-lab-pr">Recent Supporters</h3>
                  <div className="divide-y divide-bord-tr rounded-2xl border border-bord-pr overflow-hidden">
                    {data.donations.map((d) => (
                      <div key={d.id} className="px-4 py-3 flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {d.donor ? (
                            <Avatar src={d.donor.avatar} alt={d.donor.username} size="sm" />
                          ) : (
                            <div className="size-9 rounded-full bg-fill-qt flex items-center justify-center text-cap-l font-bold text-lab-sc">
                              ?
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-par-s font-bold text-lab-pr truncate">
                              {d.donor
                                ? `${d.donor.firstName} ${d.donor.lastName}`
                                : 'Anonymous Supporter'}
                            </p>
                            {d.message && (
                              <p className="text-cap-l text-lab-sc mt-0.5">{d.message}</p>
                            )}
                          </div>
                        </div>
                        <Badge variant="success" className="shrink-0">
                          {d.currency} {d.amount.toLocaleString()}
                        </Badge>
                      </div>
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
