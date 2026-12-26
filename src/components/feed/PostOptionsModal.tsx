'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useBottomSheetDrag } from '@/components/mobile/useBottomSheetDrag';
import {
  AlertTriangle,
  AlignLeft,
  Bot,
  Check,
  ChevronRight,
  Clock,
  FileText,
  Hash,
  Heading1,
  Lock,
  MapPin,
  MessageSquareOff,
  Music,
  Palette,
  PenLine,
  Smile,
  Wand2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getPostBackgroundPreset, PostFeelingOption } from '@/lib/post-presets';
import { cn } from '@/lib/utils';

export interface PostOptionsModalProps {
  open: boolean;
  onClose: () => void;
  showTitle: boolean;
  showLocation: boolean;
  location: string;
  showBgPicker: boolean;
  backgroundPreset: string | null;
  feeling: PostFeelingOption | null;
  showSchedule: boolean;
  scheduledAt: string;
  showMonetize: boolean;
  commentsDisabled: boolean;
  isSensitive: boolean;
  isAiGenerated: boolean;
  aiComposeEnabled: boolean;
  aiLoading: boolean;
  onPickAudio: () => void;
  onPickDocument: () => void;
  onToggleBackground: () => void;
  onOpenFeeling: () => void;
  onToggleHeadline: () => void;
  onToggleLocation: () => void;
  onToggleSchedule: () => void;
  onToggleMonetize: () => void;
  onToggleCommentsDisabled: () => void;
  onToggleSensitive: () => void;
  onToggleAiGenerated: () => void;
  onAiAssist: (mode: 'draft' | 'improve' | 'hashtags' | 'summary') => void;
}

function TogglePill({ checked, danger = false }: { checked: boolean; danger?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors duration-200',
        checked ? (danger ? 'bg-red-900' : 'bg-brand-900') : 'bg-fill-pr border border-bord-pr'
      )}
    >
      <span
        className={cn(
          'inline-block size-4.5 rounded-full bg-white shadow-xs transition-transform duration-200',
          checked ? 'translate-x-[19px]' : 'translate-x-[3px]'
        )}
      />
    </span>
  );
}

/**
 * Responsive Post Options overlay portaled to document.body so it never clips or traps
 * inside the "New publication" modal. Renders as a smooth bottom sheet on mobile and
 * a crisp centered card on desktop, matching Grovia's typography and color tokens.
 */
