import mongoose, { Document, Model, Schema, Types } from 'mongoose';

// ============================================================================
// 1. Games Directory
// ============================================================================
export interface IGameListingDocument extends Document {
  _id: Types.ObjectId;
  title: string;
  slug: string;
  category: string;
  description: string;
  thumbnailUrl: string;
  embedUrl: string;
  isInternalRoute: boolean;
  playsCount: number;
  isFeatured: boolean;
  status: 'active' | 'inactive';
  createdAt: Date;
}

const GameListingSchema = new Schema<IGameListingDocument>(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    category: { type: String, default: 'Arcade', index: true },
    description: { type: String, default: '', maxlength: 1000 },
    thumbnailUrl: { type: String, default: '/assets/covers/default-cover.png' },
    embedUrl: { type: String, required: true },
    isInternalRoute: { type: Boolean, default: false },
    playsCount: { type: Number, default: 0, min: 0 },
    isFeatured: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
  },
  { timestamps: true }
);

export const GameListing: Model<IGameListingDocument> =
  mongoose.models.GameListing || mongoose.model<IGameListingDocument>('GameListing', GameListingSchema);

// ============================================================================
// 2. Movies / Media Catalog
// ============================================================================
export interface IMovieListingDocument extends Document {
  _id: Types.ObjectId;
  uploaderId: Types.ObjectId;
  title: string;
  genre: string;
  releaseYear: number;
  durationMinutes: number;
  description: string;
  posterUrl: string;
  streamUrl: string;
  price: number;
  currency: string;
  viewsCount: number;
  unlockedBy: Types.ObjectId[];
  status: 'active' | 'archived';
  createdAt: Date;
}

const MovieListingSchema = new Schema<IMovieListingDocument>(
  {
    uploaderId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    genre: { type: String, default: 'Drama', index: true },
    releaseYear: { type: Number, default: () => new Date().getFullYear() },
    durationMinutes: { type: Number, default: 90, min: 1 },
    description: { type: String, default: '', maxlength: 3000 },
    posterUrl: { type: String, default: '/assets/covers/default-cover.png' },
    streamUrl: { type: String, required: true },
    price: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: 'NGN' },
    viewsCount: { type: Number, default: 0, min: 0 },
    unlockedBy: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    status: { type: String, enum: ['active', 'archived'], default: 'active', index: true },
  },
  { timestamps: true }
);

export const MovieListing: Model<IMovieListingDocument> =
  mongoose.models.MovieListing ||
  mongoose.model<IMovieListingDocument>('MovieListing', MovieListingSchema);

// ============================================================================
// 3. Opt-In Dating (Full Social-Node Nova Parity)
// ============================================================================
export interface IDatingProfileDocument extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  enabled: boolean;
  age: number;
  gender: 'male' | 'female' | 'other';
  interestedIn: 'everyone' | 'male' | 'female';
  minAge: number;
  maxAge: number;
  maxDistanceKm: number;
  city: string;
  bio: string;
  interests: string[];
  photos: string[];
  hideAge: boolean;
  hideFromFriends: boolean;
  incognito: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const DatingProfileSchema = new Schema<IDatingProfileDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    enabled: { type: Boolean, default: true, index: true },
    age: { type: Number, required: true, min: 18, max: 99 },
    gender: { type: String, enum: ['male', 'female', 'other'], default: 'other' },
    interestedIn: { type: String, enum: ['everyone', 'male', 'female'], default: 'everyone' },
    minAge: { type: Number, default: 18, min: 18, max: 99 },
    maxAge: { type: Number, default: 55, min: 18, max: 99 },
    maxDistanceKm: { type: Number, default: 100, min: 1, max: 5000 },
    city: { type: String, default: '', trim: true, maxlength: 100 },
    bio: { type: String, default: '', trim: true, maxlength: 600 },
    interests: { type: [String], default: [] },
    photos: { type: [String], default: [] },
    hideAge: { type: Boolean, default: false },
    hideFromFriends: { type: Boolean, default: false },
    incognito: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const DatingProfile: Model<IDatingProfileDocument> =
  mongoose.models.DatingProfile ||
  mongoose.model<IDatingProfileDocument>('DatingProfile', DatingProfileSchema);

