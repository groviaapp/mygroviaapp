import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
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
import { CommunityPage, PageFollow } from '@/models/Community';
import { Post } from '@/models/Post';
import { Media } from '@/models/Media';
import { encodeId } from '@/lib/hashids';
import { extractHashtags, extractMentions } from '@/lib/utils';
import { PostStatus, PostType, UserRole } from '@/types/enums';
import { getSerializedCommunityPosts } from '@/services/community-posts.service';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    await connectDB();
    const { slug } = await context.params;
    const authCtx = await getOptionalAuth(req);

    const page = await CommunityPage.findOne({ slug: slug.toLowerCase(), status: 'active' })
      .populate('ownerId', 'username firstName lastName avatar verified')
      .lean();
    if (!page) throw new NotFoundError('Page not found.');

    const [isFollowingDoc, posts] = await Promise.all([
      authCtx
        ? PageFollow.findOne({ pageId: page._id, userId: authCtx.user._id }).select('_id').lean()
        : null,
      getSerializedCommunityPosts({
        filter: { pageId: page._id },
        viewerId: authCtx?.user._id,
      }),
    ]);

    const ownerIdStr = String((page.ownerId as { _id?: unknown })?._id || page.ownerId);
    const isOwner = Boolean(authCtx && ownerIdStr === String(authCtx.user._id));
    const isAdmin = Boolean(
      authCtx &&
        (isOwner ||
          page.adminIds.some((id) => String(id) === String(authCtx.user._id)) ||
          authCtx.user.role === UserRole.ROOT ||
          authCtx.user.role === UserRole.ADMIN)
    );

    return apiSuccess({
      page: {
        id: String(page._id),
        name: page.name,
        slug: page.slug,
        category: page.category,
        description: page.description,
        avatar: page.avatar,
        cover: page.cover,
        website: page.website,
        location: page.location,
        verified: page.verified,
        followersCount: page.followersCount,
        postsCount: page.postsCount,
        owner: page.ownerId,
        isFollowing: Boolean(isFollowingDoc),
        isOwner,
        isAdmin,
        createdAt: page.createdAt,
      },
      posts,
    });
  } catch (err) {
    return apiError(err);
  }
}

const pageActionSchema = z.object({
  action: z.enum(['toggle_follow', 'publish_post']),
  content: z.string().trim().max(5000).optional(),
  mediaIds: z.array(z.string()).max(10).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { slug } = await context.params;
    const body = pageActionSchema.parse(await req.json());

    const page = await CommunityPage.findOne({ slug: slug.toLowerCase(), status: 'active' });
    if (!page) throw new NotFoundError('Page not found.');

    if (body.action === 'toggle_follow') {
      const existing = await PageFollow.findOne({ pageId: page._id, userId: user._id });
      if (existing) {
        await PageFollow.deleteOne({ _id: existing._id });
        const followersCount = await PageFollow.countDocuments({ pageId: page._id });
        page.followersCount = followersCount;
        await page.save();
        return apiSuccess({ following: false, followersCount });
      }
      await PageFollow.create({ pageId: page._id, userId: user._id });
      const followersCount = await PageFollow.countDocuments({ pageId: page._id });
      page.followersCount = followersCount;
      await page.save();
      return apiSuccess({ following: true, followersCount });
    }

    const canPost =
      String(page.ownerId) === String(user._id) ||
      page.adminIds.some((id) => String(id) === String(user._id)) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!canPost) {
      throw new ForbiddenError('Only page admins can publish posts on this page.');
    }

    const content = (body.content || '').trim();
    const validMediaIds = (body.mediaIds || []).filter((id) => Types.ObjectId.isValid(id));
    if (!content && validMediaIds.length === 0) {
      throw new ValidationError('Post content or media is required.');
    }

    const hashId = encodeId(Math.floor(Date.now() / 100) + Math.floor(Math.random() * 1000));
    const post = await Post.create({
      hashId,
      userId: user._id,
      pageId: page._id,
      content,
      hashtags: extractHashtags(content),
      mentions: extractMentions(content),
      status: PostStatus.ACTIVE,
      type: validMediaIds.length > 0 ? PostType.IMAGE : PostType.TEXT,
    });

    if (validMediaIds.length > 0) {
      await Media.updateMany(
        { _id: { $in: validMediaIds }, ownerId: user._id },
        { $set: { targetType: 'post', targetId: post._id } }
      );
    }

    page.postsCount = await Post.countDocuments({ pageId: page._id, status: PostStatus.ACTIVE });
    await page.save();

    return apiSuccess({ id: String(post._id), hashId: post.hashId }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}

const updatePageSchema = z.object({
  name: z.string().trim().min(3).max(120).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(2000).optional(),
  website: z.string().trim().max(300).optional(),
  location: z.string().trim().max(140).optional(),
  avatar: z.string().trim().optional(),
  cover: z.string().trim().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { slug } = await context.params;
    const body = updatePageSchema.parse(await req.json());

    const page = await CommunityPage.findOne({ slug: slug.toLowerCase() });
    if (!page) throw new NotFoundError('Page not found.');

    const isAllowed =
      String(page.ownerId) === String(user._id) ||
      page.adminIds.some((id) => String(id) === String(user._id)) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('You do not have permission to edit this page.');

    Object.assign(page, body);
    await page.save();
    return apiSuccess({ updated: true, slug: page.slug });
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

    const page = await CommunityPage.findOne({ slug: slug.toLowerCase() });
    if (!page) throw new NotFoundError('Page not found.');

    const isAllowed =
      String(page.ownerId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Only the page owner can delete this page.');

    await Promise.all([
      PageFollow.deleteMany({ pageId: page._id }),
      Post.updateMany({ pageId: page._id }, { $set: { pageId: null } }),
      CommunityPage.deleteOne({ _id: page._id }),
    ]);

    return apiSuccess({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
