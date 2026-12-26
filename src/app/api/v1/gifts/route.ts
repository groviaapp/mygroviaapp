import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, NotFoundError, ValidationError } from '@/lib/api-response';
import { MeritAward, VirtualGiftLog } from '@/models/Monetization';
import { User } from '@/models/User';
import { transferFunds } from '@/services/wallet.service';
import { getSettingsGroup } from '@/services/settings.service';
import { dispatchNotification } from '@/services/notification.service';

export const GIFT_CATALOG = [
  { code: 'coffee', name: 'Coffee Boost', emoji: '☕', amount: 500 },
  { code: 'rose', name: 'Golden Rose', emoji: '🌹', amount: 1000 },
  { code: 'trophy', name: 'Creator Trophy', emoji: '🏆', amount: 2500 },
  { code: 'crown', name: 'Royal Crown', emoji: '👑', amount: 5000 },
  { code: 'diamond', name: 'Grovia Diamond', emoji: '💎', amount: 10000 },
];

export const MERIT_CATALOG = [
  { code: 'helpful', name: 'Helpful Member', emoji: '🤝', points: 10 },
  { code: 'top_creator', name: 'Top Creator', emoji: '🎬', points: 15 },
  { code: 'community_builder', name: 'Community Builder', emoji: '🏛️', points: 20 },
  { code: 'mentor', name: 'Mentor', emoji: '🎓', points: 15 },
];

export async function GET() {
  try {
    await connectDB();
    const appCfg = await getSettingsGroup('app');
    const currency = appCfg.defaultCurrency || 'NGN';

    const [leaderboardAgg, recentGifts, recentMerits] = await Promise.all([
      MeritAward.aggregate([
        { $group: { _id: '$recipientId', totalPoints: { $sum: '$points' }, awardsCount: { $sum: 1 } } },
        { $sort: { totalPoints: -1 } },
        { $limit: 15 },
      ]),
      VirtualGiftLog.find()
        .sort({ createdAt: -1 })
        .limit(15)
        .populate('senderId', 'username firstName lastName avatar')
        .populate('recipientId', 'username firstName lastName avatar')
        .lean(),
      MeritAward.find()
        .sort({ createdAt: -1 })
        .limit(15)
        .populate('senderId', 'username firstName lastName avatar')
        .populate('recipientId', 'username firstName lastName avatar')
        .lean(),
    ]);

    const leaderIds = leaderboardAgg.map((r) => r._id);
    const leaderUsers =
      leaderIds.length > 0
        ? await User.find({ _id: { $in: leaderIds } })
            .select('username firstName lastName avatar verified')
            .lean()
        : [];
    const userMap = new Map(leaderUsers.map((u) => [String(u._id), u]));

    return apiSuccess({
      currency,
      gifts: GIFT_CATALOG,
      merits: MERIT_CATALOG,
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

      return apiSuccess({ sent: true, type: 'gift' }, undefined, 201);
    }

    const merit = MERIT_CATALOG.find((m) => m.code === body.code);
    if (!merit) throw new ValidationError('Invalid merit badge.');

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
      actionUrl: '/gifts',
    });

    return apiSuccess({ sent: true, type: 'merit' }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
