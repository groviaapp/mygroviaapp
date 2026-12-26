'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BarChart3,
  Bookmark,
  Bot,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  ExternalLink,
  FileDown,
  Flag,
  Globe,
  Heart,
  Lock,
  MapPin,
  MessageCircle,
  MessageSquareOff,
  MoreHorizontal,
  Pause,
  Pencil,
  Pin,
  Play,
  Repeat2,
  Share2,
  Smile,
  Trash2,
  Users,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { MediaLightbox } from '@/components/ui/media-lightbox';
import { VideoWatermarkOverlay } from '@/components/ui/video-watermark';
import { ReportModal } from '@/components/modals/ReportModal';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';
import { formatRelativeTime } from '@/lib/i18n';
import { resolveMediaUrl } from '@/lib/media-url';
import { GiphyAttribution } from '@/components/feed/GiphyPicker';
import {
  FloatingReactionBar,
  getNovaReactionById,
  NOVA_REACTIONS,
  NovaReactionDef,
  NovaReactionIcon,
} from '@/components/ui/reaction-picker';
import { FeedVideoExpandPayload, FeedVideoPlayer } from '@/components/feed/FeedVideoPlayer';
import { openReelsOverlay } from '@/components/reels/reels-launcher';
import { WhoReactedModal } from '@/components/feed/WhoReactedModal';
import { getPostBackgroundPreset } from '@/lib/post-presets';
import { cn, formatCompactNumber } from '@/lib/utils';

export interface SerializedMedia {
  id?: string;
  _id?: string;
  type: 'image' | 'video' | 'audio' | 'document';
  publicUrl?: string;
  url?: string;
  thumbnailUrl?: string | null;
  lqipBase64?: string | null;
  mimeType?: string;
  extension?: string;
  sizeBytes?: number;
  durationSeconds?: number;
  filename?: string;
  width?: number;
  height?: number;
  metadata?: {
    watermarked?: boolean;
    [key: string]: unknown;
  };
}

const KNOWN_FILE_FORMAT_ICONS = new Set([
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'text',
  'mp3',
  'mp4',
]);

const AUDIO_WAVEFORM_BARS = [
  28, 52, 74, 42, 88, 60, 36, 92, 68, 46, 80, 54, 34, 72, 94, 58, 40, 82, 64, 38, 70, 48, 86, 56,
  32, 66, 78, 44,
];

function formatMediaBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatAudioDuration(secs?: number): string {
  if (!secs || secs <= 0) return '';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getFileFormatIconSrc(extension?: string, filename?: string): string {
  const ext = (extension || filename?.split('.').pop() || '').toLowerCase().trim();
  const icon = KNOWN_FILE_FORMAT_ICONS.has(ext) ? ext : 'text';
  return `/assets/icons/file-format/${icon}.png`;
}

export interface SerializedPost {
  id: string;
  _id?: string;
  hashId: string;
  edited?: boolean;
  author: {
    _id: string;
    id?: string;
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified?: boolean;
  };
  title?: string;
  content: string;
  type: string;
  location?: string;
  isSensitive?: boolean;
  isAiGenerated?: boolean;
  audience?: 'public' | 'followers' | 'only_me';
  commentsDisabled?: boolean;
  backgroundPreset?: string | null;
  feeling?: {
    type: 'feeling' | 'activity';
    label: string;
    emoji: string;
  } | null;
  isPaid?: boolean;
  price?: number;
  subscribersOnly?: boolean;
  isLocked?: boolean;
  viewerHasAccess?: boolean;
  isReel?: boolean;
  isQuoting?: boolean;
  profilePinned?: boolean;
  globalPinned?: boolean;
  gifUrl?: string;
  media?: SerializedMedia[];
  poll?: {
    choices: Array<{
      id?: string;
      text: string;
      votesCount: number;
      percentage?: number;
      voters?: string[];
    }>;
    votesByUser?: Record<string, string>;
    voterIds?: string[];
    totalVotes?: number;
    isAnonymous?: boolean;
    isCancellable?: boolean;
    expiresAt?: string | null;
  };
  linkSnapshot?: {
    url: string;
    title?: string;
    description?: string;
    image?: string;
    domain?: string;
  };
  quotePostId?: {
    _id?: string;
    id?: string;
    hashId?: string;
    content?: string;
    type?: string;
    gifUrl?: string;
    media?: SerializedMedia[];
    poll?: SerializedPost['poll'];
    createdAt?: string;
    author?: {
      username: string;
      firstName: string;
      lastName: string;
      avatar: string;
      verified?: boolean;
    };
    userId?: {
      username: string;
      firstName: string;
      lastName: string;
      avatar: string;
      verified?: boolean;
    };
  } | null;
  reactionsCount: number;
  reactionSummary?: Array<{ unifiedId: string; nativeSymbol: string; count: number }>;
  commentsCount: number;
  repostsCount: number;
  viewsCount: number;
  viewerReactions?: string[];
  isBookmarked?: boolean;
  viewerReposted?: boolean;
  createdAt: string;
}

const DEFAULT_REACTION_ID = '1f44d';

export function PostCard({
  post,
  onDeleted,
  onUpdated,
  onQuote,
  isDetailView = false,
  reelSource = 'for_you',
  reelQueuePosts,
}: {
  post: SerializedPost;
  onDeleted?: (id: string) => void;
  onUpdated?: (id: string, patch: Partial<SerializedPost>) => void;
  onQuote?: (post: SerializedPost) => void;
  isDetailView?: boolean;
  reelSource?: 'feed' | 'for_you';
  reelQueuePosts?: SerializedPost[];
}) {
  const router = useRouter();
  const { user, bootstrap, locale, playAudio, soundbarTrack, isAudioPlaying, togglePlayAudio, socket } =
    useApp();
  const { error, success } = useToast();

  const [unlockedPost, setUnlockedPost] = useState<SerializedPost | null>(null);
  const [editedPatch, setEditedPatch] = useState<Partial<SerializedPost> | null>(null);
  const activePost: SerializedPost = {
    ...(unlockedPost || post),
    ...(editedPatch || {}),
  };
  const [unlocking, setUnlocking] = useState(false);
  const [hiddenByMe, setHiddenByMe] = useState(false);
  const [deletedByMe, setDeletedByMe] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(post.title || '');
  const [editContent, setEditContent] = useState(post.content || '');
  const [editAudience, setEditAudience] = useState<'public' | 'followers' | 'only_me'>(
    post.audience || 'public'
  );
  const [editCommentsDisabled, setEditCommentsDisabled] = useState(Boolean(post.commentsDisabled));
  const [editSensitive, setEditSensitive] = useState(Boolean(post.isSensitive));
  const [savingEdit, setSavingEdit] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  const [viewerReactions, setViewerReactions] = useState<string[]>(post.viewerReactions || []);
  const [reactionsCount, setReactionsCount] = useState(post.reactionsCount || 0);
  const [reactionSummary, setReactionSummary] = useState<
    Array<{ unifiedId: string; nativeSymbol: string; count: number }>
  >(post.reactionSummary || []);
  const [reactionBarOpen, setReactionBarOpen] = useState(false);
  const [whoReactedOpen, setWhoReactedOpen] = useState(false);
  const reactionWrapperRef = useRef<HTMLDivElement>(null);
  const reactionHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [commentsCount, setCommentsCount] = useState(post.commentsCount || 0);
  const [repostsCount, setRepostsCount] = useState(post.repostsCount || 0);
  const [reposted, setReposted] = useState(Boolean(post.viewerReposted));
  const [bookmarked, setBookmarked] = useState(Boolean(post.isBookmarked));
  const [pinned, setPinned] = useState(Boolean(post.profilePinned));
  const [revealSensitive, setRevealSensitive] = useState(false);
  const [pollState, setPollState] = useState(post.poll);
  const [translatedText, setTranslatedText] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [repostMenuOpen, setRepostMenuOpen] = useState(false);
  const [internalQuoteOpen, setInternalQuoteOpen] = useState(false);
  const [quoteDraft, setQuoteDraft] = useState('');
  const [submittingQuote, setSubmittingQuote] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const handleExpandVideoInReels = useCallback(
    (
      targetPost: Partial<SerializedPost> & { id?: string; _id?: string; hashId?: string },
      state: FeedVideoExpandPayload
    ) => {
      const targetId = String(targetPost.id || targetPost._id || targetPost.hashId || '');
      if (!targetId) return;
      const normalizedPost: SerializedPost = {
        id: String(targetPost.id || targetPost._id || targetId),
        _id: targetPost._id,
        hashId: targetPost.hashId || '',
        content: targetPost.content || '',
        type: targetPost.type || 'video',
        author: targetPost.author || {
          _id: '',
          username: '',
          firstName: '',
          lastName: '',
          avatar: '',
        },
        media: targetPost.media || [],
        reactionsCount: targetPost.reactionsCount || 0,
        commentsCount: targetPost.commentsCount || 0,
        repostsCount: targetPost.repostsCount || 0,
        viewsCount: targetPost.viewsCount || 0,
        viewerReactions: targetPost.viewerReactions,
        isBookmarked: targetPost.isBookmarked,
        commentsDisabled: targetPost.commentsDisabled,
        title: targetPost.title,
        createdAt: targetPost.createdAt || new Date().toISOString(),
      };
      // Order any sibling video posts starting right after the tapped post so swiping up feels natural
      let orderedQueue: SerializedPost[] | undefined;
      if (Array.isArray(reelQueuePosts) && reelQueuePosts.length > 1) {
        const idx = reelQueuePosts.findIndex((p) => p.id === normalizedPost.id);
        orderedQueue =
          idx >= 0
            ? [...reelQueuePosts.slice(idx + 1), ...reelQueuePosts.slice(0, idx)]
            : reelQueuePosts;
      }

      openReelsOverlay({
        post: normalizedPost,
        initialQueue: orderedQueue,
        tab: reelSource === 'feed' && user ? 'auto' : 'for_you',
        initialTime: state.currentTime,
        initialMuted: state.muted,
        sourceVideoEl: state.videoEl,
        restoreVideo: state.restoreVideo,
      });
    },
    [reelQueuePosts, reelSource, user]
  );

  const handlePostTextClick = useCallback(
    (e: React.MouseEvent) => {
      if (isDetailView || !post.hashId) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('a, button, input, textarea, [role="button"]')) return;
      const selection = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
      if (selection && selection.length > 0) return;
      router.push(`/publication/${post.hashId}`);
    },
    [isDetailView, post.hashId, router]
  );

  const liked = viewerReactions.length > 0;

  const postImages = (post.media || []).filter((m) => m.type === 'image');
  const postGifOffset = post.gifUrl ? 1 : 0;
  const lightboxImages = [
    ...(post.gifUrl ? [{ url: post.gifUrl, lqipBase64: null, alt: 'GIF attachment' }] : []),
    ...postImages.map((m) => ({
      url: m.publicUrl || m.url || '',
      lqipBase64: m.lqipBase64,
      alt: m.filename || 'Publication media',
    })),
  ];

  const postTargetId = post.id || post._id || post.hashId;
  const authorIdStr = post.author?._id
    ? String(post.author._id)
    : (post.author as { id?: string } | undefined)?.id
      ? String((post.author as { id?: string }).id)
      : '';
  const isOwner = Boolean(
    user &&
      ((authorIdStr && authorIdStr === user.id) ||
        (post.author?.username && post.author.username === user.username))
  );
  const isAdmin = Boolean(
    user && (user.role === 'root' || user.role === 'admin' || user.role === 'moderator')
  );
  const canDelete = isOwner || isAdmin;

  useEffect(() => {
    if (!menuOpen) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, [menuOpen]);
  const authorHandle = (
    (isOwner ? user?.username : post.author?.username) ||
    post.author?.username ||
    (post.author?._id ? String(post.author._id) : '')
  ).trim();
  const authorHref = authorHandle ? `/@${encodeURIComponent(authorHandle).replace(/%40/g, '@')}` : null;
  const authorAvatarSrc = isOwner && user ? user.avatar : post.author?.avatar;
  const authorVerified = Boolean(isOwner && user ? user.verified : post.author?.verified);
  const authorDisplayName = isOwner && user
    ? `${user.firstName} ${user.lastName}`.trim() || user.username
    : `${post.author?.firstName || ''} ${post.author?.lastName || ''}`.trim() ||
    post.author?.username ||
    'User';

  useEffect(() => {
    const id = setTimeout(() => {
      setReactionsCount(post.reactionsCount || 0);
      setCommentsCount(post.commentsCount || 0);
      setRepostsCount(post.repostsCount || 0);
      setReposted(Boolean(post.viewerReposted));
      setPollState(post.poll);
      setPinned(Boolean(post.profilePinned));
    }, 0);
    return () => clearTimeout(id);
  }, [
    post.reactionsCount,
    post.commentsCount,
    post.repostsCount,
    post.viewerReposted,
    post.poll,
    post.profilePinned,
  ]);

  useEffect(() => {
    if (!socket || !post.id) return;
    socket.emit('join:post', { postId: post.id });
    const onReactionUpdate = (data: {
      postId?: string;
      postHashId?: string;
      reactionsCount?: number;
      repostsCount?: number;
      poll?: SerializedPost['poll'];
    }) => {
      if (
        data.postId !== post.id &&
        data.postId !== post.hashId &&
        data.postHashId !== post.id &&
        data.postHashId !== post.hashId
      ) {
        return;
      }
      if (typeof data.reactionsCount === 'number') setReactionsCount(data.reactionsCount);
      if (Array.isArray((data as { reactionSummary?: Array<{ unifiedId: string; nativeSymbol: string; count: number }> }).reactionSummary)) {
        setReactionSummary(
          (data as { reactionSummary: Array<{ unifiedId: string; nativeSymbol: string; count: number }> }).reactionSummary
        );
      }
      if (typeof data.repostsCount === 'number') setRepostsCount(data.repostsCount);
      if (data.poll && Array.isArray(data.poll.choices)) setPollState(data.poll);
    };
    const onCommentNew = (data: { postId?: string; commentsCount?: number }) => {
      if (data.postId !== post.id) return;
      if (typeof data.commentsCount === 'number') {
        setCommentsCount(data.commentsCount);
      } else {
        setCommentsCount((c) => c + 1);
      }
    };
    const onCommentDeleted = (data: { postId?: string; commentsCount?: number }) => {
      if (data.postId !== post.id) return;
      if (typeof data.commentsCount === 'number') {
        setCommentsCount(data.commentsCount);
      } else {
        setCommentsCount((c) => Math.max(0, c - 1));
      }
    };
    socket.on('post:reaction:update', onReactionUpdate);
    socket.on('post:comment:new', onCommentNew);
    socket.on('post:comment:deleted', onCommentDeleted);
    return () => {
      socket.emit('leave:post', { postId: post.id });
      socket.off('post:reaction:update', onReactionUpdate);
      socket.off('post:comment:new', onCommentNew);
      socket.off('post:comment:deleted', onCommentDeleted);
    };
  }, [socket, post.id]);

  async function handleRepost() {
    setRepostMenuOpen(false);
    if (!user) {
      error('Please sign in to repost');
      return;
    }
    const prevReposted = reposted;
    const prevCount = repostsCount;
    setReposted(!prevReposted);
    setRepostsCount(prevReposted ? Math.max(0, prevCount - 1) : prevCount + 1);
    try {
      const res = await apiFetch<{ reposted?: boolean; repostsCount?: number }>(
        `/posts/${post.id}/react`,
        {
          method: 'POST',
          json: { action: 'repost' },
        }
      );
      if (typeof res.reposted === 'boolean') setReposted(res.reposted);
      if (typeof res.repostsCount === 'number') setRepostsCount(res.repostsCount);
      success(res.reposted === false ? 'Removed repost' : 'Reposted to your timeline');
    } catch (err) {
      setReposted(prevReposted);
      setRepostsCount(prevCount);
      error('Could not repost', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleSubmitInternalQuote(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      error('Please sign in to quote posts');
      return;
    }
    if (submittingQuote) return;
    setSubmittingQuote(true);
    try {
      await apiFetch('/posts', {
        method: 'POST',
        json: {
          content: quoteDraft.trim(),
          quotePostId: post.id,
        },
      });
      setRepostsCount((c) => c + 1);
      setQuoteDraft('');
      setInternalQuoteOpen(false);
      success('Quote published!');
    } catch (err) {
      error('Could not publish quote', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmittingQuote(false);
    }
  }

  // Close Nova floating reaction picker on outside click or page scroll (exact post.js behavior)
  useEffect(() => {
    if (!reactionBarOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (reactionWrapperRef.current && !reactionWrapperRef.current.contains(e.target as Node)) {
        setReactionBarOpen(false);
      }
    };
    let lastScrollY = window.scrollY;
    const onScroll = () => {
      if (Math.abs(window.scrollY - lastScrollY) > 6) {
        lastScrollY = window.scrollY;
        setReactionBarOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReactionBarOpen(false);
    };
    document.addEventListener('click', onDocClick);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('click', onDocClick);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('keydown', onEsc);
    };
  }, [reactionBarOpen]);

  function openReactionBar() {
    if (reactionHideTimerRef.current) {
      clearTimeout(reactionHideTimerRef.current);
      reactionHideTimerRef.current = null;
    }
    setReactionBarOpen(true);
  }

  function scheduleCloseReactionBar() {
    if (reactionHideTimerRef.current) clearTimeout(reactionHideTimerRef.current);
    reactionHideTimerRef.current = setTimeout(() => {
      setReactionBarOpen(false);
    }, 200);
  }

  async function toggleReaction(unifiedId?: string, nativeSymbol?: string) {
    if (!user) {
      error('Please sign in to react');
      return;
    }
    const prevId = viewerReactions[0] || null;
    const targetId = unifiedId || prevId || DEFAULT_REACTION_ID;
    const def = getNovaReactionById(targetId) || NOVA_REACTIONS[0];
    const targetSymbol = nativeSymbol || def.nativeSymbol;

    const prevReactions = viewerReactions;
    const prevCount = reactionsCount;
    const prevSummary = reactionSummary;
    const isAlreadySame = prevId === targetId;
    const hadAnyReaction = Boolean(prevId);

    const nextReactions = isAlreadySame ? [] : [targetId];
    const nextCount = isAlreadySame
      ? Math.max(0, prevCount - 1)
      : hadAnyReaction
        ? prevCount
        : prevCount + 1;

    // Optimistically update stacked reaction summary just like Social-Node Nova
    const summaryMap = new Map<string, { unifiedId: string; nativeSymbol: string; count: number }>();
    for (const item of prevSummary) {
      summaryMap.set(item.unifiedId, { ...item });
    }
    if (prevId) {
      const prevEntry = summaryMap.get(prevId);
      if (prevEntry) {
        prevEntry.count = Math.max(0, prevEntry.count - 1);
        if (prevEntry.count === 0) summaryMap.delete(prevId);
      }
    }
    if (!isAlreadySame) {
      const existing = summaryMap.get(targetId);
      if (existing) {
        existing.count += 1;
      } else {
        summaryMap.set(targetId, { unifiedId: targetId, nativeSymbol: targetSymbol, count: 1 });
      }
    }
    const nextSummary = Array.from(summaryMap.values()).sort((a, b) => b.count - a.count);

    setReactionBarOpen(false);
    setViewerReactions(nextReactions);
    setReactionsCount(nextCount);
    setReactionSummary(nextSummary);

    try {
      const res = await apiFetch<{
        active?: boolean;
        reacted?: boolean;
        reactionsCount?: number;
        reactionSummary?: Array<{ unifiedId: string; nativeSymbol: string; count: number }>;
        viewerReactions?: string[];
      }>(`/posts/${post.id}/react`, {
        method: 'POST',
        json: { action: 'react', unifiedId: targetId, nativeSymbol: targetSymbol },
      });
      if (Array.isArray(res.viewerReactions)) {
        setViewerReactions(res.viewerReactions);
      } else if (typeof res.reacted === 'boolean') {
        setViewerReactions(res.reacted ? [targetId] : []);
      }
      if (typeof res.reactionsCount === 'number') {
        setReactionsCount(res.reactionsCount);
      }
      if (Array.isArray(res.reactionSummary)) {
        setReactionSummary(res.reactionSummary);
      }
    } catch {
      setViewerReactions(prevReactions);
      setReactionsCount(prevCount);
      setReactionSummary(prevSummary);
    }
  }

  async function toggleBookmark() {
    if (!user) {
      error('Please sign in to bookmark posts');
      return;
    }
    const prev = bookmarked;
    setBookmarked(!prev);
    try {
      const res = await apiFetch<{ bookmarked: boolean }>(`/posts/${post.id}/react`, {
        method: 'POST',
        json: { action: 'bookmark' },
      });
      setBookmarked(res.bookmarked);
      success(res.bookmarked ? 'Saved to bookmarks' : 'Removed from bookmarks');
    } catch {
      setBookmarked(prev);
    }
  }

  async function votePoll(choiceIndex: number, choiceId?: string) {
    if (!user) {
      error('Please sign in to vote');
      return;
    }
    try {
      const res = await apiFetch<{ poll: SerializedPost['poll'] }>(`/posts/${post.id}/react`, {
        method: 'POST',
        json: { action: 'poll_vote', choiceId: choiceId || `c_${choiceIndex}`, choiceIndex },
      });
      if (res.poll && Array.isArray(res.poll.choices)) {
        setPollState(res.poll);
      }
    } catch (err) {
      error('Vote failed', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleTranslate() {
    if (translatedText) {
      setTranslatedText(null);
      return;
    }
    setTranslating(true);
    try {
      const res = await apiFetch<{ translatedText: string }>('/translate', {
        method: 'POST',
        json: { text: post.content, targetLang: locale || 'en' },
      });
      setTranslatedText(res.translatedText);
    } catch (err) {
      error('Translation unavailable', err instanceof Error ? err.message : undefined);
    } finally {
      setTranslating(false);
    }
  }

  async function handleDelete() {
    if (deleting) return;
    setDeleting(true);
    try {
      await apiFetch(`/posts/${encodeURIComponent(postTargetId)}`, { method: 'DELETE' });
      setDeleteConfirmOpen(false);
      setMenuOpen(false);
      setDeletedByMe(true);
      success('Post deleted');
      onDeleted?.(post.id || postTargetId);
    } catch (err) {
      error('Failed to delete post', err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  }

  function openEditModal() {
    setEditTitle(activePost.title || '');
    setEditContent(activePost.content || '');
    setEditAudience(activePost.audience || 'public');
    setEditCommentsDisabled(Boolean(activePost.commentsDisabled));
    setEditSensitive(Boolean(activePost.isSensitive));
    setMenuOpen(false);
    setEditOpen(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (savingEdit) return;
    setSavingEdit(true);
    try {
      const updated = await apiFetch<{
        content?: string;
        title?: string;
        audience?: 'public' | 'followers' | 'only_me';
        commentsDisabled?: boolean;
        isSensitive?: boolean;
        edited?: boolean;
      }>(`/posts/${encodeURIComponent(postTargetId)}`, {
        method: 'PATCH',
        json: {
          title: editTitle.trim(),
          content: editContent.trim(),
          audience: editAudience,
          commentsDisabled: editCommentsDisabled,
          isSensitive: editSensitive,
        },
      });
      const patch: Partial<SerializedPost> = {
        title: updated.title ?? editTitle.trim(),
        content: updated.content ?? editContent.trim(),
        audience: updated.audience ?? editAudience,
        commentsDisabled: updated.commentsDisabled ?? editCommentsDisabled,
        isSensitive: updated.isSensitive ?? editSensitive,
        edited: true,
      };
      setEditedPatch((prev) => ({ ...(prev || {}), ...patch }));
      onUpdated?.(post.id || postTargetId, patch);
      setEditOpen(false);
      success('Post updated');
    } catch (err) {
      error('Could not update post', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handlePin() {
    try {
      await apiFetch(`/posts/${post.id}`, {
        method: 'PATCH',
        json: { profilePinned: !pinned },
      });
      setPinned((v) => !v);
      success(pinned ? 'Unpinned from profile' : 'Pinned to profile');
      setMenuOpen(false);
    } catch (err) {
      error('Action failed', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleHidePost() {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    try {
      await apiFetch(`/posts/${post.id}/hide`, { method: 'POST' });
      setHiddenByMe(true);
      setMenuOpen(false);
      success('Post hidden from your feed');
    } catch (err) {
      error('Action failed', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleUndoHide() {
    try {
      await apiFetch(`/posts/${post.id}/hide`, { method: 'DELETE' });
      setHiddenByMe(false);
      success('Post restored');
    } catch (err) {
      error('Could not restore post', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleUnlockPost() {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    setUnlocking(true);
    try {
      await apiFetch(`/posts/${post.id}/unlock`, { method: 'POST' });
      const fresh = await apiFetch<SerializedPost>(`/posts/${post.id}`);
      setUnlockedPost(fresh);
      success('Publication unlocked!');
    } catch (err) {
      error('Unlock failed', err instanceof Error ? err.message : undefined);
    } finally {
      setUnlocking(false);
    }
  }

  function handleShare() {
    const url = `${window.location.origin}/publication/${post.hashId}`;
    if (navigator.share) {
      navigator.share({ title: post.title || 'Grovia Post', url }).catch(() => undefined);
    } else {
      navigator.clipboard.writeText(url).then(() => success('Link copied to clipboard'));
    }
  }

  function renderRichContent(text: string) {
    const tokens = text.split(/(\s+)/);
    return tokens.map((tok, i) => {
      if (tok.startsWith('#') && tok.length > 1) {
        const tag = tok.slice(1).replace(/[^\w]/g, '');
        return (
          <Link
            key={i}
            href={`/explore?tag=${encodeURIComponent(tag)}`}
            className="text-brand-900 hover:underline font-medium"
          >
            {tok}
          </Link>
        );
      }
      if (tok.startsWith('@') && tok.length > 1) {
        const uname = tok.slice(1).replace(/[^\w.]/g, '');
        return (
          <Link key={i} href={`/@${uname}`} className="text-brand-900 hover:underline font-medium">
            {tok}
          </Link>
        );
      }
      if (tok.startsWith('http://') || tok.startsWith('https://')) {
        return (
          <a
            key={i}
            href={tok}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand-900 hover:underline break-all"
          >
            {tok}
          </a>
        );
      }
      return <React.Fragment key={i}>{tok}</React.Fragment>;
    });
  }

  const quoteData = post.quotePostId;
  const quoteAuthor = quoteData?.author || quoteData?.userId;
  const isPureRepost = Boolean(
    post.isQuoting && (!post.content || !post.content.trim()) && quoteData && quoteData.hashId
  );

  const isShortStatusPost =
    Boolean(post.content) &&
    !post.title &&
    !post.gifUrl &&
    !post.poll &&
    !post.linkSnapshot &&
    (!post.media || post.media.length === 0) &&
    !quoteData &&
    post.content.trim().length <= 120;

  const bgPreset = !activePost.isLocked ? getPostBackgroundPreset(activePost.backgroundPreset) : null;
  const currencyCode = bootstrap?.config?.defaultCurrency || 'NGN';

  if (deletedByMe) {
    return null;
  }

  if (hiddenByMe) {
    return (
      <article className="bg-bg-pr border-b border-bord-tr px-4 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-par-s text-lab-sc">
          <EyeOff className="h-4 w-4 shrink-0" />
          <span>Post hidden from your feed.</span>
        </div>
        <button
          type="button"
          onClick={handleUndoHide}
          className="text-cap-l font-semibold text-brand-900 hover:underline cursor-pointer"
        >
          Undo
        </button>
      </article>
    );
  }

  return (
    <article suppressHydrationWarning className="bg-bg-pr border-b border-bord-tr transition-colors">
      <div className="px-4 pt-4 space-y-3">
        {(post.globalPinned || pinned) && (
          <div className="flex items-center gap-1.5 text-cap-l text-lab-sc">
            <Pin className="h-3.5 w-3.5 text-lab-sc" />
            <span>{post.globalPinned ? 'Featured publication' : 'Pinned post'}</span>
          </div>
        )}

        {isPureRepost && (
          <div className="flex items-center gap-1.5 text-cap-l text-lab-sc font-medium">
            <Repeat2 className="h-3.5 w-3.5 text-green-900 shrink-0" />
            <span>{authorDisplayName} reposted</span>
          </div>
        )}

        {/* Single-line Name + Single-line Metadata Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {authorHref ? (
              <Link
                href={authorHref}
                onClick={(e) => e.stopPropagation()}
                className="shrink-0 cursor-pointer block rounded-full hover:opacity-90 transition-opacity"
                aria-label={`View ${authorDisplayName}'s profile`}
              >
                <Avatar
                  src={authorAvatarSrc}
                  alt={authorHandle || authorDisplayName}
                  verified={authorVerified}
                  size="md"
                />
              </Link>
            ) : (
              <div className="shrink-0">
                <Avatar
                  src={authorAvatarSrc}
                  alt={authorDisplayName}
                  verified={authorVerified}
                  size="md"
                />
              </div>
            )}

            <div className="flex-1 min-w-0">
              {/* Line 1: Author Display Name & Verified / AI Badge */}
              <div className="flex items-center gap-1.5 min-w-0">
                {authorHref ? (
                  <Link
                    href={authorHref}
                    onClick={(e) => e.stopPropagation()}
                    className="text-par-n font-bold text-lab-pr hover:underline truncate cursor-pointer"
                  >
                    {authorDisplayName}
                  </Link>
                ) : (
                  <span className="text-par-n font-bold text-lab-pr truncate">
                    {authorDisplayName}
                  </span>
                )}
                {authorVerified && (
                  <span className="inline-flex text-brand-900 shrink-0" title="Verified">
                    <CheckCircle2 className="size-4 fill-brand-900 text-bg-pr" />
                  </span>
                )}
                {authorHandle && (
                  <span className="text-cap-l text-lab-sc font-normal truncate hidden sm:inline">
                    @{authorHandle}
                  </span>
                )}
                {activePost.feeling && (
                  <span className="text-cap-l text-lab-sc font-normal truncate">
                    {activePost.feeling.type === 'feeling'
                      ? `is feeling ${activePost.feeling.label}`
                      : `— ${activePost.feeling.label}`}{' '}
                    {activePost.feeling.emoji}
                  </span>
                )}
                {post.isAiGenerated && (
                  <Badge variant="default" className="shrink-0 text-[10px] px-1.5 py-0 h-4">
                    <Bot className="h-2.5 w-2.5" /> AI
                  </Badge>
                )}
              </div>

              {/* Line 2: Timestamp · Audience · Location */}
              <div className="flex items-center gap-1 text-cap-l text-lab-sc font-normal leading-tight mt-0.5 whitespace-nowrap overflow-hidden min-w-0">
                <Link
                  href={`/publication/${post.hashId}`}
                  className="hover:underline shrink-0 text-lab-sc"
                >
                  {formatRelativeTime(post.createdAt, locale)}
                </Link>
                {activePost.edited && (
                  <>
                    <span className="text-lab-tr shrink-0">·</span>
                    <span className="text-lab-tr shrink-0">Edited</span>
                  </>
                )}
                <span className="text-lab-tr shrink-0">·</span>
                <span
                  title={
                    activePost.audience === 'followers'
                      ? 'Followers only'
                      : activePost.audience === 'only_me'
                        ? 'Only me'
                        : 'Public'
                  }
                  className="inline-flex items-center"
                >
                  {activePost.audience === 'followers' ? (
                    <Users className="size-3.5 text-lab-sc shrink-0" />
                  ) : activePost.audience === 'only_me' ? (
                    <Lock className="size-3.5 text-lab-sc shrink-0" />
                  ) : (
                    <Globe className="size-3.5 text-lab-sc shrink-0" />
                  )}
                </span>
                {post.location && (
                  <span className="inline-flex items-center gap-0.5 min-w-0 truncate">
                    <span className="text-lab-tr shrink-0">·</span>
                    <MapPin className="size-3.5 shrink-0" />
                    <span className="truncate">{post.location}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div ref={menuContainerRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="p-1.5 rounded-full text-lab-tr hover:bg-fill-sc hover:text-lab-pr cursor-pointer"
              aria-label="Post options"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 mt-1 w-48 rounded-2xl border border-bord-pr bg-bg-pr shadow-vertical-tr py-1 z-20">
                {activePost.content && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      handleTranslate();
                    }}
                    className="w-full px-3.5 py-2 text-left text-cap-l text-lab-pr hover:bg-fill-pr flex items-center gap-2 cursor-pointer"
                  >
                    <Globe className="h-4 w-4" /> {translatedText ? 'Show original' : 'Translate'}
                  </button>
                )}
                {isOwner && (
                  <>
                    <button
                      type="button"
                      onClick={openEditModal}
                      className="w-full px-3.5 py-2 text-left text-cap-l text-lab-pr hover:bg-fill-pr flex items-center gap-2 cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" /> Edit post
                    </button>
                    <button
                      type="button"
                      onClick={handlePin}
                      className="w-full px-3.5 py-2 text-left text-cap-l text-lab-pr hover:bg-fill-pr flex items-center gap-2 cursor-pointer"
                    >
                      <Pin className="h-4 w-4" /> {pinned ? 'Unpin' : 'Pin to profile'}
                    </button>
                  </>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setDeleteConfirmOpen(true);
                    }}
                    className="w-full px-3.5 py-2 text-left text-cap-l text-red-900 hover:bg-fill-pr flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" /> Delete post
                  </button>
                )}
                {!isOwner && user && (
                  <button
                    type="button"
                    onClick={handleHidePost}
                    className="w-full px-3.5 py-2 text-left text-cap-l text-lab-pr hover:bg-fill-pr flex items-center gap-2 cursor-pointer"
                  >
                    <EyeOff className="h-4 w-4" /> Hide post
                  </button>
                )}
                {!isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setReportOpen(true);
                    }}
                    className="w-full px-3.5 py-2 text-left text-cap-l text-red-900 hover:bg-fill-pr flex items-center gap-2 cursor-pointer"
                  >
                    <Flag className="h-4 w-4" /> Report post
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Title & Body */}
        {activePost.title && (
          <h3
            onClick={handlePostTextClick}
            className={cn(
              'text-title-3 font-semibold text-lab-pr',
              !isDetailView && post.hashId && 'cursor-pointer'
            )}
          >
            {activePost.title}
          </h3>
        )}

        {activePost.isLocked ? (
          <div className="rounded-2xl border border-bord-pr bg-fill-qt/60 p-6 text-center space-y-3">
            <div className="size-11 rounded-full bg-brand-900/12 text-brand-900 flex items-center justify-center mx-auto">
              <Lock className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-par-l font-bold text-lab-pr">
                {activePost.isPaid && Number(activePost.price || 0) > 0
                  ? 'Paid Publication'
                  : 'Subscribers-Only Publication'}
              </p>
              <p className="text-par-s text-lab-sc">
                {activePost.isPaid && Number(activePost.price || 0) > 0
                  ? `Unlock this exclusive post using your Grovia wallet for ${currencyCode} ${Number(activePost.price).toLocaleString()}.`
                  : `Subscribe to @${authorHandle} to view this exclusive post.`}
              </p>
            </div>
            {activePost.isPaid && Number(activePost.price || 0) > 0 ? (
              <Button size="sm" variant="primary" loading={unlocking} onClick={handleUnlockPost}>
                <Lock className="h-3.5 w-3.5" />
                <span>
                  Unlock for {currencyCode} {Number(activePost.price).toLocaleString()}
                </span>
              </Button>
            ) : authorHref ? (
              <Link href={authorHref}>
                <Button size="sm" variant="primary">
                  View creator profile
                </Button>
              </Link>
            ) : null}
          </div>
        ) : activePost.content ? (
          bgPreset ? (
            <div
              onClick={handlePostTextClick}
              className={cn(
                'rounded-2xl px-6 py-10 text-center flex items-center justify-center min-h-[200px]',
                !isDetailView && post.hashId && 'cursor-pointer'
              )}
              style={{ background: bgPreset.background, color: bgPreset.textColor }}
            >
              <p className="text-title-3 sm:text-title-2 font-bold leading-snug whitespace-pre-wrap break-words text-white">
                {translatedText || activePost.content}
              </p>
            </div>
          ) : (
            <div
              onClick={handlePostTextClick}
              className={cn(
                'text-par-m text-lab-pr whitespace-pre-wrap break-words leading-relaxed',
                !isDetailView && post.hashId && 'cursor-pointer'
              )}
            >
              {renderRichContent(translatedText || activePost.content)}
              {translating && <span className="ml-2 text-cap-s text-lab-tr">Translating...</span>}
            </div>
          )
        ) : null}
      </div>

      {/* Edge-to-Edge Full-Width Media Section (no horizontal margin) */}
      {!activePost.isLocked && (activePost.gifUrl || (activePost.media && activePost.media.length > 0)) && (
        <div className="mt-3 space-y-2.5">
          {/* Sensitive Wrapper */}
          {post.isSensitive && !revealSensitive ? (
            <div className="px-4">
              <div className="rounded-2xl border border-bord-pr bg-fill-sc p-6 text-center space-y-2">
                <p className="text-par-n font-semibold text-lab-pr">Sensitive Media</p>
                <p className="text-cap-l text-lab-sc">The author marked this media as sensitive.</p>
                <Button size="sm" variant="outline" onClick={() => setRevealSensitive(true)}>
                  <Eye className="h-3.5 w-3.5" /> View media
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* GIF matching PHP PublicationGif.vue */}
              {post.gifUrl && (
                <button
                  type="button"
                  onClick={() => setLightboxIndex(0)}
                  className="block w-full relative overflow-hidden bg-fill-qt/50 cursor-pointer text-left flex items-center justify-center max-h-[500px] sm:max-h-[540px]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={post.gifUrl}
                    alt="GIF attachment"
                    loading="lazy"
                    decoding="async"
                    onLoad={(e) => {
                      e.currentTarget.removeAttribute('data-media-retry-src');
                    }}
                    onError={(e) => {
                      if (e.currentTarget.naturalWidth > 0) return;
                      if (post.gifUrl) e.currentTarget.dataset.mediaRetrySrc = post.gifUrl;
                    }}
                    className="w-full max-h-[500px] sm:max-h-[540px] object-contain block mx-auto"
                  />
                  <GiphyAttribution className="absolute bottom-2.5 left-2.5 z-10" />
                </button>
              )}

              {/* Media attachments matching PHP PublicationImage / Video / Audio / Document */}
              {activePost.media &&
                activePost.media.length > 0 &&
                (() => {
                  const images = activePost.media.filter((m) => m.type === 'image');
                  const videos = activePost.media.filter((m) => m.type === 'video');
                  const audios = activePost.media.filter((m) => m.type === 'audio');
                  const documents = activePost.media.filter((m) => m.type === 'document');

                  return (
                    <div className="space-y-2.5">
                      {/* Image Collage matching PHP PublicationImage.vue — full-width edge-to-edge */}
                      {images.length === 1 && (() => {
                        const m = images[0];
                        const src = resolveMediaUrl(m.publicUrl || m.url) || '';
                        return (
                          <button
                            type="button"
                            onClick={() => setLightboxIndex(postGifOffset)}
                            className="block w-full overflow-hidden bg-fill-qt/50 cursor-pointer flex items-center justify-center max-h-[500px] sm:max-h-[540px]"
                            style={
                              m.lqipBase64
                                ? { backgroundImage: `url(${m.lqipBase64})`, backgroundSize: 'cover' }
                                : undefined
                            }
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={src}
                              alt={m.filename || 'Post image'}
                              loading="eager"
                              decoding="async"
                              onLoad={(e) => {
                                e.currentTarget.removeAttribute('data-media-retry-src');
                              }}
                              onError={(e) => {
                                if (e.currentTarget.naturalWidth > 0) return;
                                if (src) e.currentTarget.dataset.mediaRetrySrc = src;
                              }}
                              className="w-full max-h-[500px] sm:max-h-[540px] object-contain block mx-auto"
                            />
                          </button>
                        );
                      })()}

                      {images.length === 2 && (
                        <div className="grid grid-cols-2 gap-0.5 overflow-hidden bg-bg-pr h-[340px] sm:h-[400px]">
                          {images.map((m, idx) => {
                            const src = resolveMediaUrl(m.publicUrl || m.url) || '';
                            return (
                              <button
                                key={m.id || idx}
                                type="button"
                                onClick={() => setLightboxIndex(postGifOffset + idx)}
                                className="block w-full h-full overflow-hidden bg-fill-qt cursor-pointer"
                                style={
                                  m.lqipBase64
                                    ? {
                                      backgroundImage: `url(${m.lqipBase64})`,
                                      backgroundSize: 'cover',
                                    }
                                    : undefined
                                }
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={src}
                                  alt={m.filename || 'Post image'}
                                  loading="lazy"
                                  decoding="async"
                                  onLoad={(e) => {
                                    e.currentTarget.removeAttribute('data-media-retry-src');
                                  }}
                                  onError={(e) => {
                                    if (e.currentTarget.naturalWidth > 0) return;
                                    if (src) e.currentTarget.dataset.mediaRetrySrc = src;
                                  }}
                                  className="w-full h-full object-cover block hover:scale-[1.01] transition-transform"
                                />
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {images.length === 3 && (
                        <div className="grid grid-cols-3 grid-rows-2 gap-0.5 h-[360px] sm:h-[420px] overflow-hidden bg-bg-pr">
                          {images.map((m, idx) => {
                            const src = resolveMediaUrl(m.publicUrl || m.url) || '';
                            return (
                              <button
                                key={m.id || idx}
                                type="button"
                                onClick={() => setLightboxIndex(postGifOffset + idx)}
                                className={cn(
                                  'block w-full h-full overflow-hidden bg-fill-qt cursor-pointer',
                                  idx === 0 && 'col-span-2 row-span-2'
                                )}
                                style={
                                  m.lqipBase64
                                    ? {
                                      backgroundImage: `url(${m.lqipBase64})`,
                                      backgroundSize: 'cover',
                                    }
                                    : undefined
                                }
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={src}
                                  alt={m.filename || 'Post image'}
                                  loading="lazy"
                                  decoding="async"
                                  onLoad={(e) => {
                                    e.currentTarget.removeAttribute('data-media-retry-src');
                                  }}
                                  onError={(e) => {
                                    if (e.currentTarget.naturalWidth > 0) return;
                                    if (src) e.currentTarget.dataset.mediaRetrySrc = src;
                                  }}
                                  className="w-full h-full object-cover block hover:scale-[1.01] transition-transform"
                                />
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {images.length === 4 && (
                        <div className="grid grid-cols-2 grid-rows-2 gap-0.5 h-[360px] sm:h-[420px] overflow-hidden bg-bg-pr">
                          {images.map((m, idx) => {
                            const src = resolveMediaUrl(m.publicUrl || m.url) || '';
                            return (
                              <button
                                key={m.id || idx}
                                type="button"
                                onClick={() => setLightboxIndex(postGifOffset + idx)}
                                className="block w-full h-full overflow-hidden bg-fill-qt cursor-pointer"
                                style={
                                  m.lqipBase64
                                    ? {
                                      backgroundImage: `url(${m.lqipBase64})`,
                                      backgroundSize: 'cover',
                                    }
                                    : undefined
                                }
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={src}
                                  alt={m.filename || 'Post image'}
                                  loading="lazy"
                                  decoding="async"
                                  onLoad={(e) => {
                                    e.currentTarget.removeAttribute('data-media-retry-src');
                                  }}
                                  onError={(e) => {
                                    if (e.currentTarget.naturalWidth > 0) return;
                                    if (src) e.currentTarget.dataset.mediaRetrySrc = src;
                                  }}
                                  className="w-full h-full object-cover block hover:scale-[1.01] transition-transform"
                                />
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {images.length >= 5 && (
                        <div className="overflow-hidden bg-bg-pr space-y-0.5 h-[360px] sm:h-[420px] flex flex-col">
                          <div className="grid grid-cols-3 gap-0.5 flex-1">
                            {images.slice(0, 3).map((m, idx) => {
                              const src = resolveMediaUrl(m.publicUrl || m.url) || '';
                              return (
                                <button
                                  key={m.id || idx}
                                  type="button"
                                  onClick={() => setLightboxIndex(postGifOffset + idx)}
                                  className="block w-full h-full overflow-hidden bg-fill-qt cursor-pointer"
                                  style={
                                    m.lqipBase64
                                      ? { backgroundImage: `url(${m.lqipBase64})`, backgroundSize: 'cover' }
                                      : undefined
                                  }
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={src}
                                    alt={m.filename || 'Post image'}
                                    loading="lazy"
                                    decoding="async"
                                    onLoad={(e) => {
                                      e.currentTarget.removeAttribute('data-media-retry-src');
                                    }}
                                    onError={(e) => {
                                      if (e.currentTarget.naturalWidth > 0) return;
                                      if (src) e.currentTarget.dataset.mediaRetrySrc = src;
                                    }}
                                    className="w-full h-full object-cover block"
                                  />
                                </button>
                              );
                            })}
                          </div>
                          <div className="grid grid-cols-2 gap-0.5 flex-1">
                            {images.slice(3, 5).map((m, idx) => {
                              const src = resolveMediaUrl(m.publicUrl || m.url) || '';
                              const extraCount = idx === 1 ? images.length - 5 : 0;
                              return (
                                <button
                                  key={m.id || idx + 3}
                                  type="button"
                                  onClick={() => setLightboxIndex(postGifOffset + idx + 3)}
                                  className="relative block w-full h-full overflow-hidden bg-fill-qt cursor-pointer"
                                  style={
                                    m.lqipBase64
                                      ? { backgroundImage: `url(${m.lqipBase64})`, backgroundSize: 'cover' }
                                      : undefined
                                  }
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={src}
                                    alt={m.filename || 'Post image'}
                                    loading="lazy"
                                    decoding="async"
                                    onLoad={(e) => {
                                      e.currentTarget.removeAttribute('data-media-retry-src');
                                    }}
                                    onError={(e) => {
                                      if (e.currentTarget.naturalWidth > 0) return;
                                      if (src) e.currentTarget.dataset.mediaRetrySrc = src;
                                    }}
                                    className="w-full h-full object-cover block"
                                  />
                                  {extraCount > 0 && (
                                    <span className="absolute inset-0 bg-black/50 text-white text-title-2 font-bold flex items-center justify-center">
                                      +{extraCount}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Video Cards — full width edge-to-edge with viewport-aware preload & buffering state */}
                      {videos.map((m, idx) => {
                        const src = m.publicUrl || m.url || '';
                        return (
                          <FeedVideoPlayer
                            key={m.id || `vid-${idx}`}
                            src={src}
                            poster={m.thumbnailUrl || m.lqipBase64 || undefined}
                            onExpand={(state) => handleExpandVideoInReels(activePost, state)}
                          >
                            <VideoWatermarkOverlay watermarked={Boolean(m.metadata?.watermarked)} />
                          </FeedVideoPlayer>
                        );
                      })}

                      {/* Audio Waveform Cards matching PHP PublicationAudio.vue / AudioPlayer.vue */}
                      {audios.map((m, idx) => {
                        const src = m.publicUrl || m.url || '';
                        const trackId = `${post.id}-aud-${idx}`;
                        const isThisTrack = soundbarTrack?.id === trackId;
                        const isPlayingThis = isThisTrack && isAudioPlaying;
                        const metaParts = [
                          formatAudioDuration(m.durationSeconds),
                          formatMediaBytes(m.sizeBytes),
                        ].filter(Boolean);
                        return (
                          <div key={m.id || `aud-${idx}`} className="px-4">
                            <div
                              className="flex items-center gap-3.5 rounded-2xl bg-fill-fv/40 px-3.5 py-3"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  if (isThisTrack) {
                                    togglePlayAudio();
                                  } else {
                                    playAudio({
                                      id: trackId,
                                      title: m.filename || post.title || 'Audio track',
                                      artist: `@${post.author?.username}`,
                                      src,
                                    });
                                  }
                                }}
                                className="size-10 rounded-full bg-brand-900 text-white flex items-center justify-center shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                                aria-label={isPlayingThis ? 'Pause audio' : 'Play audio'}
                              >
                                {isPlayingThis ? (
                                  <Pause className="size-4 fill-current" />
                                ) : (
                                  <Play className="size-4 fill-current ml-0.5" />
                                )}
                              </button>

                              <div className="flex-1 min-w-0 space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-par-s font-semibold text-lab-pr truncate">
                                    {m.filename || 'Audio attachment'}
                                  </p>
                                  {metaParts.length > 0 && (
                                    <span className="text-cap-s text-lab-tr shrink-0 tabular-nums">
                                      {metaParts.join(' · ')}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-end gap-0.5 h-6 overflow-hidden">
                                  {AUDIO_WAVEFORM_BARS.map((heightPct, barIdx) => (
                                    <span
                                      key={barIdx}
                                      className={cn(
                                        'flex-1 rounded-full transition-colors',
                                        isPlayingThis && barIdx % 2 === 0
                                          ? 'bg-brand-900 animate-pulse'
                                          : isThisTrack
                                            ? 'bg-brand-900/75'
                                            : 'bg-fill-pr'
                                      )}
                                      style={{ height: `${heightPct}%` }}
                                    />
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {/* Document Download Cards matching PHP PublicationDocument.vue */}
                      {documents.map((m, idx) => {
                        const src = m.publicUrl || m.url || '';
                        const ext = (
                          m.extension ||
                          m.filename?.split('.').pop() ||
                          'FILE'
                        ).toUpperCase();
                        const sizeStr = formatMediaBytes(m.sizeBytes);
                        const subline = [sizeStr, ext].filter(Boolean).join(' · ');
                        return (
                          <div key={m.id || `doc-${idx}`} className="px-4">
                            <a
                              href={src}
                              target="_blank"
                              rel="noopener noreferrer"
                              download={m.filename || true}
                              className="flex items-center justify-between gap-3 rounded-2xl bg-fill-fv/30 p-3 hover:bg-fill-fv/70 transition-colors"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="size-10 bg-bg-pr flex items-center justify-center shrink-0 overflow-hidden p-1.5">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={getFileFormatIconSrc(m.extension, m.filename)}
                                    alt={ext}
                                    className="size-7 object-contain"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-par-s font-semibold text-lab-pr2 truncate">
                                    {m.filename || 'Document attachment'}
                                  </p>
                                  <p className="text-cap-s text-lab-sc truncate">{subline}</p>
                                </div>
                              </div>
                              <span className="size-8 rounded-full bg-bg-pr flex items-center justify-center text-lab-sc shrink-0">
                                <FileDown className="size-4" />
                              </span>
                            </a>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
            </>
          )}
        </div>
      )}

      <div className="px-4 pb-3 pt-2.5 space-y-3">

        {/* Poll matching PHP PublicationPoll.vue & PollChoiceItem.vue */}
        {pollState && pollState.choices && pollState.choices.length > 0 && (() => {
          const totalVotes =
            typeof pollState.totalVotes === 'number'
              ? pollState.totalVotes
              : pollState.choices.reduce((acc, c) => acc + (c.votesCount || 0), 0);
          const myVoteId = user ? pollState.votesByUser?.[user.id] : undefined;
          const isPollExpired = Boolean(
            pollState.expiresAt && new Date(pollState.expiresAt) < new Date()
          );
          return (
            <div className="block pt-1">
              <div className="mb-2 flex items-center gap-1 text-lab-sc">
                <Globe className="size-3.5 shrink-0" />
                <span className="text-par-s">
                  {pollState.isAnonymous ? 'Anonymous poll' : 'Public poll'}
                </span>
              </div>

              <div className="space-y-2 mb-2">
                {pollState.choices.map((ch, idx) => {
                  const choiceId = ch.id || `c_${idx}`;
                  const pct =
                    typeof ch.percentage === 'number'
                      ? ch.percentage
                      : totalVotes > 0
                        ? Math.round(((ch.votesCount || 0) / totalVotes) * 100)
                        : 0;
                  const voted = Boolean(
                    user && (myVoteId === choiceId || ch.voters?.includes(user.id))
                  );
                  return (
                    <button
                      key={choiceId}
                      type="button"
                      disabled={isPollExpired}
                      onClick={() => votePoll(idx, choiceId)}
                      className={cn(
                        'px-4 py-2.5 border overflow-hidden rounded-xl relative block w-full text-left transition-colors cursor-pointer disabled:cursor-default',
                        voted
                          ? 'border-brand-900/60 bg-fill-qt/40'
                          : 'border-bord-pr hover:border-lab-tr'
                      )}
                    >
                      <div className="flex items-center justify-between text-lab-pr2 relative z-10">
                        <span className="size-4 mr-2.5 shrink-0 inline-flex items-center justify-center">
                          {voted ? (
                            <CheckCircle2 className="size-4 text-green-900" />
                          ) : (
                            <Circle className="size-4 text-lab-sc" />
                          )}
                        </span>
                        <span
                          className={cn(
                            'text-par-m flex-1 truncate mr-4',
                            voted ? 'font-semibold text-lab-pr' : 'font-medium text-lab-pr2'
                          )}
                        >
                          {ch.text}
                        </span>
                        <span className="text-par-s font-semibold shrink-0">{pct}%</span>
                      </div>
                      <span
                        className="absolute inset-y-0 left-0 bg-bord-pr/70 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="text-center">
                <span className="text-cap-l text-lab-sc">
                  {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'} -{' '}
                  {isPollExpired ? 'Final results' : 'Active poll'}
                </span>
              </div>
            </div>
          );
        })()}

        {/* Link Snapshot matching PHP LinkSnapshot.vue */}
        {post.linkSnapshot && (
          <a
            href={post.linkSnapshot.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block rounded-2xl border border-bord-card overflow-hidden hover:bg-fill-fv/40 transition-colors"
          >
            {post.linkSnapshot.image && (
              <div className="overflow-hidden border-b border-bord-card bg-fill-qt">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={post.linkSnapshot.image}
                  alt={post.linkSnapshot.title || 'Link preview'}
                  loading="lazy"
                  className="w-full max-h-72 object-cover block"
                />
              </div>
            )}
            <div className="p-3 md:p-4 space-y-1">
              {post.linkSnapshot.title && (
                <p className="text-par-m font-semibold text-lab-pr2 line-clamp-2">
                  {post.linkSnapshot.title}
                </p>
              )}
              {post.linkSnapshot.description && (
                <p className="text-par-s text-lab-sc line-clamp-2">
                  {post.linkSnapshot.description}
                </p>
              )}
              <p className="text-cap-l text-brand-900 hover:underline flex items-center gap-1 pt-0.5 truncate">
                <ExternalLink className="h-3 w-3 shrink-0" />
                <span className="truncate">{post.linkSnapshot.domain || post.linkSnapshot.url}</span>
              </p>
            </div>
          </a>
        )}

        {/* Quoted Post matching PHP PublicationQuote.vue */}
        {quoteData && quoteData.hashId && (() => {
          const quotedMedia = Array.isArray(quoteData.media) ? quoteData.media : [];
          const quotedImages = quotedMedia.filter((m) => m.type === 'image');
          const quotedVideos = quotedMedia.filter((m) => m.type === 'video');
          const quotedDisplayName =
            `${quoteAuthor?.firstName || ''} ${quoteAuthor?.lastName || ''}`.trim() ||
            quoteAuthor?.username ||
            'User';
          return (
            <div
              role="link"
              tabIndex={0}
              onClick={() => router.push(`/publication/${quoteData.hashId}`)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  router.push(`/publication/${quoteData.hashId}`);
                }
              }}
              className="block rounded-2xl border border-bord-card bg-fill-fv/40 overflow-hidden hover:bg-fill-fv/70 transition-colors cursor-pointer"
            >
              <div className="p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-cap-l text-lab-sc min-w-0">
                  {quoteAuthor?.username ? (
                    <Link
                      href={`/@${encodeURIComponent(quoteAuthor.username)}`}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-2 min-w-0 hover:underline"
                    >
                      <Avatar
                        src={quoteAuthor?.avatar}
                        alt={quoteAuthor?.username}
                        verified={quoteAuthor?.verified}
                        size="xs"
                      />
                      <span className="font-semibold text-lab-pr truncate">
                        {quotedDisplayName}
                      </span>
                      <span className="truncate text-lab-sc">@{quoteAuthor?.username}</span>
                    </Link>
                  ) : (
                    <div className="inline-flex items-center gap-2 min-w-0">
                      <Avatar
                        src={quoteAuthor?.avatar}
                        alt={quoteAuthor?.username}
                        verified={quoteAuthor?.verified}
                        size="xs"
                      />
                      <span className="font-semibold text-lab-pr truncate">
                        {quotedDisplayName}
                      </span>
                    </div>
                  )}
                  {quoteData.createdAt && (
                    <span className="text-cap-s text-lab-sc shrink-0">
                      {formatRelativeTime(quoteData.createdAt, locale)}
                    </span>
                  )}
                </div>

                {quoteData.content && (
                  <p className="text-par-n text-lab-pr line-clamp-3 leading-snug whitespace-pre-wrap">
                    {quoteData.content}
                  </p>
                )}

                {quotedImages.length > 0 && (
                  <div className="overflow-hidden rounded-xl border border-bord-tr bg-fill-qt mt-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolveMediaUrl(quotedImages[0].publicUrl || quotedImages[0].url) || ''}
                      alt={quotedImages[0].filename || 'Quoted post image'}
                      loading="lazy"
                      className="w-full max-h-56 object-cover block"
                    />
                  </div>
                )}

                {quotedVideos.length > 0 && (
                  <FeedVideoPlayer
                    src={quotedVideos[0].publicUrl || quotedVideos[0].url || ''}
                    poster={quotedVideos[0].thumbnailUrl || quotedVideos[0].lqipBase64 || undefined}
                    compact
                    className="mt-2"
                    onExpand={(state) => {
                      const qa = quoteData.author || quoteData.userId;
                      handleExpandVideoInReels(
                        {
                          id: String(quoteData.id || quoteData._id || ''),
                          _id: quoteData._id,
                          hashId: quoteData.hashId || '',
                          content: quoteData.content || '',
                          type: quoteData.type || 'video',
                          author: qa ? { _id: '', ...qa } : undefined,
                          media: quotedMedia,
                          reactionsCount: 0,
                          commentsCount: 0,
                          repostsCount: 0,
                          viewsCount: 0,
                          createdAt: quoteData.createdAt || new Date().toISOString(),
                        },
                        state
                      );
                    }}
                  />
                )}

                {quoteData.poll && quoteData.poll.choices?.length ? (
                  <div className="inline-flex items-center gap-1.5 text-par-s text-brand-900 font-medium pt-1">
                    <BarChart3 className="size-4" />
                    <span>Poll ({quoteData.poll.choices.length} choices)</span>
                  </div>
                ) : null}
              </div>
            </div>
          );
        })()}

        {/* Social-Node Nova Reactions Stats Row (clickable to open Who Reacted modal) */}
        {reactionsCount > 0 && (() => {
          const activeReactionForFallback: NovaReactionDef =
            (viewerReactions.length > 0 && getNovaReactionById(viewerReactions[0])) || NOVA_REACTIONS[0];
          const stackedIcons =
            reactionSummary.filter((r) => (r.count || 0) > 0).length > 0
              ? [...reactionSummary]
                  .filter((r) => (r.count || 0) > 0)
                  .sort((a, b) => (b.count || 0) - (a.count || 0))
                  .slice(0, 4)
              : [
                  {
                    unifiedId: activeReactionForFallback.unifiedId,
                    nativeSymbol: activeReactionForFallback.nativeSymbol,
                    count: reactionsCount,
                  },
                ];
          return (
            <div className="flex items-center justify-between pt-1 text-cap-l text-lab-sc">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isDetailView) {
                    setWhoReactedOpen(true);
                  } else if (post.hashId) {
                    router.push(`/publication/${post.hashId}`);
                  }
                }}
                className="group/reactions -mx-1.5 -my-1 inline-flex items-center rounded-full px-1.5 py-1 transition-colors hover:bg-fill-qt cursor-pointer"
                title={isDetailView ? 'View who reacted' : 'Open publication details'}
                aria-label={
                  isDetailView
                    ? `${reactionsCount} reactions, view who reacted`
                    : `${reactionsCount} reactions, open publication`
                }
              >
                <span className="inline-flex items-center">
                  {stackedIcons.map((rx, idx) => (
                    <span
                      key={rx.unifiedId}
                      style={{ zIndex: 10 - idx }}
                      className="relative -ml-1 first:ml-0 inline-flex size-[20px] items-center justify-center rounded-full bg-bg-pr p-0.5 transition-colors group-hover/reactions:bg-fill-qt"
                    >
                      <NovaReactionIcon
                        unifiedId={rx.unifiedId}
                        nativeSymbol={rx.nativeSymbol}
                        size={16}
                        className="size-4"
                      />
                    </span>
                  ))}
                </span>
                <span className="ml-1.5 text-cap-l font-medium text-lab-sc transition-colors group-hover/reactions:text-lab-pr tabular-nums">
                  {formatCompactNumber(reactionsCount)}
                </span>
              </button>
            </div>
          );
        })()}

        {/* Engagement Bar with Social-Node Nova Floating Reactions */}
        <div className="flex items-center justify-between pt-2 mt-1 border-t border-bord-tr text-lab-sc">
          {(() => {
            const activeReaction: NovaReactionDef | null =
              viewerReactions.length > 0
                ? getNovaReactionById(viewerReactions[0]) || NOVA_REACTIONS[0]
                : null;

            return (
              <div
                ref={reactionWrapperRef}
                className="relative inline-flex items-center"
                onMouseEnter={() => {
                  if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) return;
                  openReactionBar();
                }}
                onMouseLeave={() => {
                  if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) return;
                  scheduleCloseReactionBar();
                }}
              >
                {reactionBarOpen && (
                  <div className="absolute bottom-full left-0 pb-2 z-40">
                    <FloatingReactionBar
                      activeId={activeReaction?.unifiedId || null}
                      onMouseEnter={openReactionBar}
                      onMouseLeave={scheduleCloseReactionBar}
                      onSelect={(r) => void toggleReaction(r.unifiedId, r.nativeSymbol)}
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const isTouch =
                      typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
                    if (isTouch) {
                      setReactionBarOpen((prev) => !prev);
                      return;
                    }
                    void toggleReaction();
                  }}
                  style={activeReaction ? { color: activeReaction.color } : undefined}
                  className={cn(
                    'group/action inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-par-s font-medium hover:bg-fill-tr hover:text-lab-pr transition-colors cursor-pointer select-none active:scale-95',
                    liked && 'font-semibold'
                  )}
                  aria-label={activeReaction ? `Remove ${activeReaction.title} reaction` : 'React to post'}
                >
                  {activeReaction ? (
                    <NovaReactionIcon unifiedId={activeReaction.unifiedId} size={20} className="size-5" />
                  ) : (
                    <Smile className="size-[19px] transition-transform duration-200 ease-out group-hover/action:-rotate-6 group-hover/action:scale-110" />
                  )}
                  <span>{activeReaction ? activeReaction.title : 'React'}</span>
                </button>
              </div>
            );
          })()}

          {activePost.commentsDisabled ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-cap-l text-lab-tr"
              title="Comments disabled"
            >
              <MessageSquareOff className="h-4 w-4" />
              <span>Off</span>
            </span>
          ) : isDetailView ? (
            <button
              type="button"
              onClick={() => {
                const input = document.querySelector<HTMLInputElement>(
                  'input[placeholder="Write a comment..."]'
                );
                input?.focus();
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-cap-l hover:bg-fill-tr hover:text-lab-pr transition-colors cursor-pointer"
              aria-label="Comment"
            >
              <MessageCircle className="h-4 w-4" />
              <span>{commentsCount}</span>
            </button>
          ) : (
            <Link
              href={`/publication/${post.hashId}`}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-cap-l hover:bg-fill-tr hover:text-lab-pr transition-colors"
            >
              <MessageCircle className="h-4 w-4" />
              <span>{commentsCount}</span>
            </Link>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setRepostMenuOpen((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-par-s font-semibold hover:bg-fill-tr hover:text-lab-pr transition-colors cursor-pointer',
                reposted && 'text-green-900 font-semibold'
              )}
              title="Repost or Quote"
            >
              <Repeat2 className="h-[18px] w-[18px]" />
              <span>{repostsCount}</span>
            </button>
            {repostMenuOpen && (
              <div className="absolute bottom-full mb-1 left-0 w-44 rounded-2xl border border-bord-pr bg-bg-pr shadow-vertical-tr py-1 z-20">
                <button
                  type="button"
                  onClick={handleRepost}
                  className="w-full px-3.5 py-2 text-left text-par-s text-lab-pr hover:bg-fill-pr cursor-pointer flex items-center gap-2"
                >
                  <Repeat2 className="size-4 text-lab-sc" />
                  <span>{reposted ? 'Undo repost' : 'Repost'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRepostMenuOpen(false);
                    if (onQuote) {
                      onQuote(post);
                    } else {
                      setInternalQuoteOpen(true);
                    }
                  }}
                  className="w-full px-3.5 py-2 text-left text-par-s text-lab-pr hover:bg-fill-pr cursor-pointer flex items-center gap-2"
                >
                  <MessageCircle className="size-4 text-lab-sc" />
                  <span>Quote post</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleBookmark}
              className={cn(
                'p-2 rounded-full hover:bg-fill-tr hover:text-lab-pr transition-colors cursor-pointer',
                bookmarked && 'text-lab-pr'
              )}
              aria-label="Bookmark"
            >
              <Bookmark className={cn('h-[18px] w-[18px]', bookmarked && 'fill-current')} />
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="p-2 rounded-full hover:bg-fill-tr hover:text-lab-pr transition-colors cursor-pointer"
              aria-label="Share"
            >
              <Share2 className="h-[18px] w-[18px]" />
            </button>
          </div>
        </div>
      </div>

      <div className="h-2 bg-fill-fv/50 border-t border-bord-tr/60" />

      {/* Fallback Quote Post Modal when parent page does not supply onQuote */}
      <Modal
        open={internalQuoteOpen}
        onClose={() => {
          if (!submittingQuote) setInternalQuoteOpen(false);
        }}
        title="Quote Publication"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmitInternalQuote} className="p-4 space-y-4">
          <textarea
            value={quoteDraft}
            onChange={(e) => setQuoteDraft(e.target.value)}
            placeholder="Add a comment to your quote..."
            rows={3}
            className="w-full rounded-2xl bg-input-pr border border-bord-card p-3 text-par-n text-lab-pr placeholder:text-lab-tr focus:outline-none focus:border-brand-900"
          />
          <div className="rounded-2xl border border-bord-pr bg-fill-pr/40 p-3 text-par-s text-lab-sc">
            <p className="font-semibold text-lab-pr">
              @{post.author?.username} · {authorDisplayName}
            </p>
            <p className="line-clamp-2 mt-1">{post.content || 'Media publication'}</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setInternalQuoteOpen(false)}
              disabled={submittingQuote}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={submittingQuote}>
              Publish Quote
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Publication Modal */}
      <Modal
        open={editOpen}
        onClose={() => {
          if (!savingEdit) setEditOpen(false);
        }}
        title="Edit Publication"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-cap-l font-semibold text-lab-pr">Title (optional)</label>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="Add an optional headline..."
              maxLength={160}
              className="w-full h-11 rounded-xl bg-input-pr border border-transparent focus:border-bord-pr px-3.5 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-cap-l font-semibold text-lab-pr">Content</label>
            <textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              rows={5}
              maxLength={10000}
              placeholder="Update your post..."
              className="w-full rounded-xl bg-input-pr border border-transparent focus:border-bord-pr p-3.5 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden resize-y"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-cap-l font-semibold text-lab-pr">Audience</label>
              <select
                value={editAudience}
                onChange={(e) =>
                  setEditAudience(e.target.value as 'public' | 'followers' | 'only_me')
                }
                className="w-full h-11 rounded-xl bg-input-pr border border-transparent focus:border-bord-pr px-3.5 text-par-s text-lab-pr outline-hidden"
              >
                <option value="public">Public</option>
                <option value="followers">Followers only</option>
                <option value="only_me">Only me</option>
              </select>
            </div>
            <div className="flex flex-col justify-center gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-cap-l text-lab-pr2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editCommentsDisabled}
                  onChange={(e) => setEditCommentsDisabled(e.target.checked)}
                  className="accent-brand-900"
                />
                <span>Turn off comments</span>
              </label>
              <label className="inline-flex items-center gap-2 text-cap-l text-lab-pr2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editSensitive}
                  onChange={(e) => setEditSensitive(e.target.checked)}
                  className="accent-brand-900"
                />
                <span>Mark media as sensitive</span>
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setEditOpen(false)}
              disabled={savingEdit}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={savingEdit}>
              Save changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteConfirmOpen}
        onClose={() => {
          if (!deleting) setDeleteConfirmOpen(false);
        }}
        title="Delete Publication?"
        description="This publication and its comments will be permanently removed."
        maxWidthClass="max-w-sm"
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setDeleteConfirmOpen(false)}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            size="sm"
            loading={deleting}
            onClick={() => void handleDelete()}
          >
            Delete
          </Button>
        </div>
      </Modal>

      <WhoReactedModal
        open={whoReactedOpen}
        onClose={() => setWhoReactedOpen(false)}
        postId={postTargetId}
        targetType="post"
      />

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        targetType="post"
        targetId={post.id}
      />

      <MediaLightbox
        open={lightboxIndex !== null}
        onClose={() => setLightboxIndex(null)}
        initialIndex={lightboxIndex ?? 0}
        images={lightboxImages}
        albumName={
          post.author
            ? `${post.author.firstName} ${post.author.lastName} (@${post.author.username})`
            : undefined
        }
        date={formatRelativeTime(post.createdAt)}
      />
    </article>
  );
}
