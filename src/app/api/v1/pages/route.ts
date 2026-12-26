import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess } from '@/lib/api-response';
import { CommunityPage, PageFollow } from '@/models/Community';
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

    const filter: Record<string, unknown> = { status: 'active' };
    const andClauses: Record<string, unknown>[] = [];
    if (category && category !== 'all') {
      filter.category = new RegExp(`^${category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      andClauses.push({ $or: [{ name: re }, { description: re }, { category: re }, { location: re }] });
    }

    let followedIds = new Set<string>();
    if (authCtx) {
      const follows = await PageFollow.find({ userId: authCtx.user._id })
        .select('pageId')
        .lean();
      followedIds = new Set(follows.map((f) => String(f.pageId)));

      if (tab === 'mine') {
        andClauses.push({ $or: [{ ownerId: authCtx.user._id }, { adminIds: authCtx.user._id }] });
      } else if (tab === 'following') {
        filter._id = { $in: Array.from(followedIds) };
      }
    } else if (tab === 'mine' || tab === 'following') {
      return apiSuccess([]);
    }

    if (andClauses.length > 0) {
      filter.$and = andClauses;
    }

    const pages = await CommunityPage.find(filter)
      .sort({ verified: -1, followersCount: -1, createdAt: -1 })
      .limit(limit)
      .populate('ownerId', 'username firstName lastName avatar verified')
      .lean();

    return apiSuccess(
      pages.map((p) => ({
        id: String(p._id),
        name: p.name,
        slug: p.slug,
        category: p.category,
        description: p.description,
        avatar: p.avatar,
        cover: p.cover,
        website: p.website,
        location: p.location,
        verified: p.verified,
        followersCount: p.followersCount,
        postsCount: p.postsCount,
        owner: p.ownerId,
        isFollowing: followedIds.has(String(p._id)),
        isOwner: Boolean(authCtx && String((p.ownerId as { _id?: unknown })?._id || p.ownerId) === String(authCtx.user._id)),
        createdAt: p.createdAt,
      }))
    );
  } catch (err) {
    return apiError(err);
  }
}

const createPageSchema = z.object({
  name: z.string().trim().min(3, 'Page name must be at least 3 characters.').max(120),
  category: z.string().trim().min(1).max(60).default('General'),
  description: z.string().trim().max(2000).default(''),
  website: z.string().trim().max(300).optional(),
  location: z.string().trim().max(140).optional(),
  avatar: z.string().trim().optional(),
  cover: z.string().trim().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = createPageSchema.parse(await req.json());

    let slug = slugifyCommunityName(body.name);
    const conflict = await CommunityPage.exists({ slug });
    if (conflict) {
      slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const page = await CommunityPage.create({
      ownerId: user._id,
      adminIds: [user._id],
      name: body.name,
      slug,
      category: body.category || 'General',
      description: body.description || '',
      website: body.website || '',
      location: body.location || '',
      avatar: body.avatar || '/assets/avatars/default-avatar.png',
      cover: body.cover || '/assets/covers/default-cover.png',
      followersCount: 1,
    });

    await PageFollow.updateOne(
      { pageId: page._id, userId: user._id },
      { $setOnInsert: { pageId: page._id, userId: user._id } },
      { upsert: true }
    );

    return apiSuccess({ id: String(page._id), slug: page.slug }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
