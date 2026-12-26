import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { ChatInvite } from '@/models/Messaging';
import { Post } from '@/models/Post';
import { User } from '@/models/User';
import { PostStatus } from '@/types/enums';
import { logger } from '@/lib/logger';
import { purgeExpiredStories } from '@/services/story-expiration.service';

export const dynamic = 'force-dynamic';

/**
 * Vercel Cron endpoint replacing the BullMQ maintenance schedule when running
 * purely serverless without the standalone worker/index.ts process.
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get('authorization');

  if (cronSecret) {
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ status: 'error', message: 'Unauthorized' }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === 'production') {
    return NextResponse.json(
      { status: 'error', message: 'CRON_SECRET is not configured' },
      { status: 500 }
    );
  }

  try {
    await connectDB();
    const now = new Date();

    const [deletedStories, inviteRes, dueScheduledPosts] = await Promise.all([
      purgeExpiredStories({ force: true }),
      ChatInvite.deleteMany({ expiresAt: { $lt: now } }),
      Post.find({ status: PostStatus.SCHEDULED, scheduledAt: { $lte: now } })
        .select('_id userId')
        .limit(100)
        .lean(),
    ]);

    let publishedScheduled = 0;
    if (dueScheduledPosts.length > 0) {
      const ids = dueScheduledPosts.map((p) => p._id);
      const upd = await Post.updateMany(
        { _id: { $in: ids }, status: PostStatus.SCHEDULED },
        { $set: { status: PostStatus.ACTIVE, createdAt: now } }
      );
      publishedScheduled = upd.modifiedCount ?? 0;
      const countByUser = new Map<string, number>();
      for (const p of dueScheduledPosts) {
        const uid = String(p.userId);
        countByUser.set(uid, (countByUser.get(uid) || 0) + 1);
      }
      await Promise.all(
        Array.from(countByUser.entries()).map(([uid, inc]) =>
          User.updateOne({ _id: uid }, { $inc: { publicationsCount: inc } })
        )
      );
    }

    logger.info(
      {
        deletedStories,
        deletedInvites: inviteRes.deletedCount ?? 0,
        publishedScheduled,
      },
      'Vercel cron maintenance completed'
    );

    return NextResponse.json({
      status: 'ok',
      deletedStories,
      deletedInvites: inviteRes.deletedCount ?? 0,
      publishedScheduled,
      ranAt: now.toISOString(),
    });
  } catch (err) {
    logger.error({ err }, 'Vercel cron maintenance failed');
    return NextResponse.json(
      { status: 'error', message: err instanceof Error ? err.message : 'Maintenance failed' },
      { status: 500 }
    );
  }
}
