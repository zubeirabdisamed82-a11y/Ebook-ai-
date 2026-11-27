import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createClerkClient } from '@clerk/express';
import type { SessionUser } from '../auth.js';
import { getServerEnv } from '../config/env.js';
import { getEffectiveSupabaseConfig } from '../integrationsStore.js';

export type ThemePreference = 'light' | 'dark' | 'system';

export interface UserProfileData {
  userId: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  authProvider: 'email';
  role: 'user' | 'admin';
  createdAt: string | null;
  updatedAt: string | null;
}

export interface UserPreferencesData {
  theme: ThemePreference;
  language: string;
  defaultBookType: string;
  autoSave: boolean;
}

export interface NotificationPreferencesData {
  emailNotifications: boolean;
  feedbackReplyNotifications: boolean;
  productAnnouncements: boolean;
  securityAlertsLocked: true;
}

export interface UserSettingsBundle {
  profile: UserProfileData;
  preferences: UserPreferencesData;
  notifications: NotificationPreferencesData;
}

interface LocalSettingsRecord {
  profile: UserProfileData;
  preferences: UserPreferencesData;
  notifications: NotificationPreferencesData;
}

interface LocalSettingsFile {
  users: Record<string, LocalSettingsRecord>;
}

interface LocalClerkProfileMapFile {
  byClerkId: Record<string, { userId: string; email: string }>;
  byEmail: Record<string, { userId: string; clerkUserId: string }>;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const LOCAL_SETTINGS_PATH = path.join(DATA_DIR, 'settings_store.json');
const LOCAL_CLERK_MAP_PATH = path.join(DATA_DIR, 'clerk_profile_map.json');

function readLocalSettings(): LocalSettingsFile {
  if (!fs.existsSync(LOCAL_SETTINGS_PATH)) {
    return { users: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(LOCAL_SETTINGS_PATH, 'utf8')) as LocalSettingsFile;
    return { users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {} };
  } catch {
    return { users: {} };
  }
}

function writeLocalSettings(data: LocalSettingsFile): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(LOCAL_SETTINGS_PATH, JSON.stringify(data, null, 2), { mode: 0o600 });
}

function readLocalClerkMap(): LocalClerkProfileMapFile {
  if (!fs.existsSync(LOCAL_CLERK_MAP_PATH)) {
    return { byClerkId: {}, byEmail: {} };
  }
  try {
    const parsed = JSON.parse(
      fs.readFileSync(LOCAL_CLERK_MAP_PATH, 'utf8'),
    ) as LocalClerkProfileMapFile;
    return {
      byClerkId: parsed.byClerkId && typeof parsed.byClerkId === 'object' ? parsed.byClerkId : {},
      byEmail: parsed.byEmail && typeof parsed.byEmail === 'object' ? parsed.byEmail : {},
    };
  } catch {
    return { byClerkId: {}, byEmail: {} };
  }
}

function writeLocalClerkMap(data: LocalClerkProfileMapFile): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(LOCAL_CLERK_MAP_PATH, JSON.stringify(data, null, 2), { mode: 0o600 });
}

function deterministicUuidForClerkId(clerkUserId: string): string {
  const hash = crypto.createHash('sha256').update(`ebook-ai-clerk:${clerkUserId}`).digest('hex');
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `4${hash.slice(13, 16)}`,
    `a${hash.slice(17, 20)}`,
    hash.slice(20, 32),
  ].join('-');
}

function defaultPreferences(): UserPreferencesData {
  return {
    theme: 'light',
    language: 'English (US)',
    defaultBookType: 'Non-Fiction / Business',
    autoSave: true,
  };
}

function defaultNotifications(): NotificationPreferencesData {
  return {
    emailNotifications: true,
    feedbackReplyNotifications: true,
    productAnnouncements: true,
    securityAlertsLocked: true,
  };
}

