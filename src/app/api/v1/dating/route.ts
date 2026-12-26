import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, ValidationError } from '@/lib/api-response';
import { DatingProfile, DatingSwipe } from '@/models/Entertainment';
import { Chat, Message } from '@/models/Messaging';
import { Block, Follow } from '@/models/SocialGraph';
import { ChatType, FollowStatus } from '@/types/enums';
import { getBlockedUserIdsFor } from '@/services/relations.service';
import { dispatchNotification } from '@/services/notification.service';
import { resolveMediaUrl } from '@/lib/media-url';

export const DATING_INTERESTS_CATALOG = [
  { id: 'music', title: 'Music', icon: '🎵' },
  { id: 'travel', title: 'Travel', icon: '✈️' },
  { id: 'food', title: 'Foodie', icon: '🍽️' },
  { id: 'fitness', title: 'Fitness', icon: '🏋️' },
  { id: 'movies', title: 'Movies', icon: '🎬' },
  { id: 'gaming', title: 'Gaming', icon: '🎮' },
  { id: 'art', title: 'Art & Design', icon: '🎨' },
  { id: 'tech', title: 'Tech', icon: '💻' },
  { id: 'reading', title: 'Reading', icon: '📚' },
  { id: 'coffee', title: 'Coffee', icon: '☕' },
  { id: 'fashion', title: 'Fashion', icon: '👗' },
  { id: 'photography', title: 'Photography', icon: '📸' },
  { id: 'sports', title: 'Sports', icon: '⚽' },
  { id: 'cooking', title: 'Cooking', icon: '👨‍🍳' },
  { id: 'outdoors', title: 'Outdoors', icon: '🌿' },
  { id: 'business', title: 'Entrepreneurship', icon: '🚀' },
];

function isRecentlyOnline(lastActive?: Date | string | null): boolean {
  if (!lastActive) return false;
  const ms = new Date(lastActive).getTime();
  if (Number.isNaN(ms)) return false;
  return Date.now() - ms < 10 * 60 * 1000;
}

function buildPhotosList(
  photos: string[] | undefined,
  userObj: { avatar?: string; cover?: string }
): string[] {
  const result: string[] = [];
  const pushValid = (raw?: string) => {
    if (!raw) return;
    const resolved = resolveMediaUrl(raw) || raw;
    if (
      resolved &&
      !resolved.includes('default-cover') &&
      !result.includes(resolved)
    ) {
      result.push(resolved);
    }
  };
  for (const p of photos || []) pushValid(p);
  if (result.length === 0) {
    pushValid(userObj.avatar);
    pushValid(userObj.cover);
  }
  if (result.length === 0) {
    result.push('/assets/avatars/placeholder.jpg');
  }
  return result.slice(0, 6);
}

