'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Ban,
  Eye,
  EyeOff,
  Lock,
  MessageCircle,
  MessageSquarePlus,
  Settings,
  Users,
} from 'lucide-react';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { Avatar } from '@/components/ui/avatar';
import { apiFetch } from '@/lib/api-client';
import { formatRelativeTime } from '@/lib/i18n';
import { cn } from '@/lib/utils';

interface ContactItem {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  avatar: string;
  verified: boolean;
  isOnline: boolean;
  lastActive: string | null;
  chatId: string | null;
}

const ACTIVE_STATUS_STORAGE_KEY = 'grovia_chat_active_status';

/**
 * Floating right-edge Contacts Sidebar matching Social-Node Nova (`_chat_sidebar.ejs` & `ajax.chat.master.sidebar.ejs`)
 * adapted to Grovia's design tokens and Messenger routes.
 */
export function ContactsSidebar() {
  const router = useRouter();
  const { user, onlineUsers, locale } = useApp();
  const { error, success } = useToast();

  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [activeStatusEnabled, setActiveStatusEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem(ACTIVE_STATUS_STORAGE_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const settingsRef = useRef<HTMLDivElement>(null);

  const loadContacts = useCallback(async () => {
    if (!user) return;
    try {
      const rows = await apiFetch<ContactItem[]>('/contacts');
      if (Array.isArray(rows)) setContacts(rows);
    } catch {
      // keep existing contacts on transient error
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void loadContacts();
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void loadContacts();
      }
    }, 60_000);
    return () => clearInterval(interval);
  }, [user, loadContacts]);

  useEffect(() => {
    if (!settingsOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [settingsOpen]);

  if (!user) return null;

  const enrichedContacts = contacts.map((c) => ({
    ...c,
    effectiveOnline: activeStatusEnabled && (c.isOnline || onlineUsers.has(c.id)),
  }));
  const onlineContacts = enrichedContacts.filter((c) => c.effectiveOnline);
  const offlineContacts = enrichedContacts.filter((c) => !c.effectiveOnline);

  async function handleStartChat(contact: ContactItem) {
    if (openingId) return;
    if (contact.chatId) {
      router.push(`/messenger/c/${contact.chatId}`);
      return;
    }
    setOpeningId(contact.id);
    try {
      const created = await apiFetch<{ id?: string; _id?: string }>('/chats', {
        method: 'POST',
        json: { targetUserId: contact.id },
      });
      const cid = created?.id || created?._id;
      if (cid) {
        router.push(`/messenger/c/${cid}`);
      } else {
        router.push('/messenger');
      }
    } catch (err) {
      error('Could not open chat', err instanceof Error ? err.message : undefined);
    } finally {
      setOpeningId(null);
    }
  }

  function handleToggleActiveStatus() {
    const next = !activeStatusEnabled;
    setActiveStatusEnabled(next);
    setSettingsOpen(false);
    try {
      window.localStorage.setItem(ACTIVE_STATUS_STORAGE_KEY, next ? 'on' : 'off');
    } catch {
      // ignore storage errors
    }
    success(next ? 'Active status turned on' : 'Active status turned off');
  }

  const expandedSelector = settingsOpen
    ? 'w-[17rem] shadow-2xl'
    : 'w-[4.7rem] group-hover/chat:w-[17rem] group-focus-within/chat:w-[17rem] group-hover/chat:shadow-2xl group-focus-within/chat:shadow-2xl';
  const revealLabelClass = settingsOpen
    ? 'opacity-100'
    : 'opacity-0 group-hover/chat:opacity-100 group-focus-within/chat:opacity-100 group-hover/chat:delay-150 group-focus-within/chat:delay-150';
  const collapseIconClass = settingsOpen
    ? 'opacity-0'
    : 'opacity-100 group-hover/chat:opacity-0 group-focus-within/chat:opacity-0';
  const footerExpandClass = settingsOpen
    ? 'w-full'
    : 'w-10 group-hover/chat:w-full group-focus-within/chat:w-full group-hover/chat:delay-75 group-focus-within/chat:delay-75';

  return (
    <aside
      aria-label="Contacts"
      className="group/chat fixed inset-y-0 right-0 z-30 hidden w-[4.7rem] min-[1200px]:block"
    >
      <div
        className={cn(
          'absolute inset-y-0 right-0 flex flex-col overflow-hidden border-l border-bord-pr bg-bg-pr/95 backdrop-blur-md transition-[width,box-shadow] duration-200 ease-out motion-reduce:transition-none group-hover/chat:delay-75 group-focus-within/chat:delay-75',
          expandedSelector
        )}
      >
        {/* Scrollable Contacts Area */}
        <div
          className={cn(
            'min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden py-4 hidden-scroll transition-opacity',
            !activeStatusEnabled && 'opacity-35'
          )}
        >
          {/* Contacts Header (exact Social-Node Nova header swap) */}
          <div className="relative mx-2 mb-2 flex h-8 items-center">
            <span
              className={cn(
                'absolute inset-y-0 left-0 flex w-[3.7rem] items-center justify-center transition-opacity duration-150',
                collapseIconClass
              )}
            >
              <span className="relative inline-flex text-lab-sc">
                <Users className="size-5" aria-hidden="true" />
                {onlineContacts.length > 0 && (
                  <span
                    className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-green-900 px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-bg-pr"
                    title="Online"
                  >
                    {onlineContacts.length}
                  </span>
                )}
              </span>
            </span>

            <span
              className={cn(
                'flex w-full items-center justify-between gap-2 overflow-hidden whitespace-nowrap px-2.5 transition-opacity duration-150',
                revealLabelClass
              )}
            >
              <span className="text-cap-l font-semibold text-lab-sc">Contacts</span>
              {onlineContacts.length > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-green-900/12 px-2 py-0.5 text-[11px] font-semibold text-green-900">
                  <span className="size-1.5 rounded-full bg-green-900" aria-hidden="true" />
                  Online {onlineContacts.length}
                </span>
              )}
            </span>
          </div>

          {enrichedContacts.length === 0 ? (
            <div
              className={cn(
                'px-4 py-6 text-center text-cap-s text-lab-sc transition-opacity duration-150',
                revealLabelClass
              )}
            >
              No contacts yet
            </div>
          ) : (
            <>
              {/* Online Contacts */}
              {onlineContacts.length > 0 && (
                <div className="flex flex-col gap-0.5">
                  {onlineContacts.map((contact) => {
                    const fullName =
                      `${contact.firstName} ${contact.lastName}`.trim() || contact.username;
                    return (
                      <button
                        key={contact.id}
                        type="button"
                        disabled={openingId === contact.id}
                        onClick={() => void handleStartChat(contact)}
                        title={fullName}
                        aria-label={`Message ${fullName}`}
                        className="mx-2 flex w-[calc(100%-1rem)] items-center rounded-xl py-1.5 transition-colors hover:bg-fill-qt cursor-pointer disabled:opacity-60"
                      >
                        <span className="grid w-[3.7rem] shrink-0 place-items-center">
                          <span className="relative inline-flex">
                            <Avatar
                              src={contact.avatar}
                              alt={contact.username}
                              size="sm"
                              online={activeStatusEnabled}
                            />
                          </span>
                        </span>
                        <span
                          className={cn(
                            'min-w-0 flex-1 overflow-hidden whitespace-nowrap pr-3 text-left transition-opacity duration-150',
                            revealLabelClass
                          )}
                        >
                          <span className="block truncate text-par-s font-medium text-lab-pr">
                            {fullName}
                          </span>
                          <span className="block truncate text-[11px] font-medium text-green-900">
                            Active now
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Offline / Recent Contacts */}
              {offlineContacts.length > 0 && (
                <div
                  className={cn(
                    'flex flex-col gap-0.5 transition-opacity',
                    settingsOpen
                      ? 'opacity-100'
                      : 'opacity-65 group-hover/chat:opacity-100 group-focus-within/chat:opacity-100',
                    onlineContacts.length > 0 && 'mt-2 pt-2 border-t border-bord-tr/80'
                  )}
                >
                  {offlineContacts.map((contact) => {
                    const fullName =
                      `${contact.firstName} ${contact.lastName}`.trim() || contact.username;
                    return (
                      <button
                        key={contact.id}
                        type="button"
                        disabled={openingId === contact.id}
                        onClick={() => void handleStartChat(contact)}
                        title={fullName}
                        aria-label={`Message ${fullName}`}
                        className="mx-2 flex w-[calc(100%-1rem)] items-center rounded-xl py-1.5 transition-colors hover:bg-fill-qt cursor-pointer disabled:opacity-60"
                      >
                        <span className="grid w-[3.7rem] shrink-0 place-items-center">
                          <Avatar src={contact.avatar} alt={contact.username} size="sm" />
                        </span>
                        <span
                          className={cn(
                            'min-w-0 flex-1 overflow-hidden whitespace-nowrap pr-3 text-left transition-opacity duration-150',
                            revealLabelClass
                          )}
                        >
                          <span className="block truncate text-par-s font-medium text-lab-pr">
                            {fullName}
                          </span>
                          {contact.lastActive && (
                            <span className="block truncate text-[11px] text-lab-sc">
                              {formatRelativeTime(contact.lastActive, locale)}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer (exact Social-Node Nova expanding pill buttons) */}
        <div className="flex shrink-0 flex-col items-center gap-1 border-t border-bord-pr p-2">
          <Link
            href="/messenger"
            title="All Messages"
            aria-label="All Messages"
            className={cn(
              'flex h-10 items-center overflow-hidden rounded-full text-lab-pr2 transition-[width,background-color] duration-200 ease-out hover:bg-fill-qt hover:text-brand-900',
              footerExpandClass
            )}
          >
            <span className="grid size-10 shrink-0 place-items-center">
              <MessageCircle className="size-5" aria-hidden="true" />
            </span>
            <span
              className={cn(
                'min-w-0 truncate pr-4 text-par-s font-medium transition-opacity duration-150',
                revealLabelClass
              )}
            >
              All Messages
            </span>
          </Link>

          <Link
            href="/messenger?new=1"
            title="New Message"
            aria-label="New Message"
            className={cn(
              'flex h-10 items-center overflow-hidden rounded-full bg-brand-900/10 text-brand-900 transition-[width,background-color] duration-200 ease-out hover:bg-brand-900/15',
              footerExpandClass
            )}
          >
            <span className="grid size-10 shrink-0 place-items-center">
              <MessageSquarePlus className="size-5" aria-hidden="true" />
            </span>
            <span
              className={cn(
                'min-w-0 truncate pr-4 text-par-s font-semibold transition-opacity duration-150',
                revealLabelClass
              )}
            >
              New Message
            </span>
          </Link>

          <div ref={settingsRef} className="relative flex w-full justify-center">
            <button
              type="button"
              onClick={() => setSettingsOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={settingsOpen}
              title="Chat Settings"
              aria-label="Chat Settings"
              className={cn(
                'flex h-10 items-center overflow-hidden rounded-full text-lab-sc transition-[width,background-color] duration-200 ease-out hover:bg-fill-qt hover:text-lab-pr cursor-pointer',
                settingsOpen && 'bg-fill-qt text-lab-pr',
                footerExpandClass
              )}
            >
              <span className="grid size-10 shrink-0 place-items-center">
                <Settings className="size-5" aria-hidden="true" />
              </span>
              <span
                className={cn(
                  'min-w-0 truncate pr-4 text-par-s font-medium transition-opacity duration-150',
                  revealLabelClass
                )}
              >
                Settings
              </span>
            </button>

            {settingsOpen && (
              <div
                role="menu"
                className="absolute bottom-full right-0 mb-2 z-50 w-56 rounded-2xl border border-bord-pr bg-bg-pr p-1.5 shadow-2xl"
              >
                <Link
                  href="/settings"
                  role="menuitem"
                  onClick={() => setSettingsOpen(false)}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-cap-l font-medium text-lab-pr hover:bg-fill-qt transition-colors"
                >
                  <Ban className="size-4 shrink-0 text-lab-sc" />
                  <span>Manage Blocking</span>
                </Link>
                <Link
                  href="/settings"
                  role="menuitem"
                  onClick={() => setSettingsOpen(false)}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-cap-l font-medium text-lab-pr hover:bg-fill-qt transition-colors"
                >
                  <Lock className="size-4 shrink-0 text-lab-sc" />
                  <span>Privacy Settings</span>
                </Link>
                <div className="my-1 border-t border-bord-tr" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleToggleActiveStatus}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-cap-l font-medium text-lab-pr hover:bg-fill-qt transition-colors cursor-pointer"
                >
                  {activeStatusEnabled ? (
                    <>
                      <EyeOff className="size-4 shrink-0 text-lab-sc" />
                      <span>Turn Off Active Status</span>
                    </>
                  ) : (
                    <>
                      <Eye className="size-4 shrink-0 text-lab-sc" />
                      <span>Turn On Active Status</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