function defaultProfile(user: SessionUser): UserProfileData {
  return {
    userId: user.userId,
    email: user.email,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    authProvider: user.identityProvider,
    role: user.isAdmin ? 'admin' : 'user',
    createdAt: user.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function getSupabaseAdminRest(): { url: string; headers: Record<string, string> } | null {
  const supa = getEffectiveSupabaseConfig();
  if (!supa.fullEnabled || !supa.url || !supa.serviceRoleKey) {
    return null;
  }
  return {
    url: supa.url,
    headers: {
      apikey: supa.serviceRoleKey,
      Authorization: `Bearer ${supa.serviceRoleKey}`,
      'Content-Type': 'application/json',
    },
  };
}

function getSupabaseRestForUser(_user: SessionUser): {
  url: string;
  headers: Record<string, string>;
} | null {
  return getSupabaseAdminRest();
}

export async function resolveOrLinkClerkProfile(input: {
  clerkUserId: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  isAdmin: boolean;
}): Promise<UserProfileData> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const desiredRole: 'user' | 'admin' = input.isAdmin ? 'admin' : 'user';
  const supa = getSupabaseAdminRest();

  if (supa) {
    try {
      const rpcRes = await fetch(`${supa.url}/rest/v1/rpc/resolve_or_link_clerk_profile`, {
        method: 'POST',
        headers: supa.headers,
        body: JSON.stringify({
          p_clerk_user_id: input.clerkUserId,
          p_email: normalizedEmail,
          p_display_name: input.displayName,
          p_avatar_url: input.avatarUrl,
          p_role: desiredRole,
        }),
      });

      if (rpcRes.ok) {
        const rows = (await rpcRes.json()) as Array<{
          id: string;
          email: string;
          display_name?: string | null;
          avatar_url?: string | null;
          auth_provider?: string | null;
          role?: 'user' | 'admin';
          created_at?: string | null;
          updated_at?: string | null;
        }>;
        const row = Array.isArray(rows) ? rows[0] : rows;
        if (row?.id) {
          return {
            userId: row.id,
            email: row.email || normalizedEmail,
            displayName: row.display_name?.trim() || input.displayName,
            avatarUrl: row.avatar_url ?? input.avatarUrl,
            authProvider: 'email',
            role: row.role === 'admin' || input.isAdmin ? 'admin' : 'user',
            createdAt: row.created_at ?? null,
            updatedAt: row.updated_at ?? null,
          };
        }
      } else {
        const errText = await rpcRes.text().catch(() => '');
        const isMissingMigration =
          rpcRes.status === 404 ||
          errText.includes('PGRST202') ||
          errText.includes('resolve_or_link_clerk_profile') ||
          errText.includes('42883');

        if (!isMissingMigration) {
          const isConflict =
            rpcRes.status === 409 ||
            errText.includes('23505') ||
            errText.toLowerCase().includes('already linked');
          if (isConflict) {
            throw new Error('This email address is already linked to another account.');
          }
          throw new Error(errText || 'Failed to resolve user profile.');
        }

        // Pre-migration-006 safe fallback against existing public.profiles
        const existingByEmailRes = await fetch(
          `${supa.url}/rest/v1/profiles?email=eq.${encodeURIComponent(normalizedEmail)}&select=*`,
          { headers: supa.headers },
        );
        if (existingByEmailRes.ok) {
          const rows = (await existingByEmailRes.json()) as Array<{
            id: string;
            email: string;
            clerk_user_id?: string | null;
            display_name?: string | null;
            avatar_url?: string | null;
            role?: 'user' | 'admin';
            created_at?: string | null;
            updated_at?: string | null;
          }>;
          if (rows.length > 1) {
            throw new Error('Duplicate profile records detected for this email address.');
          }
          const existing = rows[0];
          if (existing) {
            if (existing.clerk_user_id && existing.clerk_user_id !== input.clerkUserId) {
              throw new Error('This email address is already linked to another Clerk account.');
            }
            const clerkMap = readLocalClerkMap();
            const mappedByEmail = clerkMap.byEmail[normalizedEmail];
            if (mappedByEmail && mappedByEmail.clerkUserId !== input.clerkUserId) {
              throw new Error('This email address is already linked to another Clerk account.');
            }
            clerkMap.byClerkId[input.clerkUserId] = {
              userId: existing.id,
              email: normalizedEmail,
            };
            clerkMap.byEmail[normalizedEmail] = {
              userId: existing.id,
              clerkUserId: input.clerkUserId,
            };
            writeLocalClerkMap(clerkMap);

            return {
              userId: existing.id,
              email: existing.email || normalizedEmail,
              displayName: existing.display_name?.trim() || input.displayName,
              avatarUrl: existing.avatar_url ?? input.avatarUrl,
              authProvider: 'email',
              role: existing.role === 'admin' || input.isAdmin ? 'admin' : 'user',
              createdAt: existing.created_at ?? null,
              updatedAt: existing.updated_at ?? null,
            };
          }
        }
      }
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message.includes('already linked') || err.message.includes('Duplicate profile'))
      ) {
        throw err;
      }
      // Fall through to local mapping if Supabase is temporarily unreachable in dev
    }
  }

  const clerkMap = readLocalClerkMap();
  const byEmail = clerkMap.byEmail[normalizedEmail];
  if (byEmail && byEmail.clerkUserId !== input.clerkUserId) {
    throw new Error('This email address is already linked to another Clerk account.');
  }

  const existingByClerk = clerkMap.byClerkId[input.clerkUserId];
  const resolvedUserId =
    existingByClerk?.userId || byEmail?.userId || deterministicUuidForClerkId(input.clerkUserId);

  clerkMap.byClerkId[input.clerkUserId] = {
    userId: resolvedUserId,
    email: normalizedEmail,
  };
  clerkMap.byEmail[normalizedEmail] = {
    userId: resolvedUserId,
    clerkUserId: input.clerkUserId,
  };
  writeLocalClerkMap(clerkMap);

  const store = readLocalSettings();
  const existingLocal = store.users[resolvedUserId];
  const now = new Date().toISOString();
  const profile: UserProfileData = {
    userId: resolvedUserId,
    email: normalizedEmail,
    displayName: existingLocal?.profile.displayName || input.displayName,
    avatarUrl: input.avatarUrl ?? existingLocal?.profile.avatarUrl ?? null,
    authProvider: 'email',
    role: input.isAdmin || existingLocal?.profile.role === 'admin' ? 'admin' : 'user',
    createdAt: existingLocal?.profile.createdAt ?? now,
    updatedAt: now,
  };

  store.users[resolvedUserId] = existingLocal
    ? { ...existingLocal, profile }
    : {
        profile,
        preferences: defaultPreferences(),
        notifications: defaultNotifications(),
      };
  writeLocalSettings(store);
  return profile;
}

