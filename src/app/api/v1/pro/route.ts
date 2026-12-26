import crypto from 'crypto';
import { NextRequest } from 'next/server';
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
import { ProPackage, UserProMembership } from '@/models/Monetization';
import { Wallet, WalletTransaction } from '@/models/Finance';
import { User } from '@/models/User';
import {
  TransactionDirection,
  TransactionStatus,
  TransactionType,
  UserRole,
} from '@/types/enums';
import { ensureWallet } from '@/services/wallet.service';
import { getSettingsGroup } from '@/services/settings.service';

async function ensureDefaultProPackages(currency: string) {
  const count = await ProPackage.countDocuments();
  if (count > 0) return;
  await ProPackage.insertMany([
    {
      slug: 'grovia-pro',
      name: 'Grovia Pro',
      tagline: 'Stand out with a verified badge and boosted reach.',
      price: 2500,
      currency,
      durationDays: 30,
      grantVerified: true,
      boostQuota: 3,
      adCredits: 500,
      perks: [
        'Verified profile badge',
        '3 boosted posts per month',
        'Priority feed & people discovery',
        'Custom colored post cards & scheduling',
      ],
      sortOrder: 1,
    },
    {
      slug: 'creator-plus',
      name: 'Creator Plus',
      tagline: 'Built for active creators monetizing posts, courses, and reels.',
      price: 6500,
      currency,
      durationDays: 30,
      grantVerified: true,
      boostQuota: 10,
      adCredits: 2000,
      perks: [
        'Everything in Grovia Pro',
        '10 boosted posts per month',
        'Lower monetization fees on paid posts & courses',
        'Featured placement in Reels & Blogs',
      ],
      sortOrder: 2,
    },
    {
      slug: 'business-vip',
      name: 'Business VIP',
      tagline: 'Maximum visibility for brands, stores, and pages.',
      price: 15000,
      currency,
      durationDays: 30,
      grantVerified: true,
      boostQuota: 25,
      adCredits: 5000,
      perks: [
        'Everything in Creator Plus',
        '25 boosted posts per month',
        'Priority Ad delivery & Marketplace placement',
        'Dedicated support priority',
      ],
      sortOrder: 3,
    },
  ]);
}

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const appCfg = await getSettingsGroup('app');
    const currency = appCfg.defaultCurrency || 'NGN';
    await ensureDefaultProPackages(currency);

    const [packages, activeMembership] = await Promise.all([
      ProPackage.find({ isActive: true }).sort({ sortOrder: 1, price: 1 }).lean(),
      authCtx
        ? UserProMembership.findOne({
            userId: authCtx.user._id,
            status: 'active',
            expiresAt: { $gt: new Date() },
          })
            .sort({ expiresAt: -1 })
            .lean()
        : null,
    ]);

    return apiSuccess({
      packages: packages.map((p) => ({
        id: String(p._id),
        slug: p.slug,
        name: p.name,
        tagline: p.tagline,
        price: p.price,
        currency: p.currency || currency,
        durationDays: p.durationDays,
        grantVerified: p.grantVerified,
        boostQuota: p.boostQuota,
        adCredits: p.adCredits,
        perks: p.perks || [],
      })),
      activeMembership: activeMembership
        ? {
            id: String(activeMembership._id),
            packageSlug: activeMembership.packageSlug,
            packageName: activeMembership.packageName,
            expiresAt: activeMembership.expiresAt,
          }
        : null,
    });
  } catch (err) {
    return apiError(err);
  }
}

const proActionSchema = z.object({
  action: z.enum(['subscribe', 'create_package']).default('subscribe'),
  packageSlug: z.string().optional(),
  name: z.string().trim().min(2).max(80).optional(),
  tagline: z.string().trim().max(200).optional(),
  price: z.number().min(0).optional(),
  durationDays: z.number().int().min(1).max(365).optional(),
  grantVerified: z.boolean().optional(),
  perks: z.array(z.string().trim()).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = proActionSchema.parse(await req.json());
    const appCfg = await getSettingsGroup('app');
    const currency = appCfg.defaultCurrency || 'NGN';

    if (body.action === 'create_package') {
      const isAdmin = user.role === UserRole.ROOT || user.role === UserRole.ADMIN;
      if (!isAdmin) throw new ForbiddenError('Only admins can create Pro packages.');
      if (!body.name) throw new ValidationError('Package name is required.');
      const slug =
        body.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') +
        '-' +
        crypto.randomBytes(2).toString('hex');
      const created = await ProPackage.create({
        slug,
        name: body.name,
        tagline: body.tagline || '',
        price: Number(body.price || 0),
        currency,
        durationDays: body.durationDays || 30,
        grantVerified: body.grantVerified !== false,
        perks: body.perks || [],
      });
      return apiSuccess({ id: String(created._id), slug: created.slug }, undefined, 201);
    }

    if (!body.packageSlug) throw new ValidationError('packageSlug is required.');
    const pkg = await ProPackage.findOne({ slug: body.packageSlug, isActive: true });
    if (!pkg) throw new NotFoundError('Package not found.');

    const wallet = await ensureWallet(user._id);
    if (pkg.price > 0) {
      const debited = await Wallet.findOneAndUpdate(
        { _id: wallet._id, balance: { $gte: pkg.price } },
        { $inc: { balance: -pkg.price } },
        { new: true }
      );
      if (!debited) {
        throw new ValidationError(
          `Insufficient wallet balance. Need ${pkg.currency} ${pkg.price.toLocaleString()}.`
        );
      }

      await WalletTransaction.create({
        walletId: wallet._id,
        userId: user._id,
        amount: pkg.price,
        commission: 0,
        currency: pkg.currency || currency,
        transactionType: TransactionType.PAYMENT,
        isInternal: true,
        direction: TransactionDirection.OUTGOING,
        status: TransactionStatus.COMPLETED,
        idempotencyKey: `pro:${String(user._id)}:${pkg.slug}:${Date.now()}`,
        metadata: { packageSlug: pkg.slug, packageName: pkg.name },
      });
    }

    const expiresAt = new Date(Date.now() + pkg.durationDays * 86_400_000);
    await UserProMembership.updateMany(
      { userId: user._id, status: 'active' },
      { $set: { status: 'expired' } }
    );
    const membership = await UserProMembership.create({
      userId: user._id,
      packageId: pkg._id,
      packageSlug: pkg.slug,
      packageName: pkg.name,
      pricePaid: pkg.price,
      currency: pkg.currency || currency,
      status: 'active',
      expiresAt,
    });

    if (pkg.grantVerified) {
      await User.updateOne({ _id: user._id }, { $set: { verified: true } });
    }

    return apiSuccess(
      {
        membershipId: String(membership._id),
        packageName: pkg.name,
        expiresAt,
      },
      undefined,
      201
    );
  } catch (err) {
    return apiError(err);
  }
}
