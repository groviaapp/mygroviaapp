import mongoose, { Document, Model, Schema, Types } from 'mongoose';

// ============================================================================
// 1. Community Pages (Brand / Creator Pages)
// ============================================================================
export interface ICommunityPageDocument extends Document {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  adminIds: Types.ObjectId[];
  name: string;
  slug: string;
  category: string;
  description: string;
  avatar: string;
  cover: string;
  website: string;
  location: string;
  verified: boolean;
  status: 'active' | 'suspended';
  followersCount: number;
  postsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const CommunityPageSchema = new Schema<ICommunityPageDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    adminIds: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    category: { type: String, default: 'General', trim: true, index: true },
    description: { type: String, default: '', maxlength: 2000 },
    avatar: { type: String, default: '/assets/avatars/default-avatar.png' },
    cover: { type: String, default: '/assets/covers/default-cover.png' },
    website: { type: String, default: '', trim: true, maxlength: 300 },
    location: { type: String, default: '', trim: true, maxlength: 140 },
    verified: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'suspended'], default: 'active', index: true },
    followersCount: { type: Number, default: 1, min: 0 },
    postsCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

CommunityPageSchema.index({ name: 'text', description: 'text', category: 'text' });

export const CommunityPage: Model<ICommunityPageDocument> =
  mongoose.models.CommunityPage ||
  mongoose.model<ICommunityPageDocument>('CommunityPage', CommunityPageSchema);

export interface IPageFollowDocument extends Document {
  pageId: Types.ObjectId;
  userId: Types.ObjectId;
  createdAt: Date;
}

