import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess } from '@/lib/api-response';
import { LiveStream } from '@/models/Entertainment';
import { getSettingsGroup } from '@/services/settings.service';

const ACTIVE_VIEWER_WINDOW_MS = 25_000;

function normalizeStreamUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      if (id) return `https://www.youtube.com/embed/${id}?autoplay=1`;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}?autoplay=1`;
      const liveMatch = u.pathname.match(/^\/(live|shorts)\/([^/]+)/);
      if (liveMatch?.[2]) return `https://www.youtube.com/embed/${liveMatch[2]}?autoplay=1`;
    }
  } catch {
    // Keep original string if not a standard URL
  }
  return trimmed;
}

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

    const cutoff = Date.now() - ACTIVE_VIEWER_WINDOW_MS;

    return apiSuccess(
      streams.map((s) => {
        const activeCount = Array.isArray(s.activeViewers)
          ? s.activeViewers.filter(
              (v) => v?.lastSeenAt && new Date(v.lastSeenAt).getTime() >= cutoff
            ).length
          : 0;
        const viewersCount =
          s.status === 'live' ? Math.max(1, activeCount + 1) : Number(s.viewersCount || 0);

        return {
          id: String(s._id),
          title: s.title,
          category: s.category,
          description: s.description,
          mode: s.mode || (s.streamUrl ? 'url' : 'camera'),
          streamUrl: s.streamUrl,
          thumbnailUrl: s.thumbnailUrl,
          status: s.status,
          viewersCount,
          tipsTotal: Number(s.tipsTotal || 0),
          currency: s.currency || 'NGN',
          hostId: String((s.hostId as { _id?: unknown })?._id || s.hostId),
          host: s.hostId,
          isHost: Boolean(
            authCtx &&
              String((s.hostId as { _id?: unknown })?._id || s.hostId) === String(authCtx.user._id)
          ),
          startedAt: s.startedAt,
          endedAt: s.endedAt,
        };
      })
    );
  } catch (err) {
    return apiError(err);
  }
}

const createStreamSchema = z.object({
  title: z.string().trim().min(3, 'Stream title must be at least 3 characters.').max(160),
  category: z.string().trim().max(60).default('Just Chatting'),
  description: z.string().trim().max(1000).default(''),
  mode: z.enum(['camera', 'audio', 'url']).default('camera'),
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
      { $set: { status: 'ended', endedAt: new Date(), activeViewers: [], signals: [] } }
    );

    const normalizedUrl = normalizeStreamUrl(body.streamUrl || '');
    const resolvedMode =
      body.mode === 'url' && normalizedUrl ? 'url' : body.mode === 'audio' ? 'audio' : 'camera';

    const stream = await LiveStream.create({
      hostId: user._id,
      title: body.title,
      category: body.category || 'Just Chatting',
      description: body.description,
      mode: resolvedMode,
      streamUrl: resolvedMode === 'url' ? normalizedUrl : '',
      thumbnailUrl: body.thumbnailUrl || user.cover || user.avatar || '/assets/covers/default-cover.png',
      currency: appCfg.defaultCurrency || 'NGN',
      status: 'live',
      viewersCount: 1,
      activeViewers: [],
      signals: [],
      startedAt: new Date(),
    });

    return apiSuccess({ id: String(stream._id), mode: stream.mode }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
