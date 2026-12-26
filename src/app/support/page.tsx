'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  LifeBuoy,
  MessageCircle,
  Plus,
  Send,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Tabs } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';

interface TicketSummary {
  id: string;
  subject: string;
  category: string;
  priority: 'low' | 'normal' | 'high';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  messagesCount: number;
  user?: {
    username: string;
    firstName: string;
    lastName: string;
  };
  updatedAt: string;
}

interface TicketDetail {
  id: string;
  subject: string;
  category: string;
  priority: 'low' | 'normal' | 'high';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  isAdmin: boolean;
  messages: Array<{
    senderRole: 'user' | 'admin';
    senderName: string;
    body: string;
    createdAt: string;
  }>;
}

function statusVariant(status: TicketSummary['status']) {
  if (status === 'resolved') return 'success';
  if (status === 'in_progress') return 'brand';
  if (status === 'closed') return 'default';
  return 'warning';
}

export default function SupportCenterPage() {
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();
  const isAdmin = user?.role === 'root' || user?.role === 'admin';

  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [tickets, setTickets] = useState<TicketSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Account');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high'>('normal');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [activeTicket, setActiveTicket] = useState<TicketDetail | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const loadTickets = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<TicketSummary[]>(`/support?scope=${scope}`);
      setTickets(Array.isArray(res) ? res : []);
    } catch {
      setTickets([]);
    } finally {
      setLoading(false);
    }
  }, [user, scope]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  async function openTicket(id: string) {
    try {
      const detail = await apiFetch<TicketDetail>(`/support/${id}`);
      setActiveTicket(detail);
    } catch (err) {
      error('Could not load ticket', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    setSubmitting(true);
    try {
      const created = await apiFetch<{ id: string }>('/support', {
        method: 'POST',
        json: { subject: subject.trim(), category, priority, message: message.trim() },
      });
      success('Support ticket submitted');
      setCreateOpen(false);
      setSubject('');
      setMessage('');
      await loadTickets();
      await openTicket(created.id);
    } catch (err) {
      error('Could not submit ticket', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTicket || !replyBody.trim()) return;
    setSendingReply(true);
    try {
      await apiFetch(`/support/${activeTicket.id}`, {
        method: 'POST',
        json: { message: replyBody.trim() },
      });
      setReplyBody('');
      await openTicket(activeTicket.id);
      await loadTickets();
    } catch (err) {
      error('Reply failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSendingReply(false);
    }
  }

  async function handleStatusChange(nextStatus: TicketDetail['status']) {
    if (!activeTicket) return;
    try {
      await apiFetch(`/support/${activeTicket.id}`, {
        method: 'POST',
        json: { status: nextStatus },
      });
      success(`Status updated to ${nextStatus.replace('_', ' ')}`);
      await openTicket(activeTicket.id);
      await loadTickets();
    } catch (err) {
      error('Could not update status', err instanceof Error ? err.message : undefined);
    }
  }

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/explore"
                className="p-1.5 -ml-1.5 rounded-full text-lab-pr hover:bg-fill-tr shrink-0"
                aria-label="Back to explore"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Help & Support</h1>
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                if (!user) {
                  router.push('/auth/login');
                  return;
                }
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              <span>New Ticket</span>
            </Button>
          </div>

          {isAdmin && (
            <Tabs
              value={scope}
              onChange={(k) => setScope(k as 'mine' | 'all')}
              tabs={[
                { key: 'mine', label: 'My Tickets' },
                { key: 'all', label: 'All Tickets (Admin)' },
              ]}
            />
          )}
        </div>

        <div className="p-4 space-y-5">
          {/* Quick Help Articles Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <Link
              href="/document/help-center"
              className="rounded-2xl border border-bord-pr p-3.5 hover:bg-fill-qt/40 transition-colors flex items-center gap-2.5"
            >
              <BookOpen className="h-4 w-4 text-brand-900 shrink-0" />
              <span className="text-par-s font-semibold text-lab-pr">Help Center</span>
            </Link>
            <Link
              href="/document/privacy-policy"
              className="rounded-2xl border border-bord-pr p-3.5 hover:bg-fill-qt/40 transition-colors flex items-center gap-2.5"
            >
              <BookOpen className="h-4 w-4 text-lab-sc shrink-0" />
              <span className="text-par-s font-semibold text-lab-pr">Privacy Policy</span>
            </Link>
            <Link
              href="/document/terms-of-use"
              className="rounded-2xl border border-bord-pr p-3.5 hover:bg-fill-qt/40 transition-colors flex items-center gap-2.5"
            >
              <BookOpen className="h-4 w-4 text-lab-sc shrink-0" />
              <span className="text-par-s font-semibold text-lab-pr">Terms of Use</span>
            </Link>
          </div>

          {!user ? (
            <EmptyState
              icon={LifeBuoy}
              title="Sign in to view or open support tickets"
              description="Our team can assist you with account, wallet, marketplace, or moderation issues."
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
                <div key={n} className="h-20 rounded-2xl bg-fill-qt" />
              ))}
            </div>
          ) : tickets.length === 0 ? (
            <EmptyState
              icon={LifeBuoy}
              title="No support tickets yet"
              description="Need help with your account, payments, or a feature? Open a ticket anytime."
              action={
                <Button size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
                  Open Support Ticket
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-bord-tr rounded-2xl border border-bord-pr overflow-hidden">
              {tickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void openTicket(t.id)}
                  className="w-full text-left px-4 py-3.5 hover:bg-fill-qt/40 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge variant={statusVariant(t.status)} className="capitalize">
                        {t.status.replace('_', ' ')}
                      </Badge>
                      <Badge variant="outline">{t.category}</Badge>
                    </div>
                    <p className="text-par-n font-bold text-lab-pr truncate">{t.subject}</p>
                    <p className="text-cap-s text-lab-sc">
                      {scope === 'all' && t.user?.username ? `@${t.user.username} · ` : ''}
                      Updated {new Date(t.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-cap-l text-lab-sc shrink-0">
                    <MessageCircle className="h-4 w-4" />
                    {t.messagesCount}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Create Ticket Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Open Support Ticket">
        <form onSubmit={handleCreateTicket} className="space-y-4">
          <Input
            label="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Brief summary of your issue"
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="Account">Account</option>
              <option value="Wallet & Payments">Wallet & Payments</option>
              <option value="Ads & Business">Ads & Business</option>
              <option value="Safety & Moderation">Safety & Moderation</option>
              <option value="Bug Report">Bug Report</option>
            </Select>
            <Select
              label="Priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'low' | 'normal' | 'high')}
            >
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </Select>
          </div>
          <Textarea
            label="How can we help?"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Include any helpful details or steps..."
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Submit Ticket
            </Button>
          </div>
        </form>
      </Modal>

      {/* Ticket Conversation Modal */}
      <Modal
        open={Boolean(activeTicket)}
        onClose={() => setActiveTicket(null)}
        title={activeTicket?.subject || 'Support Ticket'}
        maxWidthClass="max-w-xl"
      >
        {activeTicket && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <Badge variant={statusVariant(activeTicket.status)} className="capitalize">
                  {activeTicket.status.replace('_', ' ')}
                </Badge>
                <Badge variant="outline">{activeTicket.category}</Badge>
              </div>
              {activeTicket.isAdmin && (
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleStatusChange('in_progress')}
                  >
                    In Progress
                  </Button>
                  <Button
                    size="sm"
                    variant="brand"
                    onClick={() => void handleStatusChange('resolved')}
                  >
                    Resolve
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {activeTicket.messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl p-3 text-par-s ${
                    m.senderRole === 'admin'
                      ? 'bg-brand-900/10 border border-brand-900/20'
                      : 'bg-fill-qt'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-cap-s text-lab-sc mb-1">
                    <span className="font-semibold text-lab-pr">
                      {m.senderName} {m.senderRole === 'admin' ? '(Support)' : ''}
                    </span>
                    <span>{new Date(m.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="text-lab-pr2 whitespace-pre-wrap">{m.body}</p>
                </div>
              ))}
            </div>

            {activeTicket.status !== 'closed' && (
              <form onSubmit={handleSendReply} className="flex items-center gap-2">
                <input
                  type="text"
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  placeholder="Write a reply..."
                  className="flex-1 h-11 rounded-full bg-input-pr border border-transparent focus:border-bord-pr px-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
                />
                <Button type="submit" size="sm" variant="primary" loading={sendingReply}>
                  <Send className="h-3.5 w-3.5" />
                </Button>
              </form>
            )}
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