const PageFollowSchema = new Schema<IPageFollowDocument>(
  {
    pageId: { type: Schema.Types.ObjectId, ref: 'CommunityPage', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

PageFollowSchema.index({ pageId: 1, userId: 1 }, { unique: true });
PageFollowSchema.index({ userId: 1 });

export const PageFollow: Model<IPageFollowDocument> =
  mongoose.models.PageFollow ||
  mongoose.model<IPageFollowDocument>('PageFollow', PageFollowSchema);

// ============================================================================
// 2. Community Groups (Feed + Member Directory + Optional Messenger Chat Link)
// ============================================================================
export interface ICommunityGroupDocument extends Document {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  name: string;
  slug: string;
  category: string;
  description: string;
  avatar: string;
  cover: string;
  privacy: 'public' | 'closed' | 'secret';
  location: string;
  verified: boolean;
  status: 'active' | 'suspended';
  linkedChatId?: Types.ObjectId | null;
  membersCount: number;
  postsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const CommunityGroupSchema = new Schema<ICommunityGroupDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    category: { type: String, default: 'General', trim: true, index: true },
    description: { type: String, default: '', maxlength: 2000 },
    avatar: { type: String, default: '/assets/avatars/presets/avatar-h2mjRO.png' },
    cover: { type: String, default: '/assets/covers/default-cover.png' },
    privacy: { type: String, enum: ['public', 'closed', 'secret'], default: 'public', index: true },
    location: { type: String, default: '', trim: true, maxlength: 140 },
    verified: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'suspended'], default: 'active', index: true },
    linkedChatId: { type: Schema.Types.ObjectId, ref: 'Chat', default: null },
    membersCount: { type: Number, default: 1, min: 0 },
    postsCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

CommunityGroupSchema.index({ name: 'text', description: 'text', category: 'text' });

export const CommunityGroup: Model<ICommunityGroupDocument> =
  mongoose.models.CommunityGroup ||
  mongoose.model<ICommunityGroupDocument>('CommunityGroup', CommunityGroupSchema);

export interface ICommunityGroupMemberDocument extends Document {
  groupId: Types.ObjectId;
  userId: Types.ObjectId;
  role: 'owner' | 'admin' | 'moderator' | 'member';
  status: 'active' | 'pending' | 'banned';
  createdAt: Date;
  updatedAt: Date;
}

const CommunityGroupMemberSchema = new Schema<ICommunityGroupMemberDocument>(
  {
    groupId: { type: Schema.Types.ObjectId, ref: 'CommunityGroup', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['owner', 'admin', 'moderator', 'member'], default: 'member' },
    status: { type: String, enum: ['active', 'pending', 'banned'], default: 'active', index: true },
  },
  { timestamps: true }
);

CommunityGroupMemberSchema.index({ groupId: 1, userId: 1 }, { unique: true });
CommunityGroupMemberSchema.index({ userId: 1, status: 1 });

export const CommunityGroupMember: Model<ICommunityGroupMemberDocument> =
  mongoose.models.CommunityGroupMember ||
  mongoose.model<ICommunityGroupMemberDocument>('CommunityGroupMember', CommunityGroupMemberSchema);

// ============================================================================
// 3. Community Events & RSVPs
// ============================================================================
export interface ICommunityEventDocument extends Document {
  _id: Types.ObjectId;
  hostId: Types.ObjectId;
  pageId?: Types.ObjectId | null;
  groupId?: Types.ObjectId | null;
  title: string;
  description: string;
  category: string;
  cover: string;
  eventType: 'in_person' | 'online';
  location: string;
  onlineUrl: string;
  startsAt: Date;
  endsAt?: Date | null;
  privacy: 'public' | 'private';
  goingCount: number;
  interestedCount: number;
  status: 'active' | 'cancelled';
  createdAt: Date;
  updatedAt: Date;
}

const CommunityEventSchema = new Schema<ICommunityEventDocument>(
  {
    hostId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    pageId: { type: Schema.Types.ObjectId, ref: 'CommunityPage', default: null },
    groupId: { type: Schema.Types.ObjectId, ref: 'CommunityGroup', default: null },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', maxlength: 3000 },
    category: { type: String, default: 'General', trim: true, index: true },
    cover: { type: String, default: '/assets/covers/default-cover.png' },
    eventType: { type: String, enum: ['in_person', 'online'], default: 'in_person' },
    location: { type: String, default: '', trim: true, maxlength: 200 },
    onlineUrl: { type: String, default: '', trim: true, maxlength: 400 },
    startsAt: { type: Date, required: true, index: true },
    endsAt: { type: Date, default: null },
    privacy: { type: String, enum: ['public', 'private'], default: 'public' },
    goingCount: { type: Number, default: 1, min: 0 },
    interestedCount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active', index: true },
  },
  { timestamps: true }
);

CommunityEventSchema.index({ title: 'text', description: 'text', location: 'text' });

export const CommunityEvent: Model<ICommunityEventDocument> =
  mongoose.models.CommunityEvent ||
  mongoose.model<ICommunityEventDocument>('CommunityEvent', CommunityEventSchema);

export interface IEventRsvpDocument extends Document {
  eventId: Types.ObjectId;
  userId: Types.ObjectId;
  status: 'going' | 'interested' | 'not_going';
  createdAt: Date;
  updatedAt: Date;
}

const EventRsvpSchema = new Schema<IEventRsvpDocument>(
  {
    eventId: { type: Schema.Types.ObjectId, ref: 'CommunityEvent', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['going', 'interested', 'not_going'], required: true },
  },
  { timestamps: true }
);

EventRsvpSchema.index({ eventId: 1, userId: 1 }, { unique: true });
EventRsvpSchema.index({ userId: 1, status: 1 });

export const EventRsvp: Model<IEventRsvpDocument> =
  mongoose.models.EventRsvp ||
  mongoose.model<IEventRsvpDocument>('EventRsvp', EventRsvpSchema);

// ============================================================================
// 4. Birthday / Celebration Wishes
// ============================================================================
export interface ICelebrationWishDocument extends Document {
  senderId: Types.ObjectId;
  recipientId: Types.ObjectId;
  year: number;
  message: string;
  createdAt: Date;
}

const CelebrationWishSchema = new Schema<ICelebrationWishDocument>(
  {
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    year: { type: Number, required: true },
    message: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

CelebrationWishSchema.index({ senderId: 1, recipientId: 1, year: 1 }, { unique: true });

export const CelebrationWish: Model<ICelebrationWishDocument> =
  mongoose.models.CelebrationWish ||
  mongoose.model<ICelebrationWishDocument>('CelebrationWish', CelebrationWishSchema);
