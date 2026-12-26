import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, ForbiddenError, NotFoundError } from '@/lib/api-response';
import { CommunityEvent, EventRsvp } from '@/models/Community';
import { UserRole } from '@/types/enums';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Event not found.');
    const authCtx = await getOptionalAuth(req);

    const event = await CommunityEvent.findById(id)
      .populate('hostId', 'username firstName lastName avatar verified caption')
      .lean();
    if (!event || event.status === 'cancelled') throw new NotFoundError('Event not found.');

    const [myRsvpDoc, attendees] = await Promise.all([
      authCtx
        ? EventRsvp.findOne({ eventId: event._id, userId: authCtx.user._id }).lean()
        : null,
      EventRsvp.find({ eventId: event._id, status: { $in: ['going', 'interested'] } })
        .sort({ createdAt: -1 })
        .limit(40)
        .populate('userId', 'username firstName lastName avatar verified')
        .lean(),
    ]);

    const hostIdStr = String((event.hostId as { _id?: unknown })?._id || event.hostId);
    const isHost = Boolean(authCtx && hostIdStr === String(authCtx.user._id));

    return apiSuccess({
      event: {
        id: String(event._id),
        title: event.title,
        description: event.description,
        category: event.category,
        cover: event.cover,
        eventType: event.eventType,
        location: event.location,
        onlineUrl: event.onlineUrl,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        privacy: event.privacy,
        goingCount: event.goingCount,
        interestedCount: event.interestedCount,
        host: event.hostId,
        myRsvp: myRsvpDoc?.status || null,
        isHost,
        createdAt: event.createdAt,
      },
      attendees: attendees.map((a) => ({
        status: a.status,
        user: a.userId,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

const rsvpSchema = z.object({
  status: z.enum(['going', 'interested', 'not_going']),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Event not found.');
    const body = rsvpSchema.parse(await req.json());

    const event = await CommunityEvent.findById(id);
    if (!event || event.status === 'cancelled') throw new NotFoundError('Event not found.');

    if (body.status === 'not_going') {
      await EventRsvp.deleteOne({ eventId: event._id, userId: user._id });
    } else {
      await EventRsvp.updateOne(
        { eventId: event._id, userId: user._id },
        { $set: { status: body.status } },
        { upsert: true }
      );
    }

    const [goingCount, interestedCount] = await Promise.all([
      EventRsvp.countDocuments({ eventId: event._id, status: 'going' }),
      EventRsvp.countDocuments({ eventId: event._id, status: 'interested' }),
    ]);
    event.goingCount = goingCount;
    event.interestedCount = interestedCount;
    await event.save();

    return apiSuccess({
      myRsvp: body.status === 'not_going' ? null : body.status,
      goingCount,
      interestedCount,
    });
  } catch (err) {
    return apiError(err);
  }
}

const patchEventSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(3000).optional(),
  category: z.string().trim().max(60).optional(),
  eventType: z.enum(['in_person', 'online']).optional(),
  location: z.string().trim().max(200).optional(),
  onlineUrl: z.string().trim().max(400).optional(),
  startsAt: z.string().optional(),
  endsAt: z.string().nullable().optional(),
  privacy: z.enum(['public', 'private']).optional(),
  cover: z.string().trim().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Event not found.');
    const body = patchEventSchema.parse(await req.json());

    const event = await CommunityEvent.findById(id);
    if (!event) throw new NotFoundError('Event not found.');
    const isAllowed =
      String(event.hostId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Only the host can edit this event.');

    if (body.title !== undefined) event.title = body.title;
    if (body.description !== undefined) event.description = body.description;
    if (body.category !== undefined) event.category = body.category;
    if (body.eventType !== undefined) event.eventType = body.eventType;
    if (body.location !== undefined) event.location = body.location;
    if (body.onlineUrl !== undefined) event.onlineUrl = body.onlineUrl;
    if (body.privacy !== undefined) event.privacy = body.privacy;
    if (body.cover !== undefined) event.cover = body.cover;
    if (body.startsAt) {
      const parsed = new Date(body.startsAt);
      if (!Number.isNaN(parsed.getTime())) event.startsAt = parsed;
    }
    if (body.endsAt !== undefined) {
      if (!body.endsAt) {
        event.endsAt = null;
      } else {
        const parsedEnd = new Date(body.endsAt);
        if (!Number.isNaN(parsedEnd.getTime())) event.endsAt = parsedEnd;
      }
    }

    await event.save();
    return apiSuccess({ id: String(event._id), updated: true });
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
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Event not found.');

    const event = await CommunityEvent.findById(id);
    if (!event) throw new NotFoundError('Event not found.');

    const isAllowed =
      String(event.hostId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Only the host can delete this event.');

    await Promise.all([
      EventRsvp.deleteMany({ eventId: event._id }),
      CommunityEvent.deleteOne({ _id: event._id }),
    ]);

    return apiSuccess({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
