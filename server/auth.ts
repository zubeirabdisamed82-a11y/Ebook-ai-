import type { NextFunction, Request, Response } from 'express';
import { createClerkClient, verifyToken } from '@clerk/express';
import { getServerEnv } from './config/env.js';
import { signSessionToken, verifySessionToken } from './crypto.js';
import { getEffectiveSupabaseConfig } from './integrationsStore.js';
import { resolveOrLinkClerkProfile } from './services/settingsStore.js';

export const SESSION_COOKIE_NAME = 'ebook_ai_session';

export interface SessionUser {
  userId: string;
  clerkUserId: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  identityProvider: 'email';
  createdAt: string | null;
  isAdmin: boolean;
  authProvider: 'clerk';
}

declare global {
  namespace Express {
    interface Request {
      sessionUser?: SessionUser | null;
    }
  }
}

interface CachedClerkUserEntry {
  expiresAt: number;
  sessionUser: SessionUser;
}

const CLERK_USER_CACHE_TTL_MS = 15_000;
const clerkUserCache = new Map<string, CachedClerkUserEntry>();

export function invalidateClerkUserCache(clerkUserId: string): void {
  if (!clerkUserId) return;
  clerkUserCache.delete(clerkUserId);
}

export function getAdminEmails(): Set<string> {
  return new Set(getServerEnv().integrationsPanel.adminEmails);
}

export function isIntegrationsPanelEnabled(): boolean {
  const env = getServerEnv();
  return !env.isProduction || env.integrationsPanel.enabled;
}

export function canBypassAdminInUnconfiguredDev(): boolean {
  const env = getServerEnv();
  return !env.isProduction && env.integrationsPanel.adminEmails.length === 0;
}

export function isEmailAdmin(email: string): boolean {
  return getAdminEmails().has(email.trim().toLowerCase());
}

function deriveNameFromEmail(email: string): string {
  const prefix = email.split('@')[0] || 'User';
  return prefix
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const chunk of header.split(';')) {
    const idx = chunk.indexOf('=');
    if (idx === -1) continue;
    const key = chunk.slice(0, idx).trim();
    const val = chunk.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

async function checkSupabaseProfileAdmin(userId: string): Promise<boolean> {
  const supa = getEffectiveSupabaseConfig();
  const url = supa.url;
  const serviceRoleKey = supa.serviceRoleKey;
  if (!url || !serviceRoleKey) return false;
  try {
    const profileRes = await fetch(
      `${url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=role`,
      {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      },
    );
    if (!profileRes.ok) return false;
    const rows = (await profileRes.json()) as Array<{ role?: string }>;
    return rows[0]?.role === 'admin';
  } catch {
    return false;
  }
}

async function verifyClerkJwt(token: string): Promise<SessionUser | null> {
  const env = getServerEnv();
  const secretKey = env.clerk.secretKey;
  if (!secretKey) return null;

  try {
    const verified = await verifyToken(token, {
      secretKey,
      ...(env.clerk.authorizedParties.length > 0
        ? { authorizedParties: env.clerk.authorizedParties }
        : {}),
    });

    const clerkUserId = typeof verified.sub === 'string' ? verified.sub.trim() : '';
    if (!clerkUserId) return null;

    const now = Date.now();
    const cached = clerkUserCache.get(clerkUserId);
    if (cached && now < cached.expiresAt) {
      return cached.sessionUser;
    }

    const clerkClient = createClerkClient({
      secretKey,
      publishableKey: env.clerk.publishableKey,
    });
    const clerkUser = await clerkClient.users.getUser(clerkUserId);

    const primaryEmail =
      clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId) ?? null;
    const verifiedEmail =
      (primaryEmail?.verification?.status === 'verified' ? primaryEmail : null) ??
      clerkUser.emailAddresses.find((e) => e.verification?.status === 'verified') ??
      null;

    if (!verifiedEmail?.emailAddress) {
      return null;
    }

    const normalizedEmail = verifiedEmail.emailAddress.trim().toLowerCase();
    const rawName =
      clerkUser.fullName?.trim() ||
      [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ').trim() ||
      clerkUser.username?.trim() ||
      deriveNameFromEmail(normalizedEmail);
    const avatarUrl = clerkUser.imageUrl?.trim() || null;
    const envAdmin = isEmailAdmin(normalizedEmail);

    const profile = await resolveOrLinkClerkProfile({
      clerkUserId,
      email: normalizedEmail,
      displayName: rawName,
      avatarUrl,
      isAdmin: envAdmin,
    });

    const sessionUser: SessionUser = {
      userId: profile.userId,
      clerkUserId,
      email: profile.email,
      displayName: profile.displayName || rawName,
      avatarUrl: profile.avatarUrl ?? avatarUrl,
      identityProvider: 'email',
      createdAt:
        profile.createdAt ??
        (typeof clerkUser.createdAt === 'number'
          ? new Date(clerkUser.createdAt).toISOString()
          : null),
      isAdmin: envAdmin || profile.role === 'admin',
      authProvider: 'clerk',
    };

    clerkUserCache.set(clerkUserId, {
      expiresAt: now + CLERK_USER_CACHE_TTL_MS,
      sessionUser,
    });

    return sessionUser;
  } catch {
    return null;
  }
}

export async function resolveSession(req: Request): Promise<SessionUser | null> {
  const env = getServerEnv();
  if (env.clerk.status !== 'enabled') {
    return null;
  }

  // 1. Check Bearer JWT (Clerk session token)
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const clerkSessionUser = await verifyClerkJwt(token);
      if (clerkSessionUser) return clerkSessionUser;
    }
  }

  // 2. Check signed HttpOnly cookie
  const cookies = parseCookieHeader(req.headers.cookie);
  const rawCookie = cookies[SESSION_COOKIE_NAME];
  if (rawCookie) {
    const parsed = verifySessionToken(rawCookie);
    if (parsed) {
      const supa = getEffectiveSupabaseConfig();
      let isAdmin = isEmailAdmin(parsed.email);
      if (!isAdmin && supa.fullEnabled) {
        isAdmin = await checkSupabaseProfileAdmin(parsed.userId);
      }
      return {
        userId: parsed.userId,
        clerkUserId: parsed.clerkUserId || parsed.userId,
        email: parsed.email,
        displayName: parsed.displayName || deriveNameFromEmail(parsed.email),
        avatarUrl: parsed.avatarUrl ?? null,
        identityProvider: 'email',
        createdAt: parsed.createdAt ?? null,
        isAdmin,
        authProvider: 'clerk',
      };
    }
  }

  return null;
}

