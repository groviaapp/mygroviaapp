'use client';

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart2,
  Bot,
  Clock,
  Film,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  Lock,
  MapPin,
  MessageSquareOff,
  MoreHorizontal,
  Music,
  Palette,
  Plus,
  Send,
  Smile,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch, uploadFileToR2, UploadedMediaResult } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';
import { GiphyAttribution, GiphyPicker } from '@/components/feed/GiphyPicker';
import {
  getPostBackgroundPreset,
  POST_BACKGROUND_PRESETS,
  POST_FEELING_OPTIONS,
  PostFeelingOption,
} from '@/lib/post-presets';
import { cn } from '@/lib/utils';

export function PostComposer({
  quotePostId,
  onCreated,
  placeholder,
  fullScreen = false,
}: {
  quotePostId?: string;
  onCreated?: (post: unknown) => void;
  placeholder?: string;
  fullScreen?: boolean;
}) {
  const { user, bootstrap, dict, locale } = useApp();
  const { error, success } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const defaultPlaceholder = user?.firstName
    ? `What's on your mind, ${user.firstName}?`
    : "What's on your mind?";
  const effectivePlaceholder = placeholder || defaultPlaceholder;

  const [content, setContent] = useState('');
  const [title, setTitle] = useState('');
  const [showTitle, setShowTitle] = useState(false);
  const [location, setLocation] = useState('');
  const [showLocation, setShowLocation] = useState(false);
  const [gifUrl, setGifUrl] = useState('');
  const [showGif, setShowGif] = useState(false);
  const [isSensitive, setIsSensitive] = useState(false);
  const [isAiGenerated, setIsAiGenerated] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  const [uploads, setUploads] = useState<UploadedMediaResult[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const [showPoll, setShowPoll] = useState(false);
  const [pollChoices, setPollChoices] = useState(['', '']);
  const [pollAnonymous, setPollAnonymous] = useState(false);
  const [pollHours, setPollHours] = useState(24);
  const [audience, setAudience] = useState<'public' | 'followers' | 'only_me'>('public');
  const [commentsDisabled, setCommentsDisabled] = useState(false);
  const [backgroundPreset, setBackgroundPreset] = useState<string | null>(null);
  const [showBgPicker, setShowBgPicker] = useState(false);
  const [feeling, setFeeling] = useState<PostFeelingOption | null>(null);
  const [showFeelingPicker, setShowFeelingPicker] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduledAt, setScheduledAt] = useState('');
  const [showMonetize, setShowMonetize] = useState(false);
  const [isPaid, setIsPaid] = useState(false);
  const [price, setPrice] = useState('');
  const [subscribersOnly, setSubscribersOnly] = useState(false);
  const [isReel, setIsReel] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!user) return null;

  async function handleAiAssist(mode: 'draft' | 'improve' | 'hashtags' | 'summary') {
    const promptInput = content.trim() || title.trim() || effectivePlaceholder;
    if (promptInput.length < 2) {
      error('Enter a topic or draft first for AI assistance.');
      return;
    }
    setAiLoading(true);
    try {
      const res = await apiFetch<{ content?: string; provider?: string }>('/ai/compose', {
        method: 'POST',
        json: {
          mode,
          prompt: promptInput,
          locale,
        },
      });
      if (res.content) {
        if (mode === 'hashtags' && content.trim() && !res.content.includes(content.trim())) {
          setContent(`${content.trim()}\n\n${res.content.trim()}`);
        } else {
          setContent(res.content.trim());
        }
        setIsAiGenerated(true);
        success('AI suggestion applied');
      }
    } catch (err) {
      error('AI assistant unavailable', err instanceof Error ? err.message : undefined);
    } finally {
      setAiLoading(false);
    }
  }

  async function handleFileSelect(files: FileList | null) {
    if (!files || files.length === 0) return;
    const list = Array.from(files).slice(0, 10 - uploads.length);
    if (fileInputRef.current) fileInputRef.current.value = '';
    for (const file of list) {
      try {
        setUploadProgress(5);
        const uploaded = await uploadFileToR2(file, 'posts', 'post', (pct) => setUploadProgress(pct));
        setUploads((prev) => [...prev, uploaded]);
      } catch (err) {
        error('Media upload failed', err instanceof Error ? err.message : undefined);
      } finally {
        setUploadProgress(null);
      }
    }
  }

  function triggerPicker(accept: string) {
    if (!fileInputRef.current) return;
    fileInputRef.current.accept = accept;
    fileInputRef.current.click();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedPoll = pollChoices.map((c) => c.trim()).filter(Boolean);
    if (!content.trim() && uploads.length === 0 && !gifUrl.trim() && (!showPoll || trimmedPoll.length < 2)) {
      error('Nothing to publish', 'Write something, attach media, or add at least 2 poll choices.');
      return;
    }

    setSubmitting(true);
    try {
      const parsedPrice = isPaid ? Math.max(0, Number(price || 0)) : 0;
      const payload: Record<string, unknown> = {
        content: content.trim(),
        audience,
        ...(commentsDisabled ? { commentsDisabled: true } : {}),
        ...(backgroundPreset && uploads.length === 0 && !showGif && !showPoll
          ? { backgroundPreset }
          : {}),
        ...(feeling ? { feeling } : {}),
        ...(showSchedule && scheduledAt ? { scheduledAt: new Date(scheduledAt).toISOString() } : {}),
        ...(isPaid && parsedPrice > 0 ? { isPaid: true, price: parsedPrice } : {}),
        ...(subscribersOnly ? { subscribersOnly: true } : {}),
        ...(isReel && uploads.some((u) => u.mediaType === 'video') ? { isReel: true } : {}),
        ...(showTitle && title.trim() ? { title: title.trim() } : {}),
        ...(showLocation && location.trim() ? { location: location.trim() } : {}),
        ...(isSensitive ? { isSensitive: true } : {}),
        ...(isAiGenerated ? { isAiGenerated: true } : {}),
        ...(quotePostId ? { quotePostId } : {}),
        ...(uploads.length > 0 ? { mediaIds: uploads.map((u) => u.mediaId) } : {}),
        ...(showGif && gifUrl.trim() ? { gifUrl: gifUrl.trim() } : {}),
        ...(showPoll && trimmedPoll.length >= 2
          ? {
            poll: {
              choices: trimmedPoll,
              isAnonymous: pollAnonymous,
              isCancellable: true,
              expiresHours: pollHours,
            },
          }
          : {}),
      };

      const created = await apiFetch('/posts', { method: 'POST', json: payload });
      success(showSchedule && scheduledAt ? 'Publication scheduled!' : 'Publication posted!');
      setContent('');
      setTitle('');
      setShowTitle(false);
      setLocation('');
      setShowLocation(false);
      setGifUrl('');
      setShowGif(false);
      setIsSensitive(false);
      setIsAiGenerated(false);
      setAudience('public');
      setCommentsDisabled(false);
      setBackgroundPreset(null);
      setShowBgPicker(false);
      setFeeling(null);
      setShowFeelingPicker(false);
      setShowSchedule(false);
      setScheduledAt('');
      setShowMonetize(false);
      setIsPaid(false);
      setPrice('');
      setSubscribersOnly(false);
      setIsReel(false);
      setUploads([]);
      setShowPoll(false);
      setPollChoices(['', '']);
      onCreated?.(created);
    } catch (err) {
      error('Could not publish', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  }

  const displayName =
    `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.username;
  const imageUploads = uploads.filter((u) => u.mediaType === 'image');
  const otherUploads = uploads.filter((u) => u.mediaType !== 'image');
  const hasVideoUpload = uploads.some((u) => u.mediaType === 'video');
  const activeBgPreset =
    uploads.length === 0 && !showGif && !showPoll
      ? getPostBackgroundPreset(backgroundPreset)
      : null;
  const defaultCurrency = bootstrap?.config?.defaultCurrency || 'NGN';

  return (
    <form
      onSubmit={handleSubmit}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        void handleFileSelect(e.dataTransfer.files);
      }}
      className={cn(
        'w-full max-w-full overflow-x-hidden min-w-0',
        fullScreen ? 'flex-1 flex flex-col justify-between h-full' : 'space-y-3'
      )}
    >
      {/* Main Editor Body */}
      <div
        className={cn(
          'min-w-0',
          fullScreen ? 'flex-1 overflow-y-auto overflow-x-hidden px-5 py-4 flex flex-col gap-3' : 'flex gap-2.5'
        )}
      >
        {!fullScreen && (
          <div className="shrink-0">
            <Avatar src={user.avatar} alt={user.username} verified={user.verified} size="sm" />
          </div>
        )}

        <div className={cn('flex-1 min-w-0 space-y-2.5', fullScreen && 'flex flex-col')}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            {!fullScreen ? (
              <div className="flex items-center gap-2 min-w-0">
                <h4 className="text-par-m font-semibold text-lab-pr2 truncate">{displayName}</h4>
                <button
                  type="button"
                  onClick={() =>
                    setAudience((prev) =>
                      prev === 'public' ? 'followers' : prev === 'followers' ? 'only_me' : 'public'
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-full bg-fill-qt hover:bg-fill-tr px-2.5 py-0.5 text-cap-s font-semibold text-lab-sc cursor-pointer transition-colors"
                  title="Change who can see this post"
                >
                  {audience === 'public' ? (
                    <Globe className="h-3 w-3" />
                  ) : audience === 'followers' ? (
                    <Users className="h-3 w-3" />
                  ) : (
                    <Lock className="h-3 w-3" />
                  )}
                  <span>
                    {audience === 'public'
                      ? 'Public'
                      : audience === 'followers'
                        ? 'Followers'
                        : 'Only me'}
                  </span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setAudience((prev) =>
                    prev === 'public' ? 'followers' : prev === 'followers' ? 'only_me' : 'public'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-full bg-fill-qt hover:bg-fill-tr px-3 py-1 text-cap-l font-semibold text-lab-pr2 cursor-pointer transition-colors"
              >
                {audience === 'public' ? (
                  <Globe className="h-3.5 w-3.5" />
                ) : audience === 'followers' ? (
                  <Users className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                <span>
                  {audience === 'public'
                    ? 'Public'
                    : audience === 'followers'
                      ? 'Followers only'
                      : 'Only me'}
                </span>
              </button>
            )}
            <div className="flex items-center gap-1.5 flex-wrap">
              {feeling && (
                <span className="inline-flex items-center gap-1 rounded-full bg-fill-qt px-2.5 py-0.5 text-cap-s font-medium text-lab-pr2">
                  <span>{feeling.emoji}</span>
                  <span>
                    {feeling.type === 'feeling' ? `Feeling ${feeling.label}` : feeling.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFeeling(null)}
                    className="ml-0.5 text-lab-sc hover:text-lab-pr cursor-pointer"
                    aria-label="Clear feeling"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {commentsDisabled && (
                <span className="inline-flex items-center gap-1 rounded-full bg-fill-qt px-2 py-0.5 text-cap-s text-lab-sc">
                  <MessageSquareOff className="h-3 w-3" /> Comments off
                </span>
              )}
              {isAiGenerated && (
                <span className="text-cap-s text-lab-sc font-medium shrink-0">AI generated</span>
              )}
            </div>
          </div>

          {showTitle && (
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional headline..."
              maxLength={160}
              className="w-full bg-transparent text-[16px] md:text-par-l font-bold text-lab-pr placeholder:text-lab-tr focus:outline-none border-b border-bord-pr pb-1"
            />
          )}

          {isDragging ? (
            <div className="rounded-2xl border-2 border-dashed border-brand-900 bg-brand-900/5 py-10 text-center text-par-n text-lab-pr2">
              Drop photos, videos, audio, or documents here
            </div>
          ) : activeBgPreset ? (
            <div
              className="rounded-2xl p-6 min-h-[168px] flex items-center justify-center transition-all"
              style={{ background: activeBgPreset.background, color: activeBgPreset.textColor }}
            >
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={effectivePlaceholder}
                rows={4}
                maxLength={280}
                className="w-full bg-transparent text-center text-title-3 sm:text-title-2 font-bold text-white placeholder:text-white/75 resize-none focus:outline-none leading-snug"
              />
            </div>
          ) : (
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={effectivePlaceholder}
              rows={fullScreen ? 8 : 4}
              maxLength={10000}
              className={cn(
                'w-full min-w-0 bg-transparent text-lab-pr placeholder:text-lab-tr resize-none focus:outline-none leading-normal font-normal',
                fullScreen
                  ? 'flex-1 text-[19px] sm:text-[22px] placeholder:text-[19px] sm:placeholder:text-[22px]'
                  : 'text-[16px] md:text-[17px] min-h-[84px] placeholder:text-[16px] md:placeholder:text-[17px]'
              )}
            />
          )}

          {/* Colored Text Background Swatches */}
          {showBgPicker && uploads.length === 0 && !showGif && !showPoll && (
            <div className="flex items-center gap-2 overflow-x-auto hidden-scroll py-1">
              <button
                type="button"
                onClick={() => setBackgroundPreset(null)}
                className={cn(
                  'size-7 rounded-full border-2 bg-bg-pr shrink-0 cursor-pointer flex items-center justify-center text-[10px] font-bold text-lab-sc',
                  !backgroundPreset ? 'border-brand-900' : 'border-bord-pr'
                )}
                title="Plain background"
              >
                Aa
              </button>
              {POST_BACKGROUND_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setBackgroundPreset(preset.id)}
                  style={{ background: preset.background }}
                  className={cn(
                    'size-7 rounded-full shrink-0 cursor-pointer transition-transform',
                    backgroundPreset === preset.id
                      ? 'ring-2 ring-offset-2 ring-brand-900 scale-105'
                      : 'hover:scale-105'
                  )}
                  title={preset.label}
                  aria-label={preset.label}
                />
              ))}
            </div>
          )}

          {/* Feeling / Activity Selector */}
          {showFeelingPicker && (
            <div className="rounded-2xl border border-bord-pr bg-fill-fv/50 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-cap-l font-semibold text-lab-pr">Feeling / Activity</span>
                <button
                  type="button"
                  onClick={() => setShowFeelingPicker(false)}
                  className="text-lab-tr hover:text-lab-pr cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {POST_FEELING_OPTIONS.map((opt) => {
                  const selected = feeling?.label === opt.label && feeling?.type === opt.type;
                  return (
                    <button
                      key={`${opt.type}-${opt.label}`}
                      type="button"
                      onClick={() => {
                        setFeeling(selected ? null : opt);
                        setShowFeelingPicker(false);
                      }}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-cap-s font-medium cursor-pointer transition-colors',
                        selected
                          ? 'bg-lab-pr2 text-bg-pr'
                          : 'bg-bg-pr border border-bord-pr text-lab-pr2 hover:bg-fill-qt'
                      )}
                    >
                      <span>{opt.emoji}</span>
                      <span>{opt.type === 'feeling' ? `Feeling ${opt.label}` : opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Schedule Picker */}
          {showSchedule && (
            <div className="flex items-center gap-2 rounded-xl bg-input-pr px-3 py-2 border border-bord-tr min-w-0">
              <Clock className="h-4 w-4 text-brand-900 shrink-0" />
              <span className="text-cap-s font-semibold text-lab-sc shrink-0">Schedule:</span>
              <input
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="flex-1 min-w-0 bg-transparent text-[14px] md:text-cap-l text-lab-pr focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setShowSchedule(false);
                  setScheduledAt('');
                }}
                className="text-lab-tr hover:text-lab-pr shrink-0 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Paid / Subscriber-only Monetization Panel */}
          {showMonetize && (
            <div className="rounded-2xl border border-bord-pr bg-fill-fv/50 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-cap-l font-semibold text-lab-pr inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-brand-900" />
                  Paid / Exclusive Access
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowMonetize(false);
                    setIsPaid(false);
                    setPrice('');
                    setSubscribersOnly(false);
                  }}
                  className="text-lab-tr hover:text-lab-pr cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-cap-l text-lab-pr cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPaid}
                    onChange={(e) => setIsPaid(e.target.checked)}
                  />
                  Unlock fee ({defaultCurrency})
                </label>
                {isPaid && (
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="e.g. 500"
                    className="w-28 h-8 rounded-lg bg-input-pr border border-bord-pr px-2.5 text-cap-l text-lab-pr"
                  />
                )}
                <label className="inline-flex items-center gap-1.5 text-cap-l text-lab-pr cursor-pointer">
                  <input
                    type="checkbox"
                    checked={subscribersOnly}
                    onChange={(e) => setSubscribersOnly(e.target.checked)}
                  />
                  Subscribers only
                </label>
              </div>
            </div>
          )}

          {/* Mark uploaded video as Reel */}
          {hasVideoUpload && (
            <label className="inline-flex items-center gap-2 rounded-full bg-fill-qt px-3 py-1 text-cap-l font-semibold text-lab-pr2 cursor-pointer w-fit">
              <input
                type="checkbox"
                checked={isReel}
                onChange={(e) => setIsReel(e.target.checked)}
              />
              <Film className="h-3.5 w-3.5 text-brand-900" />
              <span>Share to Reels feed</span>
            </label>
          )}

          {showLocation && (
            <div className="flex items-center gap-2 rounded-xl bg-input-pr px-3 py-1.5 border border-bord-tr min-w-0">
              <MapPin className="h-4 w-4 text-lab-sc shrink-0" />
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Add city or place..."
                className="flex-1 min-w-0 bg-transparent text-[16px] md:text-cap-l text-lab-pr focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowLocation(false)}
                className="text-lab-tr hover:text-lab-pr shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {showGif && (
            <div className="space-y-2 min-w-0">
              {gifUrl && (
                <div className="relative inline-block rounded-2xl overflow-hidden border border-bord-card bg-fill-pr max-w-full sm:max-w-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={gifUrl} alt="Selected GIF" className="max-h-48 w-auto object-cover" />
                  <GiphyAttribution className="absolute bottom-2 left-2 z-10" />
                  <button
                    type="button"
                    onClick={() => setGifUrl('')}
                    className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                    aria-label="Remove GIF"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              {!gifUrl && (
                <GiphyPicker
                  onSelect={(url) => {
                    setGifUrl(url);
                  }}
                  onClose={() => {
                    setShowGif(false);
                    setGifUrl('');
                  }}
                />
              )}
            </div>
          )}

          {/* PHP 3-col image upload grid + media previews */}
          {imageUploads.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5">
              {imageUploads.map((u) => (
                <div
                  key={u.mediaId}
                  className="relative aspect-square rounded-lg border border-bord-card overflow-hidden bg-fill-tr"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveMediaUrl(u.publicUrl) || u.publicUrl}
                    alt="Upload preview"
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setUploads((prev) => prev.filter((item) => item.mediaId !== u.mediaId))}
                    className="absolute top-1.5 right-1.5 size-6 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                    aria-label="Remove image"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {otherUploads.length > 0 && (
            <div className="space-y-1.5">
              {otherUploads.map((u) => (
                <div
                  key={u.mediaId}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-bord-card bg-fill-fv/50 px-3 py-2"
                >
                  <span className="text-par-s text-lab-pr truncate">
                    {u.mediaType.toUpperCase()} attachment ready
                  </span>
                  <button
                    type="button"
                    onClick={() => setUploads((prev) => prev.filter((item) => item.mediaId !== u.mediaId))}
                    className="size-6 rounded-full bg-fill-sc text-lab-pr flex items-center justify-center shrink-0 cursor-pointer"
                    aria-label="Remove attachment"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Poll Builder matching PHP PostPollForm.vue */}
          {showPoll && (
            <div className="rounded-2xl border border-bord-pr bg-fill-fv/50 p-3.5 space-y-2.5 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-cap-l font-semibold text-lab-pr">Poll options</span>
                <button
                  type="button"
                  onClick={() => setShowPoll(false)}
                  className="text-lab-tr hover:text-lab-pr"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {pollChoices.map((choice, idx) => (
                <div key={idx} className="flex items-center gap-2 min-w-0">
                  <input
                    type="text"
                    value={choice}
                    onChange={(e) => {
                      const next = [...pollChoices];
                      next[idx] = e.target.value;
                      setPollChoices(next);
                    }}
                    placeholder={`Choice ${idx + 1}`}
                    maxLength={100}
                    className="flex-1 min-w-0 h-10 rounded-xl bg-input-pr border border-bord-pr px-3 text-[16px] md:text-par-n text-lab-pr"
                  />
                  {pollChoices.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setPollChoices((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-lab-tr hover:text-red-900 shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {pollChoices.length < 6 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPollChoices((prev) => [...prev, ''])}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add choice
                  </Button>
                )}
                <div className="flex items-center gap-3 text-cap-s text-lab-sc">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pollAnonymous}
                      onChange={(e) => setPollAnonymous(e.target.checked)}
                    />
                    Anonymous
                  </label>
                  <select
                    value={pollHours}
                    onChange={(e) => setPollHours(Number(e.target.value))}
                    className="rounded-lg bg-input-pr border border-bord-pr px-2 py-1 text-[16px] md:text-cap-s text-lab-pr"
                  >
                    <option value={6}>6 hours</option>
                    <option value={24}>24 hours</option>
                    <option value={72}>3 days</option>
                    <option value={168}>7 days</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* PHP Upload Progress Bar */}
      {uploadProgress !== null && (
        <div className="w-full h-1 bg-fill-tr overflow-hidden shrink-0">
          <div
            className="h-full bg-green-900 transition-all"
            style={{ width: `${uploadProgress}%` }}
          />
        </div>
      )}

      {/* Action Toolbar + Helper Note */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => handleFileSelect(e.target.files)}
      />

      <div
        className={cn(
          'shrink-0',
          fullScreen
            ? 'px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] pb-safe-standalone border-t border-bord-tr/60 bg-bg-pr space-y-2'
            : 'pt-2 border-t border-bord-pr space-y-2.5'
        )}
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={() => triggerPicker('image/*')}
              className="size-9 rounded-full flex items-center justify-center text-lab-pr3 hover:text-lab-pr hover:bg-fill-tr transition-colors cursor-pointer shrink-0"
              title="Add photo"
              aria-label="Add photo"
            >
              <ImageIcon className="h-[19px] w-[19px]" />
            </button>
            <button
              type="button"
              onClick={() => triggerPicker('video/*')}
              className="size-9 rounded-full flex items-center justify-center text-lab-pr3 hover:text-lab-pr hover:bg-fill-tr transition-colors cursor-pointer shrink-0"
              title="Add video"
              aria-label="Add video"
            >
              <Video className="h-[19px] w-[19px]" />
            </button>
            <button
              type="button"
              onClick={() => setShowPoll((v) => !v)}
              className={cn(
                'size-9 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0',
                showPoll ? 'bg-fill-sc text-lab-pr' : 'text-lab-pr3 hover:text-lab-pr hover:bg-fill-tr'
              )}
              title="Create poll"
              aria-label="Create poll"
            >
              <BarChart2 className="h-[19px] w-[19px]" />
            </button>
            <button
              type="button"
              onClick={() => setShowGif((v) => !v)}
              className={cn(
                'h-9 px-2.5 rounded-full flex items-center justify-center transition-colors cursor-pointer text-cap-s font-bold shrink-0',
                showGif ? 'bg-fill-sc text-lab-pr' : 'text-lab-pr3 hover:text-lab-pr hover:bg-fill-tr'
              )}
              title="Add GIF"
              aria-label="Add GIF"
            >
              GIF
            </button>
            <button
              type="button"
              onClick={() => setMoreMenuOpen(true)}
              className={cn(
                'size-9 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0',
                moreMenuOpen ||
                  showTitle ||
                  showLocation ||
                  showBgPicker ||
                  Boolean(backgroundPreset) ||
                  showFeelingPicker ||
                  Boolean(feeling) ||
                  showSchedule ||
                  showMonetize ||
                  commentsDisabled ||
                  isSensitive ||
                  isAiGenerated
                  ? 'bg-fill-sc text-lab-pr'
                  : 'text-lab-pr3 hover:text-lab-pr hover:bg-fill-tr'
              )}
              title="More publication options"
              aria-label="More publication options"
            >
              {aiLoading ? (
                <Loader2 className="h-[19px] w-[19px] animate-spin" />
              ) : (
                <MoreHorizontal className="h-[19px] w-[19px]" />
              )}
            </button>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="sm"
            loading={submitting}
            disabled={submitting || uploadProgress !== null}
            className="shrink-0"
          >
            <Send className="h-3.5 w-3.5" /> {dict.feed.publish}
          </Button>
        </div>

        <p className="text-cap-s text-lab-sc leading-normal">
          Everyone who can view your profile will see this publication in their timeline.
        </p>
      </div>

      {/* Mobile-safe More Options Modal (never clipped by overflow containers) */}
      <Modal
        open={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title="Post options"
        maxWidthClass="max-w-md"
        bodyClassName="p-3 sm:p-4 space-y-4"
      >
        <div className="space-y-1">
          <p className="px-3 text-cap-s font-semibold uppercase tracking-wider text-lab-tr">
            Attachments &amp; Style
          </p>
          <div className="divide-y divide-bord-tr/60 rounded-2xl border border-bord-pr overflow-hidden bg-bg-pr">
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen(false);
                triggerPicker('audio/*');
              }}
              className="w-full px-4 py-3 text-left text-par-s font-medium text-lab-pr hover:bg-fill-qt flex items-center gap-3 cursor-pointer"
            >
              <Music className="h-4.5 w-4.5 text-lab-sc shrink-0" />
              <span>Attach audio</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen(false);
                triggerPicker('.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar');
              }}
              className="w-full px-4 py-3 text-left text-par-s font-medium text-lab-pr hover:bg-fill-qt flex items-center gap-3 cursor-pointer"
            >
              <FileText className="h-4.5 w-4.5 text-lab-sc shrink-0" />
              <span>Attach document</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowBgPicker((v) => !v);
                setShowFeelingPicker(false);
                setMoreMenuOpen(false);
              }}
              className="w-full px-4 py-3 text-left text-par-s font-medium text-lab-pr hover:bg-fill-qt flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <Palette className="h-4.5 w-4.5 text-lab-sc shrink-0" />
                <span>Colored background</span>
              </span>
              {(showBgPicker || backgroundPreset) && (
                <span className="text-cap-s font-semibold text-brand-900">Active</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowFeelingPicker((v) => !v);
                setShowBgPicker(false);
                setMoreMenuOpen(false);
              }}
              className="w-full px-4 py-3 text-left text-par-s font-medium text-lab-pr hover:bg-fill-qt flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <Smile className="h-4.5 w-4.5 text-lab-sc shrink-0" />
                <span>Feeling or activity</span>
              </span>
              {feeling && (
                <span className="text-cap-s font-semibold text-brand-900 truncate max-w-[120px]">
                  {feeling.emoji} {feeling.label}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowTitle((v) => !v);
                setMoreMenuOpen(false);
              }}
              className="w-full px-4 py-3 text-left text-par-s font-medium text-lab-pr hover:bg-fill-qt flex items-center justify-between gap-3 cursor-pointer"
            >
              <span>{showTitle ? 'Hide headline' : 'Add headline'}</span>
              <span className="text-cap-s font-bold text-lab-sc">H1</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowLocation((v) => !v);
                setMoreMenuOpen(false);
              }}
              className="w-full px-4 py-3 text-left text-par-s font-medium text-lab-pr hover:bg-fill-qt flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <MapPin className="h-4.5 w-4.5 text-lab-sc shrink-0" />
                <span>{showLocation ? 'Remove location' : 'Add location'}</span>
              </span>
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <p className="px-3 text-cap-s font-semibold uppercase tracking-wider text-lab-tr">
            Publishing &amp; Controls
          </p>
          <div className="divide-y divide-bord-tr/60 rounded-2xl border border-bord-pr overflow-hidden bg-bg-pr">
            <button
              type="button"
              onClick={() => {
                setShowSchedule((v) => !v);
                setMoreMenuOpen(false);
              }}
              className="w-full px-4 py-3 text-left text-par-s font-medium text-lab-pr hover:bg-fill-qt flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <Clock className="h-4.5 w-4.5 text-lab-sc shrink-0" />
                <span>{showSchedule ? 'Clear schedule' : 'Schedule post'}</span>
              </span>
              {showSchedule && (
                <span className="text-cap-s font-semibold text-brand-900">On</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setCommentsDisabled((v) => !v);
                setMoreMenuOpen(false);
              }}
              className="w-full px-4 py-3 text-left text-par-s font-medium text-lab-pr hover:bg-fill-qt flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <MessageSquareOff className="h-4.5 w-4.5 text-lab-sc shrink-0" />
                <span>{commentsDisabled ? 'Enable comments' : 'Disable comments'}</span>
              </span>
              {commentsDisabled && (
                <span className="text-cap-s font-semibold text-brand-900">Off</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMonetize((v) => !v);
                setMoreMenuOpen(false);
              }}
              className="w-full px-4 py-3 text-left text-par-s font-medium text-lab-pr hover:bg-fill-qt flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <Lock className="h-4.5 w-4.5 text-lab-sc shrink-0" />
                <span>{showMonetize ? 'Remove paywall' : 'Paid / Subscriber-only'}</span>
              </span>
              {showMonetize && (
                <span className="text-cap-s font-semibold text-brand-900">On</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsSensitive((v) => !v);
                setMoreMenuOpen(false);
              }}
              className="w-full px-4 py-3 text-left text-par-s font-medium text-lab-pr hover:bg-fill-qt flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <AlertTriangle
                  className={cn('h-4.5 w-4.5 shrink-0', isSensitive ? 'text-red-900' : 'text-lab-sc')}
                />
                <span>{isSensitive ? 'Unmark sensitive' : 'Mark sensitive content'}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAiGenerated((v) => !v);
                setMoreMenuOpen(false);
              }}
              className="w-full px-4 py-3 text-left text-par-s font-medium text-lab-pr hover:bg-fill-qt flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <Bot className="h-4.5 w-4.5 text-lab-sc shrink-0" />
                <span>{isAiGenerated ? 'Unmark AI generated' : 'Mark as AI generated'}</span>
              </span>
            </button>
          </div>
        </div>

        {bootstrap?.config?.features?.aiComposeEnabled && (
          <div className="space-y-1">
            <p className="px-3 text-cap-s font-semibold uppercase tracking-wider text-lab-tr">
              AI Writing Assistant
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={aiLoading}
                onClick={() => {
                  setMoreMenuOpen(false);
                  void handleAiAssist('draft');
                }}
              >
                Draft from topic
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={aiLoading}
                onClick={() => {
                  setMoreMenuOpen(false);
                  void handleAiAssist('improve');
                }}
              >
                Improve writing
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={aiLoading}
                onClick={() => {
                  setMoreMenuOpen(false);
                  void handleAiAssist('hashtags');
                }}
              >
                Add hashtags
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={aiLoading}
                onClick={() => {
                  setMoreMenuOpen(false);
                  void handleAiAssist('summary');
                }}
              >
                Summarize draft
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </form>
  );
}
