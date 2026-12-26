import mongoose, { Document, Model, Schema, Types } from 'mongoose';

// ============================================================================
// 1. Pro / Membership Packages
// ============================================================================
export interface IProPackageDocument extends Document {
  _id: Types.ObjectId;
  slug: string;
  name: string;
  tagline: string;
  price: number;
  currency: string;
  durationDays: number;
  grantVerified: boolean;
  boostQuota: number;
  adCredits: number;
  perks: string[];
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
}

const ProPackageSchema = new Schema<IProPackageDocument>(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    tagline: { type: String, default: '', maxlength: 200 },
    price: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'NGN' },
    durationDays: { type: Number, default: 30, min: 1 },
    grantVerified: { type: Boolean, default: true },
    boostQuota: { type: Number, default: 3, min: 0 },
    adCredits: { type: Number, default: 0, min: 0 },
    perks: { type: [String], default: [] },
    isActive: { type: Boolean, default: true, index: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const ProPackage: Model<IProPackageDocument> =
  mongoose.models.ProPackage || mongoose.model<IProPackageDocument>('ProPackage', ProPackageSchema);

export interface IUserProMembershipDocument extends Document {
  userId: Types.ObjectId;
  packageId: Types.ObjectId;
  packageSlug: string;
  packageName: string;
  pricePaid: number;
  currency: string;
  status: 'active' | 'expired';
  expiresAt: Date;
  createdAt: Date;
}

const UserProMembershipSchema = new Schema<IUserProMembershipDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    packageId: { type: Schema.Types.ObjectId, ref: 'ProPackage', required: true },
    packageSlug: { type: String, required: true },
    packageName: { type: String, required: true },
    pricePaid: { type: Number, default: 0 },
    currency: { type: String, default: 'NGN' },
    status: { type: String, enum: ['active', 'expired'], default: 'active', index: true },
    expiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: true }
);

export const UserProMembership: Model<IUserProMembershipDocument> =
  mongoose.models.UserProMembership ||
  mongoose.model<IUserProMembershipDocument>('UserProMembership', UserProMembershipSchema);

// ============================================================================
// 2. Crowdfunding / Funding Campaigns
// ============================================================================
export interface IFundingCampaignDocument extends Document {
  _id: Types.ObjectId;
  creatorId: Types.ObjectId;
  title: string;
  description: string;
  category: string;
  coverUrl: string;
  goalAmount: number;
  raisedAmount: number;
  currency: string;
  donorsCount: number;
  status: 'active' | 'completed' | 'closed';
  endsAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const FundingCampaignSchema = new Schema<IFundingCampaignDocument>(
  {
    creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    category: { type: String, default: 'Community', index: true },
    coverUrl: { type: String, default: '/assets/covers/default-cover.png' },
    goalAmount: { type: Number, required: true, min: 1 },
    raisedAmount: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: 'NGN' },
    donorsCount: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['active', 'completed', 'closed'],
      default: 'active',
      index: true,
    },
    endsAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const FundingCampaign: Model<IFundingCampaignDocument> =
  mongoose.models.FundingCampaign ||
  mongoose.model<IFundingCampaignDocument>('FundingCampaign', FundingCampaignSchema);

export interface IFundingDonationDocument extends Document {
  campaignId: Types.ObjectId;
  donorId: Types.ObjectId;
  amount: number;
  currency: string;
  message: string;
  isAnonymous: boolean;
  createdAt: Date;
}

const FundingDonationSchema = new Schema<IFundingDonationDocument>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'FundingCampaign', required: true, index: true },
    donorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    amount: { type: Number, required: true, min: 1 },
    currency: { type: String, default: 'NGN' },
    message: { type: String, default: '', maxlength: 400 },
    isAnonymous: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const FundingDonation: Model<IFundingDonationDocument> =
  mongoose.models.FundingDonation ||
  mongoose.model<IFundingDonationDocument>('FundingDonation', FundingDonationSchema);

// ============================================================================
// 3. Deals & Offers
// ============================================================================
export interface IOfferListingDocument extends Document {
  _id: Types.ObjectId;
  creatorId: Types.ObjectId;
  title: string;
  description: string;
  category: string;
  offerType: 'percent_off' | 'amount_off' | 'bogo' | 'bundle';
  discountLabel: string;
  promoCode: string;
  price: number;
  originalPrice: number;
  currency: string;
  coverUrl: string;
  location: string;
  expiresAt?: Date | null;
  claimsCount: number;
  claimedBy: Types.ObjectId[];
  status: 'active' | 'expired';
  createdAt: Date;
}

const OfferListingSchema = new Schema<IOfferListingDocument>(
  {
    creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, default: '', trim: true, maxlength: 3000 },
    category: { type: String, default: 'Shopping', index: true },
    offerType: {
      type: String,
      enum: ['percent_off', 'amount_off', 'bogo', 'bundle'],
      default: 'percent_off',
    },
    discountLabel: { type: String, required: true, trim: true, maxlength: 60 },
    promoCode: { type: String, default: '', trim: true, uppercase: true, maxlength: 40 },
    price: { type: Number, default: 0, min: 0 },
    originalPrice: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: 'NGN' },
    coverUrl: { type: String, default: '/assets/covers/default-cover.png' },
    location: { type: String, default: '' },
    expiresAt: { type: Date, default: null },
    claimsCount: { type: Number, default: 0, min: 0 },
    claimedBy: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    status: { type: String, enum: ['active', 'expired'], default: 'active', index: true },
  },
  { timestamps: true }
);

