'use client';

import React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getPreviousInAppRoute } from '@/lib/navigation-history';
import { cn } from '@/lib/utils';

export function BackButton({
  fallbackHref = '/',
  label = 'Go back',
  className,
  onBeforeBack,
}: {
  fallbackHref?: string;
  label?: string;
  className?: string;
  onBeforeBack?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();

  function handleBack(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    onBeforeBack?.();

    const currentFull =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : pathname || '/';

    const prevInApp = getPreviousInAppRoute(currentFull);

    // Prefer real browser back when we know the previous entry is inside our app
    if (prevInApp && typeof window !== 'undefined' && window.history.length > 1) {
      const beforeHref = window.location.href;
      router.back();
      // Safety net: if browser back does not change the URL (e.g. PWA or same-route hash),
      // navigate cleanly to the previous in-app route or fallbackHref.
      window.setTimeout(() => {
        if (window.location.href === beforeHref) {
          router.push(prevInApp !== currentFull ? prevInApp : fallbackHref);
        }
      }, 280);
      return;
    }

    // No in-app history (direct link / page refresh / PWA cold launch) → go to fallbackHref
    router.push(fallbackHref);
  }

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label={label}
      className={cn(
        'inline-flex items-center justify-center size-9 -ml-1.5 rounded-full text-lab-pr hover:bg-fill-tr active:scale-95 transition-all cursor-pointer shrink-0',
        className
      )}
    >
      <ArrowLeft className="h-5 w-5" />
    </button>
  );
}
