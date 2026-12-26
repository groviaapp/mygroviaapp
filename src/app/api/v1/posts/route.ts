import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getClientIp, getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, NotFoundError, ValidationError } from '@/lib/api-response';
import { Bookmark, Post, Reaction } from '@/models/Post';
import { HiddenPost, PostUnlock } from '@/models/RichMedia';
import { CreatorSubscription } from '@/models/Finance';
import { Media } from '@/models/Media';
import { Follow, Mute } from '@/models/SocialGraph';
import { User } from '@/models/User';
import { FollowStatus, MediaType, PostStatus, PostType } from '@/types/enums';
import { extractHashtags, extractMentions, extractUrls } from '@/lib/utils';
import { encodeId } from '@/lib/hashids';
import { enforceCensorForUser } from '@/services/censor-blacklist.service';
import { fetchLinkSnapshot } from '@/services/link-preview.service';
import { getBlockedUserIdsFor } from '@/services/relations.service';
import { serializeMedia } from '@/services/media.service';
import { dispatchNotification } from '@/services/notification.service';
import { publishFeedRealtimeEvent } from '@/lib/firebase/realtime';
import { getViewerSignalProfile, rankPostsFacebookStyle } from '@/services/feed-ranking.service';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get('mode') || 'feed'; // feed | explore | trending | bookmarks | user | user_media
    const username = searchParams.get('username');
    const hashtag = searchParams.get('hashtag');
    const q = (searchParams.get('q') || '').trim();
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const limit = Math.min(30, Math.max(1, Number(searchParams.get('limit') || 15)));
    const onsetRaw = searchParams.get('onset');

    const [blockedIds, mutedIds, hiddenPostIds, followingIdsForViewer] = authCtx
      ? await Promise.all([
        getBlockedUserIdsFor(String(authCtx.user._id)),
        Mute.find({ muterId: authCtx.user._id }).distinct('mutedId'),
        HiddenPost.find({ userId: authCtx.user._id }).distinct('postId'),
        Follow.find({
          followerId: authCtx.user._id,
          status: FollowStatus.FOLLOWING,
        }).distinct('followingId'),
      ])
      : [[], [], [], []];
    const hiddenAuthorIds = [...blockedIds, ...mutedIds];
    const followingSetForViewer = new Set(followingIdsForViewer.map((id) => String(id)));

    // Dedicated ultra-fast TikTok-style Reels pipeline:
    // Avoids full-collection scans, scheduled-post checks, quote-post joins, and heavy feed ranking.
    if (mode === 'reels') {
      const requestedTab = (searchParams.get('tab') || 'for_you').trim().toLowerCase();
      const startParam = (searchParams.get('start') || '').trim();
      const seedParam = Number(searchParams.get('seed') || 0);
      const sessionSeed = Number.isFinite(seedParam) ? Math.abs(Math.floor(seedParam)) : 0;

      const reelAudienceClause: Record<string, unknown> = authCtx
        ? {
          $or: [
            { audience: { $in: ['public', null] } },
            { audience: { $exists: false } },
            { userId: authCtx.user._id },
            ...(followingIdsForViewer.length > 0
              ? [{ audience: 'followers', userId: { $in: followingIdsForViewer } }]
              : []),
          ],
        }
        : {
          $or: [{ audience: { $in: ['public', null] } }, { audience: { $exists: false } }],
        };

      const hiddenPostSet = new Set(hiddenPostIds.map((id) => String(id)));
      const blockedSet = new Set(hiddenAuthorIds.map((id) => String(id)));
      const activeFollowing = followingIdsForViewer.filter((id) => !blockedSet.has(String(id)));

      // Resolve optional expanded starting video post so it is guaranteed at index 0
      // regardless of age, followed status, or ranking window.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let startDoc: any = null;
      let startVideoMedia: ReturnType<typeof serializeMedia>[] = [];
      if (startParam) {
        const startLookup = Types.ObjectId.isValid(startParam)
          ? { _id: new Types.ObjectId(startParam) }
          : { hashId: startParam };
        const foundStart = await Post.findOne({
          ...startLookup,
          status: { $in: [PostStatus.ACTIVE, PostStatus.PUBLISHED] },
          $and: [reelAudienceClause],
        })
          .select(
            '_id hashId userId title content isReel audience commentsDisabled isPaid price subscribersOnly reactionSummary commentsCount repostsCount viewsCount createdAt'
          )
          .populate('userId', 'username firstName lastName avatar verified type')
          .lean();

        if (foundStart && foundStart.userId) {
          const foundMedia = await Media.find({
            targetType: 'post',
            targetId: foundStart._id,
            type: MediaType.VIDEO,
          })
            .sort({ order: 1, createdAt: 1 })
            .lean();
          const serializedStart = foundMedia
            .map((m) => serializeMedia(m as never))
            .filter((m) => Boolean(m.publicUrl || m.url));
          if (serializedStart.length > 0) {
            startDoc = foundStart;
            startVideoMedia = serializedStart;
          }
        }
      }

      // When launched from a feed with tab=auto, choose Following ONLY if the viewer follows
      // the expanded video's creator AND has at least 1 other visible, active followed video post;
      // otherwise use For You so swiping up always yields a rich stream of reels.
      let subTab: 'for_you' | 'following' = requestedTab === 'following' ? 'following' : 'for_you';
      if (requestedTab === 'auto' && authCtx && activeFollowing.length > 0) {
        const startAuthorId = startDoc
          ? String((startDoc.userId as { _id?: unknown } | null)?._id || startDoc.userId || '')
          : '';
        if (startAuthorId && followingSetForViewer.has(startAuthorId)) {
          const followedVideoMedia = await Media.find({
            targetType: 'post',
            type: MediaType.VIDEO,
            ownerId: { $in: activeFollowing },
            ...(startDoc ? { targetId: { $ne: startDoc._id } } : {}),
          })
            .select('targetId')
            .sort({ createdAt: -1 })
            .limit(30)
            .lean();
          const followedCandidatePostIds = followedVideoMedia
            .map((m) => m.targetId as Types.ObjectId | undefined)
            .filter((id): id is Types.ObjectId => Boolean(id) && !hiddenPostSet.has(String(id)));
          if (followedCandidatePostIds.length > 0) {
            const hasPlayableFollowedPost = await Post.exists({
              _id: { $in: followedCandidatePostIds },
              userId: { $in: activeFollowing },
              status: { $in: [PostStatus.ACTIVE, PostStatus.PUBLISHED] },
              $and: [reelAudienceClause],
            });
            if (hasPlayableFollowedPost) {
              subTab = 'following';
            }
          }
        }
      }

      const videoMediaMap = new Map<string, ReturnType<typeof serializeMedia>[]>();
      if (startDoc && startVideoMedia.length > 0) {
        videoMediaMap.set(String(startDoc._id), startVideoMedia);
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let playableReels: any[] = [];

      const canQueryFollowing = subTab !== 'following' || (Boolean(authCtx) && activeFollowing.length > 0);
      if (canQueryFollowing) {
        // Single bounded index query gets both recent video post IDs and their Media payloads
        const videoMediaFilter: Record<string, unknown> = {
          targetType: 'post',
          type: MediaType.VIDEO,
        };
        if (subTab === 'following' && activeFollowing.length > 0) {
          videoMediaFilter.ownerId = { $in: activeFollowing };
        }

        const recentVideoMedia = await Media.find(videoMediaFilter)
          .sort({ createdAt: -1 })
          .limit(180)
          .lean();

        const candidatePostIds: Types.ObjectId[] = [];
        const seenCandidateIds = new Set<string>();
        for (const m of recentVideoMedia) {
          if (!m.targetId) continue;
          const pid = String(m.targetId);
          if (startDoc && pid === String(startDoc._id)) continue;
          const serialized = serializeMedia(m as never);
          if (!serialized.publicUrl && !serialized.url) continue;
          const arr = videoMediaMap.get(pid) || [];
          arr.push(serialized);
          videoMediaMap.set(pid, arr);
          if (!seenCandidateIds.has(pid)) {
            seenCandidateIds.add(pid);
            candidatePostIds.push(m.targetId as Types.ObjectId);
          }
        }

        const filteredCandidateIds =
          hiddenPostSet.size > 0
            ? candidatePostIds.filter((oid) => !hiddenPostSet.has(String(oid)))
            : candidatePostIds;

        if (filteredCandidateIds.length > 0) {
          const reelFilter: Record<string, unknown> = {
            _id: { $in: filteredCandidateIds },
            status: { $in: [PostStatus.ACTIVE, PostStatus.PUBLISHED] },
            $and: [reelAudienceClause],
          };

          if (subTab === 'following') {
            reelFilter.userId = { $in: activeFollowing };
          } else if (hiddenAuthorIds.length > 0) {
            reelFilter.userId = { $nin: hiddenAuthorIds };
          }

          const reelDocs = await Post.find(reelFilter)
            .select(
              '_id hashId userId title content isReel audience commentsDisabled isPaid price subscribersOnly reactionSummary commentsCount repostsCount viewsCount createdAt'
            )
            .sort({ createdAt: -1 })
            .limit(120)
            .populate('userId', 'username firstName lastName avatar verified type')
            .lean();

          // Only include reels that actually have playable video media and valid author
          playableReels = reelDocs.filter((p) => {
            const mediaArr = videoMediaMap.get(String(p._id));
            return Boolean(mediaArr && mediaArr.length > 0 && p.userId);
          });
        }
      }

      let orderedReels = playableReels;
      if (subTab !== 'following') {
        // TikTok "For You" algorithm: engagement velocity + recency decay + explicit reel boost + creator diversity
        const nowMs = Date.now();
        const hashJitter = (idStr: string) => {
          let h = sessionSeed || 1337;
          for (let i = 0; i < idStr.length; i++) {
            h = (h * 31 + idStr.charCodeAt(i)) % 100003;
          }
          return (h % 1000) / 1000;
        };

        const scored = playableReels.map((p) => {
          const likes = Array.isArray(p.reactionSummary)
            ? p.reactionSummary.reduce((sum: number, r: { count?: number }) => sum + (r.count || 0), 0)
            : 0;
          const comments = Number(p.commentsCount || 0);
          const reposts = Number(p.repostsCount || 0);
          const views = Number(p.viewsCount || 0);
          const createdMs = p.createdAt ? new Date(p.createdAt).getTime() : nowMs;
          const ageHours = Math.max(0.25, (nowMs - createdMs) / 3_600_000);
          const engagement = likes * 3.2 + comments * 5 + reposts * 4 + Math.log1p(views) * 2.2;
          const recency = 48 / (ageHours + 6);
          const reelFlagBoost = (p as { isReel?: boolean }).isReel ? 18 : 0;
          const authorObj = p.userId as { _id?: unknown } | null;
          const authorIdStr = String(authorObj?._id || p.userId || '');
          // Discovery favors fresh creators slightly while keeping followed creators relevant
          const discoveryBoost = followingSetForViewer.has(authorIdStr) ? 3 : 5;
          const jitter = hashJitter(String(p._id)) * 8;
          return {
            post: p,
            authorId: authorIdStr,
            score: engagement + recency + reelFlagBoost + discoveryBoost + jitter,
          };
        });

        scored.sort((a, b) => b.score - a.score);

        // Interleave creators so the user doesn't see consecutive reels from the same creator
        const interleaved: typeof playableReels = [];
        const queue = [...scored];
        let lastAuthor = startDoc
          ? String((startDoc.userId as { _id?: unknown } | null)?._id || startDoc.userId || '')
          : '';
        while (queue.length > 0) {
          let pickIdx = queue.findIndex((item) => item.authorId !== lastAuthor);
          if (pickIdx === -1) pickIdx = 0;
          const [chosen] = queue.splice(pickIdx, 1);
          interleaved.push(chosen.post);
          lastAuthor = chosen.authorId;
        }
        orderedReels = interleaved;
      }

      if (startDoc) {
        const startIdStr = String(startDoc._id);
        orderedReels = [
          startDoc,
          ...orderedReels.filter((p) => String(p._id) !== startIdStr),
        ];
      }

      const startIdx = (page - 1) * limit;
      const pageSlice = orderedReels.slice(startIdx, startIdx + limit);
      const hasMoreReels = orderedReels.length > startIdx + limit;

      if (pageSlice.length === 0) {
        return apiSuccess([], {
          page,
          limit,
          total: orderedReels.length,
          hasMore: false,
          resolvedTab: subTab,
        });
      }

      const pageIds = pageSlice.map((p) => p._id);
      const [userReactions, userBookmarks] = authCtx
        ? await Promise.all([
          Reaction.find({
            targetType: 'post',
            targetId: { $in: pageIds },
            userId: authCtx.user._id,
          })
            .select('targetId unifiedId')
            .lean(),
          Bookmark.find({
            userId: authCtx.user._id,
            targetType: 'post',
            targetId: { $in: pageIds },
          })
            .select('targetId')
            .lean(),
        ])
        : [[], []];

      const reactMap = new Map<string, string[]>();
      for (const r of userReactions) {
        const k = String(r.targetId);
        const arr = reactMap.get(k) || [];
        arr.push(r.unifiedId);
        reactMap.set(k, arr);
      }
      const bmSet = new Set(userBookmarks.map((b) => String(b.targetId)));

      const items = pageSlice.map((p) => {
        const reactionsCount = Array.isArray(p.reactionSummary)
          ? p.reactionSummary.reduce((sum: number, r: { count?: number }) => sum + (r.count || 0), 0)
          : 0;
        const authorObj = p.userId as { _id?: unknown } | null;
        const authorIdStr = String(authorObj?._id || p.userId || '');
        return {
          ...p,
          id: String(p._id),
          author: p.userId,
          media: videoMediaMap.get(String(p._id)) || [],
          viewerReactions: reactMap.get(String(p._id)) || [],
          isBookmarked: bmSet.has(String(p._id)),
          viewerReposted: false,
          authorIsFollowing: followingSetForViewer.has(authorIdStr),
          reactionsCount,
          isLocked: false,
          viewerHasAccess: true,
        };
      });

      return apiSuccess(items, {
        page,
        limit,
        total: orderedReels.length,
        hasMore: hasMoreReels,
        resolvedTab: subTab,
      });
    }

    // Opportunistically publish any due scheduled posts so schedules stay punctual even between cron ticks
    const now = new Date();
    const dueScheduled = await Post.find({
      status: PostStatus.SCHEDULED,
      scheduledAt: { $lte: now },
    })
      .select('_id userId')
      .limit(20)
      .lean();
    if (dueScheduled.length > 0) {
      await Post.updateMany(
        { _id: { $in: dueScheduled.map((p) => p._id) }, status: PostStatus.SCHEDULED },
        { $set: { status: PostStatus.ACTIVE, createdAt: now } }
      );
      for (const p of dueScheduled) {
        await User.updateOne({ _id: p.userId }, { $inc: { publicationsCount: 1 } });
      }
    }

    const filter: Record<string, unknown> = {
      status: { $in: [PostStatus.ACTIVE, PostStatus.PUBLISHED] },
      ...(hiddenAuthorIds.length > 0 ? { userId: { $nin: hiddenAuthorIds } } : {}),
      ...(hiddenPostIds.length > 0 ? { _id: { $nin: hiddenPostIds } } : {}),
    };

    // Enforce audience visibility (public / followers / only_me)
    const audienceClause: Record<string, unknown> = authCtx
      ? {
        $or: [
          { audience: { $in: ['public', null] } },
          { audience: { $exists: false } },
          { userId: authCtx.user._id },
          ...(followingIdsForViewer.length > 0
            ? [{ audience: 'followers', userId: { $in: followingIdsForViewer } }]
            : []),
        ],
      }
      : {
        $or: [{ audience: { $in: ['public', null] } }, { audience: { $exists: false } }],
      };
    filter.$and = [audienceClause];

    if (onsetRaw) {
      const onsetDate = new Date(onsetRaw);
      if (!Number.isNaN(onsetDate.getTime())) {
        filter.createdAt = { $gt: onsetDate };
      }
    }

    if (mode === 'feed' && authCtx) {
      const followingIds = await Follow.find({
        followerId: authCtx.user._id,
        status: FollowStatus.FOLLOWING,
      }).distinct('followingId');

      const allowedAuthors = [authCtx.user._id, ...followingIds];
      const hasFollowedOrAuthoredPosts =
        authCtx.user.role !== 'root' && followingIds.length > 0
          ? await Post.exists({
            userId: { $in: allowedAuthors },
            status: { $in: [PostStatus.ACTIVE, PostStatus.PUBLISHED, PostStatus.PROCESSING_VIDEO] },
          })
          : false;

      if (hasFollowedOrAuthoredPosts) {
        filter.$or = [
          { userId: { $in: allowedAuthors }, status: { $in: [PostStatus.ACTIVE, PostStatus.PUBLISHED] } },
          { userId: authCtx.user._id, status: PostStatus.PROCESSING_VIDEO },
          { globalPinned: true },
        ];
      } else {
        filter.$or = [
          {
            status: { $in: [PostStatus.ACTIVE, PostStatus.PUBLISHED] },
            ...(hiddenAuthorIds.length > 0 ? { userId: { $nin: hiddenAuthorIds } } : {}),
          },
          { userId: authCtx.user._id, status: PostStatus.PROCESSING_VIDEO },
        ];
      }
      delete filter.status;
    } else if ((mode === 'user' || mode === 'user_media') && username) {
      const profileUser = await User.findOne({
        username: username.replace(/^@/, '').toLowerCase(),
        deletedAt: null,
      }).select('_id');
      if (!profileUser) throw new NotFoundError('User not found.');
      filter.userId = profileUser._id;
      if (mode === 'user_media') {
        const mediaPostIds = await Media.distinct('targetId', {
          ownerId: profileUser._id,
          targetType: 'post',
          type: { $ne: MediaType.TEXT },
        });
        // Match PHP ProfileController::getProfilePosts (`whereNot('type', PostType::TEXT)`)
        // plus any post carrying attached Media records or a GIF URL.
        filter.$or = [
          { type: { $ne: PostType.TEXT } },
          ...(mediaPostIds.length > 0 ? [{ _id: { $in: mediaPostIds } }] : []),
          { gifUrl: { $exists: true, $nin: [null, ''] } },
        ];
      }
    } else if (mode === 'watch' || mode === 'reels') {
      const videoPostIds = await Media.distinct('targetId', {
        targetType: 'post',
        type: MediaType.VIDEO,
      });
      const videoOr: Record<string, unknown>[] = [{ type: PostType.VIDEO }];
      if (mode === 'reels') {
        videoOr.unshift({ isReel: true });
      }
      if (videoPostIds.length > 0) {
        videoOr.push({ _id: { $in: videoPostIds } });
      }
      filter.$and = [
        ...(Array.isArray(filter.$and) ? (filter.$and as Record<string, unknown>[]) : []),
        { $or: videoOr },
      ];
      const subTab = (searchParams.get('tab') || '').trim().toLowerCase();
      if (mode === 'reels' && subTab === 'following') {
        if (!authCtx || followingIdsForViewer.length === 0) {
          return apiSuccess([], { page, limit, total: 0, hasMore: false });
        }
        filter.userId = { $in: followingIdsForViewer };
      }
    } else if (mode === 'bookmarks' && authCtx) {
      const bms = await Bookmark.find({ userId: authCtx.user._id, targetType: 'post' })
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean();
      filter._id = { $in: bms.map((b) => b.targetId) };
    }

    if (hashtag) {
      filter.hashtags = hashtag.replace(/^#/, '').toLowerCase();
    }

    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$and = [
        ...(Array.isArray(filter.$and) ? (filter.$and as Record<string, unknown>[]) : []),
        {
          $or: [
            { content: { $regex: escaped, $options: 'i' } },
            { title: { $regex: escaped, $options: 'i' } },
            { hashtags: { $regex: escaped, $options: 'i' } },
          ],
        },
      ];
    }

    type PostRow = Record<string, unknown> & {
      _id: unknown;
      userId?: unknown;
      status?: string;
      reactionSummary?: Array<{ count?: number }>;
      poll?: { choices?: Array<{ votesCount?: number }>;[key: string]: unknown } | null;
    };

    const useFacebookFeedRanking =
      !q && !hashtag && (mode === 'feed' || mode === 'explore' || mode === 'trending');

    let slicedPosts: PostRow[] = [];
    let hasMore = false;

    if (useFacebookFeedRanking) {
      const [viewerSignals, networkAndFeaturedPosts] = await Promise.all([
        authCtx ? getViewerSignalProfile(authCtx.user._id) : Promise.resolve(null),
        Post.find(filter)
          .sort({ globalPinned: -1, createdAt: -1 })
          .limit(Math.min(180, Math.max(60, (page + 2) * limit)))
          .populate('userId', 'username firstName lastName avatar verified type')
          .populate({
            path: 'quotePostId',
            populate: { path: 'userId', select: 'username firstName lastName avatar verified' },
          })
          .lean(),
      ]);

      let candidatePool = networkAndFeaturedPosts as unknown as PostRow[];

      // Facebook Discovery Blend ("Suggested for you"):
      // When followed/network pool is thin, blend unblocked/unmuted public high-engagement posts
      if (mode === 'feed' && candidatePool.length < page * limit + 5) {
        const existingIds = new Set(candidatePool.map((p) => String(p._id)));
        const discoveryFilter: Record<string, unknown> = {
          status: { $in: [PostStatus.ACTIVE, PostStatus.PUBLISHED] },
          ...(hiddenAuthorIds.length > 0 ? { userId: { $nin: hiddenAuthorIds } } : {}),
          ...(hiddenPostIds.length > 0 ? { _id: { $nin: hiddenPostIds } } : {}),
          $and: [audienceClause],
        };
        const extraPublic = await Post.find(discoveryFilter)
          .sort({ createdAt: -1 })
          .limit(60)
          .populate('userId', 'username firstName lastName avatar verified type')
          .populate({
            path: 'quotePostId',
            populate: { path: 'userId', select: 'username firstName lastName avatar verified' },
          })
          .lean();

        const novelPublic = extraPublic.filter((p) => !existingIds.has(String(p._id)));
        candidatePool = [
          ...candidatePool,
          ...(novelPublic as unknown as PostRow[]),
        ];
      }

      const ranked = rankPostsFacebookStyle({
        posts: candidatePool,
        viewerSignals,
        mode,
      });

      const startIdx = (page - 1) * limit;
      slicedPosts = ranked.slice(startIdx, startIdx + limit);
      hasMore = ranked.length > startIdx + limit;
    } else {
      const sortSpec: Record<string, 1 | -1> =
        mode === 'trending'
          ? {
            globalPinned: -1,
            commentsCount: -1,
            bookmarksCount: -1,
            viewsCount: -1,
            quotesCount: -1,
            createdAt: -1,
          }
          : mode === 'reels'
            ? { isReel: -1, createdAt: -1 }
            : mode === 'watch'
              ? { createdAt: -1, viewsCount: -1 }
              : mode === 'user'
                ? { profilePinned: -1, createdAt: -1 }
                : mode === 'user_media'
                  ? { createdAt: -1 }
                  : {
                    globalPinned: -1,
                    createdAt: -1,
                    commentsCount: -1,
                    bookmarksCount: -1,
                    viewsCount: -1,
                    quotesCount: -1,
                  };

      const rawPosts = await Post.find(filter)
        .sort(sortSpec)
        .skip(mode === 'bookmarks' ? 0 : (page - 1) * limit)
        .limit(limit + 1)
        .populate('userId', 'username firstName lastName avatar verified type')
        .populate({
          path: 'quotePostId',
          populate: { path: 'userId', select: 'username firstName lastName avatar verified' },
        })
        .lean();

      hasMore = mode === 'bookmarks' ? false : rawPosts.length > limit;
      slicedPosts = (hasMore ? rawPosts.slice(0, limit) : rawPosts) as unknown as PostRow[];
    }

    // Keep own active processing uploads merged cleanly at top of page 1
    const posts =
      page === 1 && mode === 'feed'
        ? [
          ...slicedPosts.filter((p) => p.status === PostStatus.PROCESSING_VIDEO),
          ...slicedPosts.filter((p) => p.status !== PostStatus.PROCESSING_VIDEO),
        ]
        : slicedPosts;
    const total = (page - 1) * limit + posts.length + (hasMore ? 1 : 0);

    const postIds = posts.map((p) => p._id);
    const quotedPostIds = posts
      .map((p) => {
        const q = (p as { quotePostId?: { _id?: Types.ObjectId } | null }).quotePostId;
        return q && typeof q === 'object' && q._id ? q._id : null;
      })
      .filter((qid): qid is Types.ObjectId => Boolean(qid));
    const allMediaTargetIds = [...postIds, ...quotedPostIds];

    const [mediaRows, userReactions, userBookmarks, userReposts, userUnlocks, userSubs] = await Promise.all([
      Media.find({ targetType: 'post', targetId: { $in: allMediaTargetIds } })
        .sort({ order: 1 })
        .lean(),
      authCtx
        ? Reaction.find({
          targetType: 'post',
          targetId: { $in: postIds },
          userId: authCtx.user._id,
        }).lean()
        : [],
      authCtx
        ? Bookmark.find({
          userId: authCtx.user._id,
          targetType: 'post',
          targetId: { $in: postIds },
        }).lean()
        : [],
      authCtx
        ? Post.find({
          userId: authCtx.user._id,
          quotePostId: { $in: postIds },
          isQuoting: true,
          content: '',
        })
          .select('quotePostId')
          .lean()
        : [],
      authCtx
        ? PostUnlock.find({
          userId: authCtx.user._id,
          postId: { $in: postIds },
        })
          .select('postId')
          .lean()
        : [],
      authCtx
        ? CreatorSubscription.find({
          subscriberId: authCtx.user._id,
          status: 'active',
          currentPeriodEnd: { $gt: new Date() },
        })
          .select('creatorId')
          .lean()
        : [],
    ]);

    const unlockedPostSet = new Set(userUnlocks.map((u) => String(u.postId)));
    const subscribedCreatorSet = new Set(userSubs.map((s) => String(s.creatorId)));

    const mediaMap = new Map<string, ReturnType<typeof serializeMedia>[]>();
    for (const m of mediaRows) {
      const key = String(m.targetId);
      const arr = mediaMap.get(key) || [];
      arr.push(serializeMedia(m as never));
      mediaMap.set(key, arr);
    }

    const reactMap = new Map<string, string[]>();
    for (const r of userReactions) {
      const k = String(r.targetId);
      const arr = reactMap.get(k) || [];
      arr.push(r.unifiedId);
      reactMap.set(k, arr);
    }

    const bmSet = new Set(userBookmarks.map((b) => String(b.targetId)));
    const repostSet = new Set(userReposts.map((rp) => String(rp.quotePostId)));

    const items = posts.map((p) => {
      const reactionsCount = Array.isArray(p.reactionSummary)
        ? p.reactionSummary.reduce((sum, r) => sum + ((r as { count?: number }).count || 0), 0)
        : 0;
      const rawPollChoices = Array.isArray(p.poll?.choices) ? p.poll.choices : [];
      const pollTotal = rawPollChoices.reduce(
        (sum, c) => sum + Number((c as { votesCount?: number }).votesCount || 0),
        0
      );
      const normalizedPoll = p.poll
        ? {
          choices: rawPollChoices.map((c, idx) => {
            const votesCount = Number((c as { votesCount?: number }).votesCount || 0);
            return {
              id: String((c as { id?: string }).id || `c_${idx}`),
              text: String((c as { text?: string }).text || ''),
              votesCount,
              percentage: pollTotal > 0 ? Math.round((votesCount / pollTotal) * 100) : 0,
            };
          }),
          voterIds: Array.isArray(p.poll.voterIds) ? p.poll.voterIds.map((v) => String(v)) : [],
          votesByUser:
            p.poll.votesByUser && typeof p.poll.votesByUser === 'object'
              ? { ...(p.poll.votesByUser as Record<string, string>) }
              : {},
          isAnonymous: Boolean(p.poll.isAnonymous),
          isCancellable: p.poll.isCancellable !== false,
          expiresAt: p.poll.expiresAt || null,
          totalVotes: pollTotal,
        }
        : undefined;

      const rawQuote = (p as { quotePostId?: Record<string, unknown> | null }).quotePostId;
      const serializedQuote =
        rawQuote && typeof rawQuote === 'object' && rawQuote._id
          ? {
            ...rawQuote,
            id: String(rawQuote._id),
            media: mediaMap.get(String(rawQuote._id)) || [],
          }
          : rawQuote;

      const authorObj = p.userId as { _id?: unknown } | null;
      const authorIdStr = String(authorObj?._id || p.userId || '');
      const isAuthorViewer = Boolean(authCtx && String(authCtx.user._id) === authorIdStr);
      const isPaidPost = Boolean((p as { isPaid?: boolean }).isPaid && Number((p as { price?: number }).price || 0) > 0);
      const isSubOnly = Boolean((p as { subscribersOnly?: boolean }).subscribersOnly);
      const hasPaidAccess = !isPaidPost || isAuthorViewer || unlockedPostSet.has(String(p._id));
      const hasSubAccess = !isSubOnly || isAuthorViewer || subscribedCreatorSet.has(authorIdStr);
      const viewerHasAccess = hasPaidAccess && hasSubAccess;
      const isLocked = !viewerHasAccess;

      return {
        ...p,
        id: String(p._id),
        author: p.userId,
        content: isLocked ? '' : (p as { content?: string }).content || '',
        quotePostId: isLocked ? null : serializedQuote,
        media: isLocked ? [] : mediaMap.get(String(p._id)) || [],
        viewerReactions: reactMap.get(String(p._id)) || [],
        isBookmarked: bmSet.has(String(p._id)),
        viewerReposted: repostSet.has(String(p._id)),
        reactionsCount,
        isLocked,
        viewerHasAccess,
        ...(normalizedPoll ? { poll: isLocked ? undefined : normalizedPoll } : {}),
      };
    });

    return apiSuccess(items, { page, limit, total, hasMore });
  } catch (err) {
    return apiError(err);
  }
}

