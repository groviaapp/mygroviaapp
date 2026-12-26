import mongoose, { Document, Model, Schema, Types } from 'mongoose';

// ============================================================================
// 1. Blogs / Long-Form Articles
// ============================================================================
export interface IBlogArticleDocument extends Document {
  _id: Types.ObjectId;
  authorId: Types.ObjectId;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverUrl: string;
  category: string;
  tags: string[];
  readingMinutes: number;
  viewsCount: number;
  likesCount: number;
  likedBy: Types.ObjectId[];
  commentsCount: number;
  status: 'published' | 'draft';
  createdAt: Date;
  updatedAt: Date;
}

const BlogArticleSchema = new Schema<IBlogArticleDocument>(
  {
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    excerpt: { type: String, default: '', trim: true, maxlength: 400 },
    content: { type: String, required: true, maxlength: 50000 },
    coverUrl: { type: String, default: '' },
    category: { type: String, default: 'General', index: true },
    tags: { type: [String], default: [], index: true },
    readingMinutes: { type: Number, default: 1, min: 1 },
    viewsCount: { type: Number, default: 0, min: 0 },
    likesCount: { type: Number, default: 0, min: 0 },
    likedBy: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    commentsCount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['published', 'draft'], default: 'published', index: true },
  },
  { timestamps: true }
);

BlogArticleSchema.index({ status: 1, createdAt: -1 });

export const BlogArticle: Model<IBlogArticleDocument> =
  mongoose.models.BlogArticle || mongoose.model<IBlogArticleDocument>('BlogArticle', BlogArticleSchema);

export interface IBlogCommentDocument extends Document {
  articleId: Types.ObjectId;
  userId: Types.ObjectId;
  content: string;
  createdAt: Date;
}

