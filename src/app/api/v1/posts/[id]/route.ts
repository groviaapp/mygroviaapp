import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, ForbiddenError, NotFoundError } from '@/lib/api-response';
import { Bookmark, Comment, Post, Reaction } from '@/models/Post';
import { HiddenPost, PostUnlock } from '@/models/RichMedia';
import { CommunityGroup, CommunityPage } from '@/models/Community';
import { CreatorSubscription } from '@/models/Finance';
import { Media } from '@/models/Media';
import { User } from '@/models/User';
import { UserRole } from '@/types/enums';
import { isObjectIdLike } from '@/lib/hashids';
import { deleteMediaRecord, serializeMedia } from '@/services/media.service';
import { extractHashtags, extractMentions } from '@/lib/utils';
import { publishFeedRealtimeEvent, publishPostRealtimeEvent } from '@/lib/firebase/realtime';

async function findPostByIdOrHash(idOrHash: string) {
  return Post.findOne(isObjectIdLike(idOrHash) ? { _id: idOrHash } : { hashId: idOrHash });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const { id } = await context.params;
    const authCtx = await getOptionalAuth(req);

    const post = await findPostByIdOrHash(id);
    if (!post) throw new NotFoundError('Publication not found.');

    await Post.updateOne({ _id: post._id }, { $inc: { viewsCount: 1 } });

    const [author, mediaRows, userReactions, bookmarked, reposted, rawQuotedPost] = await Promise.all([
      User.findById(post.userId).select('username firstName lastName avatar verified type').lean(),
      Media.find({ targetType: 'post', targetId: post._id }).sort({ order: 1 }).lean(),
      authCtx
        ? Reaction.find({ targetType: 'post', targetId: post._id, userId: authCtx.user._id }).lean()
        : [],
      authCtx
        ? Bookmark.exists({ userId: authCtx.user._id, targetType: 'post', targetId: post._id })
        : false,
      authCtx
        ? Post.exists({
          userId: authCtx.user._id,
          quotePostId: post._id,
          isQuoting: true,
          content: '',
        })
        : false,
      post.quotePostId
        ? Post.findById(post.quotePostId)
          .populate('userId', 'username firstName lastName avatar verified')
          .lean()
        : null,
    ]);

    let quotedPostPayload: Record<string, unknown> | null = null;
    if (rawQuotedPost) {
      const quotedMediaRows = await Media.find({
        targetType: 'post',
        targetId: rawQuotedPost._id,
      })
        .sort({ order: 1 })
        .lean();
      quotedPostPayload = {
        ...rawQuotedPost,
        id: String(rawQuotedPost._id),
        media: quotedMediaRows.map((m) => serializeMedia(m as never)),
      };
    }

    const postObj = post.toObject();
    const isAuthorViewer = Boolean(authCtx && String(authCtx.user._id) === String(post.userId));
    const isPaidPost = Boolean(postObj.isPaid && Number(postObj.price || 0) > 0);
    const isSubOnly = Boolean(postObj.subscribersOnly);

    const [unlockedDoc, activeSubDoc] = await Promise.all([
      authCtx && isPaidPost && !isAuthorViewer
        ? PostUnlock.exists({ userId: authCtx.user._id, postId: post._id })
        : false,
      authCtx && isSubOnly && !isAuthorViewer
        ? CreatorSubscription.exists({
            creatorId: post.userId,
            subscriberId: authCtx.user._id,
            status: 'active',
            currentPeriodEnd: { $gt: new Date() },
          })
        : false,
    ]);

    const viewerHasAccess =
      (!isPaidPost || isAuthorViewer || Boolean(unlockedDoc)) &&
      (!isSubOnly || isAuthorViewer || Boolean(activeSubDoc));
    const isLocked = !viewerHasAccess;
    const reactionsCount = Array.isArray(postObj.reactionSummary)
      ? postObj.reactionSummary.reduce((sum, r) => sum + ((r as { count?: number }).count || 0), 0)
      : 0;
    const rawPollChoices = Array.isArray(postObj.poll?.choices) ? postObj.poll.choices : [];
    const pollTotal = rawPollChoices.reduce(
      (sum, c) => sum + Number((c as { votesCount?: number }).votesCount || 0),
      0
    );
    const normalizedPoll = postObj.poll
      ? {
        choices: rawPollChoices.map((c, idx) => {
          const votesCount = Number((c as { votesCount?: number }).votesCount || 0);
          return {
            id: String((c as { id?: string }).id || `c_${idx}`),
            text: String((c as { text?: string }).text || ''),
            votesCount,
            percentage: pollTotal > 0 ? Math.round((votesCount / pollTotal) * 100) : 0,
          };
        }),
        voterIds: Array.isArray(postObj.poll.voterIds)
          ? postObj.poll.voterIds.map((v) => String(v))
          : [],
        votesByUser:
          postObj.poll.votesByUser && typeof postObj.poll.votesByUser === 'object'
            ? { ...(postObj.poll.votesByUser as Record<string, string>) }
            : {},
        isAnonymous: Boolean(postObj.poll.isAnonymous),
        isCancellable: postObj.poll.isCancellable !== false,
        expiresAt: postObj.poll.expiresAt || null,
        totalVotes: pollTotal,
      }
      : undefined;

    return apiSuccess({
      ...postObj,
      id: String(post._id),
      author,
      content: isLocked ? '' : postObj.content,
      quotePostId: isLocked ? null : quotedPostPayload,
      media: isLocked ? [] : mediaRows.map((m) => serializeMedia(m as never)),
      viewerReactions: userReactions.map((r) => r.unifiedId),
      isBookmarked: Boolean(bookmarked),
      viewerReposted: Boolean(reposted),
      reactionsCount,
      isLocked,
      viewerHasAccess,
      ...(normalizedPoll && !isLocked ? { poll: normalizedPoll } : {}),
    });
  } catch (err) {
    return apiError(err);
  }
}

