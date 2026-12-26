import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess } from '@/lib/api-response';
import { CommunityGroup, CommunityGroupMember } from '@/models/Community';
import { slugifyCommunityName } from '@/services/community-posts.service';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const tab = (searchParams.get('tab') || 'discover').trim().toLowerCase();
    const category = (searchParams.get('category') || '').trim();
    const q = (searchParams.get('q') || '').trim();
    const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit') || 30)));

    const membershipMap = new Map<string, { role: string; status: string }>();
    if (authCtx) {
      const memberships = await CommunityGroupMember.find({ userId: authCtx.user._id })
        .select('groupId role status')
        .lean();
      for (const m of memberships) {
        membershipMap.set(String(m.groupId), { role: m.role, status: m.status });
      }
    }

    const filter: Record<string, unknown> = { status: 'active' };
    if (tab === 'joined') {
      if (!authCtx) return apiSuccess([]);
      const joinedIds = Array.from(membershipMap.entries())
        .filter(([, m]) => m.status === 'active')
        .map(([gid]) => gid);
      filter._id = { $in: joinedIds };
    } else if (tab === 'mine') {
      if (!authCtx) return apiSuccess([]);
      filter.ownerId = authCtx.user._id;
    } else {
      // Hide secret groups unless user is already a member
      const memberGroupIds = Array.from(membershipMap.keys());
      filter.$or = [
        { privacy: { $ne: 'secret' } },
        ...(memberGroupIds.length > 0 ? [{ _id: { $in: memberGroupIds } }] : []),
      ];
    }

    if (category && category !== 'all') {
      filter.category = new RegExp(`^${category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$and = [
        ...(Array.isArray(filter.$and) ? filter.$and : []),
        { $or: [{ name: re }, { description: re }, { category: re }, { location: re }] },
      ];
    }

    const groups = await CommunityGroup.find(filter)
      .sort({ verified: -1, membersCount: -1, createdAt: -1 })
      .limit(limit)
      .populate('ownerId', 'username firstName lastName avatar verified')
      .lean();

    return apiSuccess(
      groups.map((g) => {
        const mem = membershipMap.get(String(g._id));
        return {
          id: String(g._id),
          name: g.name,
          slug: g.slug,
          category: g.category,
          description: g.description,
          avatar: g.avatar,
          cover: g.cover,
          privacy: g.privacy,
          location: g.location,
          verified: g.verified,
          linkedChatId: g.linkedChatId ? String(g.linkedChatId) : null,
          membersCount: g.membersCount,
          postsCount: g.postsCount,
          owner: g.ownerId,
          membershipStatus: mem?.status || null,
          membershipRole: mem?.role || null,
          isOwner: Boolean(
            authCtx &&
              String((g.ownerId as { _id?: unknown })?._id || g.ownerId) === String(authCtx.user._id)
          ),
          createdAt: g.createdAt,
        };
      })
    );
  } catch (err) {
    return apiError(err);
  }
}

const createGroupSchema = z.object({
  name: z.string().trim().min(3, 'Group name must be at least 3 characters.').max(140),
  category: z.string().trim().min(1).max(60).default('General'),
  description: z.string().trim().max(2000).default(''),
  privacy: z.enum(['public', 'closed', 'secret']).default('public'),
  location: z.string().trim().max(140).optional(),
  avatar: z.string().trim().optional(),
  cover: z.string().trim().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = createGroupSchema.parse(await req.json());

    let slug = slugifyCommunityName(body.name);
    if (await CommunityGroup.exists({ slug })) {
      slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const group = await CommunityGroup.create({
      ownerId: user._id,
      name: body.name,
      slug,
      category: body.category || 'General',
      description: body.description || '',
      privacy: body.privacy,
      location: body.location || '',
      avatar: body.avatar || '/assets/avatars/presets/avatar-h2mjRO.png',
      cover: body.cover || '/assets/covers/default-cover.png',
      membersCount: 1,
    });

    await CommunityGroupMember.create({
      groupId: group._id,
      userId: user._id,
      role: 'owner',
      status: 'active',
    });

    return apiSuccess({ id: String(group._id), slug: group.slug }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
