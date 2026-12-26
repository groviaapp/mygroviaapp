import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, NotFoundError } from '@/lib/api-response';
import { Post } from '@/models/Post';
import { HiddenPost } from '@/models/RichMedia';
import { isObjectIdLike } from '@/lib/hashids';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;

    const post = await Post.findOne(isObjectIdLike(id) ? { _id: id } : { hashId: id })
      .select('_id')
      .lean();
    if (!post) throw new NotFoundError('Publication not found.');

    await HiddenPost.updateOne(
      { userId: user._id, postId: post._id },
      { $setOnInsert: { userId: user._id, postId: post._id, reason: 'not_interested' } },
      { upsert: true }
    );

    return apiSuccess({ hidden: true, postId: String(post._id) });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;

    const post = await Post.findOne(isObjectIdLike(id) ? { _id: id } : { hashId: id })
      .select('_id')
      .lean();
    if (!post) throw new NotFoundError('Publication not found.');

    await HiddenPost.deleteOne({ userId: user._id, postId: post._id });
    return apiSuccess({ hidden: false, postId: String(post._id) });
  } catch (err) {
    return apiError(err);
  }
}