export function PostOptionsModal({
  open,
  onClose,
  showTitle,
  showLocation,
  location,
  showBgPicker,
  backgroundPreset,
  feeling,
  showSchedule,
  scheduledAt,
  showMonetize,
  commentsDisabled,
  isSensitive,
  isAiGenerated,
  aiComposeEnabled,
  aiLoading,
  onPickAudio,
  onPickDocument,
  onToggleBackground,
  onOpenFeeling,
  onToggleHeadline,
  onToggleLocation,
  onToggleSchedule,
  onToggleMonetize,
  onToggleCommentsDisabled,
  onToggleSensitive,
  onToggleAiGenerated,
  onAiAssist,
}: PostOptionsModalProps) {
  const { sheetRef, scrollRef, sheetStyle, backdropStyle, handleProps, bodyProps } =
    useBottomSheetDrag({
      open,
      onClose,
      maxViewportWidth: 640, // Bottom sheet on mobile (< sm), centered modal on desktop
    });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const activeBg = getPostBackgroundPreset(backgroundPreset);
  const activeCount = [
    Boolean(feeling),
    Boolean(backgroundPreset || showBgPicker),
    showTitle,
    showLocation,
    showSchedule,
    showMonetize,
    commentsDisabled,
    isSensitive,
    isAiGenerated,
  ].filter(Boolean).length;

  const quickActions = [
    {
      id: 'feeling',
      label: 'Feeling / Activity',
      sublabel: feeling
        ? `${feeling.emoji} ${feeling.type === 'feeling' ? feeling.label : feeling.label}`
        : 'Share your mood',
      icon: Smile,
      iconTone: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
      active: Boolean(feeling),
      onClick: () => {
        onClose();
        onOpenFeeling();
      },
    },
    {
      id: 'background',
      label: 'Background',
      sublabel: activeBg ? activeBg.label : 'Color card',
      icon: Palette,
      iconTone: 'bg-purple-500/12 text-purple-600 dark:text-purple-400',
      active: Boolean(backgroundPreset || showBgPicker),
      swatch: activeBg?.background,
      onClick: () => {
        onClose();
        onToggleBackground();
      },
    },
    {
      id: 'audio',
      label: 'Audio',
      sublabel: 'MP3, WAV, M4A',
      icon: Music,
      iconTone: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
      active: false,
      onClick: () => {
        onClose();
        onPickAudio();
      },
    },
    {
      id: 'document',
      label: 'Document',
      sublabel: 'PDF, DOC, ZIP',
      icon: FileText,
      iconTone: 'bg-sky-500/12 text-sky-600 dark:text-sky-400',
      active: false,
      onClick: () => {
        onClose();
        onPickDocument();
      },
    },
    {
      id: 'location',
      label: 'Location',
      sublabel: showLocation ? location.trim() || 'Input open' : 'Add a place',
      icon: MapPin,
      iconTone: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
      active: showLocation,
      onClick: () => {
        onClose();
        onToggleLocation();
      },
    },
    {
      id: 'headline',
      label: 'Headline',
      sublabel: showTitle ? 'Added to post' : 'Bold title bar',
      icon: Heading1,
      iconTone: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400',
      active: showTitle,
      onClick: () => {
        onClose();
        onToggleHeadline();
      },
    },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-150 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Add to your publication"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
        style={backdropStyle}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={sheetRef}
        style={sheetStyle}
        className="relative z-10 w-full sm:max-w-[460px] max-h-[88dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border-t sm:border border-bord-pr bg-bg-pr shadow-2xl animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
      >
        {/* Mobile bottom-sheet drag zone (indicator + header bar) */}
        <div {...handleProps} className="shrink-0 touch-none sm:touch-auto select-none">
          <div className="flex justify-center pt-2.5 pb-0.5 sm:hidden cursor-grab active:cursor-grabbing">
            <span className="h-1 w-10 rounded-full bg-bord-pr" aria-hidden="true" />
          </div>

          {/* Header */}
          <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-bord-tr">
            <div className="min-w-0 flex items-center gap-2">
              <h2 className="text-par-l font-bold text-lab-pr truncate">Add to your post</h2>
              {activeCount > 0 && (
                <span className="inline-flex items-center rounded-full bg-brand-900/12 px-2 py-0.5 text-[11px] font-semibold text-brand-900 shrink-0">
                  {activeCount} active
                </span>
              )}
            </div>
            <button
              type="button"
              data-no-sheet-drag
              onClick={onClose}
              aria-label="Close post options"
              className="size-8 rounded-full bg-fill-qt hover:bg-fill-tr text-lab-sc hover:text-lab-pr flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="size-4.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div
          ref={scrollRef}
          {...bodyProps}
          className="flex-1 overflow-y-auto overscroll-y-contain px-4 sm:px-5 py-4 space-y-5"
        >
          {/* Quick Action Grid */}
          <div className="space-y-2">
            <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wider text-lab-tr">
              Attach &amp; Express
            </p>
            <div className="grid grid-cols-2 gap-2">
              {quickActions.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onClick}
                    className={cn(
                      'group relative flex items-center gap-3 rounded-2xl border p-2.5 text-left transition-all cursor-pointer',
                      item.active
                        ? 'border-brand-900/50 bg-brand-900/6 ring-1 ring-brand-900/20'
                        : 'border-bord-tr bg-fill-qt/45 hover:bg-fill-qt hover:border-bord-pr'
                    )}
                  >
                    <span
                      className={cn(
                        'size-9 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105',
                        item.swatch ? 'text-white shadow-xs' : item.iconTone
                      )}
                      style={item.swatch ? { background: item.swatch } : undefined}
                    >
                      <Icon className="size-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-par-s font-semibold text-lab-pr leading-tight">
                        {item.label}
                      </span>
                      <span
                        className={cn(
                          'mt-0.5 block truncate text-[11px] leading-tight capitalize',
                          item.active ? 'font-medium text-brand-900' : 'text-lab-sc'
                        )}
                      >
                        {item.sublabel}
                      </span>
                    </span>
                    {item.active && (
                      <span className="size-4.5 rounded-full bg-brand-900 text-white flex items-center justify-center shrink-0">
                        <Check className="size-3 stroke-[2.5]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Publishing & Controls */}
          <div className="space-y-2">
            <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wider text-lab-tr">
              Publishing &amp; Controls
            </p>
            <div className="rounded-2xl border border-bord-tr bg-fill-qt/35 divide-y divide-bord-tr/70 overflow-hidden">
              {/* Schedule Post */}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleSchedule();
                }}
                className="w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-fill-qt/80 transition-colors cursor-pointer"
              >
                <span className="size-8 rounded-xl bg-bg-pr border border-bord-tr flex items-center justify-center text-lab-pr2 shrink-0">
                  <Clock className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-par-s font-medium text-lab-pr leading-tight">
                    Schedule publication
                  </span>
                  <span className="block text-[11px] text-lab-sc mt-0.5 truncate">
                    {showSchedule
                      ? scheduledAt
                        ? `Scheduled for ${new Date(scheduledAt).toLocaleString()}`
                        : 'Pick date and time in composer'
                      : 'Publish automatically at a later time'}
                  </span>
                </span>
                {showSchedule ? (
                  <span className="rounded-full bg-brand-900/12 px-2.5 py-0.5 text-[11px] font-semibold text-brand-900 shrink-0">
                    Active
                  </span>
                ) : (
                  <ChevronRight className="size-4 text-lab-tr shrink-0" />
                )}
              </button>

              {/* Paid / Subscriber-only */}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleMonetize();
                }}
                className="w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-fill-qt/80 transition-colors cursor-pointer"
              >
                <span className="size-8 rounded-xl bg-bg-pr border border-bord-tr flex items-center justify-center text-lab-pr2 shrink-0">
                  <Lock className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-par-s font-medium text-lab-pr leading-tight">
                    Paid / Subscriber-only
                  </span>
                  <span className="block text-[11px] text-lab-sc mt-0.5 truncate">
                    {showMonetize
                      ? 'Paywall enabled for this post'
                      : 'Gate post behind an unlock fee or subscription'}
                  </span>
                </span>
                {showMonetize ? (
                  <span className="rounded-full bg-brand-900/12 px-2.5 py-0.5 text-[11px] font-semibold text-brand-900 shrink-0">
                    On
                  </span>
                ) : (
                  <ChevronRight className="size-4 text-lab-tr shrink-0" />
                )}
              </button>

              {/* Turn off comments (live switch) */}
              <button
                type="button"
                role="switch"
                aria-checked={commentsDisabled}
                onClick={onToggleCommentsDisabled}
                className="w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-fill-qt/80 transition-colors cursor-pointer"
              >
                <span className="size-8 rounded-xl bg-bg-pr border border-bord-tr flex items-center justify-center text-lab-pr2 shrink-0">
                  <MessageSquareOff className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-par-s font-medium text-lab-pr leading-tight">
                    Turn off commenting
                  </span>
                  <span className="block text-[11px] text-lab-sc mt-0.5">
                    Prevent replies on this publication
                  </span>
                </span>
                <TogglePill checked={commentsDisabled} />
              </button>

              {/* Mark sensitive (live switch) */}
              <button
                type="button"
                role="switch"
                aria-checked={isSensitive}
                onClick={onToggleSensitive}
                className="w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-fill-qt/80 transition-colors cursor-pointer"
              >
                <span
                  className={cn(
                    'size-8 rounded-xl border flex items-center justify-center shrink-0',
                    isSensitive
                      ? 'bg-red-900/10 border-red-900/30 text-red-900'
                      : 'bg-bg-pr border-bord-tr text-lab-pr2'
                  )}
                >
                  <AlertTriangle className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-par-s font-medium text-lab-pr leading-tight">
                    Sensitive content
                  </span>
                  <span className="block text-[11px] text-lab-sc mt-0.5">
                    Blur media with a content warning overlay
                  </span>
                </span>
                <TogglePill checked={isSensitive} danger />
              </button>

              {/* AI-generated label (live switch) */}
              <button
                type="button"
                role="switch"
                aria-checked={isAiGenerated}
                onClick={onToggleAiGenerated}
                className="w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-fill-qt/80 transition-colors cursor-pointer"
              >
                <span className="size-8 rounded-xl bg-bg-pr border border-bord-tr flex items-center justify-center text-lab-pr2 shrink-0">
                  <Bot className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-par-s font-medium text-lab-pr leading-tight">
                    AI-generated content
                  </span>
                  <span className="block text-[11px] text-lab-sc mt-0.5">
                    Display an AI transparency badge
                  </span>
                </span>
                <TogglePill checked={isAiGenerated} />
              </button>
            </div>
          </div>

          {/* AI Writing Assistant (when enabled) */}
          {aiComposeEnabled && (
            <div className="space-y-2">
              <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wider text-lab-tr">
                Writing Assistant
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => {
                    onClose();
                    onAiAssist('draft');
                  }}
                  className="flex items-center gap-2 rounded-xl border border-bord-tr bg-fill-qt/45 hover:bg-fill-qt px-3 py-2.5 text-left text-cap-l font-medium text-lab-pr transition-colors cursor-pointer disabled:opacity-50"
                >
                  <PenLine className="size-4 text-brand-900 shrink-0" />
                  <span className="truncate">Draft from topic</span>
                </button>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => {
                    onClose();
                    onAiAssist('improve');
                  }}
                  className="flex items-center gap-2 rounded-xl border border-bord-tr bg-fill-qt/45 hover:bg-fill-qt px-3 py-2.5 text-left text-cap-l font-medium text-lab-pr transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Wand2 className="size-4 text-brand-900 shrink-0" />
                  <span className="truncate">Improve writing</span>
                </button>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => {
                    onClose();
                    onAiAssist('hashtags');
                  }}
                  className="flex items-center gap-2 rounded-xl border border-bord-tr bg-fill-qt/45 hover:bg-fill-qt px-3 py-2.5 text-left text-cap-l font-medium text-lab-pr transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Hash className="size-4 text-brand-900 shrink-0" />
                  <span className="truncate">Add hashtags</span>
                </button>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => {
                    onClose();
                    onAiAssist('summary');
                  }}
                  className="flex items-center gap-2 rounded-xl border border-bord-tr bg-fill-qt/45 hover:bg-fill-qt px-3 py-2.5 text-left text-cap-l font-medium text-lab-pr transition-colors cursor-pointer disabled:opacity-50"
                >
                  <AlignLeft className="size-4 text-brand-900 shrink-0" />
                  <span className="truncate">Summarize draft</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-bord-tr bg-bg-pr px-4 sm:px-5 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] flex justify-end">
          <Button type="button" variant="primary" size="sm" onClick={onClose} className="w-full sm:w-auto px-6">
            Done
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
