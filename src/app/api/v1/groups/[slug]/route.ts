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
import { CommunityGroup, CommunityGroupMember } from '@/models/Community';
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

    const group = await CommunityGroup.findOne({ slug: slug.toLowerCase(), status: 'active' })
      .populate('ownerId', 'username firstName lastName avatar verified')
      .lean();
    if (!group) throw new NotFoundError('Group not found.');

    const myMembership = authCtx
      ? await CommunityGroupMember.findOne({ groupId: group._id, userId: authCtx.user._id }).lean()
      : null;

    const isOwner = Boolean(
      authCtx &&
        String((group.ownerId as { _id?: unknown })?._id || group.ownerId) ===
          String(authCtx.user._id)
    );
    const isAdmin = Boolean(
      authCtx &&
        (isOwner ||
          myMembership?.role === 'admin' ||
          myMembership?.role === 'moderator' ||
          authCtx.user.role === UserRole.ROOT ||
          authCtx.user.role === UserRole.ADMIN)
    );
    const isMember = myMembership?.status === 'active' || isAdmin;
    const canViewFeed = group.privacy === 'public' || isMember;

    const [posts, members, pendingRequests] = await Promise.all([
      canViewFeed
        ? getSerializedCommunityPosts({
            filter: { groupId: group._id },
            viewerId: authCtx?.user._id,
          })
        : Promise.resolve([]),
      canViewFeed
        ? CommunityGroupMember.find({ groupId: group._id, status: 'active' })
            .sort({ createdAt: 1 })
            .limit(60)
            .populate('userId', 'username firstName lastName avatar verified caption')
            .lean()
        : Promise.resolve([]),
      isAdmin
        ? CommunityGroupMember.find({ groupId: group._id, status: 'pending' })
            .sort({ createdAt: 1 })
            .limit(40)
            .populate('userId', 'username firstName lastName avatar verified')
            .lean()
        : Promise.resolve([]),
    ]);

    return apiSuccess({
      group: {
        id: String(group._id),
        name: group.name,
        slug: group.slug,
        category: group.category,
        description: group.description,
        avatar: group.avatar,
        cover: group.cover,
        privacy: group.privacy,
        location: group.location,
        verified: group.verified,
        linkedChatId: group.linkedChatId ? String(group.linkedChatId) : null,
        membersCount: group.membersCount,
        postsCount: group.postsCount,
        owner: group.ownerId,
        membershipStatus: myMembership?.status || null,
        membershipRole: myMembership?.role || null,
        isOwner,
        isAdmin,
        isMember,
        canViewFeed,
        createdAt: group.createdAt,
      },
      posts,
      members: members.map((m) => ({
        id: String(m._id),
        role: m.role,
        joinedAt: m.createdAt,
        user: m.userId,
      })),
      pendingRequests: pendingRequests.map((m) => ({
        id: String(m._id),
        requestedAt: m.createdAt,
        user: m.userId,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

const groupActionSchema = z.object({
  action: z.enum(['join', 'leave', 'approve_member', 'reject_member', 'publish_post']),
  memberUserId: z.string().optional(),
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
    const body = groupActionSchema.parse(await req.json());

    const group = await CommunityGroup.findOne({ slug: slug.toLowerCase(), status: 'active' });
    if (!group) throw new NotFoundError('Group not found.');

    const myMembership = await CommunityGroupMember.findOne({
      groupId: group._id,
      userId: user._id,
    });
    const isAdmin =
      String(group.ownerId) === String(user._id) ||
      myMembership?.role === 'admin' ||
      myMembership?.role === 'moderator' ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;

    if (body.action === 'join') {
      if (myMembership?.status === 'banned') {
        throw new ForbiddenError('You are not permitted to join this group.');
      }
      if (myMembership?.status === 'active') {
        return apiSuccess({ status: 'active', membersCount: group.membersCount });
      }
      const nextStatus = group.privacy === 'public' ? 'active' : 'pending';
      await CommunityGroupMember.updateOne(
        { groupId: group._id, userId: user._id },
        { $set: { role: 'member', status: nextStatus } },
        { upsert: true }
      );
      group.membersCount = await CommunityGroupMember.countDocuments({
        groupId: group._id,
        status: 'active',
      });
      await group.save();
      return apiSuccess({ status: nextStatus, membersCount: group.membersCount });
    }

    if (body.action === 'leave') {
      if (String(group.ownerId) === String(user._id)) {
        throw new ValidationError('Group owner cannot leave. Delete the group instead.');
      }
      await CommunityGroupMember.deleteOne({ groupId: group._id, userId: user._id });
      group.membersCount = await CommunityGroupMember.countDocuments({
        groupId: group._id,
        status: 'active',
      });
      await group.save();
      return apiSuccess({ status: null, membersCount: group.membersCount });
    }

    if (body.action === 'approve_member' || body.action === 'reject_member') {
      if (!isAdmin) throw new ForbiddenError('Only group admins can review join requests.');
      if (!body.memberUserId || !Types.ObjectId.isValid(body.memberUserId)) {
        throw new ValidationError('Valid memberUserId is required.');
      }
      if (body.action === 'approve_member') {
        await CommunityGroupMember.updateOne(
          { groupId: group._id, userId: body.memberUserId },
          { $set: { status: 'active' } }
        );
      } else {
        await CommunityGroupMember.deleteOne({
          groupId: group._id,
          userId: body.memberUserId,
          status: 'pending',
        });
      }
      group.membersCount = await CommunityGroupMember.countDocuments({
        groupId: group._id,
        status: 'active',
      });
      await group.save();
      return apiSuccess({ updated: true, membersCount: group.membersCount });
    }

    // publish_post
    const isMember = myMembership?.status === 'active' || isAdmin;
    if (!isMember) {
      throw new ForbiddenError('Join this group before posting.');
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
      groupId: group._id,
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

    group.postsCount = await Post.countDocuments({ groupId: group._id, status: PostStatus.ACTIVE });
    await group.save();

    return apiSuccess({ id: String(post._id), hashId: post.hashId }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}

const patchGroupSchema = z.object({
  name: z.string().trim().min(3).max(140).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(2000).optional(),
  privacy: z.enum(['public', 'closed', 'secret']).optional(),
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
    const body = patchGroupSchema.parse(await req.json());

    const group = await CommunityGroup.findOne({ slug: slug.toLowerCase(), status: 'active' });
    if (!group) throw new NotFoundError('Group not found.');

    const myMembership = await CommunityGroupMember.findOne({
      groupId: group._id,
      userId: user._id,
    }).lean();
    const isAllowed =
      String(group.ownerId) === String(user._id) ||
      myMembership?.role === 'admin' ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Only group admins can edit this group.');

    if (body.name !== undefined) group.name = body.name;
    if (body.category !== undefined) group.category = body.category;
    if (body.description !== undefined) group.description = body.description;
    if (body.privacy !== undefined) group.privacy = body.privacy;
    if (body.location !== undefined) group.location = body.location;
    if (body.avatar !== undefined) group.avatar = body.avatar;
    if (body.cover !== undefined) group.cover = body.cover;

    await group.save();
    return apiSuccess({ id: String(group._id), slug: group.slug, updated: true });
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
    const group = await CommunityGroup.findOne({ slug: slug.toLowerCase() });
    if (!group) throw new NotFoundError('Group not found.');

    const isAllowed =
      String(group.ownerId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Only the group owner can delete this group.');

    await Promise.all([
      CommunityGroupMember.deleteMany({ groupId: group._id }),
      Post.updateMany({ groupId: group._id }, { $set: { groupId: null } }),
      CommunityGroup.deleteOne({ _id: group._id }),
    ]);

    return apiSuccess({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
