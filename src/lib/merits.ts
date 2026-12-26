export interface GiftCatalogItem {
  code: string;
  name: string;
  description: string;
  emoji: string;
  amount: number;
}

export interface MeritCatalogItem {
  code: string;
  name: string;
  description: string;
  emoji: string;
  imageUrl?: string;
  points: number;
  category: 'core' | 'community' | 'creator';
  accentColor: string;
}

export type SystemBadgeCode =
  | 'admin'
  | 'moderator'
  | 'founder'
  | 'pro'
  | 'trusted'
  | 'verified'
  | 'email_verified';

export interface SystemBadgeDef {
  code: SystemBadgeCode;
  label: string;
  description: string;
  iconSrc: string;
}

export interface AchievementBadgeDef {
  code: string;
  name: string;
  description: string;
  emoji: string;
  accentColor: string;
}

export interface MeritLevelInfo {
  tier: number;
  name: string;
  minPoints: number;
  nextTierPoints: number | null;
  progressPct: number;
}

export const SYSTEM_EMBLEM_BADGES: SystemBadgeDef[] = [
  {
    code: 'admin',
    label: 'Administrator',
    description: 'Platform administrator',
    iconSrc: '/assets/badges/admin_badge.svg',
  },
  {
    code: 'moderator',
    label: 'Moderator',
    description: 'Community safety & moderation',
    iconSrc: '/assets/badges/moderator_badge.svg',
  },
  {
    code: 'founder',
    label: 'Founding Member',
    description: 'Early Grovia pioneer',
    iconSrc: '/assets/badges/founder_badge.svg',
  },
  {
    code: 'pro',
    label: 'Pro Member',
    description: 'Active Grovia Pro subscriber',
    iconSrc: '/assets/badges/pro_badge.svg',
  },
  {
    code: 'trusted',
    label: 'Trusted Member',
    description: 'Earned 50+ merit points or active verified creator',
    iconSrc: '/assets/badges/trusted_badge.svg',
  },
  {
    code: 'verified',
    label: 'Verified User',
    description: 'Identity verified on Grovia',
    iconSrc: '/assets/badges/verified_badge.svg',
  },
  {
    code: 'email_verified',
    label: 'Email Verified',
    description: 'Confirmed email address',
    iconSrc: '/assets/badges/email_verified_badge.svg',
  },
];

export function computeSystemBadges(input: {
  role?: string | null;
  verified?: boolean;
  emailVerified?: boolean;
  isPro?: boolean;
  meritPoints?: number;
  publicationsCount?: number;
  createdAt?: Date | string | null;
}): SystemBadgeDef[] {
  const active: SystemBadgeDef[] = [];
  const byCode = new Map(SYSTEM_EMBLEM_BADGES.map((b) => [b.code, b]));
  const push = (code: SystemBadgeCode) => {
    const def = byCode.get(code);
    if (def) active.push(def);
  };

  if (input.role === 'root' || input.role === 'admin') push('admin');
  else if (input.role === 'moderator') push('moderator');

  if (input.role === 'root') {
    push('founder');
  } else if (input.createdAt) {
    const joined = new Date(input.createdAt).getTime();
    if (!Number.isNaN(joined) && joined < new Date('2027-01-01T00:00:00Z').getTime()) {
      // Early adopters in launch window with activity
      if ((input.publicationsCount || 0) >= 3 || (input.meritPoints || 0) >= 20) {
        push('founder');
      }
    }
  }

  if (input.isPro) push('pro');
  if ((input.meritPoints || 0) >= 50 || (input.verified && (input.publicationsCount || 0) >= 10)) {
    push('trusted');
  }
  if (input.verified) push('verified');
  if (input.emailVerified) push('email_verified');

  return active;
}

export const GIFT_CATALOG: GiftCatalogItem[] = [
  { code: 'coffee', name: 'Coffee Boost', description: 'Fuel their next creation', emoji: '☕', amount: 500 },
  { code: 'rose', name: 'Golden Rose', description: 'Show appreciation with style', emoji: '🌹', amount: 1000 },
  { code: 'trophy', name: 'Creator Trophy', description: 'Celebrate standout work', emoji: '🏆', amount: 2500 },
  { code: 'crown', name: 'Royal Crown', description: 'Top-tier community support', emoji: '👑', amount: 5000 },
  { code: 'diamond', name: 'Grovia Diamond', description: 'Ultimate creator gift', emoji: '💎', amount: 10000 },
];