export async function syncUserProfileOnAuth(user: SessionUser): Promise<UserProfileData> {
  return resolveOrLinkClerkProfile({
    clerkUserId: user.clerkUserId,
    email: user.email,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    isAdmin: user.isAdmin,
  });
}

export async function getUserSettings(user: SessionUser): Promise<UserSettingsBundle> {
  const supa = getSupabaseRestForUser(user);
  if (supa) {
    try {
      const [profileRes, prefRes, notifRes] = await Promise.all([
        fetch(`${supa.url}/rest/v1/profiles?id=eq.${encodeURIComponent(user.userId)}&select=*`, {
          headers: supa.headers,
        }),
        fetch(
          `${supa.url}/rest/v1/user_preferences?user_id=eq.${encodeURIComponent(user.userId)}&select=*`,
          { headers: supa.headers },
        ),
        fetch(
          `${supa.url}/rest/v1/notification_preferences?user_id=eq.${encodeURIComponent(user.userId)}&select=*`,
          { headers: supa.headers },
        ),
      ]);

      const profileRows = profileRes.ok
        ? ((await profileRes.json()) as Array<{
            id: string;
            email: string;
            display_name?: string | null;
            avatar_url?: string | null;
            auth_provider?: string | null;
            role?: 'user' | 'admin';
            created_at?: string;
            updated_at?: string;
          }>)
        : [];

      const prefRows = prefRes.ok
        ? ((await prefRes.json()) as Array<{
            theme?: ThemePreference;
            language?: string;
            default_book_type?: string;
            auto_save?: boolean;
          }>)
        : [];

      const notifRows = notifRes.ok
        ? ((await notifRes.json()) as Array<{
            email_notifications?: boolean;
            feedback_reply_notifications?: boolean;
            product_announcements?: boolean;
          }>)
        : [];

      const p = profileRows[0];
      const pref = prefRows[0];
      const notif = notifRows[0];

      return {
        profile: {
          userId: user.userId,
          email: p?.email ?? user.email,
          displayName: p?.display_name?.trim() || user.displayName,
          avatarUrl: p?.avatar_url ?? user.avatarUrl,
          authProvider: 'email',
          role: user.isAdmin || p?.role === 'admin' ? 'admin' : 'user',
          createdAt: user.createdAt ?? p?.created_at ?? null,
          updatedAt: p?.updated_at ?? null,
        },
        preferences: {
          theme:
            pref?.theme === 'light' || pref?.theme === 'dark' || pref?.theme === 'system'
              ? pref.theme
              : 'light',
          language: pref?.language || 'English (US)',
          defaultBookType: pref?.default_book_type || 'Non-Fiction / Business',
          autoSave: typeof pref?.auto_save === 'boolean' ? pref.auto_save : true,
        },
        notifications: {
          emailNotifications:
            typeof notif?.email_notifications === 'boolean' ? notif.email_notifications : true,
          feedbackReplyNotifications:
            typeof notif?.feedback_reply_notifications === 'boolean'
              ? notif.feedback_reply_notifications
              : true,
          productAnnouncements:
            typeof notif?.product_announcements === 'boolean' ? notif.product_announcements : true,
          securityAlertsLocked: true,
        },
      };
    } catch {
      // Fallback to local store if tables are not yet migrated
    }
  }

  const store = readLocalSettings();
  const rec = store.users[user.userId];
  if (rec) {
    return {
      profile: {
        ...rec.profile,
        role: user.isAdmin ? 'admin' : rec.profile.role,
      },
      preferences: rec.preferences,
      notifications: { ...rec.notifications, securityAlertsLocked: true },
    };
  }

  const fresh: LocalSettingsRecord = {
    profile: defaultProfile(user),
    preferences: defaultPreferences(),
    notifications: defaultNotifications(),
  };
  store.users[user.userId] = fresh;
  writeLocalSettings(store);
  return fresh;
}

