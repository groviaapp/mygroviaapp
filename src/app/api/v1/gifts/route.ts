import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, NotFoundError, ValidationError } from '@/lib/api-response';
import { MeritAward, VirtualGiftLog } from '@/models/Monetization';
import { User } from '@/models/User';
import { transferFunds } from '@/services/wallet.service';
import { getSettingsGroup } from '@/services/settings.service';
import { dispatchNotification } from '@/services/notification.service';
import {
  computeMeritLevel,
  evaluateAchievementBadges,
  GIFT_CATALOG,
  MERIT_CATALOG,
} from '@/lib/merits';

export { GIFT_CATALOG, MERIT_CATALOG };

const DAILY_MERIT_LIMIT = 5;

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const appCfg = await getSettingsGroup('app');
    const currency = appCfg.defaultCurrency || 'NGN';

    const requestedUsername = (new URL(req.url).searchParams.get('username') || '')
      .trim()
      .replace(/^@/, '')
      .toLowerCase();

    const [leaderboardAgg, recentGifts, recentMerits] = await Promise.all([
      MeritAward.aggregate([
        {
          $group: {
            _id: '$recipientId',
            totalPoints: { $sum: '$points' },
            awardsCount: { $sum: 1 },
            badges: { $addToSet: '$badgeEmoji' },
          },
        },
        { $sort: { totalPoints: -1, awardsCount: -1 } },
        { $limit: 20 },
      ]),
      VirtualGiftLog.find()
        .sort({ createdAt: -1 })
        .limit(20)
        .populate('senderId', 'username firstName lastName avatar verified')
        .populate('recipientId', 'username firstName lastName avatar verified')
        .lean(),
      MeritAward.find()
        .sort({ createdAt: -1 })
        .limit(20)
        .populate('senderId', 'username firstName lastName avatar verified')
        .populate('recipientId', 'username firstName lastName avatar verified')
        .lean(),
    ]);

    const leaderIds = leaderboardAgg.map((r) => r._id);
    const leaderUsers =
      leaderIds.length > 0
        ? await User.find({ _id: { $in: leaderIds }, deletedAt: null })
            .select('username firstName lastName avatar verified')
            .lean()
        : [];
    const userMap = new Map(leaderUsers.map((u) => [String(u._id), u]));

    // Build detailed Merits & Badges summary for either requested username or signed-in user
    let summaryTarget = null as null | {
      _id: unknown;
      username: string;
      firstName: string;
      lastName: string;
      avatar?: string | null;
      verified?: boolean;
      publicationsCount?: number;
      followersCount?: number;
    };

    if (requestedUsername) {
      summaryTarget = await User.findOne({ username: requestedUsername, deletedAt: null })
        .select('username firstName lastName avatar verified publicationsCount followersCount')
        .lean();
    } else if (authCtx?.user) {
      summaryTarget = await User.findById(authCtx.user._id)
        .select('username firstName lastName avatar verified publicationsCount followersCount')
        .lean();
    }

    let mySummary = null;
    if (summaryTarget) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const [
        receivedMerits,
        receivedGifts,
        meritsGivenCount,
        giftsSentCount,
        todayGivenCount,
      ] = await Promise.all([
        MeritAward.find({ recipientId: summaryTarget._id })
          .sort({ createdAt: -1 })
          .limit(100)
          .populate('senderId', 'username firstName lastName avatar verified')
          .lean(),
        VirtualGiftLog.find({ recipientId: summaryTarget._id })
          .sort({ createdAt: -1 })
          .limit(50)
          .populate('senderId', 'username firstName lastName avatar verified')
          .lean(),
        MeritAward.countDocuments({ senderId: summaryTarget._id }),
        VirtualGiftLog.countDocuments({ senderId: summaryTarget._id }),
        authCtx?.user && String(authCtx.user._id) === String(summaryTarget._id)
          ? MeritAward.countDocuments({
              senderId: authCtx.user._id,
              createdAt: { $gte: startOfDay },
            })
          : Promise.resolve(0),
      ]);

      const totalPoints = receivedMerits.reduce((sum, m) => sum + Number(m.points || 0), 0);
      const level = computeMeritLevel(totalPoints);

      const groupedMerits = new Map<
        string,
        {
          code: string;
          name: string;
          emoji: string;
          pointsEach: number;
          count: number;
          totalPoints: number;
          latestNote: string;
          latestAt: Date;
        }
      >();

      for (const m of receivedMerits) {
        const existing = groupedMerits.get(m.badgeCode);
        if (existing) {
          existing.count += 1;
          existing.totalPoints += Number(m.points || 0);
        } else {
          groupedMerits.set(m.badgeCode, {
            code: m.badgeCode,
            name: m.badgeName,
            emoji: m.badgeEmoji,
            pointsEach: Number(m.points || 10),
            count: 1,
            totalPoints: Number(m.points || 0),
            latestNote: m.note || '',
            latestAt: m.createdAt,
          });
        }
      }

      const badges = evaluateAchievementBadges({
        publicationsCount: summaryTarget.publicationsCount || 0,
        followersCount: summaryTarget.followersCount || 0,
        verified: Boolean(summaryTarget.verified),
        meritPoints: totalPoints,
        meritsGivenCount,
        giftsSentCount,
      });

      mySummary = {
        user: {
          id: String(summaryTarget._id),
          username: summaryTarget.username,
          firstName: summaryTarget.firstName,
          lastName: summaryTarget.lastName,
          avatar: summaryTarget.avatar,
          verified: Boolean(summaryTarget.verified),
        },
        totalPoints,
        awardsCount: receivedMerits.length,
        meritsGivenCount,
        giftsSentCount,
        giftsReceivedCount: receivedGifts.length,
        dailyMeritLimit: DAILY_MERIT_LIMIT,
        dailyMeritRemaining: Math.max(0, DAILY_MERIT_LIMIT - todayGivenCount),
        level,
        earnedMerits: Array.from(groupedMerits.values()).sort((a, b) => b.totalPoints - a.totalPoints),
        badges,
        unlockedBadgesCount: badges.filter((b) => b.unlocked).length,
        receivedHistory: [
          ...receivedMerits.slice(0, 20).map((m) => ({
            id: String(m._id),
            kind: 'merit' as const,
            title: m.badgeName,
            emoji: m.badgeEmoji,
            points: m.points,
            note: m.note || '',
            sender: m.senderId,
            createdAt: m.createdAt,
          })),
          ...receivedGifts.slice(0, 20).map((g) => ({
            id: String(g._id),
            kind: 'gift' as const,
            title: g.giftName,
            emoji: g.giftEmoji,
            amount: g.amount,
            currency: g.currency,
            note: g.message || '',
            sender: g.senderId,
            createdAt: g.createdAt,
          })),
        ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      };
    }

    return apiSuccess({
      currency,
      gifts: GIFT_CATALOG,
      merits: MERIT_CATALOG,
      mySummary,
      leaderboard: leaderboardAgg
        .map((row) => {
          const u = userMap.get(String(row._id));
          if (!u) return null;
          return {
            user: {
              id: String(u._id),
              username: u.username,
              firstName: u.firstName,
              lastName: u.lastName,
              avatar: u.avatar,
              verified: Boolean(u.verified),
            },
            totalPoints: row.totalPoints,
            awardsCount: row.awardsCount,
            level: computeMeritLevel(row.totalPoints),
            topEmojis: Array.isArray(row.badges) ? row.badges.slice(0, 4) : [],
          };
        })
        .filter(Boolean),
      recentGifts: recentGifts.map((g) => ({
        id: String(g._id),
        giftName: g.giftName,
        giftEmoji: g.giftEmoji,
        amount: g.amount,
        currency: g.currency,
        message: g.message,
        sender: g.senderId,
        recipient: g.recipientId,
        createdAt: g.createdAt,
      })),
      recentMerits: recentMerits.map((m) => ({
        id: String(m._id),
        badgeName: m.badgeName,
        badgeEmoji: m.badgeEmoji,
        points: m.points,
        note: m.note,
        sender: m.senderId,
        recipient: m.recipientId,
        createdAt: m.createdAt,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

const giftActionSchema = z.object({
  action: z.enum(['send_gift', 'award_merit']),
  recipientUsername: z.string().trim().min(1),
  code: z.string().trim().min(1),
  message: z.string().trim().max(300).default(''),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = giftActionSchema.parse(await req.json());
    const cleanUname = body.recipientUsername.replace(/^@/, '').toLowerCase();

    const recipient = await User.findOne({ username: cleanUname, deletedAt: null })
      .select('_id username')
      .lean();
    if (!recipient) throw new NotFoundError(`User @${cleanUname} not found.`);
    if (String(recipient._id) === String(user._id)) {
      throw new ValidationError('You cannot send a gift or merit to yourself.');
    }

    const appCfg = await getSettingsGroup('app');
    const currency = appCfg.defaultCurrency || 'NGN';

    if (body.action === 'send_gift') {
      const gift = GIFT_CATALOG.find((g) => g.code === body.code);
      if (!gift) throw new ValidationError('Invalid gift selection.');

      await transferFunds({
        senderId: String(user._id),
        receiverWalletNumberOrUsername: recipient.username,
        amount: gift.amount,
        message: `Virtual gift: ${gift.emoji} ${gift.name}`,
        idempotencyKey: `gift:${String(user._id)}:${String(recipient._id)}:${Date.now()}`,
      });

      await VirtualGiftLog.create({
        senderId: user._id,
        recipientId: recipient._id,
        giftCode: gift.code,
        giftName: gift.name,
        giftEmoji: gift.emoji,
        amount: gift.amount,
        currency,
        message: body.message,
      });

      await dispatchNotification({
        recipientId: recipient._id,
        actorId: user._id,
        type: 'VIRTUAL_GIFT',
        category: 'important',
        title: `You received a ${gift.name}!`,
        message: `@${user.username} sent you ${gift.emoji} ${gift.name} (${currency} ${gift.amount.toLocaleString()}).`,
        actionUrl: '/gifts',
      });

      return apiSuccess({ sent: true, type: 'gift', gift }, undefined, 201);
    }

    const merit = MERIT_CATALOG.find((m) => m.code === body.code);
    if (!merit) throw new ValidationError('Invalid merit badge.');

    // Enforce fair daily peer-merit quota & 24h duplicate guard
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [todayCount, recentDuplicate] = await Promise.all([
      MeritAward.countDocuments({ senderId: user._id, createdAt: { $gte: startOfDay } }),
      MeritAward.exists({
        senderId: user._id,
        recipientId: recipient._id,
        badgeCode: merit.code,
        createdAt: { $gte: twentyFourHoursAgo },
      }),
    ]);

    if (todayCount >= DAILY_MERIT_LIMIT) {
      throw new ValidationError(
        `You have reached your daily limit of ${DAILY_MERIT_LIMIT} peer merit awards. Try again tomorrow!`
      );
    }
    if (recentDuplicate) {
      throw new ValidationError(
        `You already awarded "${merit.name}" to @${recipient.username} within the last 24 hours.`
      );
    }

    await MeritAward.create({
      senderId: user._id,
      recipientId: recipient._id,
      badgeCode: merit.code,
      badgeName: merit.name,
      badgeEmoji: merit.emoji,
      points: merit.points,
      note: body.message,
    });

    await dispatchNotification({
      recipientId: recipient._id,
      actorId: user._id,
      type: 'MERIT_AWARDED',
      category: 'important',
      title: `Merit earned: ${merit.name}`,
      message: `@${user.username} awarded you ${merit.emoji} ${merit.name} (+${merit.points} pts).`,
      actionUrl: `/@${recipient.username}`,
    });

    return apiSuccess(
      {
        sent: true,
        type: 'merit',
        merit,
        dailyMeritRemaining: Math.max(0, DAILY_MERIT_LIMIT - (todayCount + 1)),
      },
      undefined,
      201
    );
  } catch (err) {
    return apiError(err);
  }
}
