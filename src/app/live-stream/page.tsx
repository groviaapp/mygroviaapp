'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Camera,
  CameraOff,
  Eye,
  Gift,
  Link2,
  Mic,
  MicOff,
  Pencil,
  Radio,
  RefreshCw,
  Send,
  Share2,
  StopCircle,
  SwitchCamera,
  Trash2,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { BackButton } from '@/components/ui/back-button';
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

type BroadcastMode = 'camera' | 'audio' | 'url';

interface StreamSignal {
  id: string;
  fromId: string;
  toId: string;
  kind: 'viewer_join' | 'offer' | 'answer' | 'ice';
  payload?: unknown;
  createdAt: string;
}

interface StreamSummary {
  id: string;
  title: string;
  category: string;
  description: string;
  mode: BroadcastMode;
  streamUrl: string;
  thumbnailUrl: string;
  status: 'live' | 'ended';
  viewersCount: number;
  tipsTotal: number;
  currency: string;
  hostId?: string;
  hostPeerId?: string;
  isHost: boolean;
  host?: {
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified?: boolean;
  };
  startedAt: string;
  endedAt?: string | null;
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
  signals?: StreamSignal[];
  serverTime?: string;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

function formatDuration(startedAt: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(startedAt).getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export default function LiveStreamPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [tab, setTab] = useState<'live' | 'ended'>('live');
  const [streams, setStreams] = useState<StreamSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Go Live setup modal
  const [createOpen, setCreateOpen] = useState(false);
  const [broadcastMode, setBroadcastMode] = useState<BroadcastMode>('camera');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Just Chatting');
  const [streamUrl, setStreamUrl] = useState('');
  const [description, setDescription] = useState('');
  const [starting, setStarting] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [previewMicOn, setPreviewMicOn] = useState(true);
  const [previewCamOn, setPreviewCamOn] = useState(true);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);

