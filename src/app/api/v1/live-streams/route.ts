import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess } from '@/lib/api-response';
import { LiveStream } from '@/models/Entertainment';
import { getSettingsGroup } from '@/services/settings.service';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const status = (searchParams.get('status') || 'live').trim().toLowerCase();

    const filter: Record<string, unknown> =
      status === 'ended' ? { status: 'ended' } : { status: 'live' };

    const streams = await LiveStream.find(filter)
      .sort({ startedAt: -1 })
      .limit(30)
      .populate('hostId', 'username firstName lastName avatar verified')
      .lean();

    return apiSuccess(
      streams.map((s) => ({
        id: String(s._id),
        title: s.title,
        category: s.category,
        description: s.description,
        streamUrl: s.streamUrl,
        thumbnailUrl: s.thumbnailUrl,
        status: s.status,
        viewersCount: s.viewersCount,
        tipsTotal: s.tipsTotal,
        currency: s.currency,
        host: s.hostId,
        isHost: Boolean(
          authCtx &&
            String((s.hostId as { _id?: unknown })?._id || s.hostId) === String(authCtx.user._id)
        ),
        startedAt: s.startedAt,
        endedAt: s.endedAt,
      }))
    );
  } catch (err) {
    return apiError(err);
  }
}

const createStreamSchema = z.object({
  title: z.string().trim().min(3, 'Stream title must be at least 3 characters.').max(160),
  category: z.string().trim().max(60).default('Just Chatting'),
  description: z.string().trim().max(1000).default(''),
  streamUrl: z.string().trim().max(600).default(''),
  thumbnailUrl: z.string().trim().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = createStreamSchema.parse(await req.json());
    const appCfg = await getSettingsGroup('app');

    // End any previous active streams by this host
    await LiveStream.updateMany(
      { hostId: user._id, status: 'live' },
      { $set: { status: 'ended', endedAt: new Date() } }
    );

    const stream = await LiveStream.create({
      hostId: user._id,
      title: body.title,
      category: body.category || 'Just Chatting',
      description: body.description,
      streamUrl: body.streamUrl,
      thumbnailUrl: body.thumbnailUrl || '/assets/covers/default-cover.png',
      currency: appCfg.defaultCurrency || 'NGN',
      status: 'live',
      viewersCount: 1,
      startedAt: new Date(),
    });

    return apiSuccess({ id: String(stream._id) }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
