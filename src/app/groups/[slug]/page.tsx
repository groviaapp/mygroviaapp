'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Check,
  EyeOff,
  Globe,
  ImagePlus,
  Lock,
  MapPin,
  MessageCircle,
  Pencil,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { BackButton } from '@/components/ui/back-button';
import { PostCard, SerializedPost } from '@/components/feed/PostCard';
import { Avatar } from '@/components/ui/avatar';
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
import { apiFetch, uploadFileToR2 } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface GroupMemberUser {
  _id?: string;
  username: string;
  firstName: string;
  lastName: string;
  avatar: string;
  verified?: boolean;
  caption?: string;
}

interface GroupDetail {
  id: string;
  name: string;
  slug: string;
  category: string;
  description: string;
  avatar: string;
  cover: string;
  privacy: 'public' | 'closed' | 'secret';
  location?: string;
  verified: boolean;
  linkedChatId?: string | null;
  membersCount: number;
  postsCount: number;
  membershipStatus: 'active' | 'pending' | 'banned' | null;
  membershipRole: string | null;
  isOwner: boolean;
  isAdmin: boolean;
  isMember: boolean;
  canViewFeed: boolean;
  createdAt: string;
  owner?: GroupMemberUser;
}

interface GroupDetailResponse {
  group: GroupDetail;
  posts: SerializedPost[];
  members: Array<{ id: string; role: string; joinedAt: string; user: GroupMemberUser }>;
  pendingRequests: Array<{ id: string; requestedAt: string; user: GroupMemberUser }>;
}

