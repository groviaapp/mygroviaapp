import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { getOptionalAuth } from '@/lib/auth/session';
import { apiError, apiSuccess } from '@/lib/api-response';
import { User } from '@/models/User';
import { Follow } from '@/models/SocialGraph';
import { FollowStatus, UserStatus } from '@/types/enums';
import { getBlockedUserIdsFor } from '@/services/relations.service';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim();
    const filter = (searchParams.get('filter') || 'suggested').trim().toLowerCase();
    const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit') || 30)));

    let excludedIds: string[] = [];
    let followingSet = new Set<string>();
    const mutualCounts = new Map<string, number>();

    if (authCtx) {
      const myId = String(authCtx.user._id);
      const [blockedIds, myFollows] = await Promise.all([
        getBlockedUserIdsFor(myId),
        Follow.find({ followerId: authCtx.user._id, status: FollowStatus.FOLLOWING })
          .select('followingId')
          .lean(),
      ]);
      followingSet = new Set(myFollows.map((f) => String(f.followingId)));
      excludedIds = [myId, ...blockedIds.map((id) => String(id))];

      // Compute mutual connections (friends-of-friends)
      if (myFollows.length > 0) {
        const secondHop = await Follow.find({
          followerId: { $in: myFollows.map((f) => f.followingId) },
          status: FollowStatus.FOLLOWING,
        })
          .select('followingId')
          .limit(300)
          .lean();
        for (const row of secondHop) {
          const cid = String(row.followingId);
          if (cid !== myId && !followingSet.has(cid)) {
            mutualCounts.set(cid, (mutualCounts.get(cid) || 0) + 1);
          }
        }
      }
    }

    const query: Record<string, unknown> = {
      deletedAt: null,
      status: UserStatus.ACTIVE,
      ...(excludedIds.length > 0 ? { _id: { $nin: excludedIds } } : {}),
    };

    if (filter === 'verified') {
      query.verified = true;
    } else if (filter === 'suggested' && followingSet.size > 0 && !q) {
      query._id = { $nin: [...excludedIds, ...Array.from(followingSet)] };
    }

    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [
        { username: re },
        { firstName: re },
        { lastName: re },
        { caption: re },
        { city: re },
        { country: re },
      ];
    }

    const users = await User.find(query)
      .sort({ verified: -1, followersCount: -1, createdAt: -1 })
      .limit(limit)
      .select('username firstName lastName avatar caption bio city country verified followersCount publicationsCount')
      .lean();

    const mapped = users.map((u) => ({
      id: String(u._id),
      username: u.username,
      firstName: u.firstName,
      lastName: u.lastName,
      avatar: u.avatar,
      caption: u.caption,
      bio: u.bio,
      location: [u.city, u.country].filter(Boolean).join(', '),
      verified: Boolean(u.verified),
      followersCount: Number(u.followersCount || 0),
      publicationsCount: Number(u.publicationsCount || 0),
      mutualCount: mutualCounts.get(String(u._id)) || 0,
      isFollowing: followingSet.has(String(u._id)),
    }));

    if (filter === 'suggested' && !q) {
      mapped.sort((a, b) => b.mutualCount - a.mutualCount || b.followersCount - a.followersCount);
    }

    return apiSuccess(mapped);
  } catch (err) {
    return apiError(err);
  }
}