export async function getUserNotificationPreferencesById(
  userId: string,
): Promise<NotificationPreferencesData> {
  const supa = getSupabaseAdminRest();
  if (supa) {
    try {
      const res = await fetch(
        `${supa.url}/rest/v1/notification_preferences?user_id=eq.${encodeURIComponent(userId)}&select=*`,
        { headers: supa.headers },
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{
          email_notifications?: boolean;
          feedback_reply_notifications?: boolean;
          product_announcements?: boolean;
        }>;
        if (rows[0]) {
          return {
            emailNotifications:
              typeof rows[0].email_notifications === 'boolean' ? rows[0].email_notifications : true,
            feedbackReplyNotifications:
              typeof rows[0].feedback_reply_notifications === 'boolean'
                ? rows[0].feedback_reply_notifications
                : true,
            productAnnouncements:
              typeof rows[0].product_announcements === 'boolean'
                ? rows[0].product_announcements
                : true,
            securityAlertsLocked: true,
          };
        }
      }
    } catch {
      // ignore
    }
  }

  const store = readLocalSettings();
  const rec = store.users[userId];
  if (rec) {
    return { ...rec.notifications, securityAlertsLocked: true };
  }
  return defaultNotifications();
}

export async function updateUserProfile(
  user: SessionUser,
  input: { displayName: string },
): Promise<UserProfileData> {
  const cleanName = input.displayName.trim().slice(0, 80);
  if (!cleanName) {
    throw new Error('Display name cannot be empty.');
  }
  const now = new Date().toISOString();

  const supa = getSupabaseAdminRest();
  if (supa) {
    const res = await fetch(
      `${supa.url}/rest/v1/profiles?id=eq.${encodeURIComponent(user.userId)}`,
      {
        method: 'PATCH',
        headers: {
          ...supa.headers,
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          display_name: cleanName,
          updated_at: now,
        }),
      },
    );
    if (res.ok) {
      const rows = (await res.json()) as Array<{
        id: string;
        email: string;
        display_name?: string;
        avatar_url?: string | null;
        auth_provider?: string | null;
        role?: 'user' | 'admin';
        created_at?: string;
        updated_at?: string;
      }>;
      if (rows[0]) {
        return {
          userId: rows[0].id,
          email: rows[0].email,
          displayName: rows[0].display_name || cleanName,
          avatarUrl: rows[0].avatar_url ?? user.avatarUrl,
          authProvider: 'email',
          role: user.isAdmin || rows[0].role === 'admin' ? 'admin' : 'user',
          createdAt: user.createdAt ?? rows[0].created_at ?? null,
          updatedAt: rows[0].updated_at ?? now,
        };
      }
    }
  }

  const store = readLocalSettings();
  const rec = store.users[user.userId] ?? {
    profile: defaultProfile(user),
    preferences: defaultPreferences(),
    notifications: defaultNotifications(),
  };
  rec.profile = {
    ...rec.profile,
    displayName: cleanName,
    updatedAt: now,
  };
  store.users[user.userId] = rec;
  writeLocalSettings(store);
  return rec.profile;
}

