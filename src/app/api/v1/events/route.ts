import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, ValidationError } from '@/lib/api-response';
import { CommunityEvent, EventRsvp } from '@/models/Community';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const tab = (searchParams.get('tab') || 'upcoming').trim().toLowerCase();
    const q = (searchParams.get('q') || '').trim();
    const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit') || 30)));

    const myRsvps = new Map<string, string>();
    if (authCtx) {
      const rows = await EventRsvp.find({ userId: authCtx.user._id })
        .select('eventId status')
        .lean();
      for (const r of rows) myRsvps.set(String(r.eventId), r.status);
    }

    const now = new Date();
    const filter: Record<string, unknown> = { status: 'active' };

    if (tab === 'upcoming') {
      filter.startsAt = { $gte: new Date(now.getTime() - 6 * 60 * 60 * 1000) };
      filter.privacy = 'public';
    } else if (tab === 'going') {
      if (!authCtx) return apiSuccess([]);
      const ids = Array.from(myRsvps.entries())
        .filter(([, s]) => s === 'going')
        .map(([id]) => id);
      filter._id = { $in: ids };
    } else if (tab === 'interested') {
      if (!authCtx) return apiSuccess([]);
      const ids = Array.from(myRsvps.entries())
        .filter(([, s]) => s === 'interested')
        .map(([id]) => id);
      filter._id = { $in: ids };
    } else if (tab === 'mine') {
      if (!authCtx) return apiSuccess([]);
      filter.hostId = authCtx.user._id;
    } else {
      filter.privacy = 'public';
    }

    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: re }, { description: re }, { location: re }, { category: re }];
    }

    const events = await CommunityEvent.find(filter)
      .sort({ startsAt: 1, createdAt: -1 })
      .limit(limit)
      .populate('hostId', 'username firstName lastName avatar verified')
      .lean();

    return apiSuccess(
      events.map((ev) => ({
        id: String(ev._id),
        title: ev.title,
        description: ev.description,
        category: ev.category,
        cover: ev.cover,
        eventType: ev.eventType,
        location: ev.location,
        onlineUrl: ev.onlineUrl,
        startsAt: ev.startsAt,
        endsAt: ev.endsAt,
        privacy: ev.privacy,
        goingCount: ev.goingCount,
        interestedCount: ev.interestedCount,
        host: ev.hostId,
        myRsvp: myRsvps.get(String(ev._id)) || null,
        isHost: Boolean(
          authCtx &&
            String((ev.hostId as { _id?: unknown })?._id || ev.hostId) === String(authCtx.user._id)
        ),
        createdAt: ev.createdAt,
      }))
    );
  } catch (err) {
    return apiError(err);
  }
}

const createEventSchema = z.object({
  title: z.string().trim().min(3, 'Event title must be at least 3 characters.').max(160),
  description: z.string().trim().max(3000).default(''),
  category: z.string().trim().max(60).default('General'),
  eventType: z.enum(['in_person', 'online']).default('in_person'),
  location: z.string().trim().max(200).default(''),
  onlineUrl: z.string().trim().max(400).default(''),
  startsAt: z.string().min(1, 'Start date & time is required.'),
  endsAt: z.string().optional(),
  privacy: z.enum(['public', 'private']).default('public'),
  cover: z.string().trim().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = createEventSchema.parse(await req.json());

    const startsAt = new Date(body.startsAt);
    if (Number.isNaN(startsAt.getTime())) {
      throw new ValidationError('Invalid event start date.');
    }
    let endsAt: Date | null = null;
    if (body.endsAt) {
      endsAt = new Date(body.endsAt);
      if (Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
        throw new ValidationError('Event end time must be after the start time.');
      }
    }

    const event = await CommunityEvent.create({
      hostId: user._id,
      title: body.title,
      description: body.description || '',
      category: body.category || 'General',
      eventType: body.eventType,
      location: body.location || (body.eventType === 'online' ? 'Online' : ''),
      onlineUrl: body.onlineUrl || '',
      startsAt,
      endsAt,
      privacy: body.privacy,
      cover: body.cover || '/assets/covers/default-cover.png',
      goingCount: 1,
      interestedCount: 0,
    });

    await EventRsvp.create({
      eventId: event._id,
      userId: user._id,
      status: 'going',
    });

    return apiSuccess({ id: String(event._id) }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
