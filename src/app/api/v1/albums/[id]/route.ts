import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, ForbiddenError, NotFoundError } from '@/lib/api-response';
import { PhotoAlbum } from '@/models/RichMedia';
import { Media } from '@/models/Media';
import { Follow } from '@/models/SocialGraph';
import { FollowStatus, UserRole } from '@/types/enums';
import { serializeMedia } from '@/services/media.service';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Album not found.');
    const authCtx = await getOptionalAuth(req);

    const album = await PhotoAlbum.findById(id)
      .populate('userId', 'username firstName lastName avatar verified')
      .lean();
    if (!album) throw new NotFoundError('Album not found.');

    const ownerIdStr = String((album.userId as { _id?: unknown })?._id || album.userId);
    const isOwner = Boolean(authCtx && String(authCtx.user._id) === ownerIdStr);

    if (album.privacy === 'only_me' && !isOwner) {
      throw new ForbiddenError('This album is private.');
    }
    if (album.privacy === 'followers' && !isOwner) {
      const isFollower = authCtx
        ? Boolean(
            await Follow.exists({
              followerId: authCtx.user._id,
              followingId: ownerIdStr,
              status: FollowStatus.FOLLOWING,
            })
          )
        : false;
      if (!isFollower) throw new ForbiddenError('This album is only visible to followers.');
    }

    const mediaDocs =
      album.mediaIds?.length > 0
        ? await Media.find({ _id: { $in: album.mediaIds } }).lean()
        : [];
    const mediaById = new Map(mediaDocs.map((m) => [String(m._id), serializeMedia(m as never)]));
    const orderedPhotos = (album.mediaIds || [])
      .map((mid) => mediaById.get(String(mid)))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    return apiSuccess({
      album: {
        id: String(album._id),
        title: album.title,
        description: album.description,
        coverUrl: album.coverUrl || orderedPhotos[0]?.publicUrl || '',
        privacy: album.privacy,
        photosCount: orderedPhotos.length,
        owner: album.userId,
        isOwner,
        createdAt: album.createdAt,
      },
      photos: orderedPhotos,
    });
  } catch (err) {
    return apiError(err);
  }
}

const updateAlbumSchema = z.object({
  addMediaIds: z.array(z.string()).max(30).optional(),
  removeMediaId: z.string().optional(),
  title: z.string().trim().min(2).max(140).optional(),
  description: z.string().trim().max(1500).optional(),
  privacy: z.enum(['public', 'followers', 'only_me']).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Album not found.');

    const album = await PhotoAlbum.findById(id);
    if (!album) throw new NotFoundError('Album not found.');
    if (String(album.userId) !== String(user._id)) {
      throw new ForbiddenError('Only the album owner can edit this album.');
    }

    const body = updateAlbumSchema.parse(await req.json());
    if (body.title !== undefined) album.title = body.title;
    if (body.description !== undefined) album.description = body.description;
    if (body.privacy !== undefined) album.privacy = body.privacy;

    if (body.addMediaIds && body.addMediaIds.length > 0) {
      const existing = new Set(album.mediaIds.map((m) => String(m)));
      for (const raw of body.addMediaIds) {
        if (Types.ObjectId.isValid(raw) && !existing.has(raw)) {
          album.mediaIds.push(new Types.ObjectId(raw));
          existing.add(raw);
        }
      }
      if (!album.coverUrl && album.mediaIds.length > 0) {
        const first = await Media.findById(album.mediaIds[0]).lean();
        if (first) album.coverUrl = serializeMedia(first as never).publicUrl || '';
      }
    }

    if (body.removeMediaId && Types.ObjectId.isValid(body.removeMediaId)) {
      album.mediaIds = album.mediaIds.filter((m) => String(m) !== body.removeMediaId);
    }

    album.photosCount = album.mediaIds.length;
    await album.save();
    return apiSuccess({ updated: true, photosCount: album.photosCount });
  } catch (err) {
    return apiError(err);
  }
}

export const PATCH = POST;

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Album not found.');

    const album = await PhotoAlbum.findById(id);
    if (!album) throw new NotFoundError('Album not found.');

    const isAllowed =
      String(album.userId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Only the album owner can delete this album.');

    await PhotoAlbum.deleteOne({ _id: album._id });
    return apiSuccess({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