const patchPostSchema = z.object({
  content: z.string().max(10000).optional(),
  title: z.string().max(160).optional(),
  location: z.string().max(160).optional(),
  audience: z.enum(['public', 'followers', 'only_me']).optional(),
  commentsDisabled: z.boolean().optional(),
  isSensitive: z.boolean().optional(),
  profilePinned: z.boolean().optional(),
  globalPinned: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const { user } = await requireAuth(req);
    const { id } = await context.params;
    const body = patchPostSchema.parse(await req.json());
    const post = await findPostByIdOrHash(id);
    if (!post) throw new NotFoundError('Publication not found.');

    const isOwner = String(post.userId) === String(user._id);
    const isAdmin = user.role === UserRole.ROOT || user.role === UserRole.ADMIN;
    if (!isOwner && !isAdmin) throw new ForbiddenError('Cannot modify this publication.');

    if (body.globalPinned !== undefined && !isAdmin) {
      throw new ForbiddenError('Only administrators can globally pin publications.');
    }

    if (body.content !== undefined) {
      post.content = body.content;
      post.hashtags = extractHashtags(body.content);
      post.mentions = extractMentions(body.content);
      post.edited = true;
    }
    if (body.title !== undefined) {
      post.title = body.title;
      post.edited = true;
    }
    if (body.location !== undefined) post.location = body.location;
    if (body.audience !== undefined) post.audience = body.audience;
    if (body.commentsDisabled !== undefined) post.commentsDisabled = body.commentsDisabled;
    if (body.isSensitive !== undefined) post.isSensitive = body.isSensitive;
    if (body.profilePinned !== undefined) post.profilePinned = body.profilePinned;
    if (body.globalPinned !== undefined) post.globalPinned = body.globalPinned;

    await post.save();
    publishPostRealtimeEvent(String(post._id), 'post_updated', {});
    return apiSuccess({
      id: String(post._id),
      updated: true,
      content: post.content,
      title: post.title,
      location: post.location,
      audience: post.audience,
      commentsDisabled: post.commentsDisabled,
      isSensitive: post.isSensitive,
      profilePinned: post.profilePinned,
      edited: post.edited,
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const { user } = await requireAuth(req);
    const { id } = await context.params;
    const post = await findPostByIdOrHash(id);
    if (!post) throw new NotFoundError('Publication not found.');

    const isOwner = String(post.userId) === String(user._id);
    const isAdmin =
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN ||
      user.role === UserRole.MODERATOR;
    if (!isOwner && !isAdmin) throw new ForbiddenError('Cannot delete this publication.');

    const mediaRows = await Media.find({ targetType: 'post', targetId: post._id }).select('_id').lean();
    if (mediaRows.length > 0) {
      await Promise.allSettled(mediaRows.map((m) => deleteMediaRecord(String(m._id))));
    }

    await Promise.allSettled([
      Comment.deleteMany({ postId: post._id }),
      Reaction.deleteMany({ targetType: 'post', targetId: post._id }),
      Bookmark.deleteMany({ targetType: 'post', targetId: post._id }),
      PostUnlock.deleteMany({ postId: post._id }),
      HiddenPost.deleteMany({ postId: post._id }),
      Post.deleteOne({ _id: post._id }),
      User.updateOne(
        { _id: post.userId, publicationsCount: { $gt: 0 } },
        { $inc: { publicationsCount: -1 } }
      ),
      post.pageId
        ? CommunityPage.updateOne(
            { _id: post.pageId, postsCount: { $gt: 0 } },
            { $inc: { postsCount: -1 } }
          )
        : Promise.resolve(),
      post.groupId
        ? CommunityGroup.updateOne(
            { _id: post.groupId, postsCount: { $gt: 0 } },
            { $inc: { postsCount: -1 } }
          )
        : Promise.resolve(),
    ]);

    publishFeedRealtimeEvent('post_deleted', {
      postId: String(post._id),
      actorId: String(user._id),
    });
    return apiSuccess({ deleted: true, id: String(post._id) });
  } catch (err) {
    return apiError(err);
  }
}
