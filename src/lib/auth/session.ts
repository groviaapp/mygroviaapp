import { cookies, headers } from 'next/headers';
import { NextRequest } from 'next/server';
import { getFirebaseAuth } from '@/lib/firebase/admin';
import { connectDB } from '@/lib/db';
import { User, IUserDocument } from '@/models/User';
import { Blacklist } from '@/models/Moderation';
import { ApiKey } from '@/models/System';
import { ForbiddenError, UnauthorizedError } from '@/lib/api-response';
import { BlacklistType, UserRole, UserStatus } from '@/types/enums';
import crypto from 'crypto';

export const SESSION_COOKIE_NAME = '__session';
export const ACTIVE_ACCOUNT_COOKIE_NAME = 'cp_active_account';
export const PREVIOUS_ACCOUNT_COOKIE_NAME = 'cp_prev_account';

// Lightweight in-memory caches to eliminate redundant MongoDB & Firebase RSA checks on every request
const IP_BLACKLIST_CACHE_TTL_MS = 60_000;
let ipBlacklistCache: { ips: Set<string>; expiresAt: number } | null = null;
let ipBlacklistInflight: Promise<Set<string>> | null = null;

interface VerifiedTokenEntry {
  uid: string;
  authMethod: 'session' | 'bearer';
  expiresAt: number;
}
const TOKEN_CACHE_TTL_MS = 60_000;
const TOKEN_CACHE_MAX = 500;
const verifiedTokenCache = new Map<string, VerifiedTokenEntry>();

async function getActiveBlacklistedIps(): Promise<Set<string>> {
  const now = Date.now();
  if (ipBlacklistCache && ipBlacklistCache.expiresAt > now) {
    return ipBlacklistCache.ips;
  }
  if (!ipBlacklistInflight) {
    ipBlacklistInflight = (async () => {
      try {
        await connectDB();
        const rows = await Blacklist.find({
          type: BlacklistType.IP,
          $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
        })
          .select('blacklistable')
          .lean();
        const ips = new Set(rows.map((r) => String(r.blacklistable)));
        ipBlacklistCache = { ips, expiresAt: Date.now() + IP_BLACKLIST_CACHE_TTL_MS };
        return ips;
      } finally {
        ipBlacklistInflight = null;
      }
    })();
  }
  return ipBlacklistInflight;
}

async function verifyFirebaseTokenCached(
  rawToken: string
): Promise<{ uid: string; authMethod: 'session' | 'bearer' } | null> {
  const hash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const now = Date.now();
  const cached = verifiedTokenCache.get(hash);
  if (cached && cached.expiresAt > now) {
    return { uid: cached.uid, authMethod: cached.authMethod };
  }

  const auth = getFirebaseAuth();
  let uid: string | null = null;
  let authMethod: 'session' | 'bearer' = 'session';
  let tokenExpMs = now + TOKEN_CACHE_TTL_MS;

  try {
    const decoded = await auth.verifySessionCookie(rawToken);
    uid = decoded.uid;
    authMethod = 'session';
    if (decoded.exp) tokenExpMs = decoded.exp * 1000;
  } catch {
    try {
      const decoded = await auth.verifyIdToken(rawToken);
      uid = decoded.uid;
      authMethod = 'bearer';
      if (decoded.exp) tokenExpMs = decoded.exp * 1000;
    } catch {
      return null;
    }
  }

  if (uid) {
    if (verifiedTokenCache.size >= TOKEN_CACHE_MAX) {
      const firstKey = verifiedTokenCache.keys().next().value;
      if (firstKey) verifiedTokenCache.delete(firstKey);
    }
    verifiedTokenCache.set(hash, {
      uid,
      authMethod,
      expiresAt: Math.min(tokenExpMs, now + TOKEN_CACHE_TTL_MS),
    });
    return { uid, authMethod };
  }
  return null;
}

export interface AuthContext {
  user: IUserDocument;
  firebaseUid: string;
  authMethod: 'session' | 'bearer' | 'api_key';
  apiKeyScopes?: string[];
}

export async function getClientIp(req?: NextRequest): Promise<string> {
  if (req) {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) return forwarded.split(',')[0].trim();
    return req.headers.get('x-real-ip') || '0.0.0.0';
  }
  const h = await headers();
  const forwarded = h.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return h.get('x-real-ip') || '0.0.0.0';
}

export async function assertIpNotBlacklisted(ip: string): Promise<void> {
  if (!ip || ip === '0.0.0.0') return;
  const bannedIps = await getActiveBlacklistedIps();
  if (bannedIps.has(ip)) {
    throw new ForbiddenError('Access denied from this IP address.');
  }
}

export function verifyCsrfOrigin(req: NextRequest): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;
  // Bearer & API Key requests are immune to browser CSRF
  if (req.headers.get('authorization') || req.headers.get('x-api-key')) return;

  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  if (!origin || !host) return;

  try {
    const originHost = new URL(origin).host;
    if (originHost !== host) {
      throw new ForbiddenError('Invalid request origin.');
    }
  } catch {
    throw new ForbiddenError('Invalid request origin header.');
  }
}

/**
 * Resolves the currently authenticated user (or null if guest) without throwing.
 */
export async function getOptionalAuth(req?: NextRequest): Promise<AuthContext | null> {
  try {
    return await requireAuth(req, { allowOnboarding: true });
  } catch {
    return null;
  }
}