const createPostSchema = z.object({
  title: z.string().max(160).optional(),
  content: z.string().max(10000).default(''),
  location: z.string().max(120).optional(),
  isDraft: z.boolean().optional(),
  isSensitive: z.boolean().optional(),
  isAiGenerated: z.boolean().optional(),
  audience: z.enum(['public', 'followers', 'only_me']).default('public'),
  commentsDisabled: z.boolean().optional(),
  backgroundPreset: z.string().max(40).nullable().optional(),
  feeling: z
    .object({
      type: z.enum(['feeling', 'activity']),
      label: z.string().min(1).max(60),
      emoji: z.string().max(12).default(''),
    })
    .nullable()
    .optional(),
  scheduledAt: z.string().datetime().nullable().optional(),
  isPaid: z.boolean().optional(),
  price: z.number().min(0).max(10000000).optional(),
  subscribersOnly: z.boolean().optional(),
  isReel: z.boolean().optional(),
  quotePostId: z.string().optional(),
  mediaIds: z.array(z.string()).max(10).optional(),
  gifUrl: z.string().url().optional(),
  poll: z
    .object({
      choices: z.array(z.string().min(1).max(100)).min(2).max(6),
      isAnonymous: z.boolean().default(false),
      isCancellable: z.boolean().default(true),
      expiresHours: z.number().int().min(1).max(168).optional(),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    const body = createPostSchema.parse(await req.json());
    const ip = await getClientIp(req);

    const hasMedia = Boolean(body.mediaIds?.length || body.gifUrl || body.poll || body.quotePostId);
    if (!body.content.trim() && !hasMedia) {
      throw new ValidationError('Post must contain text, media, GIF, or a poll.');
    }

    let resolvedQuotePostId: Types.ObjectId | null = null;
    if (body.quotePostId) {
      if (Types.ObjectId.isValid(body.quotePostId)) {
        resolvedQuotePostId = new Types.ObjectId(body.quotePostId);
      } else {
        const quotedDoc = await Post.findOne({ hashId: body.quotePostId }).select('_id').lean();
        if (quotedDoc?._id) {
          resolvedQuotePostId = new Types.ObjectId(String(quotedDoc._id));
        }
      }
    }

    const censor = await enforceCensorForUser({
      text: `${body.title || ''} ${body.content}`,
      userId: String(user._id),
      email: user.email,
      ipAddress: ip,
    });

    const cleanContent = censor.cleanText.slice(body.title ? body.title.length + 1 : 0).trim() || body.content;
    const hashtags = extractHashtags(cleanContent);
    const mentions = extractMentions(cleanContent);
    const urls = extractUrls(cleanContent);

    let linkSnapshot = null;
    if (urls.length > 0 && !body.mediaIds?.length && !body.gifUrl) {
      linkSnapshot = await fetchLinkSnapshot(urls[0]);
    }

    let postType = PostType.TEXT;
    let hasVideoMedia = false;
    if (body.poll) postType = PostType.POLL;
    else if (body.gifUrl) postType = PostType.GIF;
    else if (body.mediaIds && body.mediaIds.length > 0) {
      const validMediaIds = body.mediaIds.filter((id) => Types.ObjectId.isValid(id));
      const mediaDocs = validMediaIds.length
        ? await Media.find({ _id: { $in: validMediaIds } }).select('_id type').lean()
        : [];
      const firstMedia = mediaDocs.find((m) => String(m._id) === body.mediaIds![0]) || mediaDocs[0];
      hasVideoMedia = mediaDocs.some((m) => m.type === MediaType.VIDEO);
      if (firstMedia?.type === MediaType.VIDEO || hasVideoMedia) postType = PostType.VIDEO;
      else if (firstMedia?.type === MediaType.AUDIO) postType = PostType.AUDIO;
      else if (firstMedia?.type === MediaType.DOCUMENT) postType = PostType.DOCUMENT;
      else postType = PostType.IMAGE;
    }

    const hashId = encodeId(crypto.randomInt(100000, 999999999));
    const parsedSchedule = body.scheduledAt ? new Date(body.scheduledAt) : null;
    const isScheduledFuture = Boolean(
      parsedSchedule && !Number.isNaN(parsedSchedule.getTime()) && parsedSchedule.getTime() > Date.now() + 30_000
    );
    const resolvedStatus = body.isDraft
      ? PostStatus.DRAFT
      : isScheduledFuture
        ? PostStatus.SCHEDULED
        : PostStatus.ACTIVE;

    const cleanPrice = body.isPaid ? Math.max(0, Number(body.price || 0)) : 0;
    const isPaid = Boolean(body.isPaid && cleanPrice > 0);

    const post = await Post.create({
      hashId,
      userId: user._id,
      quotePostId: resolvedQuotePostId,
      isQuoting: Boolean(resolvedQuotePostId),
      title: body.title || '',
      content: cleanContent,
      hashtags,
      mentions,
      location: body.location || null,
      status: resolvedStatus,
      type: postType,
      textLanguage: user.language || 'en',
      isSensitive: Boolean(body.isSensitive),
      isAiGenerated: Boolean(body.isAiGenerated),
      audience: body.audience || 'public',
      commentsDisabled: Boolean(body.commentsDisabled),
      backgroundPreset:
        !hasMedia && body.backgroundPreset ? body.backgroundPreset : null,
      feeling: body.feeling || null,
      scheduledAt: isScheduledFuture ? parsedSchedule : null,
      isPaid,
      price: cleanPrice,
      subscribersOnly: Boolean(body.subscribersOnly),
      isReel: Boolean(postType === PostType.VIDEO || hasVideoMedia),
      linkSnapshot,
      poll: body.poll
        ? {
          choices: body.poll.choices.map((text, idx) => ({
            id: `c_${idx}`,
            text,
            votesCount: 0,
          })),
          voterIds: [],
          votesByUser: {},
          isAnonymous: body.poll.isAnonymous,
          isCancellable: body.poll.isCancellable,
          expiresAt: body.poll.expiresHours
            ? new Date(Date.now() + body.poll.expiresHours * 3600_000)
            : null,
        }
        : null,
    });

    if (body.mediaIds && body.mediaIds.length > 0) {
      const validIds = body.mediaIds.filter((mid) => Types.ObjectId.isValid(mid));
      if (validIds.length > 0) {
        await Media.bulkWrite(
          validIds.map((mid, idx) => ({
            updateOne: {
              filter: { _id: new Types.ObjectId(mid), ownerId: user._id },
              update: { $set: { targetType: 'post', targetId: post._id, order: idx } },
            },
          }))
        );
      }
    }

    if (body.gifUrl) {
      await Media.create({
        ownerId: user._id,
        targetType: 'post',
        targetId: post._id,
        externalUrl: body.gifUrl,
        type: MediaType.GIF,
        status: 'processed',
        storageProvider: 'external',
        mime: 'image/gif',
        extension: 'gif',
      });
    }

    if (!body.isDraft && !isScheduledFuture) {
      await User.updateOne({ _id: user._id }, { $inc: { publicationsCount: 1 } });

      if (resolvedQuotePostId) {
        await Post.updateOne({ _id: resolvedQuotePostId }, { $inc: { quotesCount: 1, repostsCount: 1 } });
      }
      publishFeedRealtimeEvent('post:created', { postId: String(post._id) });

      if (mentions.length > 0) {
        const mentionedUsers = await User.find({ username: { $in: mentions } })
          .select('_id')
          .lean();
        for (const mu of mentionedUsers) {
          await dispatchNotification({
            recipientId: mu._id,
            actorId: user._id,
            type: 'POST_MENTIONED',
            category: 'mentions',
            preferenceKey: 'mentions',
            title: 'Mentioned in a post',
            message: `@${user.username} mentioned you in a publication.`,
            entityType: 'post',
            entityId: String(post._id),
            actionUrl: `/publication/${post.hashId}`,
          });
        }
      }
    }

    return apiSuccess(
      {
        id: String(post._id),
        hashId: post.hashId,
        status: post.status,
      },
      { warnings: censor.triggeredWarnings },
      201
    );
  } catch (err) {
    return apiError(err);
  }
}