export default function GroupDetailPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [data, setData] = useState<GroupDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'feed' | 'members' | 'requests' | 'about'>('feed');
  const [actionBusy, setActionBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Edit group modal
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('General');
  const [editPrivacy, setEditPrivacy] = useState<'public' | 'closed' | 'secret'>('public');
  const [editDescription, setEditDescription] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Member composer
  const [postText, setPostText] = useState('');
  const [attachedMedia, setAttachedMedia] = useState<Array<{ mediaId: string; publicUrl: string }>>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const postFileInputRef = useRef<HTMLInputElement>(null);

  const loadGroup = useCallback(async () => {
    if (!params?.slug) return;
    setLoading(true);
    try {
      const res = await apiFetch<GroupDetailResponse>(
        `/groups/${encodeURIComponent(params.slug)}`
      );
      setData(res);
    } catch (err) {
      error('Group not found', err instanceof Error ? err.message : undefined);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [params?.slug, error]);

  useEffect(() => {
    void loadGroup();
  }, [loadGroup]);

  async function handleJoinOrLeave() {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!data) return;
    const g = data.group;
    const action = g.membershipStatus === 'active' || g.membershipStatus === 'pending' ? 'leave' : 'join';
    setActionBusy(true);
    try {
      const res = await apiFetch<{ status: GroupDetail['membershipStatus'] }>(
        `/groups/${encodeURIComponent(g.slug)}`,
        {
          method: 'POST',
          json: { action },
        }
      );
      if (res.status === 'active') success(`Joined ${g.name}`);
      else if (res.status === 'pending') success('Join request submitted');
      else success(`Left ${g.name}`);
      await loadGroup();
    } catch (err) {
      error('Action failed', err instanceof Error ? err.message : undefined);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleReviewRequest(memberUserId: string, approve: boolean) {
    if (!data) return;
    try {
      await apiFetch(`/groups/${encodeURIComponent(data.group.slug)}`, {
        method: 'POST',
        json: {
          action: approve ? 'approve_member' : 'reject_member',
          memberUserId,
        },
      });
      success(approve ? 'Member approved' : 'Request declined');
      await loadGroup();
    } catch (err) {
      error('Could not update request', err instanceof Error ? err.message : undefined);
    }
  }

  async function handleAttachImage(file: File) {
    setUploadingMedia(true);
    try {
      const uploaded = await uploadFileToR2(file, 'posts', 'post');
      setAttachedMedia((prev) => [
        ...prev,
        { mediaId: uploaded.mediaId, publicUrl: uploaded.publicUrl },
      ]);
    } catch (err) {
      error('Image upload failed', err instanceof Error ? err.message : undefined);
    } finally {
      setUploadingMedia(false);
    }
  }

  async function handlePublishPost(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    if (!postText.trim() && attachedMedia.length === 0) return;
    setPublishing(true);
    try {
      await apiFetch(`/groups/${encodeURIComponent(data.group.slug)}`, {
        method: 'POST',
        json: {
          action: 'publish_post',
          content: postText.trim(),
          mediaIds: attachedMedia.map((m) => m.mediaId),
        },
      });
      setPostText('');
      setAttachedMedia([]);
      success('Posted to group');
      await loadGroup();
    } catch (err) {
      error('Could not publish post', err instanceof Error ? err.message : undefined);
    } finally {
      setPublishing(false);
    }
  }

  function openEditGroup() {
    if (!data) return;
    setEditName(data.group.name);
    setEditCategory(data.group.category || 'General');
    setEditPrivacy(data.group.privacy);
    setEditDescription(data.group.description || '');
    setEditLocation(data.group.location || '');
    setEditOpen(true);
  }

  async function handleSaveGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/groups/${encodeURIComponent(data.group.slug)}`, {
        method: 'PATCH',
        json: {
          name: editName.trim(),
          category: editCategory,
          privacy: editPrivacy,
          description: editDescription.trim(),
          location: editLocation.trim(),
        },
      });
      success('Group updated');
      setEditOpen(false);
      await loadGroup();
    } catch (err) {
      error('Could not update group', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteGroup() {
    if (!data || !window.confirm(`Delete "${data.group.name}" permanently?`)) return;
    setDeleting(true);
    try {
      await apiFetch(`/groups/${encodeURIComponent(data.group.slug)}`, { method: 'DELETE' });
      success('Group deleted');
      router.push('/groups');
    } catch (err) {
      error('Could not delete group', err instanceof Error ? err.message : undefined);
      setDeleting(false);
    }
  }

  const group = data?.group;
  const tabItems = [
    { key: 'feed', label: 'Feed' },
    { key: 'members', label: 'Members', count: group?.membersCount },
    ...(group?.isAdmin
      ? [{ key: 'requests', label: 'Requests', count: data?.pendingRequests.length || 0 }]
      : []),
    { key: 'about', label: 'About' },
  ];

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BackButton fallbackHref="/groups" label="Back to groups" />
              <div className="min-w-0">
                <h1 className="text-title-3 font-bold text-lab-pr truncate">
                  {group?.name || 'Group'}
                </h1>
                {group && (
                  <p className="text-cap-s text-lab-sc truncate">
                    {group.membersCount.toLocaleString()} members &middot; {group.postsCount} posts
                  </p>
                )}
              </div>
            </div>
            {group?.isAdmin && (
              <div className="flex items-center gap-1.5">
                <Button
                  size="icon"
                  variant="secondary"
                  onClick={openEditGroup}
                  aria-label="Edit group"
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                {group.isOwner && (
                  <Button
                    size="icon"
                    variant="danger"
                    loading={deleting}
                    onClick={handleDeleteGroup}
                    aria-label="Delete group"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-4 space-y-4 animate-pulse">
            <div className="h-40 rounded-2xl bg-fill-qt" />
            <div className="h-6 w-48 rounded bg-fill-qt" />
            <div className="h-4 w-2/3 rounded bg-fill-qt" />
          </div>
        ) : !group || !data ? (
          <div className="p-6">
            <EmptyState
              icon={Users}
              title="Group not found"
              description="This group may have been removed."
              action={
                <Link href="/groups">
                  <Button size="sm" variant="primary">
                    Explore Groups
                  </Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div>
            {/* Cover + overlapping avatar */}
            <div className="relative h-40 sm:h-52 bg-fill-qt overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolveMediaUrl(group.cover) || '/assets/covers/default-cover.png'}
                alt={group.name}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="px-4 pb-4">
              <div className="flex items-end justify-between gap-3 -mt-12 sm:-mt-16 mb-3">
                <div className="relative z-10 rounded-full border-4 border-bg-pr bg-bg-pr shrink-0">
                  <Avatar
                    src={group.avatar}
                    alt={group.name}
                    size="xl"
                    verified={group.verified}
                  />
                </div>
                <div className="pt-14 sm:pt-18 flex items-center gap-2">
                  {group.linkedChatId && group.isMember && (
                    <Link href={`/messenger?chat=${group.linkedChatId}`}>
                      <Button size="sm" variant="secondary">
                        <MessageCircle className="h-4 w-4" />
                        <span>Chat</span>
                      </Button>
                    </Link>
                  )}
                  {!group.isOwner && (
                    <Button
                      size="sm"
                      variant={group.membershipStatus ? 'secondary' : 'primary'}
                      loading={actionBusy}
                      onClick={handleJoinOrLeave}
                    >
                      {group.membershipStatus === 'active'
                        ? 'Leave'
                        : group.membershipStatus === 'pending'
                          ? 'Requested'
                          : 'Join Group'}
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-title-2 font-bold text-lab-pr">{group.name}</h2>
                <Badge variant={group.privacy === 'public' ? 'outline' : 'default'}>
                  {group.privacy === 'secret' ? (
                    <>
                      <EyeOff className="h-3 w-3" />
                      Secret
                    </>
                  ) : group.privacy === 'closed' ? (
                    <>
                      <Lock className="h-3 w-3" />
                      Private
                    </>
                  ) : (
                    <>
                      <Globe className="h-3 w-3" />
                      Public
                    </>
                  )}
                </Badge>
                <Badge variant="outline">{group.category}</Badge>
              </div>

              {group.description && (
                <p className="text-par-n text-lab-pr2 mt-2 line-clamp-3">{group.description}</p>
              )}
            </div>

            <Tabs
              value={activeTab}
              onChange={(k) => setActiveTab(k as 'feed' | 'members' | 'requests' | 'about')}
              tabs={tabItems}
            />

            {activeTab === 'feed' && (
              <div>
                {!group.canViewFeed ? (
                  <div className="p-6">
                    <EmptyState
                      icon={Lock}
                      title="This is a private group"
                      description="Request to join this group to view member discussions and posts."
                    />
                  </div>
                ) : (
                  <>
                    {group.isMember && (
                      <form
                        onSubmit={handlePublishPost}
                        className="p-4 border-b border-bord-pr space-y-3"
                      >
                        <textarea
                          value={postText}
                          onChange={(e) => setPostText(e.target.value)}
                          placeholder={`Start a discussion in ${group.name}...`}
                          rows={3}
                          className="w-full rounded-2xl bg-input-pr border border-transparent focus:border-bord-pr px-4 py-3 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden resize-none"
                        />
                        {attachedMedia.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {attachedMedia.map((m) => (
                              <div
                                key={m.mediaId}
                                className="relative size-20 rounded-xl overflow-hidden border border-bord-pr"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={resolveMediaUrl(m.publicUrl) || m.publicUrl}
                                  alt="Attachment"
                                  className="w-full h-full object-cover"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAttachedMedia((prev) =>
                                      prev.filter((item) => item.mediaId !== m.mediaId)
                                    )
                                  }
                                  className="absolute top-1 right-1 size-5 rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer"
                                  aria-label="Remove image"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <input
                              ref={postFileInputRef}
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void handleAttachImage(file);
                                e.target.value = '';
                              }}
                            />
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              loading={uploadingMedia}
                              onClick={() => postFileInputRef.current?.click()}
                            >
                              <ImagePlus className="h-4 w-4" />
                              <span>Photo</span>
                            </Button>
                          </div>
                          <Button
                            type="submit"
                            size="sm"
                            variant="primary"
                            loading={publishing}
                            disabled={
                              uploadingMedia || (!postText.trim() && attachedMedia.length === 0)
                            }
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>Post</span>
                          </Button>
                        </div>
                      </form>
                    )}

                    {data.posts.length === 0 ? (
                      <div className="p-6">
                        <EmptyState
                          icon={Users}
                          title="No discussions yet"
                          description={
                            group.isMember
                              ? 'Be the first member to post in this group.'
                              : 'Join this group to start the first conversation.'
                          }
                        />
                      </div>
                    ) : (
                      data.posts.map((post) => (
                        <PostCard
                          key={post.id}
                          post={post}
                          onDeleted={(id) =>
                            setData((prev) =>
                              prev
                                ? { ...prev, posts: prev.posts.filter((p) => p.id !== id) }
                                : prev
                            )
                          }
                        />
                      ))
                    )}
                  </>
                )}
              </div>
            )}

            {activeTab === 'members' && (
              <div className="divide-y divide-bord-tr">
                {data.members.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      icon={Users}
                      title="No visible members"
                      description="Join this group to view its member directory."
                    />
                  </div>
                ) : (
                  data.members.map((m) => (
                    <Link
                      key={m.id}
                      href={m.user?.username ? `/@${m.user.username}` : '#'}
                      className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-fill-qt/40 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          src={m.user?.avatar}
                          alt={m.user?.username || 'member'}
                          verified={m.user?.verified}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-par-n font-semibold text-lab-pr truncate">
                            {m.user?.firstName} {m.user?.lastName}
                          </p>
                          <p className="text-cap-l text-lab-sc truncate">@{m.user?.username}</p>
                        </div>
                      </div>
                      <Badge variant={m.role === 'owner' ? 'brand' : 'outline'}>
                        {m.role}
                      </Badge>
                    </Link>
                  ))
                )}
              </div>
            )}

            {activeTab === 'requests' && group.isAdmin && (
              <div className="divide-y divide-bord-tr">
                {data.pendingRequests.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      icon={Check}
                      title="All caught up"
                      description="There are no pending join requests right now."
                    />
                  </div>
                ) : (
                  data.pendingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-3 px-4 py-3.5"
                    >
                      <Link
                        href={req.user?.username ? `/@${req.user.username}` : '#'}
                        className="flex items-center gap-3 min-w-0"
                      >
                        <Avatar
                          src={req.user?.avatar}
                          alt={req.user?.username || 'user'}
                          verified={req.user?.verified}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-par-n font-semibold text-lab-pr truncate">
                            {req.user?.firstName} {req.user?.lastName}
                          </p>
                          <p className="text-cap-l text-lab-sc truncate">@{req.user?.username}</p>
                        </div>
                      </Link>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() =>
                            req.user?._id && void handleReviewRequest(String(req.user._id), true)
                          }
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            req.user?._id && void handleReviewRequest(String(req.user._id), false)
                          }
                        >
                          Decline
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'about' && (
              <div className="p-4 space-y-4">
                <div className="rounded-2xl border border-bord-pr p-4 space-y-3">
                  <h3 className="text-par-l font-bold text-lab-pr">About this group</h3>
                  <p className="text-par-n text-lab-pr2 whitespace-pre-line">
                    {group.description || 'No description added yet.'}
                  </p>
                  <div className="flex flex-wrap gap-4 pt-2 text-cap-l text-lab-sc">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {group.membersCount.toLocaleString()} members
                    </span>
                    {group.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {group.location}
                      </span>
                    )}
                    <span>
                      Created {new Date(group.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Group">
        <form onSubmit={handleSaveGroup} className="space-y-4">
          <Input
            label="Group name"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            required
            maxLength={140}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Category"
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value)}
              maxLength={60}
            />
            <Select
              label="Privacy"
              value={editPrivacy}
              onChange={(e) => setEditPrivacy(e.target.value as 'public' | 'closed' | 'secret')}
            >
              <option value="public">Public</option>
              <option value="closed">Private</option>
              <option value="secret">Secret</option>
            </Select>
          </div>
          <Textarea
            label="Description"
            value={editDescription}
            onChange={(e) => setEditDescription(e.target.value)}
            maxLength={2000}
          />
          <Input
            label="Location"
            value={editLocation}
            onChange={(e) => setEditLocation(e.target.value)}
            maxLength={140}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={savingEdit}>
              Save changes
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
