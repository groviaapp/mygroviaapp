import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import {
  apiError,
  apiSuccess,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/lib/api-response';
import { MovieListing } from '@/models/Entertainment';
import { Wallet, WalletTransaction } from '@/models/Finance';
import {
  TransactionDirection,
  TransactionStatus,
  TransactionType,
  UserRole,
} from '@/types/enums';
import { ensureWallet } from '@/services/wallet.service';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Movie not found.');
    const authCtx = await getOptionalAuth(req);

    const movie = await MovieListing.findById(id).lean();
    if (!movie || movie.status !== 'active') throw new NotFoundError('Movie not found.');

    await MovieListing.updateOne({ _id: movie._id }, { $inc: { viewsCount: 1 } });

    const isAdmin = Boolean(
      authCtx && (authCtx.user.role === UserRole.ROOT || authCtx.user.role === UserRole.ADMIN)
    );
    const hasAccess =
      movie.price <= 0 ||
      isAdmin ||
      Boolean(authCtx && movie.unlockedBy?.some((u) => String(u) === String(authCtx.user._id)));

    return apiSuccess({
      id: String(movie._id),
      title: movie.title,
      genre: movie.genre,
      releaseYear: movie.releaseYear,
      durationMinutes: movie.durationMinutes,
      description: movie.description,
      posterUrl: movie.posterUrl,
      streamUrl: hasAccess ? movie.streamUrl : '',
      price: movie.price,
      currency: movie.currency,
      viewsCount: movie.viewsCount + 1,
      hasAccess,
      isAdmin,
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Movie not found.');

    const movie = await MovieListing.findById(id);
    if (!movie || movie.status !== 'active') throw new NotFoundError('Movie not found.');

    const already = movie.unlockedBy.some((u) => String(u) === String(user._id));
    if (already || movie.price <= 0) {
      return apiSuccess({ unlocked: true, streamUrl: movie.streamUrl });
    }

    const wallet = await ensureWallet(user._id);
    const debited = await Wallet.findOneAndUpdate(
      { _id: wallet._id, balance: { $gte: movie.price } },
      { $inc: { balance: -movie.price } },
      { new: true }
    );
    if (!debited) {
      throw new ValidationError(
        `Insufficient wallet balance. Need ${movie.currency} ${movie.price.toLocaleString()}.`
      );
    }

    await WalletTransaction.create({
      walletId: wallet._id,
      userId: user._id,
      amount: movie.price,
      commission: 0,
      currency: movie.currency,
      transactionType: TransactionType.PAYMENT,
      isInternal: true,
      direction: TransactionDirection.OUTGOING,
      status: TransactionStatus.COMPLETED,
      idempotencyKey: `movie:${String(user._id)}:${String(movie._id)}`,
      metadata: { movieId: String(movie._id), title: movie.title },
    });

    movie.unlockedBy.push(user._id);
    await movie.save();

    return apiSuccess({ unlocked: true, streamUrl: movie.streamUrl });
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
    const isAdmin = user.role === UserRole.ROOT || user.role === UserRole.ADMIN;
    if (!isAdmin) throw new ForbiddenError('Only admins can delete movies.');

    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Movie not found.');
    await MovieListing.deleteOne({ _id: id });
    return apiSuccess({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
