'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BadgeCheck, Check, Crown, Wallet } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';

interface ProPackageItem {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  price: number;
  currency: string;
  durationDays: number;
  grantVerified: boolean;
  boostQuota: number;
  adCredits: number;
  perks: string[];
}

interface ActiveMembership {
  id: string;
  packageSlug: string;
  packageName: string;
  expiresAt: string;
}

export default function ProPackagesPage() {
  const router = useRouter();
  const { user, refreshBootstrap } = useApp();
  const { success, error } = useToast();

  const [packages, setPackages] = useState<ProPackageItem[]>([]);
  const [active, setActive] = useState<ActiveMembership | null>(null);
  const [loading, setLoading] = useState(true);
  const [busySlug, setBusySlug] = useState<string | null>(null);

  const loadPro = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        packages: ProPackageItem[];
        activeMembership: ActiveMembership | null;
      }>('/pro');
      setPackages(res.packages || []);
      setActive(res.activeMembership || null);
    } catch {
      setPackages([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPro();
  }, [loadPro]);

  async function handleSubscribe(pkg: ProPackageItem) {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    setBusySlug(pkg.slug);
    try {
      await apiFetch('/pro', {
        method: 'POST',
        json: { action: 'subscribe', packageSlug: pkg.slug },
      });
      success(`Upgraded to ${pkg.name}!`);
      await Promise.all([loadPro(), refreshBootstrap()]);
    } catch (err) {
      error('Upgrade failed', err instanceof Error ? err.message : undefined);
    } finally {
      setBusySlug(null);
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
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Grovia Pro</h1>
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
          <div className="rounded-2xl border border-bord-pr bg-fill-qt/50 p-5 space-y-2">
            <div className="inline-flex items-center gap-1.5 text-brand-900 font-semibold text-cap-l">
              <Crown className="h-4 w-4" />
              <span>Membership Tiers</span>
            </div>
            <h2 className="text-title-2 font-bold text-lab-pr">
              Unlock verified status & boosted reach
            </h2>
            <p className="text-par-s text-lab-sc">
              Upgrade instantly using your Grovia Wallet balance. Verified badge activates immediately.
            </p>
            {active && (
              <div className="pt-2">
                <Badge variant="success">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  Active: {active.packageName} · Expires{' '}
                  {new Date(active.expiresAt).toLocaleDateString()}
                </Badge>
              </div>
            )}
          </div>

          {loading ? (
            <div className="space-y-4 animate-pulse">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-48 rounded-2xl bg-fill-qt" />
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              {packages.map((pkg, idx) => {
                const isCurrent = active?.packageSlug === pkg.slug;
                return (
                  <div
                    key={pkg.id}
                    className={`rounded-2xl border p-5 space-y-4 bg-bg-pr ${
                      idx === 1 ? 'border-brand-900/60' : 'border-bord-pr'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-title-3 font-bold text-lab-pr">{pkg.name}</h3>
                          {idx === 1 && <Badge variant="brand">Popular</Badge>}
                          {isCurrent && <Badge variant="success">Current</Badge>}
                        </div>
                        <p className="text-par-s text-lab-sc mt-0.5">{pkg.tagline}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-title-3 font-bold text-lab-pr">
                          {pkg.currency} {pkg.price.toLocaleString()}
                        </p>
                        <p className="text-cap-s text-lab-sc">per {pkg.durationDays} days</p>
                      </div>
                    </div>

                    <ul className="space-y-2">
                      {pkg.perks.map((perk) => (
                        <li key={perk} className="flex items-center gap-2 text-par-s text-lab-pr2">
                          <Check className="h-4 w-4 text-green-900 shrink-0" />
                          <span>{perk}</span>
                        </li>
                      ))}
                    </ul>

                    <Button
                      size="md"
                      variant={idx === 1 ? 'primary' : 'secondary'}
                      className="w-full"
                      loading={busySlug === pkg.slug}
                      disabled={isCurrent}
                      onClick={() => void handleSubscribe(pkg)}
                    >
                      {isCurrent ? 'Active Plan' : `Upgrade to ${pkg.name}`}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
