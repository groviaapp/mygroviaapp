'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import type { SystemBadgeDef } from '@/lib/merits';

/**
 * Renders an authentic Social-Node Nova system emblem SVG badge (`__badge.ejs`)
 * with hover tooltip label.
 */
export function SystemEmblemBadge({
  badge,
  size = 18,
  className,
}: {
  badge: Pick<SystemBadgeDef, 'code' | 'label' | 'iconSrc'>;
  size?: number;
  className?: string;
}) {
  return (
    <span
      title={badge.label}
      aria-label={badge.label}
      style={{ width: size, height: size }}
      className={cn(
        'group/emblem relative inline-flex shrink-0 items-center justify-center align-middle leading-none',
        className
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={badge.iconSrc}
        alt={badge.label}
        width={size}
        height={size}
        className="block size-full object-contain"
      />
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 whitespace-nowrap rounded-lg bg-neutral-900 px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover/emblem:opacity-100 z-50"
      >
        {badge.label}
      </span>
    </span>
  );
}

export function SystemEmblemBadgeList({
  badges,
  size = 18,
  max = 5,
  className,
}: {
  badges?: Array<Pick<SystemBadgeDef, 'code' | 'label' | 'iconSrc'>>;
  size?: number;
  max?: number;
  className?: string;
}) {
  if (!badges || badges.length === 0) return null;
  return (
    <span className={cn('inline-flex items-center gap-1 align-middle', className)}>
      {badges.slice(0, max).map((b) => (
        <SystemEmblemBadge key={b.code} badge={b} size={size} />
      ))}
    </span>
  );
}
