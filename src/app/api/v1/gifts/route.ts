import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, NotFoundError, ValidationError } from '@/lib/api-response';
import { MeritAward, UserProMembership, VirtualGiftLog } from '@/models/Monetization';
import { User } from '@/models/User';
import { transferFunds } from '@/services/wallet.service';
import { getSettingsGroup } from '@/services/settings.service';
import { dispatchNotification } from '@/services/notification.service';
import { resolveMediaUrl } from '@/lib/media-url';

export const GIFT_CATALOG = [
  { code: 'coffee', name: 'Coffee Boost', emoji: '☕', amount: 500 },
  { code: 'rose', name: 'Golden Rose', emoji: '🌹', amount: 1000 },
  { code: 'trophy', name: 'Creator Trophy', emoji: '🏆', amount: 2500 },
  { code: 'crown', name: 'Royal Crown', emoji: '👑', amount: 5000 },
  { code: 'diamond', name: 'Grovia Diamond', emoji: '💎', amount: 10000 },
];

export const MERIT_CATALOG = [
  {
    code: 'collaboration',
    name: 'Collaboration',
    emoji: '🤝',
    iconSrc: '/assets/merits/Collaboration.png',
    description: 'Teamwork, generosity, and lifting up others in the community.',
    points: 15,
  },
  {
    code: 'integrity',
    name: 'Integrity',
    emoji: '🛡️',
    iconSrc: '/assets/merits/Integrity.png',
    description: 'Honesty, trustworthiness, and leading by example.',
    points: 20,
  },
  {
    code: 'quality',
    name: 'Quality',
    emoji: '⭐',
    iconSrc: '/assets/merits/Quality.png',
    description: 'Outstanding posts, craftsmanship, and high-value contributions.',
    points: 15,
  },
  {
    code: 'respect',
    name: 'Respect',
    emoji: '💛',
    iconSrc: '/assets/merits/Respect.png',
    description: 'Kindness, empathy, and constructive community conversations.',
    points: 10,
  },
];

const LEGACY_MERIT_ALIAS: Record<string, string> = {
  helpful: 'collaboration',
  top_creator: 'quality',
  community_builder: 'integrity',
  mentor: 'respect',
};

const MONTHLY_MERIT_QUOTA = 10;

function getCurrentCycle() {
  const now = new Date();
  const startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const endDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59));
  return { startDate, endDate };
}

