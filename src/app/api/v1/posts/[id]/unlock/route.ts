import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, NotFoundError, ValidationError } from '@/lib/api-response';
import { Post } from '@/models/Post';
import { PostUnlock } from '@/models/RichMedia';
import { User } from '@/models/User';
import { isObjectIdLike } from '@/lib/hashids';
import { transferFunds } from '@/services/wallet.service';
import { getSettingsGroup } from '@/services/settings.service';
import { dispatchNotification } from '@/services/notification.service';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;

    const post = await Post.findOne(isObjectIdLike(id) ? { _id: id } : { hashId: id }).lean();
    if (!post) throw new NotFoundError('Publication not found.');

    if (String(post.userId) === String(user._id)) {
      return apiSuccess({ unlocked: true, alreadyOwned: true });
    }

    if (!post.isPaid || !post.price || post.price <= 0) {
      return apiSuccess({ unlocked: true });
    }

    const existing = await PostUnlock.findOne({ userId: user._id, postId: post._id }).lean();
    if (existing) {
      return apiSuccess({ unlocked: true, alreadyUnlocked: true });
    }

    const creator = await User.findById(post.userId).select('username').lean();
    if (!creator) throw new NotFoundError('Creator not found.');

    const appCfg = await getSettingsGroup('app');
    const currency = appCfg.defaultCurrency || 'NGN';
    const amount = Number(post.price);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new ValidationError('Invalid unlock price.');
    }

    await transferFunds({
      senderId: String(user._id),
      receiverWalletNumberOrUsername: creator.username,
      amount,
      message: `Unlocked post #${post.hashId}`,
      idempotencyKey: `post-unlock:${String(user._id)}:${String(post._id)}`,
    });

    await PostUnlock.updateOne(
      { userId: user._id, postId: post._id },
      {
        $setOnInsert: {
          userId: user._id,
          postId: post._id,
          creatorId: post.userId,
          amount,
          currency,
        },
      },
      { upsert: true }
    );

    await dispatchNotification({
      recipientId: post.userId,
      actorId: user._id,
      type: 'POST_UNLOCKED',
      category: 'important',
      title: 'Paid post unlocked',
      message: `@${user.username} unlocked your publication for ${currency} ${amount.toLocaleString()}.`,
      entityType: 'post',
      entityId: String(post._id),
      actionUrl: `/publication/${post.hashId}`,
    });

    return apiSuccess({ unlocked: true, amount, currency });
  } catch (err) {
    return apiError(err);
  }
}
