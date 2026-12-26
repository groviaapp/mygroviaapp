import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { connectDB } from '@/lib/db';
import { getOptionalAuth } from '@/lib/auth/session';
import { apiError, apiSuccess } from '@/lib/api-response';
import { Chat } from '@/models/Messaging';
import { Follow } from '@/models/SocialGraph';
import { User } from '@/models/User';
import { ChatType, FollowStatus, UserStatus } from '@/types/enums';
import { getBlockedUserIdsFor } from '@/services/relations.service';
import { resolveMediaUrl } from '@/lib/media-url';

const ONLINE_WINDOW_MS = 5 * 60_000;

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    if (!authCtx) {
      return apiSuccess([]);
    }

    const meId = authCtx.user._id;
    const meIdStr = String(meId);

    const [directChats, follows, blockedIds] = await Promise.all([
      Chat.find({
        type: ChatType.DIRECT,
        'participants.userId': meId,
      })
        .sort({ lastActivity: -1 })
        .limit(24)
        .select('_id participants lastActivity')
        .lean(),
      Follow.find({
        followerId: meId,
        status: FollowStatus.FOLLOWING,
      })
        .sort({ createdAt: -1 })
        .limit(30)
        .select('followingId')
        .lean(),
      getBlockedUserIdsFor(meIdStr),
    ]);

    const blockedSet = new Set(blockedIds.map((id) => String(id)));
    const chatByUserId = new Map<string, { chatId: string; lastActivity: number }>();
    const orderedIds: string[] = [];
    const seen = new Set<string>([meIdStr]);

    for (const chat of directChats) {
      const other = (chat.participants || []).find((p) => String(p?.userId) !== meIdStr);
      if (!other?.userId) continue;
      const oid = String(other.userId);
      if (blockedSet.has(oid) || seen.has(oid)) continue;
      seen.add(oid);
      orderedIds.push(oid);
      chatByUserId.set(oid, {
        chatId: String(chat._id),
        lastActivity: chat.lastActivity ? new Date(chat.lastActivity).getTime() : 0,
      });
    }

    for (const f of follows) {
      const oid = String(f.followingId);
      if (blockedSet.has(oid) || seen.has(oid)) continue;
      seen.add(oid);
      orderedIds.push(oid);
    }

    const validObjectIds = orderedIds
      .slice(0, 32)
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));

    let users =
      validObjectIds.length > 0
        ? await User.find({
            _id: { $in: validObjectIds },
            deletedAt: null,
            status: UserStatus.ACTIVE,
          })
            .select('username firstName lastName avatar verified lastActive')
            .lean()
        : [];

    // Supplement with recently active community members if user has few contacts yet
    if (users.length < 8) {
      const excludeOids = [
        meId,
        ...Array.from(blockedSet)
          .filter((id) => Types.ObjectId.isValid(id))
          .map((id) => new Types.ObjectId(id)),
        ...users.map((u) => u._id),
      ];
      const extras = await User.find({
        _id: { $nin: excludeOids },
        deletedAt: null,
        status: UserStatus.ACTIVE,
      })
        .sort({ lastActive: -1, followersCount: -1 })
        .limit(12 - users.length)
        .select('username firstName lastName avatar verified lastActive')
        .lean();
      users = [...users, ...extras];
    }

    const nowMs = Date.now();
    const mapped = users.map((u) => {
      const uid = String(u._id);
      const lastActiveMs = u.lastActive ? new Date(u.lastActive).getTime() : 0;
      const isOnline = Boolean(lastActiveMs && nowMs - lastActiveMs <= ONLINE_WINDOW_MS);
      const chatInfo = chatByUserId.get(uid);
      return {
        id: uid,
        username: u.username,
        firstName: u.firstName || '',
        lastName: u.lastName || '',
        avatar: resolveMediaUrl(u.avatar) || '/assets/avatars/default-avatar.png',
        verified: Boolean(u.verified),
        isOnline,
        lastActive: u.lastActive ? new Date(u.lastActive).toISOString() : null,
        chatId: chatInfo?.chatId || null,
        _sortChatTs: chatInfo?.lastActivity || 0,
        _sortActiveTs: lastActiveMs,
      };
    });

    mapped.sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      if (a._sortChatTs !== b._sortChatTs) return b._sortChatTs - a._sortChatTs;
      return b._sortActiveTs - a._sortActiveTs;
    });

    return apiSuccess(
      mapped.slice(0, 24).map(({ _sortChatTs: _c, _sortActiveTs: _a, ...item }) => item)
    );
  } catch (err) {
    return apiError(err);
  }
}