function resolveMeritEntry(code?: string) {
  const norm = String(code || '').trim().toLowerCase();
  const mapped = LEGACY_MERIT_ALIAS[norm] || norm;
  return MERIT_CATALOG.find((m) => m.code === mapped || m.name.toLowerCase() === mapped);
}

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const appCfg = await getSettingsGroup('app');
    const currency = appCfg.defaultCurrency || 'NGN';

    const { searchParams } = new URL(req.url);
    const categoryParam = (searchParams.get('category') || 'all').trim().toLowerCase();
    const startParam = (searchParams.get('startDate') || '').trim();
    const endParam = (searchParams.get('endDate') || '').trim();

    const meritMatch: Record<string, unknown> = {};
    if (categoryParam && categoryParam !== 'all') {
      const cat = resolveMeritEntry(categoryParam);
      if (cat) {
        const legacyCodes = Object.entries(LEGACY_MERIT_ALIAS)
          .filter(([, target]) => target === cat.code)
          .map(([legacy]) => legacy);
        meritMatch.badgeCode = { $in: [cat.code, ...legacyCodes] };
      }
    }
    if (startParam || endParam) {
      const dateCond: Record<string, Date> = {};
      if (startParam) {
        const d = new Date(`${startParam}T00:00:00.000Z`);
        if (!Number.isNaN(d.getTime())) dateCond.$gte = d;
      }
      if (endParam) {
        const d = new Date(`${endParam}T23:59:59.999Z`);
        if (!Number.isNaN(d.getTime())) dateCond.$lte = d;
      }
      if (Object.keys(dateCond).length > 0) {
        meritMatch.createdAt = dateCond;
      }
    }

    const cycle = getCurrentCycle();

    const [leaderboardAgg, recentGifts, recentMerits, viewerStats] = await Promise.all([
      MeritAward.aggregate([
        ...(Object.keys(meritMatch).length > 0 ? [{ $match: meritMatch }] : []),
        {
          $group: {
            _id: '$recipientId',
            totalPoints: { $sum: '$points' },
            awardsCount: { $sum: 1 },
          },
        },
        { $sort: { awardsCount: -1, totalPoints: -1 } },
        { $limit: 25 },
      ]),
      VirtualGiftLog.find()
        .sort({ createdAt: -1 })
        .limit(20)
        .populate('senderId', 'username firstName lastName avatar verified')
        .populate('recipientId', 'username firstName lastName avatar verified')
        .lean(),
      MeritAward.find(meritMatch)
        .sort({ createdAt: -1 })
        .limit(25)
        .populate('senderId', 'username firstName lastName avatar verified')
        .populate('recipientId', 'username firstName lastName avatar verified')
        .lean(),
      authCtx
        ? Promise.all([
            MeritAward.countDocuments({
              senderId: authCtx.user._id,
              createdAt: { $gte: cycle.startDate, $lte: cycle.endDate },
            }),
            MeritAward.countDocuments({ recipientId: authCtx.user._id }),
            UserProMembership.findOne({
              userId: authCtx.user._id,
              status: 'active',
              expiresAt: { $gt: new Date() },
            })
              .select('packageName')
              .lean(),
          ])
        : Promise.resolve([0, 0, null] as const),
    ]);

    const leaderIds = leaderboardAgg.map((r) => r._id);
    const [leaderUsers, activePros] =
      leaderIds.length > 0
        ? await Promise.all([
            User.find({ _id: { $in: leaderIds } })
              .select('username firstName lastName avatar verified role createdAt')
              .lean(),
            UserProMembership.find({
              userId: { $in: leaderIds },
              status: 'active',
              expiresAt: { $gt: new Date() },
            })
              .select('userId packageName')
              .lean(),
          ])
        : [[], []];

    const userMap = new Map(leaderUsers.map((u) => [String(u._id), u]));
    const proMap = new Map(activePros.map((p) => [String(p.userId), p.packageName]));

    const [sentThisCycle, receivedTotal, viewerPro] = viewerStats;
    const viewerBadges: string[] = [];
    if (authCtx) {
      if (authCtx.user.verified) viewerBadges.push('verified');
      if (viewerPro) viewerBadges.push('pro');
      if (authCtx.user.role === 'root' || authCtx.user.role === 'admin') viewerBadges.push('admin');
      else if (authCtx.user.role === 'moderator') viewerBadges.push('moderator');
      if (authCtx.user.emailVerifiedAt) viewerBadges.push('email_verified');
      if (receivedTotal >= 3 || (authCtx.user.followersCount || 0) >= 25) viewerBadges.push('trusted');
      if (authCtx.user.createdAt && new Date(authCtx.user.createdAt).getFullYear() <= 2026) {
        viewerBadges.push('founder');
      }
    }

    return apiSuccess({
      currency,
      gifts: GIFT_CATALOG,
      merits: MERIT_CATALOG,
      cycle: {
        startDate: cycle.startDate.toISOString(),
        endDate: cycle.endDate.toISOString(),
      },
      meritsBalance: {
        max: MONTHLY_MERIT_QUOTA,
        sent: sentThisCycle,
        received: receivedTotal,
        remaining: Math.max(0, MONTHLY_MERIT_QUOTA - sentThisCycle),
      },
      viewerBadges,
      viewerProPackage: viewerPro?.packageName || null,
      leaderboard: leaderboardAgg
        .map((row) => {
          const u = userMap.get(String(row._id));
          if (!u) return null;
          const badges: string[] = [];
          if (u.verified) badges.push('verified');
          if (proMap.has(String(u._id))) badges.push('pro');
          if (u.role === 'root' || u.role === 'admin') badges.push('admin');
          else if (u.role === 'moderator') badges.push('moderator');
          if (row.awardsCount >= 3) badges.push('trusted');
          return {
            user: {
              id: String(u._id),
              username: u.username,
              firstName: u.firstName,
              lastName: u.lastName,
              avatar: resolveMediaUrl(u.avatar) || '/assets/avatars/placeholder.jpg',
              verified: Boolean(u.verified),
              role: u.role,
              badges,
              proPackageName: proMap.get(String(u._id)) || null,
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
      recentMerits: recentMerits.map((m) => {
        const cat = resolveMeritEntry(m.badgeCode);
        return {
          id: String(m._id),
          badgeCode: cat?.code || m.badgeCode,
          badgeName: cat?.name || m.badgeName,
          badgeEmoji: m.badgeEmoji,
          iconSrc: cat?.iconSrc || '/assets/merits/Collaboration.png',
          points: m.points,
          note: m.note,
          sender: m.senderId,
          recipient: m.recipientId,
          createdAt: m.createdAt,
        };
      }),
    });
  } catch (err) {
    return apiError(err);
  }
}

const giftActionSchema = z.object({
  action: z.enum(['send_gift', 'award_merit']),
  recipientUsername: z.string().trim().optional(),
  recipientUsernames: z.array(z.string().trim().min(1)).max(10).optional(),
  code: z.string().trim().min(1),
  message: z.string().trim().max(300).default(''),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = giftActionSchema.parse(await req.json());

    const rawUsernames = [
      ...(body.recipientUsernames || []),
      ...(body.recipientUsername ? [body.recipientUsername] : []),
    ]
      .flatMap((u) => u.split(','))
      .map((u) => u.replace(/^@/, '').trim().toLowerCase())
      .filter(Boolean);

    const uniqueUsernames = Array.from(new Set(rawUsernames));
    if (uniqueUsernames.length === 0) {
      throw new ValidationError('Please select at least one recipient.');
    }

    const appCfg = await getSettingsGroup('app');
    const currency = appCfg.defaultCurrency || 'NGN';

    if (body.action === 'send_gift') {
      const cleanUname = uniqueUsernames[0];
      const recipient = await User.findOne({ username: cleanUname, deletedAt: null })
        .select('_id username')
        .lean();
      if (!recipient) throw new NotFoundError(`User @${cleanUname} not found.`);
      if (String(recipient._id) === String(user._id)) {
        throw new ValidationError('You cannot send a gift to yourself.');
      }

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

    // Award merit to one or multiple recipients (matching Social-Node merits publisher)
    const merit = resolveMeritEntry(body.code);
    if (!merit) throw new ValidationError('Invalid merit category.');

    const recipients = await User.find({
      username: { $in: uniqueUsernames },
      deletedAt: null,
    })
      .select('_id username')
      .lean();

    const validRecipients = recipients.filter((r) => String(r._id) !== String(user._id));
    if (validRecipients.length === 0) {
      throw new ValidationError('No valid recipients found (you cannot award a merit to yourself).');
    }

    const cycle = getCurrentCycle();
    const sentThisCycle = await MeritAward.countDocuments({
      senderId: user._id,
      createdAt: { $gte: cycle.startDate, $lte: cycle.endDate },
    });
    const remaining = Math.max(0, MONTHLY_MERIT_QUOTA - sentThisCycle);
    if (validRecipients.length > remaining) {
      throw new ValidationError(
        remaining === 0
          ? 'You have used all your merits for this monthly cycle.'
          : `You only have ${remaining} merit${remaining === 1 ? '' : 's'} left this cycle.`
      );
    }

    await MeritAward.insertMany(
      validRecipients.map((recipient) => ({
        senderId: user._id,
        recipientId: recipient._id,
        badgeCode: merit.code,
        badgeName: merit.name,
        badgeEmoji: merit.emoji,
        points: merit.points,
        note: body.message,
      }))
    );

    await Promise.all(
      validRecipients.map((recipient) =>
        dispatchNotification({
          recipientId: recipient._id,
          actorId: user._id,
          type: 'MERIT_AWARDED',
          category: 'important',
          title: `Merit earned: ${merit.name}`,
          message: `@${user.username} recognized you with ${merit.name} (+${merit.points} pts).`,
          actionUrl: '/gifts',
        })
      )
    );

    return apiSuccess(
      {
        sent: true,
        type: 'merit',
        count: validRecipients.length,
        remaining: Math.max(0, remaining - validRecipients.length),
      },
      undefined,
      201
    );
  } catch (err) {
    return apiError(err);
  }
}