export const MERIT_CATALOG: MeritCatalogItem[] = [
  {
    code: 'collaboration',
    name: 'Collaboration',
    description: 'Works effortlessly with others and lifts the whole team',
    emoji: '🤝',
    imageUrl: '/assets/merits/Collaboration.png',
    points: 15,
    category: 'core',
    accentColor: '#2563eb',
  },
  {
    code: 'integrity',
    name: 'Integrity',
    description: 'Leads with honesty, reliability, and strong principles',
    emoji: '🛡️',
    imageUrl: '/assets/merits/Integrity.png',
    points: 20,
    category: 'core',
    accentColor: '#059669',
  },
  {
    code: 'quality',
    name: 'Quality',
    description: 'Consistently delivers thoughtful, high-craft contributions',
    emoji: '🏆',
    imageUrl: '/assets/merits/Quality.png',
    points: 20,
    category: 'core',
    accentColor: '#d97706',
  },
  {
    code: 'respect',
    name: 'Respect',
    description: 'Treats every voice with warmth, empathy, and dignity',
    emoji: '💛',
    imageUrl: '/assets/merits/Respect.png',
    points: 15,
    category: 'core',
    accentColor: '#ea580c',
  },
  {
    code: 'helpful',
    name: 'Helpful Member',
    description: 'Answers questions and supports fellow members',
    emoji: '🙌',
    imageUrl: '/assets/merits/Collaboration.png',
    points: 10,
    category: 'community',
    accentColor: '#0891b2',
  },
  {
    code: 'top_creator',
    name: 'Top Creator',
    description: 'Publishes standout original content everyone loves',
    emoji: '🎬',
    imageUrl: '/assets/merits/Quality.png',
    points: 15,
    category: 'creator',
    accentColor: '#e11d48',
  },
  {
    code: 'community_builder',
    name: 'Community Builder',
    description: 'Brings people together and grows vibrant spaces',
    emoji: '🏛️',
    imageUrl: '/assets/merits/Integrity.png',
    points: 20,
    category: 'community',
    accentColor: '#7c3aed',
  },
  {
    code: 'mentor',
    name: 'Mentor',
    description: 'Guides, teaches, and uplifts others generously',
    emoji: '🎓',
    imageUrl: '/assets/merits/Respect.png',
    points: 15,
    category: 'community',
    accentColor: '#0284c7',
  },
];

export function getMeritCatalogByCode(code: string): MeritCatalogItem | undefined {
  return MERIT_CATALOG.find((m) => m.code === code);
}

export function getCurrentMeritCycle(): { startDate: string; endDate: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return {
    startDate: start.toISOString(),
    endDate: end.toISOString(),
  };
}

export const ACHIEVEMENT_BADGES: AchievementBadgeDef[] = [
  {
    code: 'first_post',
    name: 'First Voice',
    description: 'Publish your first post on Grovia',
    emoji: '✍️',
    accentColor: '#2563eb',
  },
  {
    code: 'prolific_creator',
    name: 'Prolific Creator',
    description: 'Publish 10 or more posts',
    emoji: '📸',
    accentColor: '#7c3aed',
  },
  {
    code: 'rising_star',
    name: 'Rising Star',
    description: 'Reach 25 followers',
    emoji: '⭐',
    accentColor: '#d97706',
  },
  {
    code: 'community_icon',
    name: 'Community Icon',
    description: 'Reach 100 followers',
    emoji: '👑',
    accentColor: '#e11d48',
  },
  {
    code: 'verified_member',
    name: 'Verified Identity',
    description: 'Complete Grovia verification',
    emoji: '✅',
    accentColor: '#0284c7',
  },
  {
    code: 'merit_earner',
    name: 'Recognized',
    description: 'Earn 50+ merit points from peers',
    emoji: '🏅',
    accentColor: '#059669',
  },
  {
    code: 'merit_champion',
    name: 'Merit Champion',
    description: 'Earn 200+ merit points from peers',
    emoji: '🏆',
    accentColor: '#b45309',
  },
  {
    code: 'generous_giver',
    name: 'Generous Spirit',
    description: 'Award 3+ merits or send a gift',
    emoji: '🎁',
    accentColor: '#db2777',
  },
];

