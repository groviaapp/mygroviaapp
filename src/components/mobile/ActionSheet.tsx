'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { useBottomSheetDrag } from './useBottomSheetDrag';

interface ActionSheetProps {
  open: boolean;
  onClose: () => void;
  muted?: boolean;
  children: React.ReactNode;
}

/**
 * Replicates PHP mobile bottom sheet (`mobile/components/general/sheets/ActionSheet.vue`),
 * upgraded with manual swipe-down drag-to-dismiss on both the handle and scroll-top body.
 */
export function ActionSheet({ open, onClose, muted = true, children }: ActionSheetProps) {
  const { sheetRef, scrollRef, sheetStyle, backdropStyle, handleTapClose, handleProps, bodyProps } =
    useBottomSheetDrag({ open, onClose });

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex flex-col pt-[max(3.5rem,calc(env(safe-area-inset-top)+1rem))] px-safe overflow-hidden"
      role="dialog"
      aria-modal="true"
    >
      {/* Backdrop fades proportionally as the user drags the sheet down */}
      <div
        onClick={onClose}
        style={backdropStyle}
        className="fixed inset-0 bg-black/70"
        aria-hidden="true"
      />

      <div
        ref={sheetRef}
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'relative z-10 max-h-[85dvh] flex flex-col mt-auto rounded-t-3xl shadow-2xl',
          muted ? 'bg-bg-sc' : 'bg-bg-pr'
        )}
      >
        {/* Drag handle: touch-none prevents browser pull-to-refresh while swiping down */}
        <button
          type="button"
          onClick={handleTapClose}
          {...handleProps}
          className="flex justify-center cursor-grab active:cursor-grabbing h-11 shrink-0 items-center w-full touch-none select-none"
          aria-label="Drag down or tap to close sheet"
        >
          <span className="w-10 h-1 bg-lab-sc/70 rounded-full" />
        </button>

        <div
          ref={scrollRef}
          {...bodyProps}
          className="flex-1 overflow-y-auto overscroll-y-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pb-safe-standalone"
        >
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}

export function ActionSheetGroup({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-bg-pr overflow-hidden divide-y divide-bord-sc">{children}</div>
  );
}

export function ActionSheetItem({
  label,
  icon: Icon,
  danger = false,
  onClick,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  danger?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'w-full flex items-center justify-between px-5 py-3.5 leading-none cursor-pointer hover:bg-fill-qt transition-colors text-left',
        danger ? 'text-red-900' : 'text-lab-pr2'
      )}
    >
      <span className="text-par-m font-semibold flex-1 truncate mr-3">{label}</span>
      <Icon className="size-5 shrink-0" />
    </button>
  );
}