export async function updateUserPreferences(
  user: SessionUser,
  patch: Partial<UserPreferencesData>,
): Promise<UserPreferencesData> {
  const current = (await getUserSettings(user)).preferences;
  const next: UserPreferencesData = {
    theme:
      patch.theme === 'light' || patch.theme === 'dark' || patch.theme === 'system'
        ? patch.theme
        : current.theme,
    language: typeof patch.language === 'string' && patch.language.trim() ? patch.language.trim() : current.language,
    defaultBookType:
      typeof patch.defaultBookType === 'string' && patch.defaultBookType.trim()
        ? patch.defaultBookType.trim()
        : current.defaultBookType,
    autoSave: typeof patch.autoSave === 'boolean' ? patch.autoSave : current.autoSave,
  };

  const supa = getSupabaseRestForUser(user);
  if (supa) {
    const res = await fetch(`${supa.url}/rest/v1/user_preferences`, {
      method: 'POST',
      headers: {
        ...supa.headers,
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify({
        user_id: user.userId,
        theme: next.theme,
        language: next.language,
        default_book_type: next.defaultBookType,
        auto_save: next.autoSave,
        updated_at: new Date().toISOString(),
      }),
    });
    if (res.ok) {
      return next;
    }
  }

  const store = readLocalSettings();
  const rec = store.users[user.userId] ?? {
    profile: defaultProfile(user),
    preferences: defaultPreferences(),
    notifications: defaultNotifications(),
  };
  rec.preferences = next;
  store.users[user.userId] = rec;
  writeLocalSettings(store);
  return next;
}

export async function updateNotificationPreferences(
  user: SessionUser,
  patch: Partial<Omit<NotificationPreferencesData, 'securityAlertsLocked'>>,
): Promise<NotificationPreferencesData> {
  const current = (await getUserSettings(user)).notifications;
  const next: NotificationPreferencesData = {
    emailNotifications:
      typeof patch.emailNotifications === 'boolean'
        ? patch.emailNotifications
        : current.emailNotifications,
    feedbackReplyNotifications:
      typeof patch.feedbackReplyNotifications === 'boolean'
        ? patch.feedbackReplyNotifications
        : current.feedbackReplyNotifications,
    productAnnouncements:
      typeof patch.productAnnouncements === 'boolean'
        ? patch.productAnnouncements
        : current.productAnnouncements,
    securityAlertsLocked: true,
  };

  const supa = getSupabaseRestForUser(user);
  if (supa) {
    const res = await fetch(`${supa.url}/rest/v1/notification_preferences`, {
      method: 'POST',
      headers: {
        ...supa.headers,
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify({
        user_id: user.userId,
        email_notifications: next.emailNotifications,
        feedback_reply_notifications: next.feedbackReplyNotifications,
        product_announcements: next.productAnnouncements,
        security_alerts_locked: true,
        updated_at: new Date().toISOString(),
      }),
    });
    if (res.ok) {
      return next;
    }
  }

  const store = readLocalSettings();
  const rec = store.users[user.userId] ?? {
    profile: defaultProfile(user),
    preferences: defaultPreferences(),
    notifications: defaultNotifications(),
  };
  rec.notifications = next;
  store.users[user.userId] = rec;
  writeLocalSettings(store);
  return next;
}

async function deleteUserStorageObjects(
  supa: { url: string; headers: Record<string, string> },
  userId: string,
): Promise<void> {
  const collectedPaths: string[] = [];

  async function collectPrefix(prefix: string): Promise<void> {
    const listRes = await fetch(`${supa.url}/storage/v1/object/list/book-assets`, {
      method: 'POST',
      headers: supa.headers,
      body: JSON.stringify({ prefix, limit: 1000, offset: 0 }),
    });
    if (!listRes.ok) return;
    const items = (await listRes.json().catch(() => [])) as Array<{
      id?: string | null;
      name?: string;
    }>;
    if (!Array.isArray(items)) return;

    for (const item of items) {
      if (!item?.name) continue;
      const fullPath = `${prefix}/${item.name}`;
      if (item.id) {
        collectedPaths.push(fullPath);
      } else {
        await collectPrefix(fullPath);
      }
    }
  }

  try {
    await collectPrefix(userId);
    if (collectedPaths.length > 0) {
      await fetch(`${supa.url}/storage/v1/object/book-assets`, {
        method: 'DELETE',
        headers: supa.headers,
        body: JSON.stringify({ prefixes: collectedPaths }),
      });
    }
  } catch {
    // Non-fatal if Storage bucket is empty or unconfigured
  }
}

export async function deleteUserAccount(user: SessionUser): Promise<{ deleted: boolean }> {
  const env = getServerEnv();
  if (user.clerkUserId && env.clerk.secretKey && user.clerkUserId !== user.userId) {
    const clerkClient = createClerkClient({
      secretKey: env.clerk.secretKey,
      publishableKey: env.clerk.publishableKey,
    });
    try {
      await clerkClient.users.deleteUser(user.clerkUserId);
    } catch (err: unknown) {
      const clerkErr = err as { status?: number; errors?: Array<{ code?: string }> };
      const isNotFound =
        clerkErr?.status === 404 || clerkErr?.errors?.[0]?.code === 'resource_not_found';
      if (!isNotFound) {
        throw new Error('Unable to delete Clerk user account.');
      }
    }
  } else if (user.clerkUserId && env.clerk.secretKey) {
    // Even if clerkUserId happens to equal userId, only call Clerk delete if ID looks like a Clerk ID
    if (user.clerkUserId.startsWith('user_')) {
      const clerkClient = createClerkClient({
        secretKey: env.clerk.secretKey,
        publishableKey: env.clerk.publishableKey,
      });
      try {
        await clerkClient.users.deleteUser(user.clerkUserId);
      } catch (err: unknown) {
        const clerkErr = err as { status?: number; errors?: Array<{ code?: string }> };
        const isNotFound =
          clerkErr?.status === 404 || clerkErr?.errors?.[0]?.code === 'resource_not_found';
        if (!isNotFound) {
          throw new Error('Unable to delete Clerk user account.');
        }
      }
    }
  }

  const supa = getSupabaseAdminRest();
  if (supa) {
    await deleteUserStorageObjects(supa, user.userId);

    // Delete feedback messages sent by this user first in case FK lacks cascade
    await fetch(
      `${supa.url}/rest/v1/feedback_messages?sender_user_id=eq.${encodeURIComponent(user.userId)}`,
      { method: 'DELETE', headers: supa.headers },
    ).catch(() => {});

    const delProfileRes = await fetch(
      `${supa.url}/rest/v1/profiles?id=eq.${encodeURIComponent(user.userId)}`,
      { method: 'DELETE', headers: supa.headers },
    );
    if (!delProfileRes.ok && delProfileRes.status !== 404) {
      const errBody = await delProfileRes.text().catch(() => '');
      throw new Error(errBody || 'Unable to delete user profile data.');
    }
  }

  // Clean up local fallback files for this user
  const settingsStore = readLocalSettings();
  if (settingsStore.users[user.userId]) {
    delete settingsStore.users[user.userId];
    writeLocalSettings(settingsStore);
  }

  const booksPath = path.join(DATA_DIR, 'books_store.json');
  if (fs.existsSync(booksPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(booksPath, 'utf8')) as {
        books?: Array<{ userId: string }>;
      };
      if (Array.isArray(parsed.books)) {
        parsed.books = parsed.books.filter((b) => b.userId !== user.userId);
        fs.writeFileSync(booksPath, JSON.stringify(parsed, null, 2), { mode: 0o600 });
      }
    } catch {
      // ignore
    }
  }

  const feedbackPath = path.join(DATA_DIR, 'feedback_store.json');
  if (fs.existsSync(feedbackPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(feedbackPath, 'utf8')) as {
        submissions?: Array<{ id: string; userId: string }>;
        messages?: Array<{ feedbackId: string }>;
      };
      if (Array.isArray(parsed.submissions)) {
        const deletedIds = new Set(
          parsed.submissions.filter((s) => s.userId === user.userId).map((s) => s.id),
        );
        parsed.submissions = parsed.submissions.filter((s) => s.userId !== user.userId);
        if (Array.isArray(parsed.messages)) {
          parsed.messages = parsed.messages.filter((m) => !deletedIds.has(m.feedbackId));
        }
        fs.writeFileSync(feedbackPath, JSON.stringify(parsed, null, 2), { mode: 0o600 });
      }
    } catch {
      // ignore
    }
  }

  const ledgerPath = path.join(DATA_DIR, 'credit_ledger.json');
  if (fs.existsSync(ledgerPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')) as {
        wallets?: Record<string, unknown>;
        subscriptions?: Record<string, unknown>;
        ledger?: Array<{ userId: string }>;
      };
      if (parsed.wallets) delete parsed.wallets[user.userId];
      if (parsed.subscriptions) delete parsed.subscriptions[user.userId];
      if (Array.isArray(parsed.ledger)) {
        parsed.ledger = parsed.ledger.filter((entry) => entry.userId !== user.userId);
      }
      fs.writeFileSync(ledgerPath, JSON.stringify(parsed, null, 2), { mode: 0o600 });
    } catch {
      // ignore
    }
  }

  const clerkMap = readLocalClerkMap();
  let clerkMapChanged = false;
  for (const [k, v] of Object.entries(clerkMap.byClerkId)) {
    if (k === user.clerkUserId || v.userId === user.userId) {
      delete clerkMap.byClerkId[k];
      clerkMapChanged = true;
    }
  }
  for (const [k, v] of Object.entries(clerkMap.byEmail)) {
    if (
      k === user.email.trim().toLowerCase() ||
      v.userId === user.userId ||
      v.clerkUserId === user.clerkUserId
    ) {
      delete clerkMap.byEmail[k];
      clerkMapChanged = true;
    }
  }
  if (clerkMapChanged) {
    writeLocalClerkMap(clerkMap);
  }

  return { deleted: true };
}