const LEVEL_TIERS = [
  { tier: 1, name: 'Newcomer', minPoints: 0 },
  { tier: 2, name: 'Contributor', minPoints: 25 },
  { tier: 3, name: 'Advocate', minPoints: 75 },
  { tier: 4, name: 'Luminary', minPoints: 150 },
  { tier: 5, name: 'Champion', minPoints: 300 },
  { tier: 6, name: 'Legend', minPoints: 600 },
];

export function computeMeritLevel(totalPoints: number): MeritLevelInfo {
  const pts = Math.max(0, Number(totalPoints || 0));
  let currentIdx = 0;
  for (let i = 0; i < LEVEL_TIERS.length; i++) {
    if (pts >= LEVEL_TIERS[i].minPoints) currentIdx = i;
  }
  const current = LEVEL_TIERS[currentIdx];
  const next = LEVEL_TIERS[currentIdx + 1] || null;
  const progressPct = next
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(((pts - current.minPoints) / Math.max(1, next.minPoints - current.minPoints)) * 100)
        )
      )
    : 100;

  return {
    tier: current.tier,
    name: current.name,
    minPoints: current.minPoints,
    nextTierPoints: next ? next.minPoints : null,
    progressPct,
  };
}

export interface ComputedAchievementBadge extends AchievementBadgeDef {
  unlocked: boolean;
  progressPct: number;
  progressLabel: string;
}

export function evaluateAchievementBadges(stats: {
  publicationsCount: number;
  followersCount: number;
  verified: boolean;
  meritPoints: number;
  meritsGivenCount: number;
  giftsSentCount: number;
}): ComputedAchievementBadge[] {
  const posts = Math.max(0, stats.publicationsCount || 0);
  const followers = Math.max(0, stats.followersCount || 0);
  const meritPoints = Math.max(0, stats.meritPoints || 0);
  const generous = Math.max(0, (stats.meritsGivenCount || 0) + (stats.giftsSentCount || 0) * 3);

  return ACHIEVEMENT_BADGES.map((def) => {
    switch (def.code) {
      case 'first_post':
        return {
          ...def,
          unlocked: posts >= 1,
          progressPct: posts >= 1 ? 100 : 0,
          progressLabel: `${Math.min(1, posts)}/1 post`,
        };
      case 'prolific_creator':
        return {
          ...def,
          unlocked: posts >= 10,
          progressPct: Math.min(100, Math.round((posts / 10) * 100)),
          progressLabel: `${Math.min(10, posts)}/10 posts`,
        };
      case 'rising_star':
        return {
          ...def,
          unlocked: followers >= 25,
          progressPct: Math.min(100, Math.round((followers / 25) * 100)),
          progressLabel: `${Math.min(25, followers)}/25 followers`,
        };
      case 'community_icon':
        return {
          ...def,
          unlocked: followers >= 100,
          progressPct: Math.min(100, Math.round((followers / 100) * 100)),
          progressLabel: `${Math.min(100, followers)}/100 followers`,
        };
      case 'verified_member':
        return {
          ...def,
          unlocked: Boolean(stats.verified),
          progressPct: stats.verified ? 100 : 0,
          progressLabel: stats.verified ? 'Verified' : 'Not yet verified',
        };
      case 'merit_earner':
        return {
          ...def,
          unlocked: meritPoints >= 50,
          progressPct: Math.min(100, Math.round((meritPoints / 50) * 100)),
          progressLabel: `${Math.min(50, meritPoints)}/50 pts`,
        };
      case 'merit_champion':
        return {
          ...def,
          unlocked: meritPoints >= 200,
          progressPct: Math.min(100, Math.round((meritPoints / 200) * 100)),
          progressLabel: `${Math.min(200, meritPoints)}/200 pts`,
        };
      case 'generous_giver':
      default:
        return {
          ...def,
          unlocked: generous >= 3,
          progressPct: Math.min(100, Math.round((generous / 3) * 100)),
          progressLabel: `${Math.min(3, generous)}/3 given`,
        };
    }
  });
}