  // Active Live Room
  const [activeRoom, setActiveRoom] = useState<StreamDetail | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [hostMicOn, setHostMicOn] = useState(true);
  const [hostCamOn, setHostCamOn] = useState(true);
  const [viewerMuted, setViewerMuted] = useState(true);
  const [rtcState, setRtcState] = useState<'idle' | 'connecting' | 'connected' | 'failed'>('idle');
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);

  // Edit & Delete modals
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('Just Chatting');
  const [editDescription, setEditDescription] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StreamSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Media & WebRTC refs
  const peerIdRef = useRef<string>('');
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const hostPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPcRef = useRef<RTCPeerConnection | null>(null);
  const seenSignalIdsRef = useRef<Set<string>>(new Set());
  const lastSignalAfterRef = useRef<string>('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  if (!peerIdRef.current) {
    peerIdRef.current = `peer_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
  }

  const getEffectivePeerId = useCallback(
    (room?: StreamDetail | null) => {
      if (room?.isHost && room.hostPeerId) return room.hostPeerId;
      return user?.id ? `user:${user.id}:${peerIdRef.current}` : `guest:${peerIdRef.current}`;
    },
    [user?.id]
  );

  const stopMediaStream = useCallback((stream: MediaStream | null) => {
    if (!stream) return;
    stream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore
      }
    });
  }, []);

  const cleanupAllRtc = useCallback(() => {
    for (const pc of hostPeersRef.current.values()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    hostPeersRef.current.clear();

    if (viewerPcRef.current) {
      try {
        viewerPcRef.current.close();
      } catch {
        // ignore
      }
      viewerPcRef.current = null;
    }

    stopMediaStream(localStreamRef.current);
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    seenSignalIdsRef.current.clear();
    lastSignalAfterRef.current = '';
    setHasRemoteVideo(false);
    setRtcState('idle');
  }, [stopMediaStream]);

  const acquireLocalMedia = useCallback(
    async (mode: BroadcastMode, facing: 'user' | 'environment'): Promise<MediaStream | null> => {
      if (mode === 'url') return null;
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera/microphone access requires HTTPS or localhost in a modern browser.');
        return null;
      }
      setCameraError(null);
      try {
        const constraints: MediaStreamConstraints =
          mode === 'audio'
            ? { audio: { echoCancellation: true, noiseSuppression: true }, video: false }
            : {
                audio: { echoCancellation: true, noiseSuppression: true },
                video: {
                  facingMode: { ideal: facing },
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                },
              };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        return stream;
      } catch (err) {
        // If camera fails, fall back cleanly to audio-only when in camera mode
        if (mode === 'camera') {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            setCameraError('Camera unavailable — broadcasting with microphone audio only.');
            return audioOnly;
          } catch {
            // fall through
          }
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Please allow camera and microphone permissions in your browser settings.';
        setCameraError(msg);
        return null;
      }
    },
    []
  );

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

  // Live preview inside Go Live modal
  useEffect(() => {
    if (!createOpen || broadcastMode === 'url') {
      stopMediaStream(previewStreamRef.current);
      previewStreamRef.current = null;
      if (previewVideoRef.current) previewVideoRef.current.srcObject = null;
      setCameraError(null);
      return;
    }

    let cancelled = false;
    void acquireLocalMedia(broadcastMode, facingMode).then((stream) => {
      if (cancelled) {
        stopMediaStream(stream);
        return;
      }
      stopMediaStream(previewStreamRef.current);
      previewStreamRef.current = stream;
      if (stream) {
        stream.getAudioTracks().forEach((t) => {
          t.enabled = previewMicOn;
        });
        stream.getVideoTracks().forEach((t) => {
          t.enabled = previewCamOn;
        });
        if (previewVideoRef.current) {
          previewVideoRef.current.srcObject = stream;
          previewVideoRef.current.play().catch(() => undefined);
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [createOpen, broadcastMode, facingMode, acquireLocalMedia, stopMediaStream]);

  // Keep preview track mute states synced
  useEffect(() => {
    const stream = previewStreamRef.current;
    if (!stream) return;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = previewMicOn;
    });
    stream.getVideoTracks().forEach((t) => {
      t.enabled = previewCamOn;
    });
  }, [previewMicOn, previewCamOn]);

  const sendSignal = useCallback(
    async (
      roomId: string,
      peerId: string,
      toId: string,
      kind: 'viewer_join' | 'offer' | 'answer' | 'ice',
      payload?: unknown
    ) => {
      try {
        await apiFetch(`/live-streams/${roomId}`, {
          method: 'POST',
          json: {
            action: 'signal',
            peerId,
            toId,
            kind,
            payload: payload ?? null,
          },
        });
      } catch {
        // ignore transient signaling errors
      }
    },
    []
  );

  // Host: create RTCPeerConnection for an incoming viewer
  const createHostPeerForViewer = useCallback(
    async (room: StreamDetail, viewerPeerId: string) => {
      const stream = localStreamRef.current;
      if (!stream) return;

      const existing = hostPeersRef.current.get(viewerPeerId);
      if (existing) {
        try {
          existing.close();
        } catch {
          // ignore
        }
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      hostPeersRef.current.set(viewerPeerId, pc);

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      const hostPeerId = room.hostPeerId || `host:${room.hostId}`;
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          void sendSignal(room.id, hostPeerId, viewerPeerId, 'ice', ev.candidate.toJSON());
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          hostPeersRef.current.delete(viewerPeerId);
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await sendSignal(room.id, hostPeerId, viewerPeerId, 'offer', {
        type: offer.type,
        sdp: offer.sdp,
      });
    },
    [sendSignal]
  );

  // Viewer: handle SDP offer from host
  const handleViewerOffer = useCallback(
    async (room: StreamDetail, offerPayload: RTCSessionDescriptionInit, hostPeerId: string) => {
      if (viewerPcRef.current) {
        try {
          viewerPcRef.current.close();
        } catch {
          // ignore
        }
      }

      const myPeerId = getEffectivePeerId(room);
      const pc = new RTCPeerConnection(RTC_CONFIG);
      viewerPcRef.current = pc;
      setRtcState('connecting');

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      pc.ontrack = (ev) => {
        ev.streams?.[0]?.getTracks().forEach((track) => {
          if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
            remoteStream.addTrack(track);
          }
        });
        if (ev.track && !remoteStream.getTracks().some((t) => t.id === ev.track.id)) {
          remoteStream.addTrack(ev.track);
        }
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
          remoteVideoRef.current.play().catch(() => undefined);
        }
        setHasRemoteVideo(true);
        setRtcState('connected');
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          void sendSignal(room.id, myPeerId, hostPeerId, 'ice', ev.candidate.toJSON());
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setRtcState('connected');
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
          setRtcState('failed');
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(offerPayload));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await sendSignal(room.id, myPeerId, hostPeerId, 'answer', {
        type: answer.type,
        sdp: answer.sdp,
      });
    },
    [getEffectivePeerId, sendSignal]
  );

  const openRoom = useCallback(
    async (id: string, existingLocalStream?: MediaStream | null) => {
      cleanupAllRtc();
      try {
        const myPeerId = getEffectivePeerId();
        const detail = await apiFetch<StreamDetail>(
          `/live-streams/${id}?peerId=${encodeURIComponent(myPeerId)}`
        );
        setActiveRoom(detail);
        lastSignalAfterRef.current = detail.serverTime || new Date().toISOString();

        if (detail.status === 'live') {
          const roomPeerId = getEffectivePeerId(detail);
          await apiFetch(`/live-streams/${detail.id}`, {
            method: 'POST',
            json: { action: 'join', peerId: roomPeerId },
          }).catch(() => undefined);

          if (detail.mode !== 'url') {
            if (detail.isHost) {
              const stream =
                existingLocalStream || (await acquireLocalMedia(detail.mode, facingMode));
              localStreamRef.current = stream;
              if (stream) {
                setHostMicOn(stream.getAudioTracks().some((t) => t.enabled));
                setHostCamOn(stream.getVideoTracks().some((t) => t.enabled));
                setRtcState('connected');
              }
            } else if (detail.hostPeerId) {
              setRtcState('connecting');
              setViewerMuted(true);
              await sendSignal(detail.id, roomPeerId, detail.hostPeerId, 'viewer_join', {
                ts: Date.now(),
              });
            }
          }
        }
      } catch (err) {
        error('Could not open live stream', err instanceof Error ? err.message : undefined);
      }
    },
    [acquireLocalMedia, cleanupAllRtc, error, facingMode, getEffectivePeerId, sendSignal]
  );

  // Attach local stream to <video> whenever activeRoom mounts/updates
  useEffect(() => {
    if (!activeRoom?.isHost || !localVideoRef.current || !localStreamRef.current) return;
    if (localVideoRef.current.srcObject !== localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
      localVideoRef.current.play().catch(() => undefined);
    }
  }, [activeRoom?.id, activeRoom?.isHost, hostCamOn]);

  // Attach remote stream to <video> whenever remote stream arrives
  useEffect(() => {
    if (!activeRoom || activeRoom.isHost || !remoteVideoRef.current || !remoteStreamRef.current) return;
    if (remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
      remoteVideoRef.current.play().catch(() => undefined);
    }
  }, [activeRoom?.id, activeRoom?.isHost, hasRemoteVideo]);

  // Auto-open room if ?room=<id> is in URL
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const roomParam = new URLSearchParams(window.location.search).get('room');
    if (roomParam) {
      void openRoom(roomParam);
    }
  }, [openRoom]);

  // Broadcast elapsed clock
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'live') return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activeRoom?.id, activeRoom?.status]);

  // Real-time signaling + chat + viewer count sync loop
  const activeRoomId = activeRoom?.id;
  const activeRoomStatus = activeRoom?.status;
  const activeRoomIsHost = activeRoom?.isHost;
  const activeRoomMode = activeRoom?.mode;
  const activeRoomHostPeerId = activeRoom?.hostPeerId;

  useEffect(() => {
    if (!activeRoomId || activeRoomStatus !== 'live') return;

    let cancelled = false;
    let tickCount = 0;

    const pollRoom = async () => {
      if (cancelled) return;
      tickCount += 1;
      const roomPeerId = activeRoomIsHost && activeRoomHostPeerId
        ? activeRoomHostPeerId
        : getEffectivePeerId();

      // Send presence heartbeat every ~6s
      if (tickCount % 4 === 0) {
        apiFetch(`/live-streams/${activeRoomId}`, {
          method: 'POST',
          json: { action: 'heartbeat', peerId: roomPeerId },
        }).catch(() => undefined);
      }

      try {
        const qs = new URLSearchParams({ peerId: roomPeerId });
        if (lastSignalAfterRef.current) qs.set('after', lastSignalAfterRef.current);
        const fresh = await apiFetch<StreamDetail>(`/live-streams/${activeRoomId}?${qs.toString()}`);
        if (cancelled) return;

        setActiveRoom(fresh);
        if (fresh.serverTime) {
          lastSignalAfterRef.current = fresh.serverTime;
        }

        if (fresh.status === 'ended') {
          cleanupAllRtc();
          void loadStreams();
          return;
        }

        if (activeRoomMode !== 'url' && Array.isArray(fresh.signals)) {
          for (const sig of fresh.signals) {
            const sigKey = sig.id || `${sig.fromId}:${sig.kind}:${sig.createdAt}`;
            if (seenSignalIdsRef.current.has(sigKey)) continue;
            seenSignalIdsRef.current.add(sigKey);

            if (fresh.isHost) {
              if (sig.kind === 'viewer_join') {
                await createHostPeerForViewer(fresh, sig.fromId).catch(() => undefined);
              } else if (sig.kind === 'answer' && sig.payload) {
                const pc = hostPeersRef.current.get(sig.fromId);
                if (pc && pc.signalingState !== 'stable') {
                  await pc
                    .setRemoteDescription(
                      new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit)
                    )
                    .catch(() => undefined);
                }
              } else if (sig.kind === 'ice' && sig.payload) {
                const pc = hostPeersRef.current.get(sig.fromId);
                if (pc) {
                  await pc
                    .addIceCandidate(new RTCIceCandidate(sig.payload as RTCIceCandidateInit))
                    .catch(() => undefined);
                }
              }
            } else {
              if (sig.kind === 'offer' && sig.payload) {
                await handleViewerOffer(
                  fresh,
                  sig.payload as RTCSessionDescriptionInit,
                  sig.fromId
                ).catch(() => setRtcState('failed'));
              } else if (sig.kind === 'ice' && sig.payload && viewerPcRef.current) {
                await viewerPcRef.current
                  .addIceCandidate(new RTCIceCandidate(sig.payload as RTCIceCandidateInit))
                  .catch(() => undefined);
              }
            }
          }
        }
      } catch {
        // ignore transient poll errors
      }
    };

    const interval = setInterval(() => {
      void pollRoom();
    }, 1500);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [
    activeRoomId,
    activeRoomStatus,
    activeRoomIsHost,
    activeRoomMode,
    activeRoomHostPeerId,
    cleanupAllRtc,
    createHostPeerForViewer,
    getEffectivePeerId,
    handleViewerOffer,
    loadStreams,
  ]);

  // Auto-scroll live chat to newest message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeRoom?.messages?.length]);

  // Clean up camera/RTC on unmount
  useEffect(() => {
    return () => {
      stopMediaStream(previewStreamRef.current);
      cleanupAllRtc();
    };
  }, [cleanupAllRtc, stopMediaStream]);

  async function handleCloseRoom() {
    if (activeRoom && activeRoom.status === 'live' && !activeRoom.isHost) {
      const peerId = getEffectivePeerId(activeRoom);
      apiFetch(`/live-streams/${activeRoom.id}`, {
        method: 'POST',
        json: { action: 'leave', peerId },
      }).catch(() => undefined);
    }
    cleanupAllRtc();
    setActiveRoom(null);
  }

  async function handleStartBroadcast(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (broadcastMode === 'url' && !streamUrl.trim()) {
      error('Please enter a stream URL or switch to Camera & Mic mode.');
      return;
    }
    setStarting(true);
    try {
      const created = await apiFetch<{ id: string }>('/live-streams', {
        method: 'POST',
        json: {
          title: title.trim(),
          category,
          mode: broadcastMode,
          streamUrl: broadcastMode === 'url' ? streamUrl.trim() : '',
          description: description.trim(),
        },
      });
      // Transfer active preview stream directly into the live broadcast so camera stays warm!
      const warmStream = broadcastMode !== 'url' ? previewStreamRef.current : null;
      previewStreamRef.current = null;
      setCreateOpen(false);
      setTitle('');
      setStreamUrl('');
      setDescription('');
      setTab('live');
      success('You are now LIVE!');
      await loadStreams();
      await openRoom(created.id, warmStream);
    } catch (err) {
      error('Could not go live', err instanceof Error ? err.message : undefined);
    } finally {
      setStarting(false);
    }
  }

  function toggleHostMic() {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !hostMicOn;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setHostMicOn(next);
  }

  function toggleHostCam() {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !hostCamOn;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setHostCamOn(next);
  }

  async function handleFlipCamera() {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    if (!activeRoom?.isHost || activeRoom.mode !== 'camera') return;
    const nextStream = await acquireLocalMedia('camera', nextFacing);
    if (!nextStream) return;
    const newVideoTrack = nextStream.getVideoTracks()[0];
    const oldStream = localStreamRef.current;
    if (newVideoTrack && oldStream) {
      oldStream.getVideoTracks().forEach((t) => {
        t.stop();
        oldStream.removeTrack(t);
      });
      oldStream.addTrack(newVideoTrack);
      newVideoTrack.enabled = hostCamOn;
      // Replace track for every connected viewer live!
      for (const pc of hostPeersRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(newVideoTrack).catch(() => undefined);
        }
      }
      // Stop duplicate audio tracks from nextStream
      nextStream.getAudioTracks().forEach((t) => t.stop());
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = oldStream;
      }
    }
  }

  async function handleViewerReconnect() {
    if (!activeRoom || activeRoom.isHost || !activeRoom.hostPeerId) return;
    setRtcState('connecting');
    const peerId = getEffectivePeerId(activeRoom);
    await sendSignal(activeRoom.id, peerId, activeRoom.hostPeerId, 'viewer_join', {
      ts: Date.now(),
      reconnect: true,
    });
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
      const fresh = await apiFetch<StreamDetail>(
        `/live-streams/${activeRoom.id}?peerId=${encodeURIComponent(getEffectivePeerId(activeRoom))}`
      );
      setActiveRoom(fresh);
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
      const fresh = await apiFetch<StreamDetail>(
        `/live-streams/${activeRoom.id}?peerId=${encodeURIComponent(getEffectivePeerId(activeRoom))}`
      );
      setActiveRoom(fresh);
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
      cleanupAllRtc();
      success('Broadcast ended');
      setActiveRoom(null);
      await loadStreams();
    } catch (err) {
      error('Could not end broadcast', err instanceof Error ? err.message : undefined);
    }
  }

  function openEditStream(stream: StreamSummary) {
    setEditTitle(stream.title);
    setEditCategory(stream.category || 'Just Chatting');
    setEditDescription(stream.description || '');
    setEditOpen(true);
  }

  async function handleSaveStreamEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/live-streams/${activeRoom.id}`, {
        method: 'PATCH',
        json: {
          title: editTitle.trim(),
          category: editCategory,
          description: editDescription.trim(),
        },
      });
      setActiveRoom((prev) =>
        prev
          ? {
              ...prev,
              title: editTitle.trim(),
              category: editCategory,
              description: editDescription.trim(),
            }
          : prev
      );
      setEditOpen(false);
      success('Stream details updated');
      void loadStreams();
    } catch (err) {
      error('Could not update stream', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmDeleteStream() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await apiFetch(`/live-streams/${deleteTarget.id}`, { method: 'DELETE' });
      if (activeRoom?.id === deleteTarget.id) {
        cleanupAllRtc();
        setActiveRoom(null);
      }
      setStreams((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      setDeleteTarget(null);
      success('Broadcast deleted');
    } catch (err) {
      error('Could not delete broadcast', err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  }

  function handleShareRoom(room: StreamSummary) {
    const shareUrl = `${window.location.origin}/live-stream?room=${encodeURIComponent(room.id)}`;
    if (navigator.share) {
      navigator.share({ title: room.title, url: shareUrl }).catch(() => undefined);
    } else {
      navigator.clipboard.writeText(shareUrl).then(() => success('Live stream link copied'));
    }
  }

  const isDirectVideo = (url: string) => /\.(mp4|webm|m3u8)(\?.*)?$/i.test(url);

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BackButton fallbackHref="/" label="Back" />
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
              description="Go live from your camera or microphone to broadcast in real time, chat with viewers, and receive Wallet tips."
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
              <div
                key={s.id}
                className="rounded-2xl border border-bord-pr bg-bg-pr overflow-hidden hover:border-bord-card transition-colors"
              >
                <button
                  type="button"
                  onClick={() => void openRoom(s.id)}
                  className="w-full text-left cursor-pointer block"
                >
                  <div className="relative h-44 bg-fill-qt overflow-hidden">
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
                      <Eye className="h-3 w-3" /> {Number(s.viewersCount || 0)}
                    </div>
                  </div>
                </button>
                <div className="p-4 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => void openRoom(s.id)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <h2 className="text-par-l font-bold text-lab-pr truncate">{s.title}</h2>
                    {s.host && (
                      <div className="flex items-center gap-2 mt-1.5">
                        <Avatar src={s.host.avatar} alt={s.host.username} size="xs" />
                        <span className="text-cap-l text-lab-sc truncate">
                          {s.host.firstName} {s.host.lastName}
                        </span>
                      </div>
                    )}
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    {Number(s.tipsTotal || 0) > 0 && (
                      <Badge variant="brand">
                        {s.currency} {Number(s.tipsTotal || 0).toLocaleString()} tips
                      </Badge>
                    )}
                    {s.isHost && (
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setDeleteTarget(s)}
                        aria-label="Delete broadcast"
                      >
                        <Trash2 className="h-4 w-4 text-red-900" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Go Live Setup Modal with Live Camera Preview */}
      <Modal
        open={createOpen}
        onClose={() => {
          stopMediaStream(previewStreamRef.current);
          previewStreamRef.current = null;
          setCreateOpen(false);
        }}
        title="Start a Live Broadcast"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleStartBroadcast} className="space-y-4">
          {/* Broadcast Source Mode */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'camera', label: 'Camera & Mic', icon: Camera },
                { id: 'audio', label: 'Audio Room', icon: Mic },
                { id: 'url', label: 'Stream URL', icon: Link2 },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const selected = broadcastMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBroadcastMode(opt.id)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-cap-l font-semibold cursor-pointer transition-colors ${
                    selected
                      ? 'border-brand-900 bg-brand-900/10 text-brand-900'
                      : 'border-bord-pr bg-bg-pr text-lab-pr2 hover:bg-fill-qt'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Live Camera / Audio Preview */}
          {broadcastMode !== 'url' && (
            <div className="relative rounded-2xl overflow-hidden bg-black aspect-video border border-bord-pr flex items-center justify-center">
              {broadcastMode === 'camera' ? (
                <video
                  ref={previewVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''} ${
                    previewCamOn ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              ) : null}

              {(broadcastMode === 'audio' || !previewCamOn || cameraError) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-white text-center p-4 space-y-2">
                  <div className="size-14 rounded-full bg-white/10 flex items-center justify-center">
                    {broadcastMode === 'audio' ? (
                      <Mic className="h-6 w-6 text-brand-900" />
                    ) : (
                      <CameraOff className="h-6 w-6 text-white/75" />
                    )}
                  </div>
                  <p className="text-par-s font-semibold">
                    {cameraError ||
                      (broadcastMode === 'audio'
                        ? 'Microphone ready for Audio Live'
                        : 'Camera turned off')}
                  </p>
                </div>
              )}

              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-full">
                <button
                  type="button"
                  onClick={() => setPreviewMicOn((v) => !v)}
                  className={`size-9 rounded-full flex items-center justify-center text-white cursor-pointer ${
                    previewMicOn ? 'bg-white/15 hover:bg-white/25' : 'bg-red-900'
                  }`}
                  aria-label={previewMicOn ? 'Mute microphone' : 'Unmute microphone'}
                >
                  {previewMicOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                </button>
                {broadcastMode === 'camera' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setPreviewCamOn((v) => !v)}
                      className={`size-9 rounded-full flex items-center justify-center text-white cursor-pointer ${
                        previewCamOn ? 'bg-white/15 hover:bg-white/25' : 'bg-red-900'
                      }`}
                      aria-label={previewCamOn ? 'Turn off camera' : 'Turn on camera'}
                    >
                      {previewCamOn ? (
                        <Camera className="h-4 w-4" />
                      ) : (
                        <CameraOff className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))
                      }
                      className="size-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white cursor-pointer"
                      aria-label="Switch camera"
                    >
                      <SwitchCamera className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          <Input
            label="Broadcast title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Live Q&A with Grovia Creators"
            required
            maxLength={160}
          />
          <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="Just Chatting">Just Chatting</option>
            <option value="Music">Music</option>
            <option value="Gaming">Gaming</option>
            <option value="Tech & Building">Tech & Building</option>
            <option value="Events">Events</option>
          </Select>

          {broadcastMode === 'url' && (
            <Input
              label="Video / Embed Stream URL"
              value={streamUrl}
              onChange={(e) => setStreamUrl(e.target.value)}
              placeholder="YouTube Live URL, HLS/MP4 URL, or Twitch embed"
              required
            />
          )}

          <Textarea
            label="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is this stream about?"
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                stopMediaStream(previewStreamRef.current);
                previewStreamRef.current = null;
                setCreateOpen(false);
              }}
            >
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
        onClose={() => void handleCloseRoom()}
        title={activeRoom?.title || 'Live Room'}
        maxWidthClass="max-w-2xl"
      >
        {activeRoom && (
          <div className="space-y-4">
            {/* Live Video / Audio Stage */}
            <div className="rounded-2xl overflow-hidden bg-black aspect-video flex items-center justify-center relative border border-bord-pr">
              {activeRoom.mode === 'url' && activeRoom.streamUrl ? (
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
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                  />
                )
              ) : activeRoom.status === 'ended' ? (
                <div className="text-center p-6 text-white space-y-2">
                  <Radio className="h-10 w-10 text-white/50 mx-auto" />
                  <p className="text-par-l font-bold">Broadcast has ended</p>
                  <p className="text-cap-l text-white/70">
                    Total tips earned: {activeRoom.currency}{' '}
                    {Number(activeRoom.tipsTotal || 0).toLocaleString()}
                  </p>
                </div>
              ) : activeRoom.isHost ? (
                <>
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''} ${
                      activeRoom.mode === 'camera' && hostCamOn ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                  {(activeRoom.mode === 'audio' || !hostCamOn) && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-white p-6 space-y-2">
                      <Avatar
                        src={activeRoom.host?.avatar || user?.avatar}
                        alt={activeRoom.host?.username || 'Host'}
                        size="xl"
                      />
                      <p className="text-par-l font-bold">
                        {activeRoom.mode === 'audio' ? 'Live Audio Broadcast' : 'Camera Paused'}
                      </p>
                      <p className="text-cap-l text-white/75">
                        {hostMicOn ? 'Microphone is live' : 'Microphone muted'}
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    muted={viewerMuted}
                    className={`w-full h-full object-cover ${hasRemoteVideo ? 'opacity-100' : 'opacity-0'}`}
                  />
                  {!hasRemoteVideo && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-white text-center p-6 space-y-3">
                      <Radio className="h-10 w-10 text-red-500 animate-pulse" />
                      <div>
                        <p className="text-par-l font-bold">{activeRoom.title}</p>
                        <p className="text-cap-l text-white/75 mt-1">
                          {rtcState === 'failed'
                            ? 'Connection interrupted — tap Reconnect to rejoin the video feed.'
                            : 'Connecting to live video stream...'}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleViewerReconnect()}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Reconnect Stream</span>
                      </Button>
                    </div>
                  )}
                  {hasRemoteVideo && (
                    <div className="absolute bottom-3 right-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setViewerMuted((prev) => {
                            const next = !prev;
                            if (remoteVideoRef.current) {
                              remoteVideoRef.current.muted = next;
                              remoteVideoRef.current.play().catch(() => undefined);
                            }
                            return next;
                          });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-black/70 text-white px-3 py-1.5 text-cap-s font-semibold backdrop-blur-md cursor-pointer hover:bg-black/85"
                      >
                        {viewerMuted ? (
                          <>
                            <VolumeX className="h-3.5 w-3.5" /> Tap for sound
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5" /> Sound on
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </>
              )}

              {/* Live HUD Overlay */}
              <div className="absolute top-3 left-3 flex items-center gap-1.5 flex-wrap">
                <Badge variant={activeRoom.status === 'live' ? 'danger' : 'default'}>
                  {activeRoom.status === 'live'
                    ? `LIVE · ${formatDuration(activeRoom.startedAt, nowMs)}`
                    : 'ENDED'}
                </Badge>
                <span className="rounded-full bg-black/65 text-white px-2.5 py-0.5 text-cap-s font-semibold inline-flex items-center gap-1 backdrop-blur-xs">
                  <Eye className="h-3 w-3" /> {Number(activeRoom.viewersCount || 1)}
                </span>
                {Number(activeRoom.tipsTotal || 0) > 0 && (
                  <Badge variant="brand">
                    {activeRoom.currency} {Number(activeRoom.tipsTotal || 0).toLocaleString()}
                  </Badge>
                )}
              </div>
            </div>

            {/* Host & Room Controls Bar */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {activeRoom.isHost && activeRoom.status === 'live' && activeRoom.mode !== 'url' && (
                  <>
                    <Button
                      size="sm"
                      variant={hostMicOn ? 'secondary' : 'danger'}
                      onClick={toggleHostMic}
                    >
                      {hostMicOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                      <span>{hostMicOn ? 'Mic' : 'Muted'}</span>
                    </Button>
                    {activeRoom.mode === 'camera' && (
                      <>
                        <Button
                          size="sm"
                          variant={hostCamOn ? 'secondary' : 'danger'}
                          onClick={toggleHostCam}
                        >
                          {hostCamOn ? (
                            <Camera className="h-4 w-4" />
                          ) : (
                            <CameraOff className="h-4 w-4" />
                          )}
                          <span>{hostCamOn ? 'Cam' : 'Off'}</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleFlipCamera()}
                        >
                          <SwitchCamera className="h-4 w-4" />
                          <span className="hidden sm:inline">Flip</span>
                        </Button>
                      </>
                    )}
                  </>
                )}
                <Button size="sm" variant="ghost" onClick={() => handleShareRoom(activeRoom)}>
                  <Share2 className="h-4 w-4" />
                  <span>Share</span>
                </Button>
                {activeRoom.isHost && (
                  <Button size="sm" variant="ghost" onClick={() => openEditStream(activeRoom)}>
                    <Pencil className="h-4 w-4" />
                    <span>Edit</span>
                  </Button>
                )}
              </div>

              {activeRoom.isHost && activeRoom.status === 'live' && (
                <Button size="sm" variant="danger" onClick={() => void handleEndBroadcast()}>
                  <StopCircle className="h-4 w-4" />
                  <span>End Broadcast</span>
                </Button>
              )}
            </div>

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

            {/* Live Chat Feed */}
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
              <div ref={chatEndRef} />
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

      {/* Edit Stream Details Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Live Stream">
        <form onSubmit={handleSaveStreamEdit} className="space-y-4">
          <Input
            label="Broadcast title"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            required
            maxLength={160}
          />
          <Select
            label="Category"
            value={editCategory}
            onChange={(e) => setEditCategory(e.target.value)}
          >
            <option value="Just Chatting">Just Chatting</option>
            <option value="Music">Music</option>
            <option value="Gaming">Gaming</option>
            <option value="Tech & Building">Tech & Building</option>
            <option value="Events">Events</option>
          </Select>
          <Textarea
            label="Description"
            value={editDescription}
            onChange={(e) => setEditDescription(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={savingEdit}>
              Save changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Broadcast Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="Delete Broadcast?"
        description="This broadcast and its live chat history will be permanently removed."
        maxWidthClass="max-w-sm"
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setDeleteTarget(null)}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            size="sm"
            loading={deleting}
            onClick={() => void handleConfirmDeleteStream()}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </AppShell>
  );
}
