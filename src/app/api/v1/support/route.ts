import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import { requireAuth } from '@/lib/auth/session';
import { apiError, apiSuccess } from '@/lib/api-response';
import { SupportTicket } from '@/models/Knowledge';
import { UserRole } from '@/types/enums';

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { searchParams } = new URL(req.url);
    const scope = (searchParams.get('scope') || 'mine').trim().toLowerCase();
    const status = (searchParams.get('status') || '').trim().toLowerCase();

    const isAdmin = user.role === UserRole.ROOT || user.role === UserRole.ADMIN;
    const filter: Record<string, unknown> =
      isAdmin && scope === 'all' ? {} : { userId: user._id };

    if (status && ['open', 'in_progress', 'resolved', 'closed'].includes(status)) {
      filter.status = status;
    }

    const tickets = await SupportTicket.find(filter)
      .sort({ updatedAt: -1 })
      .limit(60)
      .populate('userId', 'username firstName lastName avatar email')
      .lean();

    return apiSuccess(
      tickets.map((t) => ({
        id: String(t._id),
        subject: t.subject,
        category: t.category,
        priority: t.priority,
        status: t.status,
        messagesCount: t.messages?.length || 0,
        lastMessage: t.messages?.[t.messages.length - 1] || null,
        user: t.userId,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
      }))
    );
  } catch (err) {
    return apiError(err);
  }
}

const createTicketSchema = z.object({
  subject: z.string().trim().min(4, 'Subject must be at least 4 characters.').max(180),
  category: z.string().trim().max(60).default('Account'),
  priority: z.enum(['low', 'normal', 'high']).default('normal'),
  message: z.string().trim().min(10, 'Please describe your issue (at least 10 characters).').max(4000),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = createTicketSchema.parse(await req.json());

    const senderName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || `@${user.username}`;
    const ticket = await SupportTicket.create({
      userId: user._id,
      subject: body.subject,
      category: body.category || 'Account',
      priority: body.priority,
      status: 'open',
      messages: [
        {
          senderId: user._id,
          senderRole: 'user',
          senderName,
          body: body.message,
          createdAt: new Date(),
        },
      ],
    });

    return apiSuccess({ id: String(ticket._id) }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
