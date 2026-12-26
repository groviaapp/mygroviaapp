import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, NotFoundError } from '@/lib/api-response';
import { User } from '@/models/User';
import { CelebrationWish } from '@/models/Community';
import { UserStatus } from '@/types/enums';
import { dispatchNotification } from '@/services/notification.service';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const now = new Date();
    const todayMonth = now.getMonth() + 1;
    const todayDay = now.getDate();
    const currentYear = now.getFullYear();

    // Fetch users who have birthMonth & birthDay set
    const candidates = await User.find({
      deletedAt: null,
      status: UserStatus.ACTIVE,
      birthMonth: { $ne: null },
      birthDay: { $ne: null },
    })
      .select('username firstName lastName avatar verified birthMonth birthDay')
      .limit(80)
      .lean();

    const todayList: Array<{
      id: string;
      username: string;
      firstName: string;
      lastName: string;
      avatar: string;
      verified: boolean;
      daysUntil: number;
      wishedByMe: boolean;
    }> = [];
    const upcomingList: typeof todayList = [];

    const wishedSet = new Set<string>();
    if (authCtx && candidates.length > 0) {
      const wishes = await CelebrationWish.find({
        senderId: authCtx.user._id,
        year: currentYear,
        recipientId: { $in: candidates.map((c) => c._id) },
      })
        .select('recipientId')
        .lean();
      for (const w of wishes) wishedSet.add(String(w.recipientId));
    }

    const startOfToday = new Date(currentYear, todayMonth - 1, todayDay).getTime();

    for (const u of candidates) {
      if (authCtx && String(u._id) === String(authCtx.user._id)) continue;
      const m = Number(u.birthMonth);
      const d = Number(u.birthDay);
      if (!m || !d) continue;

      let nextBday = new Date(currentYear, m - 1, d).getTime();
      if (nextBday < startOfToday) {
        nextBday = new Date(currentYear + 1, m - 1, d).getTime();
      }
      const daysUntil = Math.round((nextBday - startOfToday) / 86_400_000);
      const entry = {
        id: String(u._id),
        username: u.username,
        firstName: u.firstName || '',
        lastName: u.lastName || '',
        avatar: u.avatar || '/assets/avatars/default-avatar.png',
        verified: Boolean(u.verified),
        daysUntil,
        wishedByMe: wishedSet.has(String(u._id)),
      };
      if (daysUntil === 0) todayList.push(entry);
      else if (daysUntil > 0 && daysUntil <= 14) upcomingList.push(entry);
    }

    upcomingList.sort((a, b) => a.daysUntil - b.daysUntil);

    return apiSuccess({
      today: todayList.slice(0, 10),
      upcoming: upcomingList.slice(0, 10),
    });
  } catch (err) {
    return apiError(err);
  }
}

const wishSchema = z.object({
  recipientId: z.string().min(1),
  message: z.string().trim().min(1).max(500).default('Happy Birthday! Wishing you a wonderful year ahead!'),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = wishSchema.parse(await req.json());
    if (!Types.ObjectId.isValid(body.recipientId)) {
      throw new NotFoundError('User not found.');
    }

    const recipient = await User.findOne({ _id: body.recipientId, deletedAt: null }).select('_id username').lean();
    if (!recipient) throw new NotFoundError('User not found.');

    const year = new Date().getFullYear();
    await CelebrationWish.updateOne(
      { senderId: user._id, recipientId: recipient._id, year },
      { $set: { message: body.message } },
      { upsert: true }
    );

    if (String(recipient._id) !== String(user._id)) {
      await dispatchNotification({
        recipientId: recipient._id,
        actorId: user._id,
        type: 'BIRTHDAY_WISH',
        category: 'important',
        title: 'Happy Birthday!',
        message: `@${user.username} wished you: "${body.message}"`,
        actionUrl: `/@${user.username}`,
      });
    }

    return apiSuccess({ sent: true });
  } catch (err) {
    return apiError(err);
  }
}
