import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { connectDB } from '@/lib/db';
import { getOptionalAuth, requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess, ForbiddenError, NotFoundError } from '@/lib/api-response';
import { CourseEnrollment, CourseListing } from '@/models/Knowledge';
import { User } from '@/models/User';
import { UserRole } from '@/types/enums';
import { transferFunds } from '@/services/wallet.service';
import { dispatchNotification } from '@/services/notification.service';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Course not found.');
    const authCtx = await getOptionalAuth(req);

    const course = await CourseListing.findById(id)
      .populate('instructorId', 'username firstName lastName avatar verified bio')
      .lean();
    if (!course) throw new NotFoundError('Course not found.');

    const isEnrolled = authCtx
      ? Boolean(await CourseEnrollment.exists({ courseId: course._id, userId: authCtx.user._id }))
      : false;
    const instructorIdStr = String(
      (course.instructorId as { _id?: unknown })?._id || course.instructorId
    );
    const isInstructor = Boolean(authCtx && String(authCtx.user._id) === instructorIdStr);

    return apiSuccess({
      course: {
        id: String(course._id),
        title: course.title,
        description: course.description,
        category: course.category,
        level: course.level,
        coverUrl: course.coverUrl,
        fee: course.fee,
        currency: course.currency,
        startsAt: course.startsAt,
        endsAt: course.endsAt,
        syllabus: course.syllabus || [],
        enrollmentsCount: course.enrollmentsCount,
        instructor: course.instructorId,
        isEnrolled: isEnrolled || isInstructor,
        isInstructor,
        createdAt: course.createdAt,
      },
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
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Course not found.');

    const course = await CourseListing.findById(id);
    if (!course || course.status !== 'active') throw new NotFoundError('Course not found.');

    if (String(course.instructorId) === String(user._id)) {
      return apiSuccess({ enrolled: true, isInstructor: true });
    }

    const existing = await CourseEnrollment.findOne({ courseId: course._id, userId: user._id });
    if (existing) {
      return apiSuccess({ enrolled: true, alreadyEnrolled: true });
    }

    if (course.fee > 0) {
      const instructor = await User.findById(course.instructorId).select('username').lean();
      if (!instructor) throw new NotFoundError('Instructor not found.');
      await transferFunds({
        senderId: String(user._id),
        receiverWalletNumberOrUsername: instructor.username,
        amount: course.fee,
        message: `Course enrollment: ${course.title}`,
        idempotencyKey: `course-enroll:${String(user._id)}:${String(course._id)}`,
      });
    }

    await CourseEnrollment.create({
      courseId: course._id,
      userId: user._id,
      amountPaid: course.fee,
      currency: course.currency,
      status: 'enrolled',
    });
    course.enrollmentsCount = await CourseEnrollment.countDocuments({ courseId: course._id });
    await course.save();

    await dispatchNotification({
      recipientId: course.instructorId,
      actorId: user._id,
      type: 'COURSE_ENROLLMENT',
      category: 'important',
      title: 'New course student',
      message: `@${user.username} enrolled in "${course.title}".`,
      actionUrl: `/courses/${String(course._id)}`,
    });

    return apiSuccess({ enrolled: true, enrollmentsCount: course.enrollmentsCount }, undefined, 201);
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
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Course not found.');

    const course = await CourseListing.findById(id);
    if (!course) throw new NotFoundError('Course not found.');

    const isAllowed =
      String(course.instructorId) === String(user._id) ||
      user.role === UserRole.ROOT ||
      user.role === UserRole.ADMIN;
    if (!isAllowed) throw new ForbiddenError('Cannot delete this course.');

    await Promise.all([
      CourseEnrollment.deleteMany({ courseId: course._id }),
      CourseListing.deleteOne({ _id: course._id }),
    ]);
    return apiSuccess({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
