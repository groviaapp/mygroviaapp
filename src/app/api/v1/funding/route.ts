import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess } from '@/lib/api-response';
import { FundingCampaign } from '@/models/Monetization';
import { getSettingsGroup } from '@/services/settings.service';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const tab = (searchParams.get('tab') || 'active').trim().toLowerCase();
    const category = (searchParams.get('category') || '').trim();
    const q = (searchParams.get('q') || '').trim();

    const filter: Record<string, unknown> = { status: { $ne: 'closed' } };
    if (tab === 'mine') {
      if (!authCtx) return apiSuccess([]);
      filter.creatorId = authCtx.user._id;
      delete filter.status;
    }
    if (category && category !== 'all') {
      filter.category = new RegExp(`^${category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: re }, { description: re }, { category: re }];
    }

    const campaigns = await FundingCampaign.find(filter)
      .sort({ createdAt: -1 })
      .limit(40)
      .populate('creatorId', 'username firstName lastName avatar verified')
      .lean();

    return apiSuccess(
      campaigns.map((c) => ({
        id: String(c._id),
        title: c.title,
        description: c.description,
        category: c.category,
        coverUrl: c.coverUrl,
        goalAmount: c.goalAmount,
        raisedAmount: c.raisedAmount,
        progressPct: Math.min(100, Math.round((c.raisedAmount / Math.max(1, c.goalAmount)) * 100)),
        currency: c.currency,
        donorsCount: c.donorsCount,
        status: c.status,
        endsAt: c.endsAt,
        creator: c.creatorId,
        isCreator: Boolean(
          authCtx &&
            String((c.creatorId as { _id?: unknown })?._id || c.creatorId) ===
              String(authCtx.user._id)
        ),
        createdAt: c.createdAt,
      }))
    );
  } catch (err) {
    return apiError(err);
  }
}

const createCampaignSchema = z.object({
  title: z.string().trim().min(4).max(180),
  description: z.string().trim().min(10).max(5000),
  category: z.string().trim().max(60).default('Community'),
  goalAmount: z.number().min(100).max(1000000000),
  coverUrl: z.string().trim().optional(),
  endsAt: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = createCampaignSchema.parse(await req.json());
    const appCfg = await getSettingsGroup('app');

    const campaign = await FundingCampaign.create({
      creatorId: user._id,
      title: body.title,
      description: body.description,
      category: body.category || 'Community',
      goalAmount: Number(body.goalAmount),
      currency: appCfg.defaultCurrency || 'NGN',
      coverUrl: body.coverUrl || '/assets/covers/default-cover.png',
      endsAt: body.endsAt ? new Date(body.endsAt) : null,
    });

    return apiSuccess({ id: String(campaign._id) }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
