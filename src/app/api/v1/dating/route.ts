import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, ValidationError } from '@/lib/api-response';
import { DatingProfile, DatingSwipe } from '@/models/Entertainment';
import { Chat } from '@/models/Messaging';
import { ChatType } from '@/types/enums';
import { getBlockedUserIdsFor } from '@/services/relations.service';
import { dispatchNotification } from '@/services/notification.service';

function serializeDatingProfile(p: {
  enabled: boolean;
  age: number;
  gender: 'male' | 'female' | 'other';
  interestedIn: 'everyone' | 'male' | 'female';
  lookingFor?: 'relationship' | 'casual' | 'friends' | 'networking' | 'open';
  occupation?: string;
  minAge?: number;
  maxAge?: number;
  city: string;
  country?: string;
  bio: string;
  interests: string[];
  photos?: string[];
}) {
  return {
    enabled: Boolean(p.enabled),
    age: p.age,
    gender: p.gender,
    interestedIn: p.interestedIn,
    lookingFor: p.lookingFor || 'open',
    occupation: p.occupation || '',
    minAge: p.minAge ?? 18,
    maxAge: p.maxAge ?? 60,
    city: p.city || '',
    country: p.country || '',
    bio: p.bio || '',
    interests: Array.isArray(p.interests) ? p.interests : [],
    photos: Array.isArray(p.photos) ? p.photos : [],
  };
}

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();

    const myProfile = await DatingProfile.findOne({ userId: user._id }).lean();
    if (!myProfile || !myProfile.enabled) {
      return apiSuccess({
        profile: myProfile ? serializeDatingProfile(myProfile) : null,
        candidates: [],
        likesReceived: [],
        matches: [],
        canRewind: false,
      });
    }

    const [blockedIds, mySwipes, incomingLikes, myMatches, lastRewindable] = await Promise.all([
      getBlockedUserIdsFor(String(user._id)),
      DatingSwipe.find({ swiperId: user._id }).select('targetId action').lean(),
      DatingSwipe.find({
        targetId: user._id,
        action: { $in: ['like', 'superlike'] },
        isMatch: false,
      })
        .sort({ createdAt: -1 })
        .limit(40)
        .lean(),
      DatingSwipe.find({ swiperId: user._id, isMatch: true })
        .sort({ createdAt: -1 })
        .limit(50)
        .populate('targetId', 'username firstName lastName avatar verified city')
        .lean(),
      DatingSwipe.findOne({ swiperId: user._id, isMatch: false })
        .sort({ createdAt: -1 })
        .select('_id')
        .lean(),
    ]);

    const swipedTargetIdSet = new Set(mySwipes.map((s) => String(s.targetId)));
    const blockedSet = new Set(blockedIds.map((id) => String(id)));

    const incomingActionByUser = new Map<string, 'like' | 'superlike'>();
    const unswipedIncomingIds: Types.ObjectId[] = [];
    for (const inc of incomingLikes) {
      const sid = String(inc.swiperId);
      if (blockedSet.has(sid) || swipedTargetIdSet.has(sid)) continue;
      incomingActionByUser.set(sid, inc.action === 'superlike' ? 'superlike' : 'like');
      unswipedIncomingIds.push(inc.swiperId);
    }

    const excludedIds = [user._id, ...blockedIds, ...mySwipes.map((s) => s.targetId)];

    const minAge = Math.max(18, Math.min(99, myProfile.minAge ?? 18));
    const maxAge = Math.max(minAge, Math.min(99, myProfile.maxAge ?? 60));

    const candidateFilter: Record<string, unknown> = {
      enabled: true,
      userId: { $nin: excludedIds },
      age: { $gte: minAge, $lte: maxAge },
    };
    if (myProfile.interestedIn !== 'everyone') {
      candidateFilter.gender = myProfile.interestedIn;
    }

    const [rawCandidates, incomingProfiles] = await Promise.all([
      DatingProfile.find(candidateFilter)
        .sort({ updatedAt: -1 })
        .limit(40)
        .populate('userId', 'username firstName lastName avatar cover verified')
        .lean(),
      unswipedIncomingIds.length > 0
        ? DatingProfile.find({ enabled: true, userId: { $in: unswipedIncomingIds } })
            .populate('userId', 'username firstName lastName avatar cover verified')
            .lean()
        : Promise.resolve([]),
    ]);

    const myInterestsLower = new Set(
      (myProfile.interests || []).map((s) => s.trim().toLowerCase()).filter(Boolean)
    );
    const myCityLower = (myProfile.city || '').trim().toLowerCase();

    const formatCandidate = (c: (typeof rawCandidates)[number]) => {
      const uid = String((c.userId as { _id?: unknown })?._id || c.userId);
      const sharedInterests = (c.interests || []).filter((i) =>
        myInterestsLower.has(i.trim().toLowerCase())
      );
      const sameCity = Boolean(
        myCityLower && (c.city || '').trim().toLowerCase() === myCityLower
      );
      const incomingKind = incomingActionByUser.get(uid) || null;
      const score =
        (incomingKind === 'superlike' ? 50 : incomingKind === 'like' ? 20 : 0) +
        sharedInterests.length * 10 +
        (sameCity ? 15 : 0) +
        ((c.photos?.length || 0) > 0 ? 5 : 0);

      return {
        id: uid,
        age: c.age,
        gender: c.gender,
        lookingFor: c.lookingFor || 'open',
        occupation: c.occupation || '',
        city: c.city || '',
        country: c.country || '',
        bio: c.bio || '',
        interests: c.interests || [],
        sharedInterests,
        photos: Array.isArray(c.photos) ? c.photos : [],
        superLikedYou: incomingKind === 'superlike',
        likedYou: Boolean(incomingKind),
        compatibilityScore: score,
        user: c.userId,
      };
    };

    const candidates = rawCandidates
      .filter((c) => Boolean(c.userId))
      .map(formatCandidate)
      .sort((a, b) => b.compatibilityScore - a.compatibilityScore)
      .slice(0, 25);

    const likesReceived = incomingProfiles
      .filter((c) => Boolean(c.userId))
      .map(formatCandidate)
      .sort((a, b) => (b.superLikedYou ? 1 : 0) - (a.superLikedYou ? 1 : 0));

    return apiSuccess({
      profile: serializeDatingProfile(myProfile),
      candidates,
      likesReceived,
      matches: myMatches
        .filter((m) => Boolean(m.targetId))
        .map((m) => ({
          id: String(m._id),
          targetUserId: String((m.targetId as { _id?: unknown })?._id || m.targetId),
          chatId: m.chatId ? String(m.chatId) : null,
          isSuperLike: m.action === 'superlike',
          user: m.targetId,
          matchedAt: m.createdAt,
        })),
      canRewind: Boolean(lastRewindable),
    });
  } catch (err) {
    return apiError(err);
  }
}

