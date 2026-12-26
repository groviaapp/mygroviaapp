import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import {
  apiError,
  apiSuccess,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/lib/api-response';
import { BlogArticle, BlogComment } from '@/models/Knowledge';
import { UserRole } from '@/types/enums';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    await connectDB();
    const { slug } = await context.params;
    const authCtx = await getOptionalAuth(req);

    const article = await BlogArticle.findOne({ slug: slug.toLowerCase() })
      .populate('authorId', 'username firstName lastName avatar verified bio')
      .lean();
    if (!article) throw new NotFoundError('Article not found.');

    const authorIdStr = String((article.authorId as { _id?: unknown })?._id || article.authorId);
    const isAuthor = Boolean(authCtx && String(authCtx.user._id) === authorIdStr);
    if (article.status === 'draft' && !isAuthor) {
      throw new NotFoundError('Article not found.');
    }

    await BlogArticle.updateOne({ _id: article._id }, { $inc: { viewsCount: 1 } });

    const comments = await BlogComment.find({ articleId: article._id })
      .sort({ createdAt: -1 })
      .limit(80)
      .populate('userId', 'username firstName lastName avatar verified')
      .lean();

    const likedByMe = Boolean(
      authCtx && article.likedBy?.some((uid) => String(uid) === String(authCtx.user._id))
    );

    return apiSuccess({
      article: {
        id: String(article._id),
        title: article.title,
        slug: article.slug,
        excerpt: article.excerpt,
        content: article.content,
        coverUrl: article.coverUrl,
        category: article.category,
        tags: article.tags,
        readingMinutes: article.readingMinutes,
        viewsCount: article.viewsCount + 1,
        likesCount: article.likesCount,
        commentsCount: article.commentsCount,
        status: article.status,
        author: article.authorId,
        isAuthor,
        likedByMe,
        createdAt: article.createdAt,
      },
      comments: comments.map((c) => ({
        id: String(c._id),
        content: c.content,
        user: c.userId,
        createdAt: c.createdAt,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

const blogActionSchema = z.object({
  action: z.enum(['toggle_like', 'comment']),
  content: z.string().trim().max(2000).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { slug } = await context.params;
    const body = blogActionSchema.parse(await req.json());

    const article = await BlogArticle.findOne({ slug: slug.toLowerCase() });
    if (!article) throw new NotFoundError('Article not found.');

    if (body.action === 'toggle_like') {
      const idx = article.likedBy.findIndex((id) => String(id) === String(user._id));
      let liked = false;
      if (idx >= 0) {
        article.likedBy.splice(idx, 1);
      } else {
        article.likedBy.push(user._id);
        liked = true;
      }
      article.likesCount = article.likedBy.length;
      await article.save();
      return apiSuccess({ liked, likesCount: article.likesCount });
    }

    const content = (body.content || '').trim();
    if (!content) throw new ValidationError('Comment cannot be empty.');
    const comment = await BlogComment.create({
      articleId: article._id,
      userId: user._id,
      content,
    });
    article.commentsCount = await BlogComment.countDocuments({ articleId: article._id });
    await article.save();

    return apiSuccess({ id: String(comment._id), commentsCount: article.commentsCount }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}

const patchBlogSchema = z.object({
  title: z.string().trim().min(4).max(200).optional(),
  excerpt: z.string().trim().max(400).optional(),
  content: z.string().trim().min(20).max(50000).optional(),
  category: z.string().trim().max(60).optional(),
  tags: z.array(z.string().trim().max(30)).max(10).optional(),
  coverUrl: z.string().trim().optional(),
  status: z.enum(['published', 'draft']).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { slug } = await context.params;
    const body = patchBlogSchema.parse(await req.json());

    const article = await BlogArticle.findOne({ slug: slug.toLowerCase() });
    if (!article) throw new NotFoundError('Article not found.');
    const isAllowed =
      String(article.authorId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Cannot edit this article.');

    if (body.title !== undefined) article.title = body.title;
    if (body.excerpt !== undefined) article.excerpt = body.excerpt;
    if (body.content !== undefined) {
      article.content = body.content;
      const wordCount = body.content.split(/\s+/).filter(Boolean).length;
      article.readingMinutes = Math.max(1, Math.round(wordCount / 200));
    }
    if (body.category !== undefined) article.category = body.category;
    if (body.tags !== undefined) {
      article.tags = body.tags.map((t) => t.replace(/^#/, '').toLowerCase()).filter(Boolean);
    }
    if (body.coverUrl !== undefined) article.coverUrl = body.coverUrl;
    if (body.status !== undefined) article.status = body.status;

    await article.save();
    return apiSuccess({ id: String(article._id), slug: article.slug, updated: true });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { slug } = await context.params;

    const article = await BlogArticle.findOne({ slug: slug.toLowerCase() });
    if (!article) throw new NotFoundError('Article not found.');

    const isAllowed =
      String(article.authorId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Cannot delete this article.');

    await Promise.all([
      BlogComment.deleteMany({ articleId: article._id }),
      BlogArticle.deleteOne({ _id: article._id }),
    ]);
    return apiSuccess({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
