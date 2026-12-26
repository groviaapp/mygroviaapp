import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess } from '@/lib/api-response';
import { CourseEnrollment, CourseListing } from '@/models/Knowledge';
import { getSettingsGroup } from '@/services/settings.service';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const authCtx = await getOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const tab = (searchParams.get('tab') || 'discover').trim().toLowerCase();
    const category = (searchParams.get('category') || '').trim();
    const q = (searchParams.get('q') || '').trim();
    const limit = Math.min(50, Math.max(1, Number(searchParams.get('limit') || 30)));

    let enrolledSet = new Set<string>();
    if (authCtx) {
      const enrollments = await CourseEnrollment.find({ userId: authCtx.user._id })
        .select('courseId')
        .lean();
      enrolledSet = new Set(enrollments.map((e) => String(e.courseId)));
    }

    const filter: Record<string, unknown> = { status: 'active' };
    if (tab === 'enrolled') {
      if (!authCtx) return apiSuccess([]);
      filter._id = { $in: Array.from(enrolledSet) };
    } else if (tab === 'teaching') {
      if (!authCtx) return apiSuccess([]);
      filter.instructorId = authCtx.user._id;
    }

    if (category && category !== 'all') {
      filter.category = new RegExp(`^${category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (q) {
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: re }, { description: re }, { category: re }];
    }

    const courses = await CourseListing.find(filter)
      .sort({ enrollmentsCount: -1, createdAt: -1 })
      .limit(limit)
      .populate('instructorId', 'username firstName lastName avatar verified')
      .lean();

    return apiSuccess(
      courses.map((c) => ({
        id: String(c._id),
        title: c.title,
        description: c.description,
        category: c.category,
        level: c.level,
        coverUrl: c.coverUrl,
        fee: c.fee,
        currency: c.currency,
        startsAt: c.startsAt,
        endsAt: c.endsAt,
        lessonsCount: c.syllabus?.length || 0,
        enrollmentsCount: c.enrollmentsCount,
        instructor: c.instructorId,
        isEnrolled: enrolledSet.has(String(c._id)),
        isInstructor: Boolean(
          authCtx &&
            String((c.instructorId as { _id?: unknown })?._id || c.instructorId) ===
              String(authCtx.user._id)
        ),
        createdAt: c.createdAt,
      }))
    );
  } catch (err) {
    return apiError(err);
  }
}

const createCourseSchema = z.object({
  title: z.string().trim().min(4, 'Course title must be at least 4 characters.').max(180),
  description: z.string().trim().min(10, 'Description must be at least 10 characters.').max(5000),
  category: z.string().trim().max(60).default('Technology'),
  level: z.enum(['beginner', 'intermediate', 'advanced', 'all_levels']).default('all_levels'),
  coverUrl: z.string().trim().optional(),
  fee: z.number().min(0).max(10000000).default(0),
  startsAt: z.string().optional(),
  endsAt: z.string().optional(),
  syllabus: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160),
        summary: z.string().trim().max(500).default(''),
      })
    )
    .max(30)
    .default([]),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = createCourseSchema.parse(await req.json());
    const appCfg = await getSettingsGroup('app');

    const course = await CourseListing.create({
      instructorId: user._id,
      title: body.title,
      description: body.description,
      category: body.category || 'Technology',
      level: body.level,
      coverUrl: body.coverUrl || '/assets/covers/default-cover.png',
      fee: Number(body.fee || 0),
      currency: appCfg.defaultCurrency || 'NGN',
      startsAt: body.startsAt ? new Date(body.startsAt) : null,
      endsAt: body.endsAt ? new Date(body.endsAt) : null,
      syllabus: body.syllabus,
    });

    return apiSuccess({ id: String(course._id) }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