const datingActionSchema = z.object({
  action: z.enum(['save_profile', 'disable', 'swipe', 'rewind', 'unmatch']),
  age: z.number().int().min(18).max(99).optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
  interestedIn: z.enum(['everyone', 'male', 'female']).optional(),
  lookingFor: z.enum(['relationship', 'casual', 'friends', 'networking', 'open']).optional(),
  occupation: z.string().trim().max(100).optional(),
  minAge: z.number().int().min(18).max(99).optional(),
  maxAge: z.number().int().min(18).max(99).optional(),
  city: z.string().trim().max(100).optional(),
  country: z.string().trim().max(100).optional(),
  bio: z.string().trim().max(600).optional(),
  interests: z.array(z.string().trim().max(30)).max(12).optional(),
  photos: z.array(z.string().trim().max(500)).max(6).optional(),
  targetUserId: z.string().optional(),
  swipeAction: z.enum(['like', 'pass', 'superlike']).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = datingActionSchema.parse(await req.json());

    if (body.action === 'disable') {
      await DatingProfile.updateOne({ userId: user._id }, { $set: { enabled: false } });
      return apiSuccess({ disabled: true });
    }

    if (body.action === 'save_profile') {
      const age = body.age ?? 21;
      const minAge = Math.max(18, Math.min(99, body.minAge ?? 18));
      const maxAge = Math.max(minAge, Math.min(99, body.maxAge ?? 60));
      await DatingProfile.updateOne(
        { userId: user._id },
        {
          $set: {
            enabled: true,
            age,
            gender: body.gender || 'other',
            interestedIn: body.interestedIn || 'everyone',
            lookingFor: body.lookingFor || 'open',
            occupation: body.occupation ?? '',
            minAge,
            maxAge,
            city: body.city ?? user.city ?? '',
            country: body.country ?? user.country ?? '',
            bio: body.bio ?? user.bio ?? '',
            interests: body.interests || [],
            photos: body.photos || [],
          },
        },
        { upsert: true }
      );
      return apiSuccess({ saved: true });
    }

    if (body.action === 'rewind') {
      const lastSwipe = await DatingSwipe.findOne({ swiperId: user._id, isMatch: false })
        .sort({ createdAt: -1 })
        .lean();
      if (!lastSwipe) {
        throw new ValidationError('No recent swipe available to rewind.');
      }
      await DatingSwipe.deleteOne({ _id: lastSwipe._id });
      return apiSuccess({ rewound: true, targetUserId: String(lastSwipe.targetId) });
    }

    if (body.action === 'unmatch') {
      if (!body.targetUserId || !Types.ObjectId.isValid(body.targetUserId)) {
        throw new ValidationError('Valid targetUserId is required.');
      }
      const targetObjId = new Types.ObjectId(body.targetUserId);
      await Promise.all([
        DatingSwipe.updateOne(
          { swiperId: user._id, targetId: targetObjId },
          { $set: { action: 'pass', isMatch: false } }
        ),
        DatingSwipe.updateOne(
          { swiperId: targetObjId, targetId: user._id },
          { $set: { isMatch: false } }
        ),
      ]);
      return apiSuccess({ unmatched: true });
    }

    // swipe (like | pass | superlike)
    if (!body.targetUserId || !Types.ObjectId.isValid(body.targetUserId) || !body.swipeAction) {
      throw new ValidationError('targetUserId and swipeAction are required.');
    }
    const targetObjId = new Types.ObjectId(body.targetUserId);

    const isPositive = body.swipeAction === 'like' || body.swipeAction === 'superlike';
    const reciprocal = isPositive
      ? await DatingSwipe.findOne({
          swiperId: targetObjId,
          targetId: user._id,
          action: { $in: ['like', 'superlike'] },
        })
      : null;

    let isMatch = false;
    let chatId: Types.ObjectId | null = null;

    if (reciprocal) {
      isMatch = true;
      let chat = await Chat.findOne({
        type: ChatType.DIRECT,
        'participants.userId': { $all: [user._id, targetObjId] },
      });
      if (!chat) {
        chat = await Chat.create({
          chatUuid: crypto.randomUUID(),
          type: ChatType.DIRECT,
          participants: [
            { userId: user._id, role: 'member', joinedAt: new Date() },
            { userId: targetObjId, role: 'member', joinedAt: new Date() },
          ],
          lastMessagePreview: "It's a match! Say hello.",
          lastActivity: new Date(),
        });
      }
      chatId = chat._id;
      reciprocal.isMatch = true;
      reciprocal.chatId = chatId;
      await reciprocal.save();

      await dispatchNotification({
        recipientId: targetObjId,
        actorId: user._id,
        type: 'DATING_MATCH',
        category: 'important',
        title: "It's a Match!",
        message: `You and @${user.username} matched on Grovia Dating. Start chatting now!`,
        actionUrl: `/messenger/c/${String(chatId)}`,
      });
    } else if (body.swipeAction === 'superlike') {
      await dispatchNotification({
        recipientId: targetObjId,
        actorId: user._id,
        type: 'DATING_SUPERLIKE',
        category: 'important',
        title: 'Someone Super Liked you!',
        message: `@${user.username} sent you a Super Like on Grovia Dating.`,
        actionUrl: '/dating',
      });
    }

    await DatingSwipe.updateOne(
      { swiperId: user._id, targetId: targetObjId },
      { $set: { action: body.swipeAction, isMatch, chatId } },
      { upsert: true }
    );

    return apiSuccess({
      matched: isMatch,
      chatId: chatId ? String(chatId) : null,
    });
  } catch (err) {
    return apiError(err);
  }
}
