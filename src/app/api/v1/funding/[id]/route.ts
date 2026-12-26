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
import { FundingCampaign, FundingDonation } from '@/models/Monetization';
import { User } from '@/models/User';
import { UserRole } from '@/types/enums';
import { transferFunds } from '@/services/wallet.service';
import { dispatchNotification } from '@/services/notification.service';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Campaign not found.');
    const authCtx = await getOptionalAuth(req);

    const [campaign, donations] = await Promise.all([
      FundingCampaign.findById(id)
        .populate('creatorId', 'username firstName lastName avatar verified')
        .lean(),
      FundingDonation.find({ campaignId: id })
        .sort({ createdAt: -1 })
        .limit(40)
        .populate('donorId', 'username firstName lastName avatar verified')
        .lean(),
    ]);
    if (!campaign) throw new NotFoundError('Campaign not found.');

    const creatorIdStr = String(
      (campaign.creatorId as { _id?: unknown })?._id || campaign.creatorId
    );
    return apiSuccess({
      campaign: {
        id: String(campaign._id),
        title: campaign.title,
        description: campaign.description,
        category: campaign.category,
        coverUrl: campaign.coverUrl,
        goalAmount: campaign.goalAmount,
        raisedAmount: campaign.raisedAmount,
        progressPct: Math.min(
          100,
          Math.round((campaign.raisedAmount / Math.max(1, campaign.goalAmount)) * 100)
        ),
        currency: campaign.currency,
        donorsCount: campaign.donorsCount,
        status: campaign.status,
        endsAt: campaign.endsAt,
        creator: campaign.creatorId,
        isCreator: Boolean(authCtx && String(authCtx.user._id) === creatorIdStr),
        createdAt: campaign.createdAt,
      },
      donations: donations.map((d) => ({
        id: String(d._id),
        amount: d.amount,
        currency: d.currency,
        message: d.message,
        isAnonymous: d.isAnonymous,
        donor: d.isAnonymous ? null : d.donorId,
        createdAt: d.createdAt,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

const donateSchema = z.object({
  amount: z.number().min(1),
  message: z.string().trim().max(400).default(''),
  isAnonymous: z.boolean().default(false),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Campaign not found.');
    const body = donateSchema.parse(await req.json());

    const campaign = await FundingCampaign.findById(id);
    if (!campaign || campaign.status === 'closed') {
      throw new NotFoundError('Campaign is no longer accepting donations.');
    }
    if (String(campaign.creatorId) === String(user._id)) {
      throw new ValidationError('You cannot donate to your own campaign.');
    }

    const creator = await User.findById(campaign.creatorId).select('username').lean();
    if (!creator) throw new NotFoundError('Campaign creator not found.');

    await transferFunds({
      senderId: String(user._id),
      receiverWalletNumberOrUsername: creator.username,
      amount: body.amount,
      message: `Donation to "${campaign.title}"`,
      idempotencyKey: `funding:${String(user._id)}:${String(campaign._id)}:${Date.now()}`,
    });

    await FundingDonation.create({
      campaignId: campaign._id,
      donorId: user._id,
      amount: body.amount,
      currency: campaign.currency,
      message: body.message,
      isAnonymous: body.isAnonymous,
    });

    campaign.raisedAmount = Number((campaign.raisedAmount + body.amount).toFixed(2));
    campaign.donorsCount += 1;
    if (campaign.raisedAmount >= campaign.goalAmount) {
      campaign.status = 'completed';
    }
    await campaign.save();

    await dispatchNotification({
      recipientId: campaign.creatorId,
      actorId: user._id,
      type: 'FUNDING_DONATION',
      category: 'important',
      title: 'New campaign donation',
      message: `${body.isAnonymous ? 'An anonymous supporter' : `@${user.username}`} donated ${campaign.currency} ${body.amount.toLocaleString()} to "${campaign.title}".`,
      actionUrl: `/funding/${String(campaign._id)}`,
    });

    return apiSuccess({
      donated: true,
      raisedAmount: campaign.raisedAmount,
      donorsCount: campaign.donorsCount,
    });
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
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Campaign not found.');

    const campaign = await FundingCampaign.findById(id);
    if (!campaign) throw new NotFoundError('Campaign not found.');
    const isAllowed =
      String(campaign.creatorId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Cannot delete this campaign.');

    await Promise.all([
      FundingDonation.deleteMany({ campaignId: campaign._id }),
      FundingCampaign.deleteOne({ _id: campaign._id }),
    ]);
    return apiSuccess({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
