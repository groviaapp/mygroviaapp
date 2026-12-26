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
import {
  computeMeritLevel,
  computeSystemBadges,
  evaluateAchievementBadges,
  getCurrentMeritCycle,
  getMeritCatalogByCode,
  GIFT_CATALOG,
  MERIT_CATALOG,
  SYSTEM_EMBLEM_BADGES,
} from '@/lib/merits';

export { GIFT_CATALOG, MERIT_CATALOG };

const CYCLE_MERIT_LIMIT = 10;

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const appCfg = await getSettingsGroup('app');
    const currency = appCfg.defaultCurrency || 'NGN';
    const cycle = getCurrentMeritCycle();

    const sp = new URL(req.url).searchParams;
    const categoryParam = (sp.get('category') || 'all').trim().toLowerCase();
    const startDateParam = (sp.get('startDate') || '').trim();
    const endDateParam = (sp.get('endDate') || '').trim();
    const requestedUsername = (sp.get('username') || '').trim().replace(/^@/, '').toLowerCase();

    // Build filtered match stage for Social-Node Nova merits.ejs ranking filters
    const meritMatch: Record<string, unknown> = {};
    if (categoryParam && categoryParam !== 'all') {
      meritMatch.badgeCode = categoryParam;
    }
    if (startDateParam || endDateParam) {
      const dateRange: Record<string, Date> = {};
      if (startDateParam) {
        const d = new Date(`${startDateParam}T00:00:00.000Z`);
        if (!Number.isNaN(d.getTime())) dateRange.$gte = d;
      }
      if (endDateParam) {
        const d = new Date(`${endDateParam}T23:59:59.999Z`);
        if (!Number.isNaN(d.getTime())) dateRange.$lte = d;
      }
      if (Object.keys(dateRange).length > 0) {
        meritMatch.createdAt = dateRange;
      }
    }

    const [leaderboardAgg, recentGifts, recentMerits] = await Promise.all([
      MeritAward.aggregate([
        ...(Object.keys(meritMatch).length > 0 ? [{ $match: meritMatch }] : []),
        {
          $group: {
            _id: '$recipientId',
            totalPoints: { $sum: '$points' },
            awardsCount: { $sum: 1 },
            badgeCodes: { $addToSet: '$badgeCode' },
          },
        },
        { $sort: { awardsCount: -1, totalPoints: -1 } },
        { $limit: 25 },
      ]),
      VirtualGiftLog.find()
        .sort({ createdAt: -1 })
        .limit(20)
        .populate('senderId', 'username firstName lastName avatar verified role')
        .populate('recipientId', 'username firstName lastName avatar verified role')
        .lean(),
      MeritAward.find(meritMatch)
        .sort({ createdAt: -1 })
        .limit(20)
        .populate('senderId', 'username firstName lastName avatar verified role')
        .populate('recipientId', 'username firstName lastName avatar verified role')
        .lean(),
    ]);

    const leaderIds = leaderboardAgg.map((r) => r._id);
    const [leaderUsers, activeLeaderPros] = await Promise.all([
      leaderIds.length > 0
        ? User.find({ _id: { $in: leaderIds }, deletedAt: null })
            .select('username firstName lastName avatar verified emailVerifiedAt role publicationsCount createdAt')
            .lean()
        : Promise.resolve([]),
      leaderIds.length > 0
        ? UserProMembership.find({
            userId: { $in: leaderIds },
            status: 'active',
            expiresAt: { $gt: new Date() },
          })
            .select('userId')
            .lean()
        : Promise.resolve([]),
    ]);
    const userMap = new Map(leaderUsers.map((u) => [String(u._id), u]));
    const proSet = new Set(activeLeaderPros.map((p) => String(p.userId)));

    // Build detailed Merits & Badges summary for either requested username or signed-in user
    let summaryTarget = null as null | {
      _id: unknown;
      username: string;
      firstName: string;
      lastName: string;
      avatar?: string | null;
      verified?: boolean;
      emailVerifiedAt?: Date | null;
      role?: string;
      publicationsCount?: number;
      followersCount?: number;
      createdAt?: Date;
    };

    if (requestedUsername) {
      summaryTarget = await User.findOne({ username: requestedUsername, deletedAt: null })
        .select('username firstName lastName avatar verified emailVerifiedAt role publicationsCount followersCount createdAt')
        .lean();
    } else if (authCtx?.user) {
      summaryTarget = await User.findById(authCtx.user._id)
        .select('username firstName lastName avatar verified emailVerifiedAt role publicationsCount followersCount createdAt')
        .lean();
    }

    let mySummary = null;
    if (summaryTarget) {
      const cycleStart = new Date(cycle.startDate);

      const [
        receivedMerits,
        receivedGifts,
        meritsGivenCount,
        giftsSentCount,
        cycleSentCount,
        isProActive,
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
        MeritAward.countDocuments({
          senderId: summaryTarget._id,
          createdAt: { $gte: cycleStart },
        }),
        UserProMembership.exists({
          userId: summaryTarget._id,
          status: 'active',
          expiresAt: { $gt: new Date() },
        }),
      ]);

      const totalPoints = receivedMerits.reduce((sum, m) => sum + Number(m.points || 0), 0);
      const level = computeMeritLevel(totalPoints);

      const groupedMerits = new Map<
        string,
        {
          code: string;
          name: string;
          emoji: string;
          imageUrl?: string;
          pointsEach: number;
          count: number;
          totalPoints: number;
          latestNote: string;
          latestAt: Date;
        }
      >();

      for (const m of receivedMerits) {
        const catDef = getMeritCatalogByCode(m.badgeCode);
        const existing = groupedMerits.get(m.badgeCode);
        if (existing) {
          existing.count += 1;
          existing.totalPoints += Number(m.points || 0);
        } else {
          groupedMerits.set(m.badgeCode, {
            code: m.badgeCode,
            name: m.badgeName,
            emoji: m.badgeEmoji,
            imageUrl: catDef?.imageUrl,
            pointsEach: Number(m.points || 10),
            count: 1,
            totalPoints: Number(m.points || 0),
            latestNote: m.note || '',
            latestAt: m.createdAt,
          });
        }
      }

      const systemBadges = computeSystemBadges({
        role: summaryTarget.role,
        verified: Boolean(summaryTarget.verified),
        emailVerified: Boolean(summaryTarget.emailVerifiedAt),
        isPro: Boolean(isProActive),
        meritPoints: totalPoints,
        publicationsCount: summaryTarget.publicationsCount || 0,
        createdAt: summaryTarget.createdAt,
      });

      const badges = evaluateAchievementBadges({
        publicationsCount: summaryTarget.publicationsCount || 0,
        followersCount: summaryTarget.followersCount || 0,
        verified: Boolean(summaryTarget.verified),
        meritPoints: totalPoints,
        meritsGivenCount,
        giftsSentCount,
      });

      const remaining = Math.max(0, CYCLE_MERIT_LIMIT - cycleSentCount);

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
        balance: {
          max: CYCLE_MERIT_LIMIT,
          remaining,
          sent: meritsGivenCount,
          received: receivedMerits.length,
          percent: Math.min(100, Math.round((remaining / CYCLE_MERIT_LIMIT) * 100)),
        },
        level,
        systemBadges,
        earnedMerits: Array.from(groupedMerits.values()).sort((a, b) => b.count - a.count),
        badges,
        unlockedBadgesCount: badges.filter((b) => b.unlocked).length,
        receivedHistory: [
          ...receivedMerits.slice(0, 20).map((m) => ({
            id: String(m._id),
            kind: 'merit' as const,
            code: m.badgeCode,
            title: m.badgeName,
            emoji: m.badgeEmoji,
            imageUrl: getMeritCatalogByCode(m.badgeCode)?.imageUrl,
            points: m.points,
            note: m.note || '',
            sender: m.senderId,
            createdAt: m.createdAt,
          })),
          ...receivedGifts.slice(0, 20).map((g) => ({
            id: String(g._id),
            kind: 'gift' as const,
            code: g.giftCode,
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
      cycle,
      gifts: GIFT_CATALOG,
      merits: MERIT_CATALOG,
      allSystemBadges: SYSTEM_EMBLEM_BADGES,
      mySummary,
      leaderboard: leaderboardAgg
        .map((row) => {
          const u = userMap.get(String(row._id));
          if (!u) return null;
          const uid = String(u._id);
          return {
            user: {
              id: uid,
              username: u.username,
              firstName: u.firstName,
              lastName: u.lastName,
              avatar: u.avatar,
              verified: Boolean(u.verified),
            },
            totalPoints: row.totalPoints,
            awardsCount: row.awardsCount,
            level: computeMeritLevel(row.totalPoints),
            systemBadges: computeSystemBadges({
              role: u.role,
              verified: Boolean(u.verified),
              emailVerified: Boolean(u.emailVerifiedAt),
              isPro: proSet.has(uid),
              meritPoints: row.totalPoints,
              publicationsCount: u.publicationsCount || 0,
              createdAt: u.createdAt,
            }),
            topMerits: (Array.isArray(row.badgeCodes) ? row.badgeCodes : [])
              .slice(0, 4)
              .map((code: string) => getMeritCatalogByCode(code))
              .filter(Boolean),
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
        badgeCode: m.badgeCode,
        badgeName: m.badgeName,
        badgeEmoji: m.badgeEmoji,
        imageUrl: getMeritCatalogByCode(m.badgeCode)?.imageUrl,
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
  recipientUsername: z.string().trim().optional(),
  recipientUsernames: z.array(z.string().trim().min(1)).max(5).optional(),
  code: z.string().trim().min(1),
  message: z.string().trim().max(300).default(''),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = giftActionSchema.parse(await req.json());

    const rawTargets = [
      ...(body.recipientUsernames || []),
      ...(body.recipientUsername ? [body.recipientUsername] : []),
    ]
      .map((u) => u.replace(/^@/, '').toLowerCase().trim())
      .filter(Boolean);
    const uniqueTargets = Array.from(new Set(rawTargets));

    if (uniqueTargets.length === 0) {
      throw new ValidationError('Select at least one recipient.');
    }

    const recipients = await User.find({
      username: { $in: uniqueTargets },
      deletedAt: null,
    })
      .select('_id username')
      .lean();

    if (recipients.length === 0) {
      throw new NotFoundError(`User @${uniqueTargets[0]} not found.`);
    }

    const validRecipients = recipients.filter((r) => String(r._id) !== String(user._id));
    if (validRecipients.length === 0) {
      throw new ValidationError('You cannot send a gift or merit to yourself.');
    }

    const appCfg = await getSettingsGroup('app');
    const currency = appCfg.defaultCurrency || 'NGN';

    if (body.action === 'send_gift') {
      const gift = GIFT_CATALOG.find((g) => g.code === body.code);
      if (!gift) throw new ValidationError('Invalid gift selection.');
      const recipient = validRecipients[0];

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
    if (!merit) throw new ValidationError('Invalid merit category.');

    const cycle = getCurrentMeritCycle();
    const cycleStart = new Date(cycle.startDate);
    const sentThisCycle = await MeritAward.countDocuments({
      senderId: user._id,
      createdAt: { $gte: cycleStart },
    });
    const remaining = Math.max(0, CYCLE_MERIT_LIMIT - sentThisCycle);
    if (remaining < validRecipients.length) {
      throw new ValidationError(
        remaining === 0
          ? `You have used all ${CYCLE_MERIT_LIMIT} merits for this cycle.`
          : `You only have ${remaining} merit${remaining === 1 ? '' : 's'} left in this cycle.`
      );
    }

    const awardedTo: string[] = [];
    for (const recipient of validRecipients) {
      await MeritAward.create({
        senderId: user._id,
        recipientId: recipient._id,
        badgeCode: merit.code,
        badgeName: merit.name,
        badgeEmoji: merit.emoji,
        points: merit.points,
        note: body.message,
      });
      awardedTo.push(recipient.username);

      await dispatchNotification({
        recipientId: recipient._id,
        actorId: user._id,
        type: 'MERIT_AWARDED',
        category: 'important',
        title: `Merit earned: ${merit.name}`,
        message: `@${user.username} recognized you for ${merit.name} (+${merit.points} pts).`,
        actionUrl: '/gifts',
      });
    }

    return apiSuccess(
      {
        sent: true,
        type: 'merit',
        merit,
        awardedTo,
        remaining: Math.max(0, remaining - awardedTo.length),
      },
      undefined,
      201
    );
  } catch (err) {
    return apiError(err);
  }
}