function computeMatchScore(
  myProfile: {
    interests?: string[];
    city?: string;
    minAge?: number;
    maxAge?: number;
    age?: number;
  },
  candidate: {
    interests?: string[];
    city?: string;
    age?: number;
    bio?: string;
    photos?: string[];
  }
): { score: number; sharedInterests: string[] } {
  const myInterests = new Set((myProfile.interests || []).map((s) => s.trim().toLowerCase()));
  const sharedInterests = (candidate.interests || []).filter((i) =>
    myInterests.has(i.trim().toLowerCase())
  );

  let score = 58;
  score += Math.min(24, sharedInterests.length * 8);
  if (
    myProfile.city &&
    candidate.city &&
    myProfile.city.trim().toLowerCase() === candidate.city.trim().toLowerCase()
  ) {
    score += 10;
  }
  const cAge = candidate.age || 24;
  const minAge = myProfile.minAge ?? 18;
  const maxAge = myProfile.maxAge ?? 55;
  if (cAge >= minAge && cAge <= maxAge) {
    score += 5;
  }
  if ((candidate.bio || '').trim().length >= 20) score += 2;
  if ((candidate.photos || []).length >= 2) score += 2;

  return {
    score: Math.max(45, Math.min(99, score)),
    sharedInterests,
  };
}

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();

    const { searchParams } = new URL(req.url);
    const browseGender = (searchParams.get('gender') || '').trim().toLowerCase();
    const browseMinAge = Number(searchParams.get('minAge') || 0);
    const browseMaxAge = Number(searchParams.get('maxAge') || 0);
    const browseCity = (searchParams.get('city') || '').trim();
    const browseInterest = (searchParams.get('interest') || '').trim().toLowerCase();

    const myProfile = await DatingProfile.findOne({ userId: user._id }).lean();

    const serializedProfile = myProfile
      ? {
          enabled: myProfile.enabled,
          age: myProfile.age,
          gender: myProfile.gender,
          interestedIn: myProfile.interestedIn,
          minAge: myProfile.minAge ?? 18,
          maxAge: myProfile.maxAge ?? 55,
          maxDistanceKm: myProfile.maxDistanceKm ?? 100,
          city: myProfile.city || '',
          bio: myProfile.bio || '',
          interests: myProfile.interests || [],
          photos: (myProfile.photos || []).map((p) => resolveMediaUrl(p) || p),
          hideAge: Boolean(myProfile.hideAge),
          hideFromFriends: Boolean(myProfile.hideFromFriends),
          incognito: Boolean(myProfile.incognito),
        }
      : null;

    if (!myProfile || !myProfile.enabled) {
      return apiSuccess({
        profile: serializedProfile,
        interestsCatalog: DATING_INTERESTS_CATALOG,
        candidates: [],
        browseMembers: [],
        likesReceived: [],
        likesCount: 0,
        matches: [],
        canRewind: false,
      });
    }

    const [blockedIds, mySwipes, incomingLikes, myMatches, followingIds] = await Promise.all([
      getBlockedUserIdsFor(String(user._id)),
      DatingSwipe.find({ swiperId: user._id })
        .sort({ createdAt: -1 })
        .select('targetId action createdAt')
        .lean(),
      DatingSwipe.find({
        targetId: user._id,
        action: { $in: ['like', 'super'] },
        isMatch: false,
      })
        .sort({ createdAt: -1 })
        .limit(40)
        .lean(),
      DatingSwipe.find({ swiperId: user._id, isMatch: true })
        .sort({ createdAt: -1 })
        .limit(50)
        .populate('targetId', 'username firstName lastName avatar cover verified city lastActive')
        .lean(),
      myProfile.hideFromFriends
        ? Follow.find({ followerId: user._id, status: FollowStatus.FOLLOWING }).distinct(
            'followingId'
          )
        : Promise.resolve([]),
    ]);

    const swipedTargetIds = new Set(mySwipes.map((s) => String(s.targetId)));
    const blockedSet = new Set(blockedIds.map((id) => String(id)));
    const incomingLikeMap = new Map(
      incomingLikes
        .filter((l) => !swipedTargetIds.has(String(l.swiperId)) && !blockedSet.has(String(l.swiperId)))
        .map((l) => [String(l.swiperId), l])
    );

    const excludedIds = [
      user._id,
      ...blockedIds,
      ...mySwipes.map((s) => s.targetId),
      ...followingIds,
    ];

    // 1. Discover Deck Candidates
    const candidateFilter: Record<string, unknown> = {
      enabled: true,
      incognito: { $ne: true },
      userId: { $nin: excludedIds },
      age: {
        $gte: Math.max(18, myProfile.minAge ?? 18),
        $lte: Math.min(99, myProfile.maxAge ?? 55),
      },
    };
    if (myProfile.interestedIn !== 'everyone') {
      candidateFilter.gender = myProfile.interestedIn;
    }

    const rawCandidates = await DatingProfile.find(candidateFilter)
      .sort({ updatedAt: -1 })
      .limit(35)
      .populate('userId', 'username firstName lastName avatar cover verified lastActive')
      .lean();

    const formatCandidate = (c: (typeof rawCandidates)[number]) => {
      const u = c.userId as unknown as {
        _id?: unknown;
        username: string;
        firstName: string;
        lastName: string;
        avatar: string;
        cover?: string;
        verified?: boolean;
        lastActive?: Date;
      };
      const uid = String(u?._id || c.userId);
      const incoming = incomingLikeMap.get(uid);
      const { score, sharedInterests } = computeMatchScore(myProfile, c);
      return {
        id: uid,
        age: c.hideAge ? null : c.age,
        gender: c.gender,
        city: c.city || '',
        bio: c.bio || '',
        interests: c.interests || [],
        sharedInterests,
        matchScore: score,
        photos: buildPhotosList(c.photos, u),
        online: isRecentlyOnline(u.lastActive),
        superLikedMe: incoming?.action === 'super',
        incomingMessage: incoming?.message || '',
        user: {
          username: u.username,
          firstName: u.firstName,
          lastName: u.lastName,
          avatar: resolveMediaUrl(u.avatar) || '/assets/avatars/placeholder.jpg',
          cover: resolveMediaUrl(u.cover) || undefined,
          verified: Boolean(u.verified),
        },
      };
    };

    const candidates = rawCandidates
      .filter((c) => Boolean(c.userId))
      .map(formatCandidate)
      .sort((a, b) => {
        if (a.superLikedMe !== b.superLikedMe) return a.superLikedMe ? -1 : 1;
        return b.matchScore - a.matchScore;
      })
      .slice(0, 25);

    // 2. Browse Grid Members (with explicit filter support)
    const browseFilter: Record<string, unknown> = {
      enabled: true,
      incognito: { $ne: true },
      userId: { $nin: excludedIds },
    };
    if (browseGender && ['male', 'female', 'other'].includes(browseGender)) {
      browseFilter.gender = browseGender;
    } else if (myProfile.interestedIn !== 'everyone') {
      browseFilter.gender = myProfile.interestedIn;
    }
    const minA = browseMinAge >= 18 ? browseMinAge : myProfile.minAge ?? 18;
    const maxA = browseMaxAge >= 18 ? browseMaxAge : myProfile.maxAge ?? 55;
    browseFilter.age = { $gte: Math.min(minA, maxA), $lte: Math.max(minA, maxA) };
    if (browseCity) {
      browseFilter.city = { $regex: browseCity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    }
    if (browseInterest) {
      browseFilter.interests = {
        $regex: browseInterest.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        $options: 'i',
      };
    }

    const rawBrowse = await DatingProfile.find(browseFilter)
      .sort({ updatedAt: -1 })
      .limit(36)
      .populate('userId', 'username firstName lastName avatar cover verified lastActive')
      .lean();
    const browseMembers = rawBrowse
      .filter((c) => Boolean(c.userId))
      .map(formatCandidate);

    // 3. Likes Received (members who liked / super-liked you)
    const likerIds = Array.from(incomingLikeMap.keys()).map((id) => new Types.ObjectId(id));
    const likerProfiles =
      likerIds.length > 0
        ? await DatingProfile.find({ userId: { $in: likerIds }, enabled: true })
            .populate('userId', 'username firstName lastName avatar cover verified lastActive')
            .lean()
        : [];
    const likesReceived = likerProfiles
      .filter((c) => Boolean(c.userId))
      .map(formatCandidate);

    // 4. Mutual Matches (enriched with their dating profile photos/age/score)
    const matchedUserIds = myMatches
      .map((m) => (m.targetId as unknown as { _id?: Types.ObjectId })?._id)
      .filter(Boolean) as Types.ObjectId[];
    const matchedProfiles =
      matchedUserIds.length > 0
        ? await DatingProfile.find({ userId: { $in: matchedUserIds } }).lean()
        : [];
    const matchedProfileMap = new Map(matchedProfiles.map((p) => [String(p.userId), p]));

    const matches = myMatches
      .filter((m) => Boolean(m.targetId))
      .map((m) => {
        const u = m.targetId as unknown as {
          _id?: unknown;
          username: string;
          firstName: string;
          lastName: string;
          avatar: string;
          cover?: string;
          verified?: boolean;
          city?: string;
          lastActive?: Date;
        };
        const uid = String(u._id || '');
        const dp = matchedProfileMap.get(uid);
        const { score } = dp ? computeMatchScore(myProfile, dp) : { score: 85 };
        return {
          id: String(m._id),
          userId: uid,
          chatId: m.chatId ? String(m.chatId) : null,
          matchedAt: m.createdAt,
          age: dp && !dp.hideAge ? dp.age : null,
          city: dp?.city || u.city || '',
          matchScore: score,
          online: isRecentlyOnline(u.lastActive),
          photo: buildPhotosList(dp?.photos, u)[0],
          user: {
            username: u.username,
            firstName: u.firstName,
            lastName: u.lastName,
            avatar: resolveMediaUrl(u.avatar) || '/assets/avatars/placeholder.jpg',
            verified: Boolean(u.verified),
            city: dp?.city || u.city || '',
          },
        };
      });

    const canRewind = mySwipes.some((s) => s.action === 'pass');

    return apiSuccess({
      profile: serializedProfile,
      interestsCatalog: DATING_INTERESTS_CATALOG,
      candidates,
      browseMembers,
      likesReceived,
      likesCount: likesReceived.length,
      matches,
      canRewind,
    });
  } catch (err) {
    return apiError(err);
  }
}

