import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess } from '@/lib/api-response';
import { ForumThread } from '@/models/Knowledge';
import { slugifyCommunityName } from '@/services/community-posts.service';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const tab = (searchParams.get('tab') || 'latest').trim().toLowerCase();
    const category = (searchParams.get('category') || '').trim();
    const q = (searchParams.get('q') || '').trim();
    const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit') || 30)));

    const filter: Record<string, unknown> = {};
    if (tab === 'mine') {
      if (!authCtx) return apiSuccess([]);
      filter.authorId = authCtx.user._id;
    }
    if (category && category !== 'all') {
      filter.category = new RegExp(`^${category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: re }, { content: re }, { tags: re }];
    }

    const sortSpec: Record<string, 1 | -1> =
      tab === 'popular'
        ? { isPinned: -1, repliesCount: -1, viewsCount: -1 }
        : { isPinned: -1, lastReplyAt: -1, createdAt: -1 };

    const threads = await ForumThread.find(filter)
      .sort(sortSpec)
      .limit(limit)
      .populate('authorId', 'username firstName lastName avatar verified')
      .lean();

    return apiSuccess(
      threads.map((t) => ({
        id: String(t._id),
        title: t.title,
        slug: t.slug,
        category: t.category,
        excerpt: t.content.slice(0, 180),
        tags: t.tags,
        isPinned: t.isPinned,
        isLocked: t.isLocked,
        viewsCount: t.viewsCount,
        repliesCount: t.repliesCount,
        lastReplyAt: t.lastReplyAt,
        author: t.authorId,
        createdAt: t.createdAt,
      }))
    );
  } catch (err) {
    return apiError(err);
  }
}

const createThreadSchema = z.object({
  title: z.string().trim().min(5, 'Topic title must be at least 5 characters.').max(200),
  category: z.string().trim().max(60).default('General'),
  content: z.string().trim().min(10, 'Details must be at least 10 characters.').max(20000),
  tags: z.array(z.string().trim().max(30)).max(8).default([]),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = createThreadSchema.parse(await req.json());

    let slug = slugifyCommunityName(body.title);
    if (await ForumThread.exists({ slug })) {
      slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const thread = await ForumThread.create({
      authorId: user._id,
      title: body.title,
      slug,
      category: body.category || 'General',
      content: body.content,
      tags: body.tags.map((t) => t.replace(/^#/, '').toLowerCase()).filter(Boolean),
      lastReplyAt: new Date(),
    });

    return apiSuccess({ id: String(thread._id), slug: thread.slug }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
