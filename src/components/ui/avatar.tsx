'use client';

import * as React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { resolveMediaUrl } from '@/lib/media-url';

export interface AvatarProps {
  src?: string | null;
  alt?: string;
  fallback?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  verified?: boolean;
  online?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-[38px] w-[38px] text-cap-s',
  md: 'h-[52px] w-[52px] text-par-s',
  lg: 'h-14 w-14 text-par-l',
  xl: 'h-24 w-24 text-title-2',
};

export const DEFAULT_AVATAR_URL = '/assets/avatars/placeholder.jpg';

export function normalizeAvatarSrc(src?: string | null): string {
  const resolved = resolveMediaUrl(src);
  if (!resolved) return DEFAULT_AVATAR_URL;
  if (
    resolved === '/assets/avatars/default-avatar.png' ||
    resolved === '/assets/avatars/default.png' ||
    resolved === '/assets/avatars/default' ||
    resolved.endsWith('/blank_profile.png') ||
    resolved.endsWith('/blank_profile_male.png') ||
    resolved.endsWith('/blank_profile_female.png')
  ) {
    return DEFAULT_AVATAR_URL;
  }
  return resolved;
}

export function normalizeCoverSrc(src?: string | null): string {
  const resolved = resolveMediaUrl(src);
  if (!resolved || resolved === '/assets/covers/default.png') {
    return '/assets/covers/default-cover.png';
  }
  return resolved;
}

export function Avatar({
  src,
  alt = 'Avatar',
  fallback,
  size = 'md',
  verified,
  online,
  className,
}: AvatarProps) {
  const normalizedSrc = React.useMemo(() => normalizeAvatarSrc(src), [src]);
  const imgRef = React.useRef<HTMLImageElement | null>(null);
  const [failedForSrc, setFailedForSrc] = React.useState<string | null>(null);
  const [exhaustedForSrc, setExhaustedForSrc] = React.useState<string | null>(null);

  const fallbackApplied = failedForSrc === normalizedSrc;
  const imgError = exhaustedForSrc === normalizedSrc;
  const effectiveSrc = fallbackApplied ? DEFAULT_AVATAR_URL : normalizedSrc;
  const initials = (fallback || alt || 'U').slice(0, 2).toUpperCase();

  React.useEffect(() => {
    const img = imgRef.current;
    if (!img || !effectiveSrc) return;
    if (img.complete && img.naturalWidth === 0) {
      queueMicrotask(() => {
        if (!fallbackApplied && normalizedSrc !== DEFAULT_AVATAR_URL) {
          setFailedForSrc(normalizedSrc);
        } else {
          setExhaustedForSrc(normalizedSrc);
        }
      });
    }
  }, [effectiveSrc, fallbackApplied, normalizedSrc]);

  return (
    <div className={cn('relative inline-flex shrink-0 aspect-square rounded-full', SIZE_CLASSES[size], className)}>
      {effectiveSrc && !imgError ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          key={effectiveSrc}
          src={effectiveSrc}
          alt={alt}
          decoding="async"
          suppressHydrationWarning
          onError={() => {
            if (!fallbackApplied && normalizedSrc !== DEFAULT_AVATAR_URL) {
              setFailedForSrc(normalizedSrc);
            } else {
              setExhaustedForSrc(normalizedSrc);
            }
          }}
          className="h-full w-full aspect-square rounded-full object-cover bg-fill-sc border border-bord-card"
        />
      ) : (
        <div className="h-full w-full aspect-square rounded-full bg-fill-tr text-lab-pr font-semibold flex items-center justify-center border border-bord-card">
          {initials}
        </div>
      )}
      {online && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-green-900 ring-2 ring-bg-pr"
        />
      )}
      {verified && (
        <span
          title="Verified"
          className="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full bg-brand-900 text-white flex items-center justify-center ring-2 ring-bg-pr"
        >
          <Check className="h-2.5 w-2.5 stroke-[3]" />
        </span>
      )}
    </div>
  );
}

export function VerifiedBadge({ className }: { className?: string }) {
  return (
    <span
      title="Verified"
      className={cn(
        'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand-900 text-white align-middle',
        className
      )}
    >
      <Check className="h-2.5 w-2.5 stroke-[3]" />
    </span>
  );
}
