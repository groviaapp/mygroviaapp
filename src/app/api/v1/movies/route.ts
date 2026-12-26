import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, ForbiddenError } from '@/lib/api-response';
import { MovieListing } from '@/models/Entertainment';
import { UserRole } from '@/types/enums';
import { getSettingsGroup } from '@/services/settings.service';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const genre = (searchParams.get('genre') || '').trim();
    const q = (searchParams.get('q') || '').trim();

    const filter: Record<string, unknown> = { status: 'active' };
    if (genre && genre !== 'all') {
      filter.genre = new RegExp(`^${genre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: re }, { description: re }, { genre: re }];
    }

    const movies = await MovieListing.find(filter)
      .sort({ createdAt: -1 })
      .limit(40)
      .lean();

    return apiSuccess(
      movies.map((m) => {
        const isUploader = Boolean(authCtx && String(m.uploaderId) === String(authCtx.user._id));
        const hasAccess =
          m.price <= 0 ||
          isUploader ||
          Boolean(authCtx && m.unlockedBy?.some((u) => String(u) === String(authCtx.user._id)));
        return {
          id: String(m._id),
          title: m.title,
          genre: m.genre,
          releaseYear: m.releaseYear,
          durationMinutes: m.durationMinutes,
          description: m.description,
          posterUrl: m.posterUrl,
          price: m.price,
          currency: m.currency,
          viewsCount: m.viewsCount,
          hasAccess,
          createdAt: m.createdAt,
        };
      })
    );
  } catch (err) {
    return apiError(err);
  }
}

const createMovieSchema = z.object({
  title: z.string().trim().min(2).max(180),
  genre: z.string().trim().max(60).default('Drama'),
  releaseYear: z.number().int().min(1920).max(2100).default(new Date().getFullYear()),
  durationMinutes: z.number().int().min(1).max(600).default(90),
  description: z.string().trim().max(3000).default(''),
  posterUrl: z.string().trim().optional(),
  streamUrl: z.string().trim().url('A valid stream or R2 video URL is required.'),
  price: z.number().min(0).default(0),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    const isAdmin = user.role === UserRole.ROOT || user.role === UserRole.ADMIN;
    if (!isAdmin) throw new ForbiddenError('Only admins can add movies to the catalog.');

    await connectDB();
    const body = createMovieSchema.parse(await req.json());
    const appCfg = await getSettingsGroup('app');

    const movie = await MovieListing.create({
      uploaderId: user._id,
      title: body.title,
      genre: body.genre,
      releaseYear: body.releaseYear,
      durationMinutes: body.durationMinutes,
      description: body.description,
      posterUrl: body.posterUrl || '/assets/covers/default-cover.png',
      streamUrl: body.streamUrl,
      price: body.price,
      currency: appCfg.defaultCurrency || 'NGN',
    });

    return apiSuccess({ id: String(movie._id) }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
