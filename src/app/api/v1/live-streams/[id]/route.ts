import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import {
  apiError,
  apiSuccess,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/lib/api-response';
import { LiveStream } from '@/models/Entertainment';
import { User } from '@/models/User';
import { UserRole } from '@/types/enums';
import { transferFunds } from '@/services/wallet.service';

const ACTIVE_VIEWER_WINDOW_MS = 25_000;
const MAX_SIGNALS = 160;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Live stream not found.');
    const authCtx = await getOptionalAuth(req);

    const stream = await LiveStream.findById(id)
      .populate('hostId', 'username firstName lastName avatar verified')
      .lean();
    if (!stream) throw new NotFoundError('Live stream not found.');

    const hostIdStr = String((stream.hostId as { _id?: unknown })?._id || stream.hostId);
    const isHost = Boolean(authCtx && String(authCtx.user._id) === hostIdStr);

    const url = new URL(req.url);
    const afterIso = url.searchParams.get('after') || '';
    const afterMs = afterIso ? new Date(afterIso).getTime() : 0;
    const requestedPeerId = (url.searchParams.get('peerId') || '').trim();
    const effectivePeerId = isHost
      ? `host:${hostIdStr}`
      : requestedPeerId || (authCtx ? `user:${String(authCtx.user._id)}` : '');

    const cutoff = Date.now() - ACTIVE_VIEWER_WINDOW_MS;
    const activeViewers = (stream.activeViewers || []).filter(
      (v) => v?.lastSeenAt && new Date(v.lastSeenAt).getTime() >= cutoff
    );
    const viewersCount =
      stream.status === 'live'
        ? Math.max(1, activeViewers.length + 1)
        : Number(stream.viewersCount || 0);

    const incomingSignals = effectivePeerId
      ? (stream.signals || [])
          .filter((s) => {
            if (s.toId !== effectivePeerId) return false;
            if (!Number.isFinite(afterMs) || afterMs <= 0) return true;
            return (s.createdAt ? new Date(s.createdAt).getTime() : 0) > afterMs;
          })
          .slice(-80)
          .map((s) => ({
            id: String(s._id || ''),
            fromId: s.fromId,
            toId: s.toId,
            kind: s.kind,
            payload: s.payload,
            createdAt: s.createdAt,
          }))
      : [];

    return apiSuccess({
      id: String(stream._id),
      title: stream.title,
      category: stream.category,
      description: stream.description,
      mode: stream.mode || (stream.streamUrl ? 'url' : 'camera'),
      streamUrl: stream.streamUrl,
      thumbnailUrl: stream.thumbnailUrl,
      status: stream.status,
      viewersCount,
      tipsTotal: Number(stream.tipsTotal || 0),
      currency: stream.currency || 'NGN',
      hostId: hostIdStr,
      hostPeerId: `host:${hostIdStr}`,
      host: stream.hostId,
      isHost,
      messages: (stream.messages || []).slice(-60),
      signals: incomingSignals,
      startedAt: stream.startedAt,
      endedAt: stream.endedAt,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    return apiError(err);
  }
}

const liveActionSchema = z.object({
  action: z.enum(['join', 'heartbeat', 'leave', 'signal', 'comment', 'tip', 'end']),
  peerId: z.string().trim().max(120).optional(),
  viewerName: z.string().trim().max(80).optional(),
  toId: z.string().trim().max(120).optional(),
  kind: z.enum(['viewer_join', 'offer', 'answer', 'ice']).optional(),
  payload: z.unknown().optional(),
  body: z.string().trim().max(500).optional(),
  amount: z.number().min(1).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Live stream not found.');
    const payload = liveActionSchema.parse(await req.json());

    const stream = await LiveStream.findById(id);
    if (!stream) throw new NotFoundError('Live stream not found.');

    const authCtx = await getOptionalAuth(req);
    const hostIdStr = String(stream.hostId);
    const hostPeerId = `host:${hostIdStr}`;
    const isHost = Boolean(authCtx && String(authCtx.user._id) === hostIdStr);
    const isAdmin = Boolean(
      authCtx && (authCtx.user.role === UserRole.ROOT || authCtx.user.role === UserRole.ADMIN)
    );

    // Presence & WebRTC signaling (works for signed-in users AND guests watching live)
    if (payload.action === 'join' || payload.action === 'heartbeat') {
      if (stream.status !== 'live') {
        return apiSuccess({ status: 'ended', viewersCount: stream.viewersCount });
      }
      const peerId =
        payload.peerId || (authCtx ? `user:${String(authCtx.user._id)}` : '');
      const now = new Date();
      const cutoff = now.getTime() - ACTIVE_VIEWER_WINDOW_MS;

      const freshViewers = (stream.activeViewers || []).filter(
        (v) => v?.lastSeenAt && new Date(v.lastSeenAt).getTime() >= cutoff && v.peerId !== peerId
      );
      if (peerId && !isHost) {
        const displayName = authCtx
          ? `${authCtx.user.firstName || ''} ${authCtx.user.lastName || ''}`.trim() ||
            `@${authCtx.user.username}`
          : payload.viewerName || 'Guest';
        freshViewers.push({ peerId, name: displayName, lastSeenAt: now });
      }
      stream.activeViewers = freshViewers;
      stream.viewersCount = Math.max(1, freshViewers.length + 1);
      await stream.save();
      return apiSuccess({ viewersCount: stream.viewersCount, hostPeerId });
    }

    if (payload.action === 'leave') {
      const peerId =
        payload.peerId || (authCtx ? `user:${String(authCtx.user._id)}` : '');
      if (peerId) {
        const cutoff = Date.now() - ACTIVE_VIEWER_WINDOW_MS;
        stream.activeViewers = (stream.activeViewers || []).filter(
          (v) =>
            v?.peerId !== peerId &&
            v?.lastSeenAt &&
            new Date(v.lastSeenAt).getTime() >= cutoff
        );
        stream.viewersCount = Math.max(1, stream.activeViewers.length + 1);
        await stream.save();
      }
      return apiSuccess({ left: true, viewersCount: stream.viewersCount });
    }

    if (payload.action === 'signal') {
      if (stream.status !== 'live') {
        return apiSuccess({ ignored: true });
      }
      if (!payload.kind || !payload.toId) {
        throw new ValidationError('Signal kind and toId are required.');
      }
      const fromId = isHost
        ? hostPeerId
        : payload.peerId || (authCtx ? `user:${String(authCtx.user._id)}` : '');
      if (!fromId) throw new ValidationError('peerId is required for signaling.');

      stream.signals.push({
        fromId,
        toId: payload.toId,
        kind: payload.kind,
        payload: payload.payload ?? null,
        createdAt: new Date(),
      });
      if (stream.signals.length > MAX_SIGNALS) {
        stream.signals = stream.signals.slice(-MAX_SIGNALS);
      }
      await stream.save();
      return apiSuccess({ ok: true });
    }

    // Authenticated actions: end, tip, comment
    const { user } = authCtx ? authCtx : await requireAuth(req);
    const authedIsHost = String(stream.hostId) === String(user._id);
    const authedIsAdmin = user.role === UserRole.ROOT || user.role === UserRole.ADMIN;

    if (payload.action === 'end') {
      if (!authedIsHost && !authedIsAdmin) {
        throw new ForbiddenError('Only the host can end this broadcast.');
      }
      stream.status = 'ended';
      stream.endedAt = new Date();
      stream.activeViewers = [];
      stream.signals = [];
      await stream.save();
      return apiSuccess({ ended: true });
    }

    if (stream.status !== 'live') {
      throw new ValidationError('This live broadcast has already ended.');
    }

    const senderName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || `@${user.username}`;

    if (payload.action === 'tip') {
      const amount = Number(payload.amount || 0);
      if (!Number.isFinite(amount) || amount <= 0) throw new ValidationError('Enter a tip amount.');
      if (authedIsHost) throw new ValidationError('You cannot tip your own live stream.');

      const host = await User.findById(stream.hostId).select('username').lean();
      if (!host) throw new NotFoundError('Host not found.');

      await transferFunds({
        senderId: String(user._id),
        receiverWalletNumberOrUsername: host.username,
        amount,
        message: `Live stream tip on "${stream.title}"`,
        idempotencyKey: `live-tip:${String(user._id)}:${String(stream._id)}:${Date.now()}`,
      });

      stream.tipsTotal = Number((stream.tipsTotal + amount).toFixed(2));
      stream.messages.push({
        senderId: user._id,
        senderName,
        senderAvatar: user.avatar || '/assets/avatars/default-avatar.png',
        body: payload.body?.trim() || `Sent a ${stream.currency} ${amount.toLocaleString()} tip!`,
        isTip: true,
        tipAmount: amount,
        createdAt: new Date(),
      });
      await stream.save();
      return apiSuccess({ tipped: true, tipsTotal: stream.tipsTotal });
    }

    const text = (payload.body || '').trim();
    if (!text) throw new ValidationError('Message cannot be empty.');
    stream.messages.push({
      senderId: user._id,
      senderName,
      senderAvatar: user.avatar || '/assets/avatars/default-avatar.png',
      body: text,
      isTip: false,
      tipAmount: 0,
      createdAt: new Date(),
    });
    if (stream.messages.length > 200) {
      stream.messages = stream.messages.slice(-200);
    }
    await stream.save();
    return apiSuccess({ sent: true });
  } catch (err) {
    return apiError(err);
  }
}

const patchStreamSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  category: z.string().trim().max(60).optional(),
  description: z.string().trim().max(1000).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Live stream not found.');
    const body = patchStreamSchema.parse(await req.json());

    const stream = await LiveStream.findById(id);
    if (!stream) throw new NotFoundError('Live stream not found.');

    const isAllowed =
      String(stream.hostId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Only the host can edit this live stream.');

    if (body.title !== undefined) stream.title = body.title;
    if (body.category !== undefined) stream.category = body.category;
    if (body.description !== undefined) stream.description = body.description;
    await stream.save();

    return apiSuccess({ id: String(stream._id), updated: true });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Live stream not found.');

    const stream = await LiveStream.findById(id);
    if (!stream) throw new NotFoundError('Live stream not found.');

    const isAllowed =
      String(stream.hostId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Only the host can delete this broadcast.');

    await LiveStream.deleteOne({ _id: stream._id });
    return apiSuccess({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
