import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess } from '@/lib/api-response';
import { OfferListing } from '@/models/Monetization';
import { getSettingsGroup } from '@/services/settings.service';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const tab = (searchParams.get('tab') || 'active').trim().toLowerCase();
    const q = (searchParams.get('q') || '').trim();

    const filter: Record<string, unknown> = { status: 'active' };
    if (tab === 'mine') {
      if (!authCtx) return apiSuccess([]);
      filter.creatorId = authCtx.user._id;
      delete filter.status;
    } else if (tab === 'claimed') {
      if (!authCtx) return apiSuccess([]);
      filter.claimedBy = authCtx.user._id;
    }

    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: re }, { description: re }, { discountLabel: re }, { category: re }];
    }

    const offers = await OfferListing.find(filter)
      .sort({ createdAt: -1 })
      .limit(40)
      .populate('creatorId', 'username firstName lastName avatar verified')
      .lean();

    return apiSuccess(
      offers.map((o) => {
        const claimed = Boolean(
          authCtx && o.claimedBy?.some((uid) => String(uid) === String(authCtx.user._id))
        );
        const isCreator = Boolean(
          authCtx &&
            String((o.creatorId as { _id?: unknown })?._id || o.creatorId) ===
              String(authCtx.user._id)
        );
        return {
          id: String(o._id),
          title: o.title,
          description: o.description,
          category: o.category,
          offerType: o.offerType,
          discountLabel: o.discountLabel,
          promoCode: claimed || isCreator ? o.promoCode : '',
          hasPromoCode: Boolean(o.promoCode),
          price: o.price,
          originalPrice: o.originalPrice,
          currency: o.currency,
          coverUrl: o.coverUrl,
          location: o.location,
          expiresAt: o.expiresAt,
          claimsCount: o.claimsCount,
          claimed,
          isCreator,
          creator: o.creatorId,
          createdAt: o.createdAt,
        };
      })
    );
  } catch (err) {
    return apiError(err);
  }
}

const createOfferSchema = z.object({
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().max(3000).default(''),
  category: z.string().trim().max(60).default('Shopping'),
  offerType: z.enum(['percent_off', 'amount_off', 'bogo', 'bundle']).default('percent_off'),
  discountLabel: z.string().trim().min(2).max(60),
  promoCode: z.string().trim().max(40).default(''),
  price: z.number().min(0).default(0),
  originalPrice: z.number().min(0).default(0),
  location: z.string().trim().max(140).default(''),
  coverUrl: z.string().trim().optional(),
  expiresAt: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = createOfferSchema.parse(await req.json());
    const appCfg = await getSettingsGroup('app');

    const offer = await OfferListing.create({
      creatorId: user._id,
      title: body.title,
      description: body.description,
      category: body.category || 'Shopping',
      offerType: body.offerType,
      discountLabel: body.discountLabel,
      promoCode: body.promoCode.toUpperCase(),
      price: body.price,
      originalPrice: body.originalPrice,
      currency: appCfg.defaultCurrency || 'NGN',
      location: body.location,
      coverUrl: body.coverUrl || '/assets/covers/default-cover.png',
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
    });

    return apiSuccess({ id: String(offer._id) }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
