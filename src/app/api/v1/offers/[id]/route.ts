import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { connectDB } from '@/lib/db';
import { requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, ForbiddenError, NotFoundError } from '@/lib/api-response';
import { OfferListing } from '@/models/Monetization';
import { UserRole } from '@/types/enums';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Offer not found.');

    const offer = await OfferListing.findById(id);
    if (!offer || offer.status !== 'active') throw new NotFoundError('Offer not available.');

    const already = offer.claimedBy.some((uid) => String(uid) === String(user._id));
    if (!already) {
      offer.claimedBy.push(user._id);
      offer.claimsCount = offer.claimedBy.length;
      await offer.save();
    }

    return apiSuccess({
      claimed: true,
      promoCode: offer.promoCode,
      claimsCount: offer.claimsCount,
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
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Offer not found.');

    const offer = await OfferListing.findById(id);
    if (!offer) throw new NotFoundError('Offer not found.');
    const isAllowed =
      String(offer.creatorId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Cannot delete this offer.');

    await OfferListing.deleteOne({ _id: offer._id });
    return apiSuccess({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
