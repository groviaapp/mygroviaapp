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

    return apiSuccess({
      id: String(stream._id),
      title: stream.title,
      category: stream.category,
      description: stream.description,
      streamUrl: stream.streamUrl,
      thumbnailUrl: stream.thumbnailUrl,
      status: stream.status,
      viewersCount: stream.viewersCount,
      tipsTotal: stream.tipsTotal,
      currency: stream.currency,
      host: stream.hostId,
      isHost,
      messages: (stream.messages || []).slice(-60),
      startedAt: stream.startedAt,
      endedAt: stream.endedAt,
    });
  } catch (err) {
    return apiError(err);
  }
}

const liveActionSchema = z.object({
  action: z.enum(['comment', 'tip', 'end']),
  body: z.string().trim().max(500).optional(),
  amount: z.number().min(1).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Live stream not found.');
    const payload = liveActionSchema.parse(await req.json());

    const stream = await LiveStream.findById(id);
    if (!stream) throw new NotFoundError('Live stream not found.');

    const isHost = String(stream.hostId) === String(user._id);
    const isAdmin = user.role === UserRole.ROOT || user.role === UserRole.ADMIN;

    if (payload.action === 'end') {
      if (!isHost && !isAdmin) throw new ForbiddenError('Only the host can end this broadcast.');
      stream.status = 'ended';
      stream.endedAt = new Date();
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
      if (isHost) throw new ValidationError('You cannot tip your own live stream.');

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