const datingActionSchema = z.object({
  action: z.enum(['save_profile', 'disable', 'enable', 'swipe', 'rewind', 'unmatch']),
  age: z.number().int().min(18).max(99).optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
  interestedIn: z.enum(['everyone', 'male', 'female']).optional(),
  minAge: z.number().int().min(18).max(99).optional(),
  maxAge: z.number().int().min(18).max(99).optional(),
  maxDistanceKm: z.number().int().min(1).max(5000).optional(),
  city: z.string().trim().max(100).optional(),
  bio: z.string().trim().max(600).optional(),
  interests: z.array(z.string().trim().max(40)).max(15).optional(),
  photos: z.array(z.string().trim().max(600)).max(6).optional(),
  hideAge: z.boolean().optional(),
  hideFromFriends: z.boolean().optional(),
  incognito: z.boolean().optional(),
  targetUserId: z.string().optional(),
  swipeAction: z.enum(['like', 'pass', 'super']).optional(),
  message: z.string().trim().max(400).optional(),
  block: z.boolean().optional(),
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

    if (body.action === 'enable') {
      await DatingProfile.updateOne({ userId: user._id }, { $set: { enabled: true } });
      return apiSuccess({ enabled: true });
    }

    if (body.action === 'save_profile') {
      const age = body.age ?? 21;
      const minAge = Math.max(18, Math.min(99, body.minAge ?? 18));
      const maxAge = Math.max(minAge, Math.min(99, body.maxAge ?? 55));
      await DatingProfile.updateOne(
        { userId: user._id },
        {
          $set: {
            enabled: true,
            age,
            gender: body.gender || 'other',
            interestedIn: body.interestedIn || 'everyone',
            minAge,
            maxAge,
            maxDistanceKm: body.maxDistanceKm ?? 100,
            city: body.city ?? user.city ?? '',
            bio: body.bio ?? user.bio ?? '',
            interests: body.interests || [],
            ...(Array.isArray(body.photos) ? { photos: body.photos.slice(0, 6) } : {}),
            hideAge: Boolean(body.hideAge),
            hideFromFriends: Boolean(body.hideFromFriends),
            incognito: Boolean(body.incognito),
          },
        },
        { upsert: true }
      );
      return apiSuccess({ saved: true });
    }

    if (body.action === 'rewind') {
      const lastPass = await DatingSwipe.findOne({
        swiperId: user._id,
        action: 'pass',
      }).sort({ createdAt: -1 });
      if (!lastPass) {
        return apiSuccess({ rewound: false });
      }
      const targetIdStr = String(lastPass.targetId);
      await DatingSwipe.deleteOne({ _id: lastPass._id });
      return apiSuccess({ rewound: true, targetUserId: targetIdStr });
    }

    if (body.action === 'unmatch') {
      if (!body.targetUserId || !Types.ObjectId.isValid(body.targetUserId)) {
        throw new ValidationError('Valid targetUserId is required.');
      }
      const targetObjId = new Types.ObjectId(body.targetUserId);
      await Promise.all([
        DatingSwipe.updateOne(
          { swiperId: user._id, targetId: targetObjId },
          { $set: { action: 'pass', isMatch: false, chatId: null } }
        ),
        DatingSwipe.updateOne(
          { swiperId: targetObjId, targetId: user._id },
          { $set: { isMatch: false, chatId: null } }
        ),
      ]);
      if (body.block) {
        await Block.updateOne(
          { blockerId: user._id, blockedId: targetObjId },
          { $setOnInsert: { blockerId: user._id, blockedId: targetObjId } },
          { upsert: true }
        );
      }
      return apiSuccess({ unmatched: true, blocked: Boolean(body.block) });
    }

    // swipe (like | pass | super) + optional direct icebreaker message
    if (!body.targetUserId || !Types.ObjectId.isValid(body.targetUserId) || !body.swipeAction) {
      throw new ValidationError('targetUserId and swipeAction are required.');
    }
    const targetObjId = new Types.ObjectId(body.targetUserId);
    const isPositive = body.swipeAction === 'like' || body.swipeAction === 'super';
    const note = (body.message || '').trim();

    const reciprocal = isPositive
      ? await DatingSwipe.findOne({
          swiperId: targetObjId,
          targetId: user._id,
          action: { $in: ['like', 'super'] },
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
          lastMessagePreview: note || "It's a match! Say hello.",
          lastActivity: new Date(),
        });
      }
      chatId = chat._id;
      reciprocal.isMatch = true;
      reciprocal.chatId = chatId;
      await reciprocal.save();

      if (note) {
        await Message.create({
          chatId,
          senderId: user._id,
          content: note,
          readBy: [user._id],
        });
        await Chat.updateOne(
          { _id: chatId },
          { $set: { lastMessagePreview: note.slice(0, 120), lastActivity: new Date() } }
        );
      }

      await dispatchNotification({
        recipientId: targetObjId,
        actorId: user._id,
        type: 'DATING_MATCH',
        category: 'important',
        title: "It's a Match!",
        message: `You and @${user.username} matched on Grovia Dating. Start chatting now!`,
        actionUrl: `/messenger/c/${String(chatId)}`,
      });
    } else if (body.swipeAction === 'super') {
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
      {
        $set: {
          action: body.swipeAction,
          message: note,
          isMatch,
          chatId,
        },
      },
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
