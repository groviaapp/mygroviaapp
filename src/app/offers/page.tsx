'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Copy, MapPin, Plus, Search, Tag, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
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
import { apiFetch } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface OfferItem {
  id: string;
  title: string;
  description: string;
  category: string;
  discountLabel: string;
  promoCode: string;
  hasPromoCode: boolean;
  price: number;
  originalPrice: number;
  currency: string;
  coverUrl: string;
  location: string;
  claimsCount: number;
  claimed: boolean;
  isCreator: boolean;
}

export default function OffersDirectoryPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'active' | 'claimed' | 'mine'>('active');
  const [query, setQuery] = useState('');
  const [offers, setOffers] = useState<OfferItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [discountLabel, setDiscountLabel] = useState('20% OFF');
  const [promoCode, setPromoCode] = useState('');
  const [category, setCategory] = useState('Shopping');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadOffers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ tab });
      if (query.trim()) qs.set('q', query.trim());
      const res = await apiFetch<OfferItem[]>(`/offers?${qs.toString()}`);
      setOffers(Array.isArray(res) ? res : []);
    } catch {
      setOffers([]);
    } finally {
      setLoading(false);
    }
  }, [tab, query]);

  useEffect(() => {
    const timer = setTimeout(() => void loadOffers(), 150);
    return () => clearTimeout(timer);
  }, [loadOffers]);

  async function handleClaim(offer: OfferItem) {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    setBusyId(offer.id);
    try {
      const res = await apiFetch<{ claimed: boolean; promoCode: string; claimsCount: number }>(
        `/offers/${offer.id}`,
        { method: 'POST' }
      );
      setOffers((prev) =>
        prev.map((o) =>
          o.id === offer.id
            ? { ...o, claimed: true, promoCode: res.promoCode, claimsCount: res.claimsCount }
            : o
        )
      );
      success('Deal claimed!');
    } catch (err) {
      error('Could not claim deal', err instanceof Error ? err.message : undefined);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm('Delete this offer?')) return;
    try {
      await apiFetch(`/offers/${id}`, { method: 'DELETE' });
      setOffers((prev) => prev.filter((o) => o.id !== id));
      success('Offer removed');
    } catch (err) {
      error('Could not delete offer', err instanceof Error ? err.message : undefined);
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
      await apiFetch('/offers', {
        method: 'POST',
        json: {
          title: title.trim(),
          discountLabel: discountLabel.trim(),
          promoCode: promoCode.trim(),
          category,
          location: location.trim(),
          description: description.trim(),
        },
      });
      success('Offer published');
      setCreateOpen(false);
      setTitle('');
      setPromoCode('');
      setLocation('');
      setDescription('');
      await loadOffers();
    } catch (err) {
      error('Could not publish offer', err instanceof Error ? err.message : undefined);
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
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Deals & Offers</h1>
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
              <span>Post Deal</span>
            </Button>
          </div>

          <div className="px-4 pb-3">
            <div className="relative rounded-full border border-bord-card/80 bg-bg-pr focus-within:border-brand-900/60 transition-colors">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-lab-sc" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search discounts & promo deals..."
                className="w-full h-10 rounded-full bg-transparent pl-10 pr-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
              />
            </div>
          </div>

          <Tabs
            value={tab}
            onChange={(k) => setTab(k as 'active' | 'claimed' | 'mine')}
            tabs={[
              { key: 'active', label: 'All Deals' },
              { key: 'claimed', label: 'Claimed' },
              { key: 'mine', label: 'My Offers' },
            ]}
          />
        </div>

        <div className="p-4 space-y-4">
          {loading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2].map((n) => (
                <div key={n} className="h-44 rounded-2xl bg-fill-qt" />
              ))}
            </div>
          ) : offers.length === 0 ? (
            <EmptyState
              icon={Tag}
              title="No offers found"
              description="Share exclusive discounts, flash deals, or promo codes with Grovia shoppers."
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
                  Post Deal
                </Button>
              }
            />
          ) : (
            offers.map((offer) => (
              <div
                key={offer.id}
                className="rounded-2xl border border-bord-pr bg-bg-pr overflow-hidden"
              >
                <div className="relative h-32 bg-fill-qt overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveMediaUrl(offer.coverUrl) || '/assets/covers/default-cover.png'}
                    alt={offer.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 left-3">
                    <Badge variant="brand">{offer.discountLabel}</Badge>
                  </div>
                </div>
                <div className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-par-l font-bold text-lab-pr">{offer.title}</h2>
                      {offer.location && (
                        <p className="text-cap-s text-lab-sc inline-flex items-center gap-1 mt-0.5">
                          <MapPin className="h-3 w-3" /> {offer.location}
                        </p>
                      )}
                    </div>
                    {offer.isCreator && (
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => void handleDelete(offer.id)}
                        aria-label="Delete offer"
                      >
                        <Trash2 className="h-4 w-4 text-red-900" />
                      </Button>
                    )}
                  </div>
                  {offer.description && (
                    <p className="text-par-s text-lab-sc">{offer.description}</p>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                    <span className="text-cap-l text-lab-sc">{offer.claimsCount} claimed</span>
                    {offer.claimed && offer.promoCode ? (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(offer.promoCode);
                          success('Promo code copied');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-green-900/12 text-green-900 px-3.5 py-1.5 text-cap-l font-bold cursor-pointer"
                      >
                        <span>{offer.promoCode}</span>
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <Button
                        size="sm"
                        variant={offer.claimed ? 'secondary' : 'primary'}
                        loading={busyId === offer.id}
                        disabled={offer.claimed}
                        onClick={() => void handleClaim(offer)}
                      >
                        {offer.claimed ? 'Claimed' : 'Claim Deal'}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Post a Deal / Offer">
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Deal title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. 20% Off All Summer Sneakers"
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Discount badge"
              value={discountLabel}
              onChange={(e) => setDiscountLabel(e.target.value)}
              placeholder="20% OFF"
              required
            />
            <Input
              label="Promo code (optional)"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value)}
              placeholder="GROVIA20"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="Shopping">Shopping</option>
              <option value="Food & Dining">Food & Dining</option>
              <option value="Digital Goods">Digital Goods</option>
              <option value="Services">Services</option>
            </Select>
            <Input
              label="Location (optional)"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Online or City"
            />
          </div>
          <Textarea
            label="Details"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Terms, redemption instructions..."
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Publish Deal
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
