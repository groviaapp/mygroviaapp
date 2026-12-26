import crypto from 'crypto';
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
import { MarketplaceOrder, ProductReview } from '@/models/Monetization';
import { Product } from '@/models/Commerce';
import { User } from '@/models/User';
import { transferFunds } from '@/services/wallet.service';
import { dispatchNotification } from '@/services/notification.service';

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const { searchParams } = new URL(req.url);
    const role = (searchParams.get('role') || 'buying').trim().toLowerCase();
    const productId = searchParams.get('productId');

    if (productId && Types.ObjectId.isValid(productId)) {
      const reviews = await ProductReview.find({ productId })
        .sort({ createdAt: -1 })
        .limit(40)
        .populate('reviewerId', 'username firstName lastName avatar verified')
        .lean();
      return apiSuccess(
        reviews.map((r) => ({
          id: String(r._id),
          rating: r.rating,
          comment: r.comment,
          reviewer: r.reviewerId,
          createdAt: r.createdAt,
        }))
      );
    }

    const filter = role === 'selling' ? { sellerId: user._id } : { buyerId: user._id };
    const orders = await MarketplaceOrder.find(filter)
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('buyerId', 'username firstName lastName avatar')
      .populate('sellerId', 'username firstName lastName avatar')
      .lean();

    return apiSuccess(
      orders.map((o) => ({
        id: String(o._id),
        orderNumber: o.orderNumber,
        items: o.items,
        totalAmount: o.totalAmount,
        currency: o.currency,
        shippingAddress: o.shippingAddress,
        status: o.status,
        buyer: o.buyerId,
        seller: o.sellerId,
        createdAt: o.createdAt,
      }))
    );
  } catch (err) {
    return apiError(err);
  }
}

const orderActionSchema = z.object({
  action: z.enum(['place_order', 'update_status', 'add_review']),
  productId: z.string().optional(),
  quantity: z.number().int().min(1).max(20).default(1),
  shippingAddress: z.string().trim().max(500).default(''),
  orderId: z.string().optional(),
  status: z.enum(['placed', 'packed', 'shipped', 'delivered', 'cancelled']).optional(),
  rating: z.number().int().min(1).max(5).optional(),
  comment: z.string().trim().max(1500).default(''),
});

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireAuth(req);
    await connectDB();
    const body = orderActionSchema.parse(await req.json());

    if (body.action === 'update_status') {
      if (!body.orderId || !Types.ObjectId.isValid(body.orderId) || !body.status) {
        throw new ValidationError('orderId and status are required.');
      }
      const order = await MarketplaceOrder.findById(body.orderId);
      if (!order) throw new NotFoundError('Order not found.');
      const isSeller = String(order.sellerId) === String(user._id);
      const isBuyer = String(order.buyerId) === String(user._id);
      if (!isSeller && !(isBuyer && body.status === 'delivered')) {
        throw new ForbiddenError('Not authorized to update this order status.');
      }
      order.status = body.status;
      await order.save();
      return apiSuccess({ updated: true, status: order.status });
    }

    if (body.action === 'add_review') {
      if (!body.productId || !Types.ObjectId.isValid(body.productId) || !body.rating) {
        throw new ValidationError('productId and rating (1-5) are required.');
      }
      await ProductReview.updateOne(
        { productId: body.productId, reviewerId: user._id },
        { $set: { rating: body.rating, comment: body.comment } },
        { upsert: true }
      );
      return apiSuccess({ reviewed: true });
    }

    // place_order
    if (!body.productId || !Types.ObjectId.isValid(body.productId)) {
      throw new ValidationError('Valid productId is required.');
    }
    const product = await Product.findById(body.productId).lean();
    if (!product) throw new NotFoundError('Product not found.');

    const sellerId = product.userId;
    if (String(sellerId) === String(user._id)) {
      throw new ValidationError('You cannot buy your own listing.');
    }
    const seller = await User.findById(sellerId).select('username').lean();
    if (!seller) throw new NotFoundError('Seller not found.');

    const unitPrice = Number(product.price || 0);
    const totalAmount = Number((unitPrice * body.quantity).toFixed(2));
    const currency = product.currency || 'NGN';

    if (totalAmount > 0) {
      await transferFunds({
        senderId: String(user._id),
        receiverWalletNumberOrUsername: seller.username,
        amount: totalAmount,
        message: `Marketplace order: ${product.title} x${body.quantity}`,
        idempotencyKey: `order:${String(user._id)}:${String(product._id)}:${Date.now()}`,
      });
    }

    const orderNumber = `GRV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const order = await MarketplaceOrder.create({
      orderNumber,
      buyerId: user._id,
      sellerId,
      items: [
        {
          productId: product._id,
          title: product.title,
          price: unitPrice,
          quantity: body.quantity,
        },
      ],
      totalAmount,
      currency,
      shippingAddress: body.shippingAddress,
      status: 'placed',
    });

    await dispatchNotification({
      recipientId: sellerId,
      actorId: user._id,
      type: 'MARKETPLACE_ORDER',
      category: 'important',
      title: `New order ${orderNumber}`,
      message: `@${user.username} ordered ${product.title} (${currency} ${totalAmount.toLocaleString()}).`,
      actionUrl: '/marketplace/orders',
    });

    return apiSuccess({ id: String(order._id), orderNumber }, undefined, 201);
  } catch (err) {
    return apiError(err);
  }
}
