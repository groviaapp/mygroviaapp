import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess } from '@/lib/api-response';
import { BlogArticle } from '@/models/Knowledge';
import { slugifyCommunityName } from '@/services/community-posts.service';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const tab = (searchParams.get('tab') || 'all').trim().toLowerCase();
    const category = (searchParams.get('category') || '').trim();
    const q = (searchParams.get('q') || '').trim();
    const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit') || 30)));

    const filter: Record<string, unknown> = { status: 'published' };
    if (tab === 'mine') {
      if (!authCtx) return apiSuccess([]);
      filter.authorId = authCtx.user._id;
      delete filter.status;
    }
    if (category && category !== 'all') {
      filter.category = new RegExp(`^${category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: re }, { excerpt: re }, { content: re }, { tags: re }];
    }

    const articles = await BlogArticle.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('authorId', 'username firstName lastName avatar verified')
      .lean();

    return apiSuccess(
      articles.map((a) => ({
        id: String(a._id),
        title: a.title,
        slug: a.slug,
        excerpt: a.excerpt || a.content.slice(0, 180),
        coverUrl: a.coverUrl,
        category: a.category,
        tags: a.tags,
        readingMinutes: a.readingMinutes,
        viewsCount: a.viewsCount,
        likesCount: a.likesCount,
        commentsCount: a.commentsCount,
        status: a.status,
        author: a.authorId,
        isAuthor: Boolean(
          authCtx &&
            String((a.authorId as { _id?: unknown })?._id || a.authorId) === String(authCtx.user._id)
        ),
        createdAt: a.createdAt,
      }))
    );
  } catch (err) {
    return apiError(err);
  }
}

const createBlogSchema = z.object({
  title: z.string().trim().min(4, 'Title must be at least 4 characters.').max(200),
  excerpt: z.string().trim().max(400).optional(),
  content: z.string().trim().min(20, 'Article content must be at least 20 characters.').max(50000),
  category: z.string().trim().max(60).default('General'),
  tags: z.array(z.string().trim().max(30)).max(10).default([]),
  coverUrl: z.string().trim().optional(),
  status: z.enum(['published', 'draft']).default('published'),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = createBlogSchema.parse(await req.json());

    let slug = slugifyCommunityName(body.title);
    if (await BlogArticle.exists({ slug })) {
      slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const wordCount = body.content.split(/\s+/).filter(Boolean).length;
    const readingMinutes = Math.max(1, Math.round(wordCount / 200));

    const article = await BlogArticle.create({
      authorId: user._id,
      title: body.title,
      slug,
      excerpt: body.excerpt?.trim() || body.content.replace(/\s+/g, ' ').slice(0, 200),
      content: body.content,
      category: body.category || 'General',
      tags: body.tags.map((t) => t.replace(/^#/, '').toLowerCase()).filter(Boolean),
      coverUrl: body.coverUrl || '',
      readingMinutes,
      status: body.status,
    });

    return apiSuccess({ id: String(article._id), slug: article.slug }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