export const OfferListing: Model<IOfferListingDocument> =
  mongoose.models.OfferListing ||
  mongoose.model<IOfferListingDocument>('OfferListing', OfferListingSchema);

// ============================================================================
// 4. Virtual Gifts & Merits Leaderboard
// ============================================================================
export interface IVirtualGiftLogDocument extends Document {
  senderId: Types.ObjectId;
  recipientId: Types.ObjectId;
  giftCode: string;
  giftName: string;
  giftEmoji: string;
  amount: number;
  currency: string;
  message: string;
  createdAt: Date;
}

const VirtualGiftLogSchema = new Schema<IVirtualGiftLogDocument>(
  {
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    giftCode: { type: String, required: true },
    giftName: { type: String, required: true },
    giftEmoji: { type: String, default: '🎁' },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'NGN' },
    message: { type: String, default: '', maxlength: 300 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const VirtualGiftLog: Model<IVirtualGiftLogDocument> =
  mongoose.models.VirtualGiftLog ||
  mongoose.model<IVirtualGiftLogDocument>('VirtualGiftLog', VirtualGiftLogSchema);

export interface IMeritAwardDocument extends Document {
  senderId: Types.ObjectId;
  recipientId: Types.ObjectId;
  badgeCode: string;
  badgeName: string;
  badgeEmoji: string;
  note: string;
  points: number;
  createdAt: Date;
}

const MeritAwardSchema = new Schema<IMeritAwardDocument>(
  {
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    badgeCode: { type: String, required: true },
    badgeName: { type: String, required: true },
    badgeEmoji: { type: String, default: '🏅' },
    note: { type: String, default: '', maxlength: 300 },
    points: { type: Number, default: 10, min: 1 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const MeritAward: Model<IMeritAwardDocument> =
  mongoose.models.MeritAward || mongoose.model<IMeritAwardDocument>('MeritAward', MeritAwardSchema);

// ============================================================================
// 5. Affiliate / Referral Logs
// ============================================================================
export interface IAffiliateReferralDocument extends Document {
  referrerId: Types.ObjectId;
  referredUserId?: Types.ObjectId | null;
  referredLabel: string;
  code: string;
  commissionAmount: number;
  currency: string;
  status: 'credited' | 'pending';
  createdAt: Date;
}

const AffiliateReferralSchema = new Schema<IAffiliateReferralDocument>(
  {
    referrerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    referredUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    referredLabel: { type: String, default: '' },
    code: { type: String, required: true, index: true },
    commissionAmount: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: 'NGN' },
    status: { type: String, enum: ['credited', 'pending'], default: 'credited' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const AffiliateReferral: Model<IAffiliateReferralDocument> =
  mongoose.models.AffiliateReferral ||
  mongoose.model<IAffiliateReferralDocument>('AffiliateReferral', AffiliateReferralSchema);

// ============================================================================
// 6. Marketplace Orders & Product Reviews
// ============================================================================
export interface IMarketplaceOrderDocument extends Document {
  _id: Types.ObjectId;
  orderNumber: string;
  buyerId: Types.ObjectId;
  sellerId: Types.ObjectId;
  items: Array<{
    productId: Types.ObjectId;
    title: string;
    price: number;
    quantity: number;
    image?: string;
  }>;
  totalAmount: number;
  currency: string;
  shippingAddress: string;
  status: 'placed' | 'packed' | 'shipped' | 'delivered' | 'cancelled';
  createdAt: Date;
  updatedAt: Date;
}

const MarketplaceOrderSchema = new Schema<IMarketplaceOrderDocument>(
  {
    orderNumber: { type: String, required: true, unique: true },
    buyerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    items: {
      type: [
        {
          productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
          title: { type: String, required: true },
          price: { type: Number, required: true, min: 0 },
          quantity: { type: Number, default: 1, min: 1 },
          image: { type: String, default: '' },
        },
      ],
      default: [],
      _id: false,
    },
    totalAmount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'NGN' },
    shippingAddress: { type: String, default: '', maxlength: 500 },
    status: {
      type: String,
      enum: ['placed', 'packed', 'shipped', 'delivered', 'cancelled'],
      default: 'placed',
      index: true,
    },
  },
  { timestamps: true }
);

export const MarketplaceOrder: Model<IMarketplaceOrderDocument> =
  mongoose.models.MarketplaceOrder ||
  mongoose.model<IMarketplaceOrderDocument>('MarketplaceOrder', MarketplaceOrderSchema);

export interface IProductReviewDocument extends Document {
  productId: Types.ObjectId;
  reviewerId: Types.ObjectId;
  rating: number;
  comment: string;
  createdAt: Date;
}

const ProductReviewSchema = new Schema<IProductReviewDocument>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    reviewerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: '', trim: true, maxlength: 1500 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ProductReviewSchema.index({ productId: 1, reviewerId: 1 }, { unique: true });

export const ProductReview: Model<IProductReviewDocument> =
  mongoose.models.ProductReview ||
  mongoose.model<IProductReviewDocument>('ProductReview', ProductReviewSchema);