export async function attachSession(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  req.sessionUser = await resolveSession(req);
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.sessionUser) {
    res.status(401).json({
      error: 'Authentication required. Please log in to continue.',
    });
    return;
  }
  next();
}

export function requireFeedbackAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.sessionUser) {
    res.status(401).json({
      error: 'Authentication required. Sign in with an administrator account.',
    });
    return;
  }
  if (!req.sessionUser.isAdmin) {
    res.status(403).json({
      error: 'Forbidden. Administrator access is required to manage feedback.',
    });
    return;
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!isIntegrationsPanelEnabled()) {
    res.status(404).json({
      error: 'Integrations panel is disabled. Set INTEGRATIONS_ENCRYPTION_KEY and ADMIN_EMAILS to enable it.',
    });
    return;
  }
  if (canBypassAdminInUnconfiguredDev()) {
    next();
    return;
  }
  if (!req.sessionUser) {
    res.status(401).json({
      error: 'Authentication required. Sign in with an admin account to access integrations.',
    });
    return;
  }
  if (!req.sessionUser.isAdmin) {
    res.status(403).json({
      error: 'Forbidden. Only app owners/admins listed in ADMIN_EMAILS can access integrations.',
    });
    return;
  }
  next();
}

export function isHttpsCookieContext(req?: Request): boolean {
  const env = getServerEnv();
  if (env.isProduction) return true;
  if (env.appUrl?.startsWith('https://')) return true;
  if (!req) return false;
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return false;
}

export function getSessionCookieOptions(req?: Request): {
  httpOnly: boolean;
  sameSite: 'none' | 'lax';
  secure: boolean;
  path: string;
} {
  const isHttps = isHttpsCookieContext(req);
  return {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    path: '/',
  };
}

/**
 * Protects cookie-authenticated state-changing endpoints against cross-origin CSRF
 * while allowing same-origin requests, Bearer-authenticated requests, and signed webhooks.
 */
export function verifySameOriginOnMutation(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  if (req.path === '/api/webhooks/paddle' || req.path === '/api/webhooks/clerk') {
    next();
    return;
  }
  // Bearer-authenticated requests are not vulnerable to ambient cookie CSRF
  if (req.headers.authorization?.startsWith('Bearer ')) {
    next();
    return;
  }

  const origin = req.headers.origin;
  const host = req.get('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== host.toLowerCase()) {
        const appUrl = getServerEnv().appUrl;
        const appHost = appUrl ? new URL(appUrl).host.toLowerCase() : null;
        if (!appHost || originHost !== appHost) {
          res.status(403).json({ error: 'Cross-origin state-changing request rejected.' });
          return;
        }
      }
    } catch {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
  }
  next();
}

export function issueSessionCookie(
  res: Response,
  payload: {
    email: string;
    userId: string;
    clerkUserId?: string;
    displayName?: string;
    avatarUrl?: string | null;
    identityProvider?: 'email';
    createdAt?: string | null;
  },
  req?: Request,
): void {
  const token = signSessionToken({
    email: payload.email.trim().toLowerCase(),
    userId: payload.userId,
    clerkUserId: payload.clerkUserId,
    displayName: payload.displayName,
    avatarUrl: payload.avatarUrl ?? null,
    identityProvider: payload.identityProvider ?? 'email',
    createdAt: payload.createdAt ?? null,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  });
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...getSessionCookieOptions(req),
    maxAge: 1000 * 60 * 60 * 24 * 7,
  });
}

export function clearSessionCookie(res: Response, req?: Request): void {
  res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions(req));
}
