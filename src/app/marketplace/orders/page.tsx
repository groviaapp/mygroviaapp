'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Package, ShoppingBag, Star } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Modal } from '@/components/ui/modal';
import { Tabs } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';

interface OrderRecord {
  id: string;
  orderNumber: string;
  items: Array<{
    productId: string;
    title: string;
    price: number;
    quantity: number;
  }>;
  totalAmount: number;
  currency: string;
  shippingAddress: string;
  status: 'placed' | 'packed' | 'shipped' | 'delivered' | 'cancelled';
  buyer?: { username: string; firstName: string; lastName: string };
  seller?: { username: string; firstName: string; lastName: string };
  createdAt: string;
}

const NEXT_STATUS: Record<string, OrderRecord['status'] | null> = {
  placed: 'packed',
  packed: 'shipped',
  shipped: 'delivered',
  delivered: null,
  cancelled: null,
};

export default function MarketplaceOrdersPage() {
  const { user } = useApp();
  const { success, error } = useToast();

  const [role, setRole] = useState<'buying' | 'selling'>('buying');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [reviewProduct, setReviewProduct] = useState<{ id: string; title: string } | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadOrders = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<OrderRecord[]>(`/marketplace/orders?role=${role}`);
      setOrders(Array.isArray(res) ? res : []);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [user, role]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  async function handleStatusUpdate(orderId: string, status: OrderRecord['status']) {
    try {
      await apiFetch('/marketplace/orders', {
        method: 'POST',
        json: { action: 'update_status', orderId, status },
      });
      success(`Order marked as ${status}`);
      await loadOrders();
    } catch (err) {
      error('Could not update order', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewProduct) return;
    setSubmittingReview(true);
    try {
      await apiFetch('/marketplace/orders', {
        method: 'POST',
        json: {
          action: 'add_review',
          productId: reviewProduct.id,
          rating,
          comment: comment.trim(),
        },
      });
      success('Review submitted');
      setReviewProduct(null);
      setComment('');
      setRating(5);
    } catch (err) {
      error('Could not submit review', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmittingReview(false);
    }
  }

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/marketplace"
                className="p-1.5 -ml-1.5 rounded-full text-lab-pr hover:bg-fill-tr shrink-0"
                aria-label="Back to marketplace"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Orders & Reviews</h1>
            </div>
            <Link href="/marketplace">
              <Button size="sm" variant="secondary">
                <ShoppingBag className="h-4 w-4" />
                <span>Shop</span>
              </Button>
            </Link>
          </div>

          <Tabs
            value={role}
            onChange={(k) => setRole(k as 'buying' | 'selling')}
            tabs={[
              { key: 'buying', label: 'My Purchases' },
              { key: 'selling', label: 'Incoming Sales' },
            ]}
          />
        </div>

        <div className="p-4 space-y-4">
          {!user ? (
            <EmptyState
              icon={Package}
              title="Sign in to track your orders"
              description="View purchases, manage seller fulfillment, and leave verified product reviews."
              action={
                <Link href="/auth/login">
                  <Button size="sm" variant="primary">
                    Sign in
                  </Button>
                </Link>
              }
            />
          ) : loading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2].map((n) => (
                <div key={n} className="h-32 rounded-2xl bg-fill-qt" />
              ))}
            </div>
          ) : orders.length === 0 ? (
            <EmptyState
              icon={Package}
              title={role === 'buying' ? 'No purchases yet' : 'No incoming sales yet'}
              description="Orders paid via Grovia Wallet appear here with live fulfillment tracking."
              action={
                <Link href="/marketplace">
                  <Button size="sm" variant="primary">
                    Browse Marketplace
                  </Button>
                </Link>
              }
            />
          ) : (
            orders.map((order) => {
              const nextStatus = NEXT_STATUS[order.status];
              return (
                <div
                  key={order.id}
                  className="rounded-2xl border border-bord-pr bg-bg-pr p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <p className="text-par-n font-bold text-lab-pr">{order.orderNumber}</p>
                      <p className="text-cap-s text-lab-sc">
                        {new Date(order.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <Badge
                      variant={
                        order.status === 'delivered'
                          ? 'success'
                          : order.status === 'cancelled'
                            ? 'danger'
                            : 'brand'
                      }
                      className="capitalize"
                    >
                      {order.status}
                    </Badge>
                  </div>

                  <div className="divide-y divide-bord-tr">
                    {order.items.map((item, idx) => (
                      <div key={idx} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-par-s font-semibold text-lab-pr truncate">
                            {item.title} &times; {item.quantity}
                          </p>
                        </div>
                        <span className="text-par-s font-bold text-lab-pr shrink-0">
                          {order.currency} {(item.price * item.quantity).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                    <span className="text-cap-l text-lab-sc">
                      {role === 'buying'
                        ? `Seller: @${order.seller?.username || 'merchant'}`
                        : `Buyer: @${order.buyer?.username || 'customer'}`}
                    </span>
                    <div className="flex items-center gap-2">
                      {role === 'selling' && nextStatus && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => void handleStatusUpdate(order.id, nextStatus)}
                        >
                          Mark {nextStatus}
                        </Button>
                      )}
                      {role === 'buying' && order.status === 'shipped' && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => void handleStatusUpdate(order.id, 'delivered')}
                        >
                          Confirm Delivered
                        </Button>
                      )}
                      {role === 'buying' && order.items[0] && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setReviewProduct({
                              id: String(order.items[0].productId),
                              title: order.items[0].title,
                            })
                          }
                        >
                          <Star className="h-3.5 w-3.5" />
                          <span>Review</span>
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <Modal
        open={Boolean(reviewProduct)}
        onClose={() => setReviewProduct(null)}
        title={`Review ${reviewProduct?.title || 'Product'}`}
      >
        <form onSubmit={handleSubmitReview} className="space-y-4">
          <div className="flex items-center gap-2">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setRating(star)}
                className="p-1 cursor-pointer"
              >
                <Star
                  className={`h-7 w-7 ${
                    star <= rating ? 'fill-amber-400 text-amber-400' : 'text-lab-tr'
                  }`}
                />
              </button>
            ))}
          </div>
          <Textarea
            label="Your review"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Share product quality and delivery feedback..."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setReviewProduct(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submittingReview}>
              Submit Review
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
