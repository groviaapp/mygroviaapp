import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, NotFoundError, ValidationError } from '@/lib/api-response';
import { AffiliateReferral } from '@/models/Monetization';
import { User } from '@/models/User';
import { TransactionType } from '@/types/enums';
import { creditWalletIdempotent } from '@/services/wallet.service';
import { getSettingsGroup } from '@/services/settings.service';
import { dispatchNotification } from '@/services/notification.service';

const REFERRAL_REWARD_DEFAULT = 250;

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const appCfg = await getSettingsGroup('app');
    const currency = appCfg.defaultCurrency || 'NGN';

    const [referrals, alreadyClaimed] = await Promise.all([
      AffiliateReferral.find({ referrerId: user._id })
        .sort({ createdAt: -1 })
        .limit(50)
        .populate('referredUserId', 'username firstName lastName avatar')
        .lean(),
      AffiliateReferral.exists({ referredUserId: user._id }),
    ]);

    const totalEarned = referrals.reduce((sum, r) => sum + Number(r.commissionAmount || 0), 0);

    return apiSuccess({
      code: user.username,
      rewardPerReferral: REFERRAL_REWARD_DEFAULT,
      currency,
      totalReferrals: referrals.length,
      totalEarned,
      alreadyClaimedReferral: Boolean(alreadyClaimed),
      referrals: referrals.map((r) => ({
        id: String(r._id),
        referredLabel: r.referredLabel,
        referredUser: r.referredUserId,
        commissionAmount: r.commissionAmount,
        currency: r.currency,
        status: r.status,
        createdAt: r.createdAt,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

const claimRefSchema = z.object({
  code: z.string().trim().min(2).max(60),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = claimRefSchema.parse(await req.json());
    const cleanCode = body.code.replace(/^@/, '').toLowerCase();

    if (cleanCode === user.username.toLowerCase()) {
      throw new ValidationError('You cannot use your own referral code.');
    }

    const already = await AffiliateReferral.exists({ referredUserId: user._id });
    if (already) {
      throw new ValidationError('You have already applied a referral code.');
    }

    const referrer = await User.findOne({ username: cleanCode, deletedAt: null })
      .select('_id username')
      .lean();
    if (!referrer) throw new NotFoundError('Referral code not found.');

    const appCfg = await getSettingsGroup('app');
    const currency = appCfg.defaultCurrency || 'NGN';
    const reward = REFERRAL_REWARD_DEFAULT;

    await creditWalletIdempotent({
      userId: referrer._id,
      amount: reward,
      currency,
      transactionType: TransactionType.REFERRAL,
      idempotencyKey: `ref:${String(referrer._id)}:${String(user._id)}`,
      metadata: { referredUserId: String(user._id), referredUsername: user.username },
    });

    await AffiliateReferral.create({
      referrerId: referrer._id,
      referredUserId: user._id,
      referredLabel: `@${user.username}`,
      code: referrer.username,
      commissionAmount: reward,
      currency,
      status: 'credited',
    });

    await dispatchNotification({
      recipientId: referrer._id,
      actorId: user._id,
      type: 'AFFILIATE_REWARD',
      category: 'important',
      title: 'Referral reward credited!',
      message: `@${user.username} joined with your referral code. ${currency} ${reward.toLocaleString()} added to your wallet.`,
      actionUrl: '/affiliates',
    });

    return apiSuccess({ claimed: true, referrer: referrer.username });
  } catch (err) {
    return apiError(err);
  }
}
