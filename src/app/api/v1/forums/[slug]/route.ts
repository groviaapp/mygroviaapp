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
import { ForumReply, ForumThread } from '@/models/Knowledge';
import { UserRole } from '@/types/enums';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    await connectDB();
    const { slug } = await context.params;
    const authCtx = await getOptionalAuth(req);

    const thread = await ForumThread.findOne({ slug: slug.toLowerCase() })
      .populate('authorId', 'username firstName lastName avatar verified')
      .lean();
    if (!thread) throw new NotFoundError('Thread not found.');

    await ForumThread.updateOne({ _id: thread._id }, { $inc: { viewsCount: 1 } });

    const replies = await ForumReply.find({ threadId: thread._id })
      .sort({ isAccepted: -1, createdAt: 1 })
      .limit(120)
      .populate('authorId', 'username firstName lastName avatar verified')
      .lean();

    const authorIdStr = String((thread.authorId as { _id?: unknown })?._id || thread.authorId);
    const isAuthor = Boolean(authCtx && String(authCtx.user._id) === authorIdStr);
    const isAdmin = Boolean(
      authCtx && (authCtx.user.role === UserRole.ROOT || authCtx.user.role === UserRole.ADMIN)
    );

    return apiSuccess({
      thread: {
        id: String(thread._id),
        title: thread.title,
        slug: thread.slug,
        category: thread.category,
        content: thread.content,
        tags: thread.tags,
        isPinned: thread.isPinned,
        isLocked: thread.isLocked,
        viewsCount: thread.viewsCount + 1,
        repliesCount: thread.repliesCount,
        author: thread.authorId,
        isAuthor,
        isAdmin,
        createdAt: thread.createdAt,
      },
      replies: replies.map((r) => ({
        id: String(r._id),
        content: r.content,
        isAccepted: r.isAccepted,
        author: r.authorId,
        createdAt: r.createdAt,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

const threadActionSchema = z.object({
  action: z.enum(['reply', 'accept_reply', 'toggle_pin', 'toggle_lock']),
  content: z.string().trim().max(10000).optional(),
  replyId: z.string().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { slug } = await context.params;
    const body = threadActionSchema.parse(await req.json());

    const thread = await ForumThread.findOne({ slug: slug.toLowerCase() });
    if (!thread) throw new NotFoundError('Thread not found.');

    const isAuthor = String(thread.authorId) === String(user._id);
    const isAdmin = user.role === UserRole.ROOT || user.role === UserRole.ADMIN;

    if (body.action === 'toggle_pin') {
      if (!isAdmin) throw new ForbiddenError('Only admins can pin forum threads.');
      thread.isPinned = !thread.isPinned;
      await thread.save();
      return apiSuccess({ isPinned: thread.isPinned });
    }

    if (body.action === 'toggle_lock') {
      if (!isAuthor && !isAdmin) throw new ForbiddenError('Cannot lock this thread.');
      thread.isLocked = !thread.isLocked;
      await thread.save();
      return apiSuccess({ isLocked: thread.isLocked });
    }

    if (body.action === 'accept_reply') {
      if (!isAuthor && !isAdmin) throw new ForbiddenError('Only the topic author can mark a solution.');
      if (!body.replyId || !Types.ObjectId.isValid(body.replyId)) {
        throw new ValidationError('Valid replyId is required.');
      }
      await ForumReply.updateMany({ threadId: thread._id }, { $set: { isAccepted: false } });
      await ForumReply.updateOne(
        { _id: body.replyId, threadId: thread._id },
        { $set: { isAccepted: true } }
      );
      return apiSuccess({ accepted: true });
    }

    if (thread.isLocked && !isAdmin) {
      throw new ForbiddenError('This thread is locked for new replies.');
    }
    const content = (body.content || '').trim();
    if (!content) throw new ValidationError('Reply cannot be empty.');

    const reply = await ForumReply.create({
      threadId: thread._id,
      authorId: user._id,
      content,
    });
    thread.repliesCount = await ForumReply.countDocuments({ threadId: thread._id });
    thread.lastReplyAt = new Date();
    await thread.save();

    return apiSuccess({ id: String(reply._id), repliesCount: thread.repliesCount }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}

const patchThreadSchema = z.object({
  title: z.string().trim().min(5).max(200).optional(),
  category: z.string().trim().max(60).optional(),
  content: z.string().trim().min(10).max(20000).optional(),
  tags: z.array(z.string().trim().max(30)).max(8).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { slug } = await context.params;
    const body = patchThreadSchema.parse(await req.json());

    const thread = await ForumThread.findOne({ slug: slug.toLowerCase() });
    if (!thread) throw new NotFoundError('Thread not found.');

    const isAllowed =
      String(thread.authorId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Cannot edit this thread.');

    if (body.title !== undefined) thread.title = body.title;
    if (body.category !== undefined) thread.category = body.category;
    if (body.content !== undefined) thread.content = body.content;
    if (body.tags !== undefined) {
      thread.tags = body.tags.map((t) => t.replace(/^#/, '').toLowerCase()).filter(Boolean);
    }
    await thread.save();
    return apiSuccess({ id: String(thread._id), slug: thread.slug, updated: true });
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
    const thread = await ForumThread.findOne({ slug: slug.toLowerCase() });
    if (!thread) throw new NotFoundError('Thread not found.');

    const isAllowed =
      String(thread.authorId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Cannot delete this thread.');

    await Promise.all([
      ForumReply.deleteMany({ threadId: thread._id }),
      ForumThread.deleteOne({ _id: thread._id }),
    ]);
    return apiSuccess({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
