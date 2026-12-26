import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export interface IPhotoAlbumDocument extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  title: string;
  description: string;
  coverUrl: string;
  privacy: 'public' | 'followers' | 'only_me';
  mediaIds: Types.ObjectId[];
  photosCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const PhotoAlbumSchema = new Schema<IPhotoAlbumDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', trim: true, maxlength: 1500 },
    coverUrl: { type: String, default: '' },
    privacy: {
      type: String,
      enum: ['public', 'followers', 'only_me'],
      default: 'public',
      index: true,
    },
    mediaIds: { type: [Schema.Types.ObjectId], ref: 'Media', default: [] },
    photosCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

PhotoAlbumSchema.index({ userId: 1, createdAt: -1 });

export const PhotoAlbum: Model<IPhotoAlbumDocument> =
  mongoose.models.PhotoAlbum || mongoose.model<IPhotoAlbumDocument>('PhotoAlbum', PhotoAlbumSchema);

export interface IHiddenPostDocument extends Document {
  userId: Types.ObjectId;
  postId: Types.ObjectId;
  reason?: string;
  createdAt: Date;
}

const HiddenPostSchema = new Schema<IHiddenPostDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    postId: { type: Schema.Types.ObjectId, ref: 'Post', required: true, index: true },
    reason: { type: String, default: 'hidden' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

HiddenPostSchema.index({ userId: 1, postId: 1 }, { unique: true });

export const HiddenPost: Model<IHiddenPostDocument> =
  mongoose.models.HiddenPost || mongoose.model<IHiddenPostDocument>('HiddenPost', HiddenPostSchema);

export interface IPostUnlockDocument extends Document {
  userId: Types.ObjectId;
  postId: Types.ObjectId;
  creatorId: Types.ObjectId;
  amount: number;
  currency: string;
  createdAt: Date;
}

const PostUnlockSchema = new Schema<IPostUnlockDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    postId: { type: Schema.Types.ObjectId, ref: 'Post', required: true, index: true },
    creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'NGN' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

PostUnlockSchema.index({ userId: 1, postId: 1 }, { unique: true });

export const PostUnlock: Model<IPostUnlockDocument> =
  mongoose.models.PostUnlock || mongoose.model<IPostUnlockDocument>('PostUnlock', PostUnlockSchema);