export interface IDatingSwipeDocument extends Document {
  swiperId: Types.ObjectId;
  targetId: Types.ObjectId;
  action: 'like' | 'pass' | 'super';
  message?: string;
  isMatch: boolean;
  chatId?: Types.ObjectId | null;
  createdAt: Date;
}

const DatingSwipeSchema = new Schema<IDatingSwipeDocument>(
  {
    swiperId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    targetId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    action: { type: String, enum: ['like', 'pass', 'super'], required: true },
    message: { type: String, default: '', maxlength: 400 },
    isMatch: { type: Boolean, default: false, index: true },
    chatId: { type: Schema.Types.ObjectId, ref: 'Chat', default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

DatingSwipeSchema.index({ swiperId: 1, targetId: 1 }, { unique: true });

export const DatingSwipe: Model<IDatingSwipeDocument> =
  mongoose.models.DatingSwipe ||
  mongoose.model<IDatingSwipeDocument>('DatingSwipe', DatingSwipeSchema);

// ============================================================================
// 4. Interactive Live Streaming
// ============================================================================
export interface ILiveStreamMessage {
  senderId: Types.ObjectId;
  senderName: string;
  senderAvatar: string;
  body: string;
  isTip?: boolean;
  tipAmount?: number;
  createdAt: Date;
}

export interface ILiveStreamViewer {
  peerId: string;
  name: string;
  lastSeenAt: Date;
}

export interface ILiveStreamSignal {
  _id?: Types.ObjectId;
  fromId: string;
  toId: string;
  kind: 'viewer_join' | 'offer' | 'answer' | 'ice';
  payload?: unknown;
  createdAt: Date;
}

export interface ILiveStreamDocument extends Document {
  _id: Types.ObjectId;
  hostId: Types.ObjectId;
  title: string;
  category: string;
  description: string;
  mode: 'camera' | 'audio' | 'url';
  streamUrl: string;
  thumbnailUrl: string;
  status: 'live' | 'ended';
  viewersCount: number;
  tipsTotal: number;
  currency: string;
  activeViewers: ILiveStreamViewer[];
  signals: ILiveStreamSignal[];
  messages: ILiveStreamMessage[];
  startedAt: Date;
  endedAt?: Date | null;
  createdAt: Date;
}

const LiveStreamSchema = new Schema<ILiveStreamDocument>(
  {
    hostId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    category: { type: String, default: 'Just Chatting', index: true },
    description: { type: String, default: '', maxlength: 1000 },
    mode: { type: String, enum: ['camera', 'audio', 'url'], default: 'camera' },
    streamUrl: { type: String, default: '' },
    thumbnailUrl: { type: String, default: '/assets/covers/default-cover.png' },
    status: { type: String, enum: ['live', 'ended'], default: 'live', index: true },
    viewersCount: { type: Number, default: 1, min: 0 },
    tipsTotal: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: 'NGN' },
    activeViewers: {
      type: [
        {
          peerId: { type: String, required: true },
          name: { type: String, default: 'Viewer' },
          lastSeenAt: { type: Date, default: () => new Date() },
        },
      ],
      default: [],
      _id: false,
    },
    signals: {
      type: [
        {
          fromId: { type: String, required: true },
          toId: { type: String, required: true },
          kind: {
            type: String,
            enum: ['viewer_join', 'offer', 'answer', 'ice'],
            required: true,
          },
          payload: { type: Schema.Types.Mixed, default: null },
          createdAt: { type: Date, default: () => new Date() },
        },
      ],
      default: [],
    },
    messages: {
      type: [
        {
          senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
          senderName: { type: String, required: true },
          senderAvatar: { type: String, default: '' },
          body: { type: String, required: true, maxlength: 500 },
          isTip: { type: Boolean, default: false },
          tipAmount: { type: Number, default: 0 },
          createdAt: { type: Date, default: () => new Date() },
        },
      ],
      default: [],
      _id: false,
    },
    startedAt: { type: Date, default: () => new Date() },
    endedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const LiveStream: Model<ILiveStreamDocument> =
  mongoose.models.LiveStream || mongoose.model<ILiveStreamDocument>('LiveStream', LiveStreamSchema);