const BlogCommentSchema = new Schema<IBlogCommentDocument>(
  {
    articleId: { type: Schema.Types.ObjectId, ref: 'BlogArticle', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    content: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const BlogComment: Model<IBlogCommentDocument> =
  mongoose.models.BlogComment || mongoose.model<IBlogCommentDocument>('BlogComment', BlogCommentSchema);

// ============================================================================
// 2. Forums (Threads & Replies)
// ============================================================================
export interface IForumThreadDocument extends Document {
  _id: Types.ObjectId;
  authorId: Types.ObjectId;
  category: string;
  title: string;
  slug: string;
  content: string;
  tags: string[];
  isPinned: boolean;
  isLocked: boolean;
  viewsCount: number;
  repliesCount: number;
  lastReplyAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ForumThreadSchema = new Schema<IForumThreadDocument>(
  {
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    category: { type: String, default: 'General', index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    content: { type: String, required: true, maxlength: 20000 },
    tags: { type: [String], default: [] },
    isPinned: { type: Boolean, default: false, index: true },
    isLocked: { type: Boolean, default: false },
    viewsCount: { type: Number, default: 0, min: 0 },
    repliesCount: { type: Number, default: 0, min: 0 },
    lastReplyAt: { type: Date, default: () => new Date(), index: true },
  },
  { timestamps: true }
);

ForumThreadSchema.index({ isPinned: -1, lastReplyAt: -1 });

export const ForumThread: Model<IForumThreadDocument> =
  mongoose.models.ForumThread || mongoose.model<IForumThreadDocument>('ForumThread', ForumThreadSchema);

export interface IForumReplyDocument extends Document {
  threadId: Types.ObjectId;
  authorId: Types.ObjectId;
  content: string;
  isAccepted: boolean;
  createdAt: Date;
}

const ForumReplySchema = new Schema<IForumReplyDocument>(
  {
    threadId: { type: Schema.Types.ObjectId, ref: 'ForumThread', required: true, index: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    content: { type: String, required: true, trim: true, maxlength: 10000 },
    isAccepted: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const ForumReply: Model<IForumReplyDocument> =
  mongoose.models.ForumReply || mongoose.model<IForumReplyDocument>('ForumReply', ForumReplySchema);

// ============================================================================
// 3. Courses & Enrollments
// ============================================================================
export interface ICourseListingDocument extends Document {
  _id: Types.ObjectId;
  instructorId: Types.ObjectId;
  title: string;
  description: string;
  category: string;
  level: 'beginner' | 'intermediate' | 'advanced' | 'all_levels';
  coverUrl: string;
  fee: number;
  currency: string;
  startsAt?: Date | null;
  endsAt?: Date | null;
  syllabus: Array<{ title: string; summary: string }>;
  enrollmentsCount: number;
  status: 'active' | 'archived';
  createdAt: Date;
  updatedAt: Date;
}

const CourseListingSchema = new Schema<ICourseListingDocument>(
  {
    instructorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    category: { type: String, default: 'Technology', index: true },
    level: {
      type: String,
      enum: ['beginner', 'intermediate', 'advanced', 'all_levels'],
      default: 'all_levels',
    },
    coverUrl: { type: String, default: '/assets/covers/default-cover.png' },
    fee: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: 'NGN' },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    syllabus: {
      type: [
        {
          title: { type: String, required: true },
          summary: { type: String, default: '' },
        },
      ],
      default: [],
      _id: false,
    },
    enrollmentsCount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['active', 'archived'], default: 'active', index: true },
  },
  { timestamps: true }
);

export const CourseListing: Model<ICourseListingDocument> =
  mongoose.models.CourseListing ||
  mongoose.model<ICourseListingDocument>('CourseListing', CourseListingSchema);

export interface ICourseEnrollmentDocument extends Document {
  courseId: Types.ObjectId;
  userId: Types.ObjectId;
  amountPaid: number;
  currency: string;
  status: 'enrolled' | 'completed';
  createdAt: Date;
}

const CourseEnrollmentSchema = new Schema<ICourseEnrollmentDocument>(
  {
    courseId: { type: Schema.Types.ObjectId, ref: 'CourseListing', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    amountPaid: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: 'NGN' },
    status: { type: String, enum: ['enrolled', 'completed'], default: 'enrolled' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

CourseEnrollmentSchema.index({ courseId: 1, userId: 1 }, { unique: true });

export const CourseEnrollment: Model<ICourseEnrollmentDocument> =
  mongoose.models.CourseEnrollment ||
  mongoose.model<ICourseEnrollmentDocument>('CourseEnrollment', CourseEnrollmentSchema);

// ============================================================================
// 4. Support Tickets
// ============================================================================
export interface ISupportTicketMessage {
  senderId: Types.ObjectId;
  senderRole: 'user' | 'admin';
  senderName: string;
  body: string;
  createdAt: Date;
}

export interface ISupportTicketDocument extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  subject: string;
  category: string;
  priority: 'low' | 'normal' | 'high';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  messages: ISupportTicketMessage[];
  createdAt: Date;
  updatedAt: Date;
}

const SupportTicketSchema = new Schema<ISupportTicketDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: String, required: true, trim: true, maxlength: 180 },
    category: { type: String, default: 'Account', index: true },
    priority: { type: String, enum: ['low', 'normal', 'high'], default: 'normal' },
    status: {
      type: String,
      enum: ['open', 'in_progress', 'resolved', 'closed'],
      default: 'open',
      index: true,
    },
    messages: {
      type: [
        {
          senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
          senderRole: { type: String, enum: ['user', 'admin'], required: true },
          senderName: { type: String, default: '' },
          body: { type: String, required: true, maxlength: 4000 },
          createdAt: { type: Date, default: () => new Date() },
        },
      ],
      default: [],
      _id: false,
    },
  },
  { timestamps: true }
);

SupportTicketSchema.index({ status: 1, updatedAt: -1 });

export const SupportTicket: Model<ISupportTicketDocument> =
  mongoose.models.SupportTicket ||
  mongoose.model<ISupportTicketDocument>('SupportTicket', SupportTicketSchema);
