'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export type SystemBadgeKey =
  | 'verified'
  | 'pro'
  | 'admin'
  | 'moderator'
  | 'founder'
  | 'trusted'
  | 'email_verified';

export interface SystemBadgeDef {
  key: SystemBadgeKey;
  label: string;
  description: string;
  iconSrc: string;
}

/**
 * Exact Social-Node Nova system badges (`__badge.ejs` + `public/nova/images/svg/system/*_badge.svg`)
 */
export const SYSTEM_BADGE_CATALOG: SystemBadgeDef[] = [
  {
    key: 'verified',
    label: 'Verified User',
    description: 'Authentic identity verified by Grovia.',
    iconSrc: '/assets/badges/verified_badge.svg',
  },
  {
    key: 'pro',
    label: 'Pro Member',
    description: 'Active Grovia Pro subscriber with creator perks.',
    iconSrc: '/assets/badges/pro_badge.svg',
  },
  {
    key: 'admin',
    label: 'Administrator',
    description: 'Official Grovia platform administrator.',
    iconSrc: '/assets/badges/admin_badge.svg',
  },
  {
    key: 'moderator',
    label: 'Moderator',
    description: 'Community safety and moderation steward.',
    iconSrc: '/assets/badges/moderator_badge.svg',
  },
  {
    key: 'founder',
    label: 'Founding Member',
    description: 'Early founding supporter of the Grovia community.',
    iconSrc: '/assets/badges/founder_badge.svg',
  },
  {
    key: 'trusted',
    label: 'Trusted Member',
    description: 'Earned recognition through community merits and positive engagement.',
    iconSrc: '/assets/badges/trusted_badge.svg',
  },
  {
    key: 'email_verified',
    label: 'Email Verified',
    description: 'Confirmed email address for account security.',
    iconSrc: '/assets/badges/email_verified_badge.svg',
  },
];

const BADGE_MAP = new Map<SystemBadgeKey, SystemBadgeDef>(
  SYSTEM_BADGE_CATALOG.map((b) => [b.key, b])
);

export function SystemBadgeIcon({
  badge,
  size = 18,
  labelOverride,
  className,
}: {
  badge: SystemBadgeKey;
  size?: number;
  labelOverride?: string;
  className?: string;
}) {
  const def = BADGE_MAP.get(badge) || SYSTEM_BADGE_CATALOG[0];
  const label = labelOverride || def.label;
  return (
    <span
      title={label}
      aria-label={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center align-middle leading-none select-none',
        className
      )}
      style={{ width: size, height: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={def.iconSrc}
        alt={label}
        width={size}
        height={size}
        className="block size-full object-contain"
      />
    </span>
  );
}

export function UserBadgesRow({
  badges,
  verified,
  role,
  isPro,
  proPackageName,
  size = 18,
  className,
}: {
  badges?: SystemBadgeKey[];
  verified?: boolean;
  role?: string;
  isPro?: boolean;
  proPackageName?: string;
  size?: number;
  className?: string;
}) {
  const resolved: SystemBadgeKey[] = [];
  const pushUnique = (k: SystemBadgeKey) => {
    if (!resolved.includes(k)) resolved.push(k);
  };

  if (Array.isArray(badges) && badges.length > 0) {
    badges.forEach(pushUnique);
  } else {
    if (verified) pushUnique('verified');
    if (isPro) pushUnique('pro');
    if (role === 'root' || role === 'admin') pushUnique('admin');
    else if (role === 'moderator') pushUnique('moderator');
  }

  if (resolved.length === 0) return null;

  return (
    <span className={cn('inline-flex items-center gap-1 align-middle shrink-0', className)}>
      {resolved.map((key) => (
        <SystemBadgeIcon
          key={key}
          badge={key}
          size={size}
          labelOverride={key === 'pro' && proPackageName ? `${proPackageName} Member` : undefined}
        />
      ))}
    </span>
  );
}

export interface MeritCategoryDef {
  code: string;
  name: string;
  description: string;
  iconSrc: string;
  points: number;
}

/**
 * Social-Node Nova merit categories paired with their official PNG icons (`public/assets/merits/*.png`)
 */
export const MERIT_CATEGORY_CATALOG: MeritCategoryDef[] = [
  {
    code: 'collaboration',
    name: 'Collaboration',
    description: 'Teamwork, generosity, and lifting up others in the community.',
    iconSrc: '/assets/merits/Collaboration.png',
    points: 15,
  },
  {
    code: 'integrity',
    name: 'Integrity',
    description: 'Honesty, trustworthiness, and leading by example.',
    iconSrc: '/assets/merits/Integrity.png',
    points: 20,
  },
  {
    code: 'quality',
    name: 'Quality',
    description: 'Outstanding posts, craftsmanship, and high-value contributions.',
    iconSrc: '/assets/merits/Quality.png',
    points: 15,
  },
  {
    code: 'respect',
    name: 'Respect',
    description: 'Kindness, empathy, and constructive community conversations.',
    iconSrc: '/assets/merits/Respect.png',
    points: 10,
  },
];

export function getMeritCategoryByCode(code?: string | null): MeritCategoryDef {
  const norm = String(code || '').trim().toLowerCase();
  return (
    MERIT_CATEGORY_CATALOG.find(
      (c) => c.code === norm || c.name.toLowerCase() === norm
    ) || MERIT_CATEGORY_CATALOG[0]
  );
}
