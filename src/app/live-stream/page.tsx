'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Eye,
  Gift,
  Radio,
  Send,
  StopCircle,
  Video,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Tabs } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface StreamSummary {
  id: string;
  title: string;
  category: string;
  description: string;
  streamUrl: string;
  thumbnailUrl: string;
  status: 'live' | 'ended';
  viewersCount: number;
  tipsTotal: number;
  currency: string;
  isHost: boolean;
  host?: {
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified?: boolean;
  };
  startedAt: string;
}

interface StreamDetail extends StreamSummary {
  messages: Array<{
    senderName: string;
    senderAvatar: string;
    body: string;
    isTip?: boolean;
    tipAmount?: number;
    createdAt: string;
  }>;
}

export default function LiveStreamPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'live' | 'ended'>('live');
  const [streams, setStreams] = useState<StreamSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Go Live modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Just Chatting');
  const [streamUrl, setStreamUrl] = useState('');
  const [description, setDescription] = useState('');
  const [starting, setStarting] = useState(false);

  // Active Live Room
  const [activeRoom, setActiveRoom] = useState<StreamDetail | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  const loadStreams = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<StreamSummary[]>(`/live-streams?status=${tab}`);
      setStreams(Array.isArray(res) ? res : []);
    } catch {
      setStreams([]);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void loadStreams();
  }, [loadStreams]);

  const openRoom = useCallback(async (id: string) => {
    try {
      const detail = await apiFetch<StreamDetail>(`/live-streams/${id}`);
      setActiveRoom(detail);
    } catch (err) {
      error('Could not join live stream', err instanceof Error ? err.message : undefined);
    }
  }, [error]);

  // Lightweight live chat poll while inside a room
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'live') return;
    const interval = setInterval(() => {
      apiFetch<StreamDetail>(`/live-streams/${activeRoom.id}`)
        .then((fresh) => setActiveRoom(fresh))
        .catch(() => undefined);
    }, 4000);
    return () => clearInterval(interval);
  }, [activeRoom?.id, activeRoom?.status]);

  async function handleStartBroadcast(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    setStarting(true);
    try {
      const created = await apiFetch<{ id: string }>('/live-streams', {
        method: 'POST',
        json: {
          title: title.trim(),
          category,
          streamUrl: streamUrl.trim(),
          description: description.trim(),
        },
      });
      success('You are now LIVE!');
      setCreateOpen(false);
      setTitle('');
      setStreamUrl('');
      setDescription('');
      setTab('live');
      await loadStreams();
      await openRoom(created.id);
    } catch (err) {
      error('Could not go live', err instanceof Error ? err.message : undefined);
    } finally {
      setStarting(false);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!activeRoom || !chatInput.trim()) return;
    setSendingChat(true);
    try {
      await apiFetch(`/live-streams/${activeRoom.id}`, {
        method: 'POST',
        json: { action: 'comment', body: chatInput.trim() },
      });
      setChatInput('');
      await openRoom(activeRoom.id);
    } catch (err) {
      error('Could not send message', err instanceof Error ? err.message : undefined);
    } finally {
      setSendingChat(false);
    }
  }

  async function handleSendTip(amount: number) {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!activeRoom) return;
    try {
      await apiFetch(`/live-streams/${activeRoom.id}`, {
        method: 'POST',
        json: { action: 'tip', amount },
      });
      success(`Sent ${activeRoom.currency} ${amount.toLocaleString()} tip!`);
      await openRoom(activeRoom.id);
    } catch (err) {
      error('Tip failed', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleEndBroadcast() {
    if (!activeRoom) return;
    try {
      await apiFetch(`/live-streams/${activeRoom.id}`, {
        method: 'POST',
        json: { action: 'end' },
      });
      success('Broadcast ended');
      setActiveRoom(null);
      await loadStreams();
    } catch (err) {
      error('Could not end broadcast', err instanceof Error ? err.message : undefined);
    }
  }

  const isDirectVideo = (url: string) => /\.(mp4|webm|m3u8)(\?.*)?$/i.test(url);

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/"
                className="p-1.5 -ml-1.5 rounded-full text-lab-pr hover:bg-fill-tr shrink-0"
                aria-label="Back to home"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Live Streaming</h1>
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                if (!user) {
                  router.push('/auth/login');
                  return;
                }
                setCreateOpen(true);
              }}
            >
              <Radio className="h-4 w-4" />
              <span>Go Live</span>
            </Button>
          </div>

          <Tabs
            value={tab}
            onChange={(k) => setTab(k as 'live' | 'ended')}
            tabs={[
              { key: 'live', label: 'Live Now' },
              { key: 'ended', label: 'Past Broadcasts' },
            ]}
          />
        </div>

        <div className="p-4 space-y-4">
          {loading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2].map((n) => (
                <div key={n} className="h-48 rounded-2xl bg-fill-qt" />
              ))}
            </div>
          ) : streams.length === 0 ? (
            <EmptyState
              icon={Radio}
              title={tab === 'live' ? 'No active live streams right now' : 'No past broadcasts yet'}
              description="Start a live room to chat with viewers in real time and receive Wallet tips."
              action={
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    if (!user) {
                      router.push('/auth/login');
                      return;
                    }
                    setCreateOpen(true);
                  }}
                >
                  <Video className="h-4 w-4" />
                  <span>Go Live Now</span>
                </Button>
              }
            />
          ) : (
            streams.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => void openRoom(s.id)}
                className="w-full text-left rounded-2xl border border-bord-pr bg-bg-pr overflow-hidden hover:border-bord-card transition-colors cursor-pointer block"
              >
                <div className="relative h-40 bg-fill-qt overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveMediaUrl(s.thumbnailUrl) || '/assets/covers/default-cover.png'}
                    alt={s.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <Badge variant={s.status === 'live' ? 'danger' : 'default'}>
                      {s.status === 'live' ? 'LIVE' : 'ENDED'}
                    </Badge>
                    <Badge variant="default">{s.category}</Badge>
                  </div>
                  <div className="absolute bottom-3 right-3 rounded-full bg-black/65 text-white px-2.5 py-0.5 text-cap-s font-semibold inline-flex items-center gap-1">
                    <Eye className="h-3 w-3" /> {s.viewersCount}
                  </div>
                </div>
                <div className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-par-l font-bold text-lab-pr truncate">{s.title}</h2>
                    {s.host && (
                      <div className="flex items-center gap-2 mt-1.5">
                        <Avatar src={s.host.avatar} alt={s.host.username} size="xs" />
                        <span className="text-cap-l text-lab-sc truncate">
                          {s.host.firstName} {s.host.lastName}
                        </span>
                      </div>
                    )}
                  </div>
                  {s.tipsTotal > 0 && (
                    <Badge variant="brand" className="shrink-0">
                      {s.currency} {s.tipsTotal.toLocaleString()} tips
                    </Badge>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Go Live Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Start a Live Broadcast">
        <form onSubmit={handleStartBroadcast} className="space-y-4">
          <Input
            label="Broadcast title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Live Q&A with Grovia Creators"
            required
          />
          <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="Just Chatting">Just Chatting</option>
            <option value="Music">Music</option>
            <option value="Gaming">Gaming</option>
            <option value="Tech & Building">Tech & Building</option>
            <option value="Events">Events</option>
          </Select>
          <Input
            label="Video / Embed Stream URL (optional)"
            value={streamUrl}
            onChange={(e) => setStreamUrl(e.target.value)}
            placeholder="HLS/MP4 URL or YouTube/Twitch embed URL"
          />
          <Textarea
            label="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is this stream about?"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={starting}>
              <Radio className="h-4 w-4" />
              <span>Start Live</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Active Live Room Modal */}
      <Modal
        open={Boolean(activeRoom)}
        onClose={() => setActiveRoom(null)}
        title={activeRoom?.title || 'Live Room'}
        maxWidthClass="max-w-2xl"
      >
        {activeRoom && (
          <div className="space-y-4">
            <div className="rounded-2xl overflow-hidden bg-black aspect-video flex items-center justify-center relative border border-bord-pr">
              {activeRoom.streamUrl ? (
                isDirectVideo(activeRoom.streamUrl) ? (
                  <video
                    src={activeRoom.streamUrl}
                    controls
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <iframe
                    src={activeRoom.streamUrl}
                    title={activeRoom.title}
                    className="w-full h-full border-0"
                    allowFullScreen
                  />
                )
              ) : (
                <div className="text-center p-6 text-white space-y-2">
                  <Radio className="h-10 w-10 text-red-500 mx-auto animate-pulse" />
                  <p className="text-par-l font-bold">{activeRoom.title}</p>
                  <p className="text-cap-l text-white/75">Live Interactive Audio / Chat Room</p>
                </div>
              )}
              <div className="absolute top-3 left-3 flex items-center gap-1.5">
                <Badge variant={activeRoom.status === 'live' ? 'danger' : 'default'}>
                  {activeRoom.status === 'live' ? 'LIVE' : 'ENDED'}
                </Badge>
                <Badge variant="default">
                  {activeRoom.currency} {activeRoom.tipsTotal.toLocaleString()} tips
                </Badge>
              </div>
            </div>

            {activeRoom.isHost && activeRoom.status === 'live' && (
              <div className="flex justify-end">
                <Button size="sm" variant="danger" onClick={handleEndBroadcast}>
                  <StopCircle className="h-4 w-4" />
                  <span>End Broadcast</span>
                </Button>
              </div>
            )}

            {!activeRoom.isHost && activeRoom.status === 'live' && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-cap-l font-semibold text-lab-sc inline-flex items-center gap-1">
                  <Gift className="h-3.5 w-3.5 text-brand-900" /> Quick Tip:
                </span>
                {[200, 500, 1000].map((amt) => (
                  <Button
                    key={amt}
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleSendTip(amt)}
                  >
                    {activeRoom.currency} {amt.toLocaleString()}
                  </Button>
                ))}
              </div>
            )}

            <div className="rounded-2xl border border-bord-pr bg-fill-qt/30 p-3 space-y-2 max-h-56 overflow-y-auto">
              {activeRoom.messages.length === 0 ? (
                <p className="text-cap-l text-lab-sc text-center py-4">
                  Welcome to the live chat! Say hello.
                </p>
              ) : (
                activeRoom.messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl px-3 py-1.5 text-par-s ${
                      m.isTip ? 'bg-brand-900/12 text-brand-900 font-semibold' : ''
                    }`}
                  >
                    <strong className="text-lab-pr mr-1.5">{m.senderName}:</strong>
                    <span className="text-lab-pr2">{m.body}</span>
                  </div>
                ))
              )}
            </div>

            {activeRoom.status === 'live' && (
              <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Send a live comment..."
                  className="flex-1 h-11 rounded-full bg-input-pr border border-transparent focus:border-bord-pr px-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
                />
                <Button type="submit" size="sm" variant="primary" loading={sendingChat}>
                  <Send className="h-3.5 w-3.5" />
                </Button>
              </form>
            )}
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
