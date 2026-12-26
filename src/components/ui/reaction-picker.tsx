'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export interface NovaReactionDef {
  key: 'like' | 'love' | 'haha' | 'yay' | 'wow' | 'sad' | 'angry';
  unifiedId: string;
  nativeSymbol: string;
  title: string;
  imageUrl: string;
  color: string;
  animClass: string;
}

/**
 * Exact Social-Node Nova reaction catalog (`__reactions_container.ejs` + `public/nova/images/reactions`).
 */
export const NOVA_REACTIONS: NovaReactionDef[] = [
  {
    key: 'like',
    unifiedId: '1f44d',
    nativeSymbol: '👍',
    title: 'Like',
    imageUrl: '/assets/reactions/like.png',
    color: '#1d9bf0',
    animClass: 'origin-bottom animate-nova-bounce',
  },
  {
    key: 'love',
    unifiedId: '2764-fe0f',
    nativeSymbol: '❤️',
    title: 'Love',
    imageUrl: '/assets/reactions/love.png',
    color: '#f4212e',
    animClass: 'animate-nova-heartbeat',
  },
  {
    key: 'haha',
    unifiedId: '1f602',
    nativeSymbol: '😂',
    title: 'Haha',
    imageUrl: '/assets/reactions/haha.png',
    color: '#f59e0b',
    animClass: 'origin-top animate-nova-swing',
  },
  {
    key: 'yay',
    unifiedId: '1f917',
    nativeSymbol: '🤗',
    title: 'Yay',
    imageUrl: '/assets/reactions/yay.png',
    color: '#f59e0b',
    animClass: 'animate-nova-pulse',
  },
  {
    key: 'wow',
    unifiedId: '1f62e',
    nativeSymbol: '😮',
    title: 'Wow',
    imageUrl: '/assets/reactions/wow.png',
    color: '#f59e0b',
    animClass: 'animate-nova-fade-down',
  },
  {
    key: 'sad',
    unifiedId: '1f622',
    nativeSymbol: '😢',
    title: 'Sad',
    imageUrl: '/assets/reactions/sad.png',
    color: '#f59e0b',
    animClass: 'origin-top animate-nova-swing',
  },
  {
    key: 'angry',
    unifiedId: '1f621',
    nativeSymbol: '😡',
    title: 'Angry',
    imageUrl: '/assets/reactions/angry.png',
    color: '#ef4444',
    animClass: 'animate-nova-head-shake',
  },
];

export function getNovaReactionById(unifiedId?: string | null): NovaReactionDef | null {
  if (!unifiedId) return null;
  const clean = unifiedId.toLowerCase();
  return (
    NOVA_REACTIONS.find(
      (r) => r.unifiedId === clean || r.key === clean || r.nativeSymbol === unifiedId
    ) || null
  );
}

export function NovaReactionIcon({
  unifiedId,
  nativeSymbol,
  size = 18,
  className,
}: {
  unifiedId?: string | null;
  nativeSymbol?: string;
  size?: number;
  className?: string;
}) {
  const def = getNovaReactionById(unifiedId) || getNovaReactionById(nativeSymbol);
  if (!def) {
    return (
      <span className={cn('inline-flex items-center justify-center leading-none', className)}>
        {nativeSymbol || '👍'}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={def.imageUrl}
      alt={def.title}
      width={size}
      height={size}
      className={cn('inline-block object-contain shrink-0 select-none', className)}
      draggable={false}
    />
  );
}

export function FloatingReactionBar({
  onSelect,
  activeId,
  compact = false,
  className,
  onMouseEnter,
  onMouseLeave,
}: {
  onSelect: (reaction: NovaReactionDef) => void;
  activeId?: string | null;
  compact?: boolean;
  className?: string;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}) {
  return (
    <div
      role="menu"
      aria-label="Choose a reaction"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={cn(
        'flex items-center w-max max-w-[calc(100vw-1rem)] rounded-full border border-bord-pr bg-bg-pr shadow-xl',
        compact ? 'p-1 gap-0.5' : 'p-1.5 gap-0.5',
        className
      )}
    >
      {NOVA_REACTIONS.map((reaction, idx) => {
        const isSelected = activeId === reaction.unifiedId;
        return (
          <button
            key={reaction.key}
            type="button"
            role="menuitem"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(reaction);
            }}
            style={{ animationDelay: `${idx * 35}ms` }}
            title={reaction.title}
            aria-label={reaction.title}
            className={cn(
              'group/rxn relative inline-flex items-center justify-center rounded-full cursor-pointer animate-nova-reaction-in transition-transform duration-200 hover:z-10 hover:-translate-y-1.5 hover:scale-125 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-900',
              compact ? 'size-8 p-0.5' : 'size-10 p-0.5',
              isSelected && 'ring-2 ring-brand-900/60 bg-brand-900/8'
            )}
          >
            {/* Floating dark tooltip pill matching Nova __reactions_container.ejs */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 -translate-y-full rounded-full bg-lab-pr px-2 py-0.5 text-[10px] font-bold leading-3.5 whitespace-nowrap text-bg-pr opacity-0 transition-opacity group-hover/rxn:opacity-100 shadow-sm"
            >
              {reaction.title}
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={reaction.imageUrl}
              alt={reaction.title}
              draggable={false}
              className={cn('size-full object-contain', reaction.animClass)}
            />
          </button>
        );
      })}
    </div>
  );
}