/**
 * Verifies Firebase session cookie / Bearer ID token / Developer API Key,
 * resolves the MongoDB User (and linked sub-account if switched), and checks status.
 */
export async function requireAuth(
  req?: NextRequest,
  options: { allowOnboarding?: boolean; requiredRoles?: UserRole[] } = {}
): Promise<AuthContext> {
  await connectDB();
  const ip = await getClientIp(req);
  await assertIpNotBlacklisted(ip);

  const authHeader = req ? req.headers.get('authorization') : (await headers()).get('authorization');
  const apiKeyHeader = req ? req.headers.get('x-api-key') : (await headers()).get('x-api-key');

  // 1. Developer API Key authentication (/api/v1/*)
  if (
    apiKeyHeader ||
    (authHeader && (authHeader.startsWith('Bearer weto_') || authHeader.startsWith('Bearer colibri_')))
  ) {
    const rawKey = apiKeyHeader || authHeader!.replace(/^Bearer\s+/i, '').trim();
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const keyRecord = await ApiKey.findOne({
      keyHash,
      isActive: true,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    });

    if (!keyRecord) {
      throw new UnauthorizedError('Invalid or expired API key.');
    }

    const user = await User.findById(keyRecord.userId);
    if (!user || user.deletedAt) {
      throw new UnauthorizedError('API key owner account not found.');
    }

    enforceUserStatus(user, options.allowOnboarding);
    enforceRoles(user, options.requiredRoles);

    await ApiKey.updateOne({ _id: keyRecord._id }, { $set: { lastUsedAt: new Date() } });
    return {
      user,
      firebaseUid: user.firebaseUid || '',
      authMethod: 'api_key',
      apiKeyScopes: keyRecord.scopes,
    };
  }

  // 2. Firebase Bearer Token or __session Cookie (with short-lived verified token cache)
  let firebaseUid: string | null = null;
  let authMethod: 'session' | 'bearer' = 'session';

  // Try Bearer token if present (can be a 14-day session token OR an ID token)
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const rawToken = authHeader.slice(7).trim();
    if (rawToken) {
      const verified = await verifyFirebaseTokenCached(rawToken);
      if (verified) {
        firebaseUid = verified.uid;
        authMethod = verified.authMethod;
      }
    }
  }

  // Fall back to HTTP-only cookie if Bearer token wasn't provided or didn't resolve
  if (!firebaseUid) {
    const cookieStore = req ? req.cookies : await cookies();
    const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (sessionCookie) {
      const verified = await verifyFirebaseTokenCached(sessionCookie);
      if (verified) {
        firebaseUid = verified.uid;
        authMethod = verified.authMethod;
      }
    }
  }

  if (!firebaseUid) {
    throw new UnauthorizedError('Missing authentication session.');
  }

  let user = await User.findOne({ firebaseUid, deletedAt: null });
  if (!user) {
    throw new UnauthorizedError('User profile not provisioned.');
  }

  // Multi-account linked switching: verify switched target is owned by the same master account
  const cookieStore = req ? req.cookies : await cookies();
  const activeAccountId = cookieStore.get(ACTIVE_ACCOUNT_COOKIE_NAME)?.value;
  if (activeAccountId && /^[0-9a-fA-F]{24}$/.test(activeAccountId) && activeAccountId !== String(user._id)) {
    const accountScopeFilter = user.ownerAccountId
      ? { $or: [{ _id: user.ownerAccountId }, { ownerAccountId: user.ownerAccountId }] }
      : { ownerAccountId: user._id };
    const linked = await User.findOne({
      _id: activeAccountId,
      deletedAt: null,
      status: { $nin: [UserStatus.BLOCKED, UserStatus.SUSPENDED] },
      ...accountScopeFilter,
    });
    if (linked) {
      user = linked;
    }
  }

  enforceUserStatus(user, options.allowOnboarding);
  enforceRoles(user, options.requiredRoles);

  // Update lastActive non-blocking (throttled to once per minute so writes never stall reads)
  const now = new Date();
  if (!user.lastActive || now.getTime() - user.lastActive.getTime() > 60_000) {
    void User.updateOne(
      { _id: user._id },
      { $set: { lastActive: now, ipAddress: ip } }
    ).catch(() => undefined);
  }

  return { user, firebaseUid: firebaseUid ?? '', authMethod };
}

function enforceUserStatus(user: IUserDocument, allowOnboarding?: boolean): void {
  if (user.status === UserStatus.BLOCKED) {
    throw new ForbiddenError('Your account has been blocked.');
  }
  if (user.status === UserStatus.SUSPENDED) {
    throw new ForbiddenError('Your account has been suspended.');
  }
  if (user.status === UserStatus.ONBOARDING && !allowOnboarding) {
    throw new ForbiddenError('Please complete onboarding first.');
  }
}

function enforceRoles(user: IUserDocument, requiredRoles?: UserRole[]): void {
  if (!requiredRoles || requiredRoles.length === 0) return;
  if (user.role === UserRole.ROOT) return;
  if (!requiredRoles.includes(user.role)) {
    throw new ForbiddenError('Insufficient permissions for this resource.');
  }
}

export function requireAdminAuth(req?: NextRequest) {
  return requireAuth(req, {
    requiredRoles: [UserRole.ROOT, UserRole.ADMIN, UserRole.MODERATOR],
  });
}
