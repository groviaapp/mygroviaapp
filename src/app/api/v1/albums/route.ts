import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, NotFoundError } from '@/lib/api-response';
import { PhotoAlbum } from '@/models/RichMedia';
import { Media } from '@/models/Media';
import { User } from '@/models/User';
import { Follow } from '@/models/SocialGraph';
import { FollowStatus } from '@/types/enums';
import { serializeMedia } from '@/services/media.service';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const username = (searchParams.get('username') || '').replace(/^@/, '').trim().toLowerCase();
    const mine = searchParams.get('mine') === '1';
    const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit') || 30)));

    const filter: Record<string, unknown> = {};

    if (mine) {
      if (!authCtx) return apiSuccess([]);
      filter.userId = authCtx.user._id;
    } else if (username) {
      const targetUser = await User.findOne({ username, deletedAt: null }).select('_id').lean();
      if (!targetUser) throw new NotFoundError('User not found.');
      filter.userId = targetUser._id;

      const isSelf = Boolean(authCtx && String(authCtx.user._id) === String(targetUser._id));
      if (!isSelf) {
        const isFollower = authCtx
          ? Boolean(
              await Follow.exists({
                followerId: authCtx.user._id,
                followingId: targetUser._id,
                status: FollowStatus.FOLLOWING,
              })
            )
          : false;
        filter.privacy = isFollower ? { $in: ['public', 'followers'] } : 'public';
      }
    } else {
      filter.privacy = 'public';
    }

    const albums = await PhotoAlbum.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('userId', 'username firstName lastName avatar verified')
      .lean();

    const firstMediaIds = albums
      .map((a) => (Array.isArray(a.mediaIds) && a.mediaIds.length > 0 ? a.mediaIds[0] : null))
      .filter((id): id is Types.ObjectId => Boolean(id));

    const previewMedia =
      firstMediaIds.length > 0
        ? await Media.find({ _id: { $in: firstMediaIds } }).lean()
        : [];
    const previewMap = new Map(
      previewMedia.map((m) => [String(m._id), serializeMedia(m as never)])
    );

    return apiSuccess(
      albums.map((album) => {
        const firstId = album.mediaIds?.[0] ? String(album.mediaIds[0]) : null;
        const fallbackCover = firstId ? previewMap.get(firstId)?.publicUrl || '' : '';
        return {
          id: String(album._id),
          title: album.title,
          description: album.description,
          coverUrl: album.coverUrl || fallbackCover,
          privacy: album.privacy,
          photosCount: album.photosCount || album.mediaIds?.length || 0,
          owner: album.userId,
          isOwner: Boolean(
            authCtx &&
              String((album.userId as { _id?: unknown })?._id || album.userId) ===
                String(authCtx.user._id)
          ),
          createdAt: album.createdAt,
        };
      })
    );
  } catch (err) {
    return apiError(err);
  }
}

const createAlbumSchema = z.object({
  title: z.string().trim().min(2, 'Album title must be at least 2 characters.').max(140),
  description: z.string().trim().max(1500).default(''),
  privacy: z.enum(['public', 'followers', 'only_me']).default('public'),
  mediaIds: z.array(z.string()).max(40).default([]),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = createAlbumSchema.parse(await req.json());

    const validIds = body.mediaIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));

    let coverUrl = '';
    if (validIds.length > 0) {
      const firstMedia = await Media.findOne({ _id: validIds[0], ownerId: user._id }).lean();
      if (firstMedia) {
        coverUrl = serializeMedia(firstMedia as never).publicUrl || '';
      }
    }

    const album = await PhotoAlbum.create({
      userId: user._id,
      title: body.title,
      description: body.description,
      privacy: body.privacy,
      coverUrl,
      mediaIds: validIds,
      photosCount: validIds.length,
    });

    return apiSuccess({ id: String(album._id) }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
