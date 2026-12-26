'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import {
  FeelingActionItem,
  POST_FEELING_ACTIONS,
  POST_FEELING_TYPES,
  PostFeelingOption,
} from '@/lib/post-presets';
import { cn } from '@/lib/utils';

/**
 * Exact Social-Node Nova publisher Feeling / Activity UI (`_publisher.ejs` `#feelings-menu` + `#feelings-types`)
 * styled natively with Grovia's design tokens and responsive Modal.
 */
export function FeelingPickerModal({
  open,
  value,
  onSelect,
  onClose,
}: {
  open: boolean;
  value: PostFeelingOption | null;
  onSelect: (next: PostFeelingOption | null) => void;
  onClose: () => void;
}) {
  const [selectedAction, setSelectedAction] = useState<FeelingActionItem | null>(null);
  const [activityDetail, setActivityDetail] = useState('');
  const [menuOpen, setMenuOpen] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (!value) {
      setSelectedAction(null);
      setActivityDetail('');
      setMenuOpen(true);
      return;
    }
    if (value.type === 'feeling') {
      const feelingAct = POST_FEELING_ACTIONS.find((a) => a.isFeeling) || POST_FEELING_ACTIONS[0];
      setSelectedAction(feelingAct);
      setActivityDetail('');
      setMenuOpen(false);
    } else {
      const matched = POST_FEELING_ACTIONS.find(
        (a) => !a.isFeeling && value.label.toLowerCase().startsWith(a.action.toLowerCase())
      );
      if (matched) {
        setSelectedAction(matched);
        const remainder = value.label.slice(matched.action.length).trim();
        setActivityDetail(remainder);
        setMenuOpen(false);
      } else {
        setSelectedAction(null);
        setActivityDetail('');
        setMenuOpen(true);
      }
    }
  }, [open, value]);

  useEffect(() => {
    if (open && selectedAction && !selectedAction.isFeeling) {
      const id = setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(id);
    }
  }, [open, selectedAction]);

  function handleToggleActionMenu() {
    setMenuOpen((prev) => !prev);
    if (!menuOpen) {
      setSelectedAction(null);
      setActivityDetail('');
    }
  }

  function handleChooseAction(item: FeelingActionItem) {
    setSelectedAction(item);
    setMenuOpen(false);
    setActivityDetail('');
  }

  function handleChooseFeelingType(key: string, text: string, emoji: string) {
    onSelect({
      type: 'feeling',
      label: key || text.toLowerCase(),
      emoji,
    });
    onClose();
  }

  function handleApplyActivity(e?: React.FormEvent) {
    e?.preventDefault();
    e?.stopPropagation();
    if (!selectedAction || selectedAction.isFeeling) return;
    const trimmed = activityDetail.trim();
    const label = trimmed ? `${selectedAction.text} ${trimmed}` : selectedAction.text;
    onSelect({
      type: 'activity',
      label,
      emoji: selectedAction.emoji,
    });
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Feeling / Activity"
      maxWidthClass="max-w-lg"
      bodyClassName="p-3 sm:p-4"
      zIndexClass="z-[130]"
    >
      <div className="flex w-full flex-col gap-2.5 rounded-2xl bg-fill-qt/60 p-2.5">
        {/* Exact #feelings-menu-toggle bar */}
        <button
          type="button"
          onClick={handleToggleActionMenu}
          className={cn(
            'flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-bord-pr bg-bg-pr px-3 text-left text-par-s font-medium transition-colors hover:border-bord-card cursor-pointer',
            selectedAction ? 'text-lab-pr font-semibold' : 'text-lab-sc'
          )}
        >
          <span className="flex items-center gap-2 min-w-0 truncate">
            {selectedAction ? (
              <>
                <span className="text-base leading-none">{selectedAction.emoji}</span>
                <span className="truncate">{selectedAction.text}</span>
              </>
            ) : (
              <span>What are you doing?</span>
            )}
          </span>
          <ChevronDown
            className={cn(
              'h-4 w-4 text-lab-sc shrink-0 transition-transform duration-150',
              menuOpen && 'rotate-180'
            )}
          />
        </button>

        {/* Exact #feelings-data row (shown after picking an action) */}
        {selectedAction && (
          <form
            onSubmit={handleApplyActivity}
            className="flex h-10 items-center gap-2 rounded-xl border border-bord-pr bg-bg-pr px-3"
          >
            {selectedAction.isFeeling ? (
              <span className="flex flex-1 items-center gap-2 text-par-s font-medium text-lab-sc truncate">
                {value?.type === 'feeling' ? (
                  <>
                    <span className="text-base leading-none">{value.emoji}</span>
                    <span className="text-lab-pr capitalize">{value.label}</span>
                  </>
                ) : (
                  <span>{selectedAction.placeholder}</span>
                )}
              </span>
            ) : (
              <>
                <input
                  ref={inputRef}
                  type="text"
                  value={activityDetail}
                  onChange={(e) => setActivityDetail(e.target.value)}
                  placeholder={selectedAction.placeholder}
                  maxLength={80}
                  className="h-full min-w-0 flex-1 bg-transparent text-[16px] md:text-par-s text-lab-pr placeholder:text-lab-tr outline-hidden"
                />
                <Button type="submit" size="sm" variant="primary" className="h-7 px-3 text-cap-s">
                  Apply
                </Button>
              </>
            )}
          </form>
        )}

        {/* Exact #feelings-menu: 2-col mobile / 3-col desktop card grid */}
        {menuOpen && (
          <ul className="m-0 grid list-none grid-cols-2 gap-1.5 p-0 sm:grid-cols-3">
            {POST_FEELING_ACTIONS.map((item) => {
              const active = selectedAction?.action === item.action;
              return (
                <li key={item.action}>
                  <button
                    type="button"
                    onClick={() => handleChooseAction(item)}
                    className={cn(
                      'flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-xl bg-bg-pr px-3 py-2 text-left text-par-s font-medium text-lab-pr transition-colors hover:bg-fill-tr',
                      active && 'ring-1 ring-brand-900 bg-brand-900/5'
                    )}
                  >
                    <span className="inline-block text-lg leading-none shrink-0">{item.emoji}</span>
                    <span className="min-w-0 truncate">{item.text}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {/* Exact #feelings-types: 2-col mobile / 3-col desktop mood cards when "Feeling" is selected */}
        {!menuOpen && selectedAction?.isFeeling && (
          <ul className="m-0 grid list-none grid-cols-2 gap-1.5 p-0 sm:grid-cols-3">
            {POST_FEELING_TYPES.map((mood) => {
              const active =
                value?.type === 'feeling' &&
                value.label.toLowerCase() === mood.key.toLowerCase();
              return (
                <li key={mood.key}>
                  <button
                    type="button"
                    onClick={() => handleChooseFeelingType(mood.key, mood.text, mood.emoji)}
                    className={cn(
                      'flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-xl bg-bg-pr px-3 py-2 text-left text-par-s font-medium text-lab-pr transition-colors hover:bg-fill-tr',
                      active && 'ring-1 ring-brand-900 bg-brand-900/5'
                    )}
                  >
                    <span className="inline-block text-lg leading-none shrink-0">{mood.emoji}</span>
                    <span className="min-w-0 truncate">{mood.text}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {/* Clear active feeling/activity footer */}
        {value && (
          <div className="flex items-center justify-between pt-1 px-1">
            <span className="text-cap-s text-lab-sc truncate">
              Selected: {value.emoji}{' '}
              {value.type === 'feeling' ? `Feeling ${value.label}` : value.label}
            </span>
            <button
              type="button"
              onClick={() => {
                onSelect(null);
                onClose();
              }}
              className="inline-flex items-center gap-1 text-cap-s font-semibold text-red-900 hover:underline cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" /> Remove
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
