import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { requireAuth } from '@/lib/auth/session';
import {
  apiError,
  apiSuccess,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/lib/api-response';
import { SupportTicket } from '@/models/Knowledge';
import { UserRole } from '@/types/enums';
import { dispatchNotification } from '@/services/notification.service';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Ticket not found.');

    const ticket = await SupportTicket.findById(id)
      .populate('userId', 'username firstName lastName avatar email')
      .lean();
    if (!ticket) throw new NotFoundError('Ticket not found.');

    const ownerId = String((ticket.userId as { _id?: unknown })?._id || ticket.userId);
    const isAdmin = user.role === UserRole.ROOT || user.role === UserRole.ADMIN;
    if (!isAdmin && ownerId !== String(user._id)) {
      throw new ForbiddenError('Cannot access this support ticket.');
    }

    return apiSuccess({
      id: String(ticket._id),
      subject: ticket.subject,
      category: ticket.category,
      priority: ticket.priority,
      status: ticket.status,
      messages: ticket.messages || [],
      user: ticket.userId,
      isAdmin,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
    });
  } catch (err) {
    return apiError(err);
  }
}

const ticketActionSchema = z.object({
  message: z.string().trim().max(4000).optional(),
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { id } = await context.params;
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Ticket not found.');

    const ticket = await SupportTicket.findById(id);
    if (!ticket) throw new NotFoundError('Ticket not found.');

    const isAdmin = user.role === UserRole.ROOT || user.role === UserRole.ADMIN;
    const isOwner = String(ticket.userId) === String(user._id);
    if (!isAdmin && !isOwner) throw new ForbiddenError('Cannot update this support ticket.');

    const body = ticketActionSchema.parse(await req.json());
    if (!body.message && !body.status) {
      throw new ValidationError('Provide a reply message or status update.');
    }

    if (body.message) {
      const senderName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || `@${user.username}`;
      ticket.messages.push({
        senderId: user._id,
        senderRole: isAdmin && !isOwner ? 'admin' : 'user',
        senderName,
        body: body.message,
        createdAt: new Date(),
      });
      if (isAdmin && !isOwner && ticket.status === 'open') {
        ticket.status = 'in_progress';
      }
    }

    if (body.status) {
      if (!isAdmin && body.status === 'in_progress') {
        throw new ForbiddenError('Only support admins can mark a ticket in progress.');
      }
      ticket.status = body.status;
    }

    await ticket.save();

    if (isAdmin && !isOwner) {
      await dispatchNotification({
        recipientId: ticket.userId,
        actorId: user._id,
        type: 'SUPPORT_REPLY',
        category: 'important',
        title: `Support update: ${ticket.subject}`,
        message: body.message
          ? body.message.slice(0, 140)
          : `Your ticket status is now ${ticket.status.replace('_', ' ')}.`,
        actionUrl: `/support`,
      });
    }

    return apiSuccess({ updated: true, status: ticket.status });
  } catch (err) {
    return apiError(err);
  }
}
