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

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();

    const myProfile = await DatingProfile.findOne({ userId: user._id }).lean();
    if (!myProfile || !myProfile.enabled) {
      return apiSuccess({
        profile: myProfile
          ? {
              enabled: myProfile.enabled,
              age: myProfile.age,
              gender: myProfile.gender,
              interestedIn: myProfile.interestedIn,
              city: myProfile.city,
              bio: myProfile.bio,
              interests: myProfile.interests,
            }
          : null,
        candidates: [],
        matches: [],
      });
    }

    const [blockedIds, mySwipes, myMatches] = await Promise.all([
      getBlockedUserIdsFor(String(user._id)),
      DatingSwipe.find({ swiperId: user._id }).select('targetId').lean(),
      DatingSwipe.find({ swiperId: user._id, isMatch: true })
        .sort({ createdAt: -1 })
        .limit(40)
        .populate('targetId', 'username firstName lastName avatar verified city')
        .lean(),
    ]);

    const excludedIds = [
      user._id,
      ...blockedIds,
      ...mySwipes.map((s) => s.targetId),
    ];

    const candidateFilter: Record<string, unknown> = {
      enabled: true,
      userId: { $nin: excludedIds },
    };
    if (myProfile.interestedIn !== 'everyone') {
      candidateFilter.gender = myProfile.interestedIn;
    }

    const candidates = await DatingProfile.find(candidateFilter)
      .sort({ updatedAt: -1 })
      .limit(20)
      .populate('userId', 'username firstName lastName avatar cover verified')
      .lean();

    return apiSuccess({
      profile: {
        enabled: myProfile.enabled,
        age: myProfile.age,
        gender: myProfile.gender,
        interestedIn: myProfile.interestedIn,
        city: myProfile.city,
        bio: myProfile.bio,
        interests: myProfile.interests,
      },
      candidates: candidates
        .filter((c) => Boolean(c.userId))
        .map((c) => ({
          id: String((c.userId as { _id?: unknown })?._id || c.userId),
          age: c.age,
          gender: c.gender,
          city: c.city,
          bio: c.bio,
          interests: c.interests,
          user: c.userId,
        })),
      matches: myMatches
        .filter((m) => Boolean(m.targetId))
        .map((m) => ({
          id: String(m._id),
          chatId: m.chatId ? String(m.chatId) : null,
          user: m.targetId,
          matchedAt: m.createdAt,
        })),
    });
  } catch (err) {
    return apiError(err);
  }
}

const datingActionSchema = z.object({
  action: z.enum(['save_profile', 'disable', 'swipe']),
  age: z.number().int().min(18).max(99).optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
  interestedIn: z.enum(['everyone', 'male', 'female']).optional(),
  city: z.string().trim().max(100).optional(),
  bio: z.string().trim().max(600).optional(),
  interests: z.array(z.string().trim().max(30)).max(10).optional(),
  targetUserId: z.string().optional(),
  swipeAction: z.enum(['like', 'pass']).optional(),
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
      await DatingProfile.updateOne(
        { userId: user._id },
        {
          $set: {
            enabled: true,
            age,
            gender: body.gender || 'other',
            interestedIn: body.interestedIn || 'everyone',
            city: body.city ?? user.city ?? '',
            bio: body.bio ?? user.bio ?? '',
            interests: body.interests || [],
          },
        },
        { upsert: true }
      );
      return apiSuccess({ saved: true });
    }

    // swipe
    if (!body.targetUserId || !Types.ObjectId.isValid(body.targetUserId) || !body.swipeAction) {
      throw new ValidationError('targetUserId and swipeAction are required.');
    }
    const targetObjId = new Types.ObjectId(body.targetUserId);

    const reciprocal =
      body.swipeAction === 'like'
        ? await DatingSwipe.findOne({
            swiperId: targetObjId,
            targetId: user._id,
            action: 'like',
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
