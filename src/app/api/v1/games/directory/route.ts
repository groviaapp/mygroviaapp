import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, ForbiddenError, ValidationError } from '@/lib/api-response';
import { GameListing } from '@/models/Entertainment';
import { UserRole } from '@/types/enums';
import { slugifyCommunityName } from '@/services/community-posts.service';

async function ensureFlagshipGame() {
  const exists = await GameListing.exists({ slug: 'tic-tac-toe-arena' });
  if (!exists) {
    await GameListing.create({
      title: 'Tic-Tac-Toe Arena',
      slug: 'tic-tac-toe-arena',
      category: 'Multiplayer',
      description:
        'Grovia flagship game! Challenge Dora the Clever Fox solo or play live online matches with friends.',
      thumbnailUrl: '/assets/covers/default-cover.png',
      embedUrl: '/games',
      isInternalRoute: true,
      isFeatured: true,
      status: 'active',
    });
  }
}

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    await ensureFlagshipGame();
    const { searchParams } = new URL(req.url);
    const category = (searchParams.get('category') || '').trim();
    const q = (searchParams.get('q') || '').trim();

    const filter: Record<string, unknown> = { status: 'active' };
    if (category && category !== 'all') {
      filter.category = new RegExp(`^${category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: re }, { description: re }, { category: re }];
    }

    const games = await GameListing.find(filter)
      .sort({ isFeatured: -1, playsCount: -1, createdAt: -1 })
      .limit(40)
      .lean();

    return apiSuccess(
      games.map((g) => ({
        id: String(g._id),
        title: g.title,
        slug: g.slug,
        category: g.category,
        description: g.description,
        thumbnailUrl: g.thumbnailUrl,
        embedUrl: g.embedUrl,
        isInternalRoute: g.isInternalRoute,
        playsCount: g.playsCount,
        isFeatured: g.isFeatured,
      }))
    );
  } catch (err) {
    return apiError(err);
  }
}

const gameActionSchema = z.object({
  action: z.enum(['create', 'play', 'delete']).default('create'),
  gameId: z.string().optional(),
  title: z.string().trim().min(2).max(120).optional(),
  category: z.string().trim().max(60).optional(),
  description: z.string().trim().max(1000).optional(),
  thumbnailUrl: z.string().trim().optional(),
  embedUrl: z.string().trim().optional(),
});

export async function POST(req: NextRequest) {
  try {
    await connectDB();
    const body = gameActionSchema.parse(await req.json());

    if (body.action === 'play') {
      if (body.gameId && Types.ObjectId.isValid(body.gameId)) {
        await GameListing.updateOne({ _id: body.gameId }, { $inc: { playsCount: 1 } });
      }
      return apiSuccess({ ok: true });
    }

    const { user } = await requireAuth(req);
    const isAdmin = user.role === UserRole.ROOT || user.role === UserRole.ADMIN;
    if (!isAdmin) throw new ForbiddenError('Only admins can manage the Games Directory.');

    if (body.action === 'delete') {
      if (!body.gameId || !Types.ObjectId.isValid(body.gameId)) {
        throw new ValidationError('Valid gameId is required.');
      }
      await GameListing.deleteOne({ _id: body.gameId, slug: { $ne: 'tic-tac-toe-arena' } });
      return apiSuccess({ deleted: true });
    }

    if (!body.title || !body.embedUrl) {
      throw new ValidationError('Game title and embed URL are required.');
    }

    let slug = slugifyCommunityName(body.title);
    if (await GameListing.exists({ slug })) {
      slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const game = await GameListing.create({
      title: body.title,
      slug,
      category: body.category || 'Arcade',
      description: body.description || '',
      thumbnailUrl: body.thumbnailUrl || '/assets/covers/default-cover.png',
      embedUrl: body.embedUrl,
      isInternalRoute: body.embedUrl.startsWith('/'),
    });

    return apiSuccess({ id: String(game._id), slug: game.slug }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
