'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, HeartHandshake, ImagePlus, Plus, Search, Users } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Avatar } from '@/components/ui/avatar';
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

interface CampaignSummary {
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
  creator?: {
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified?: boolean;
  };
}

const CATEGORIES = ['Community', 'Education', 'Medical', 'Creative Project', 'Startup', 'Charity'];

export default function FundingDirectoryPage() {
  const router = useRouter();
  const { user, bootstrap } = useApp();
  const { success, error } = useToast();
  const currency = bootstrap?.config?.defaultCurrency || 'NGN';

  const [tab, setTab] = useState<'active' | 'mine'>('active');
  const [query, setQuery] = useState('');
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Community');
  const [goalAmount, setGoalAmount] = useState('');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ tab });
      if (query.trim()) qs.set('q', query.trim());
      const res = await apiFetch<CampaignSummary[]>(`/funding?${qs.toString()}`);
      setCampaigns(Array.isArray(res) ? res : []);
    } catch {
      setCampaigns([]);
    } finally {
      setLoading(false);
    }
  }, [tab, query]);

  useEffect(() => {
    const timer = setTimeout(() => void loadCampaigns(), 150);
    return () => clearTimeout(timer);
  }, [loadCampaigns]);

  async function handleUploadCover(file: File) {
    setUploadingCover(true);
    try {
      const up = await uploadFileToR2(file, 'covers', 'user_cover');
      setCoverUrl(up.publicUrl);
      success('Cover uploaded');
    } catch (err) {
      error('Upload failed', err instanceof Error ? err.message : undefined);
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    setSubmitting(true);
    try {
      const created = await apiFetch<{ id: string }>('/funding', {
        method: 'POST',
        json: {
          title: title.trim(),
          category,
          goalAmount: Number(goalAmount),
          description: description.trim(),
          coverUrl: coverUrl || undefined,
        },
      });
      success('Campaign launched');
      setCreateOpen(false);
      setTitle('');
      setGoalAmount('');
      setDescription('');
      setCoverUrl('');
      router.push(`/funding/${created.id}`);
    } catch (err) {
      error('Could not launch campaign', err instanceof Error ? err.message : undefined);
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
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Crowdfunding</h1>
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
              <span>Raise Funds</span>
            </Button>
          </div>

          <div className="px-4 pb-3">
            <div className="relative rounded-full border border-bord-card/80 bg-bg-pr focus-within:border-brand-900/60 transition-colors">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-lab-sc" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search causes & funding campaigns..."
                className="w-full h-10 rounded-full bg-transparent pl-10 pr-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
              />
            </div>
          </div>

          <Tabs
            value={tab}
            onChange={(k) => setTab(k as 'active' | 'mine')}
            tabs={[
              { key: 'active', label: 'Explore Campaigns' },
              { key: 'mine', label: 'My Campaigns' },
            ]}
          />
        </div>

        <div className="p-4 space-y-4">
          {loading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2].map((n) => (
                <div key={n} className="h-56 rounded-2xl bg-fill-qt" />
              ))}
            </div>
          ) : campaigns.length === 0 ? (
            <EmptyState
              icon={HeartHandshake}
              title="No campaigns yet"
              description="Start a community fundraiser or support a creator project directly from your Wallet."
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
                  Start Campaign
                </Button>
              }
            />
          ) : (
            campaigns.map((c) => (
              <Link
                key={c.id}
                href={`/funding/${c.id}`}
                className="block rounded-2xl border border-bord-pr bg-bg-pr overflow-hidden hover:border-bord-card transition-colors group"
              >
                <div className="relative h-40 bg-fill-qt overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveMediaUrl(c.coverUrl) || '/assets/covers/default-cover.png'}
                    alt={c.title}
                    className="w-full h-full object-cover group-hover:scale-[1.01] transition-transform"
                  />
                  <div className="absolute top-3 left-3">
                    <Badge variant="brand">{c.category}</Badge>
                  </div>
                </div>
                <div className="p-4 space-y-3">
                  <div>
                    <h2 className="text-par-l font-bold text-lab-pr group-hover:underline">
                      {c.title}
                    </h2>
                    <p className="text-par-s text-lab-sc line-clamp-2 mt-1">{c.description}</p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="h-2 rounded-full bg-fill-qt overflow-hidden">
                      <div
                        className="h-full bg-brand-900 rounded-full transition-all"
                        style={{ width: `${c.progressPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-cap-l">
                      <span className="font-bold text-lab-pr">
                        {c.currency} {c.raisedAmount.toLocaleString()}{' '}
                        <span className="font-normal text-lab-sc">
                          of {c.currency} {c.goalAmount.toLocaleString()}
                        </span>
                      </span>
                      <span className="font-semibold text-brand-900">{c.progressPct}%</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-cap-s text-lab-sc">
                    {c.creator ? (
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar src={c.creator.avatar} alt={c.creator.username} size="xs" />
                        <span className="truncate font-medium text-lab-pr2">
                          by {c.creator.firstName} {c.creator.lastName}
                        </span>
                      </div>
                    ) : (
                      <span />
                    )}
                    <span className="inline-flex items-center gap-1 shrink-0">
                      <Users className="h-3.5 w-3.5" /> {c.donorsCount} supporters
                    </span>
                  </div>
                </div>
              </Link>
            ))
          )}
        </div>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Launch Crowdfunding Campaign">
        <form onSubmit={handleCreate} className="space-y-4">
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
              className="w-full h-24 rounded-xl border border-dashed border-bord-pr bg-fill-qt/50 hover:bg-fill-qt flex flex-col items-center justify-center gap-1 text-cap-l text-lab-sc cursor-pointer overflow-hidden"
            >
              {coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={resolveMediaUrl(coverUrl) || coverUrl} alt="Cover" className="w-full h-full object-cover" />
              ) : (
                <>
                  <ImagePlus className="h-5 w-5" />
                  <span>{uploadingCover ? 'Uploading...' : 'Upload campaign cover'}</span>
                </>
              )}
            </button>
          </div>
          <Input
            label="Campaign title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What are you raising funds for?"
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Input
              label={`Goal (${currency})`}
              type="number"
              min="100"
              value={goalAmount}
              onChange={(e) => setGoalAmount(e.target.value)}
              placeholder="e.g. 50000"
              required
            />
          </div>
          <Textarea
            label="Story & impact"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Explain your goal and how funds will be used..."
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting} disabled={uploadingCover}>
              Launch Campaign
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
