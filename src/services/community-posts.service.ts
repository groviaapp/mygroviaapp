import { Types } from 'mongoose';
import { Bookmark, Post, Reaction } from '@/models/Post';
import { Media } from '@/models/Media';
import { serializeMedia } from '@/services/media.service';
import { PostStatus } from '@/types/enums';

export function slugifyCommunityName(raw: string): string {
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || `community-${Date.now().toString(36)}`
  );
}

/**
 * Fetches and serializes posts belonging to a Page, Group, or Event in the exact
 * shape expected by `<PostCard />`.
 */
export async function getSerializedCommunityPosts(params: {
  filter: Record<string, unknown>;
  viewerId?: Types.ObjectId | null;
  limit?: number;
}) {
  const limit = Math.min(40, Math.max(1, params.limit ?? 20));
  const posts = await Post.find({
    status: { $in: [PostStatus.ACTIVE, PostStatus.PUBLISHED] },
    ...params.filter,
  })
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('userId', 'username firstName lastName avatar verified caption')
    .lean();

  if (posts.length === 0) return [];

  const postIds = posts.map((p) => p._id);
  const [mediaRows, userReactions, userBookmarks] = await Promise.all([
    Media.find({ targetType: 'post', targetId: { $in: postIds } })
      .sort({ order: 1 })
      .lean(),
    params.viewerId
      ? Reaction.find({
          userId: params.viewerId,
          targetType: 'post',
          targetId: { $in: postIds },
        })
          .select('targetId unifiedId')
          .lean()
      : [],
    params.viewerId
      ? Bookmark.find({
          userId: params.viewerId,
          targetType: 'post',
          targetId: { $in: postIds },
        })
          .select('targetId')
          .lean()
      : [],
  ]);

  const mediaMap = new Map<string, ReturnType<typeof serializeMedia>[]>();
  for (const m of mediaRows) {
    const key = String(m.targetId);
    mediaMap.set(key, [...(mediaMap.get(key) || []), serializeMedia(m as never)]);
  }

  const reactMap = new Map<string, string[]>();
  for (const r of userReactions) {
    const key = String(r.targetId);
    reactMap.set(key, [...(reactMap.get(key) || []), r.unifiedId]);
  }

  const bmSet = new Set(userBookmarks.map((b) => String(b.targetId)));

  return posts.map((p) => {
    const reactionsCount = Array.isArray(p.reactionSummary)
      ? p.reactionSummary.reduce((sum, r) => sum + ((r as { count?: number }).count || 0), 0)
      : 0;
    return {
      ...p,
      id: String(p._id),
      author: p.userId,
      media: mediaMap.get(String(p._id)) || [],
      viewerReactions: reactMap.get(String(p._id)) || [],
      isBookmarked: bmSet.has(String(p._id)),
      viewerReposted: false,
      reactionsCount,
    };
  });
}
