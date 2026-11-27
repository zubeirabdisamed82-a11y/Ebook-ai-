import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { SessionUser } from '../auth.js';
import { getEffectiveSupabaseConfig } from '../integrationsStore.js';

export type FeedbackCategory =
  | 'General Feedback'
  | 'Bug Report'
  | 'Feature Request'
  | 'Improvement Idea';

export type FeedbackStatus = 'Pending' | 'In Progress' | 'Resolved';

export const FEEDBACK_CATEGORIES: readonly FeedbackCategory[] = [
  'General Feedback',
  'Bug Report',
  'Feature Request',
  'Improvement Idea',
];

export const FEEDBACK_STATUSES: readonly FeedbackStatus[] = [
  'Pending',
  'In Progress',
  'Resolved',
];

export interface FeedbackSubmissionRecord {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  category: FeedbackCategory;
  title: string;
  message: string;
  status: FeedbackStatus;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
  lastReplyAt?: string | null;
}

export interface FeedbackMessageRecord {
  id: string;
  feedbackId: string;
  senderUserId: string;
  senderRole: 'user' | 'admin';
  senderName: string;
  senderEmail: string;
  body: string;
  createdAt: string;
}

interface LocalFeedbackFile {
  submissions: FeedbackSubmissionRecord[];
  messages: FeedbackMessageRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const LOCAL_FEEDBACK_PATH = path.join(DATA_DIR, 'feedback_store.json');

function readLocalFeedback(): LocalFeedbackFile {
  if (!fs.existsSync(LOCAL_FEEDBACK_PATH)) {
    return { submissions: [], messages: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(LOCAL_FEEDBACK_PATH, 'utf8')) as LocalFeedbackFile;
    return {
      submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
    };
  } catch {
    return { submissions: [], messages: [] };
  }
}

function writeLocalFeedback(data: LocalFeedbackFile): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(LOCAL_FEEDBACK_PATH, JSON.stringify(data, null, 2), { mode: 0o600 });
}

interface SupabaseSubmissionRow {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  category: FeedbackCategory;
  title: string;
  message: string;
  status: FeedbackStatus;
  created_at: string;
  updated_at: string;
}

interface SupabaseMessageRow {
  id: string;
  feedback_id: string;
  sender_user_id: string;
  sender_role: 'user' | 'admin';
  sender_name: string;
  sender_email: string;
  body: string;
  created_at: string;
}

function mapSubmission(row: SupabaseSubmissionRow): FeedbackSubmissionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    userEmail: row.user_email,
    category: row.category,
    title: row.title,
    message: row.message,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMessage(row: SupabaseMessageRow): FeedbackMessageRecord {
  return {
    id: row.id,
    feedbackId: row.feedback_id,
    senderUserId: row.sender_user_id,
    senderRole: row.sender_role,
    senderName: row.sender_name,
    senderEmail: row.sender_email,
    body: row.body,
    createdAt: row.created_at,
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

export function isValidFeedbackCategory(raw: unknown): raw is FeedbackCategory {
  return typeof raw === 'string' && FEEDBACK_CATEGORIES.includes(raw as FeedbackCategory);
}

export function isValidFeedbackStatus(raw: unknown): raw is FeedbackStatus {
  return typeof raw === 'string' && FEEDBACK_STATUSES.includes(raw as FeedbackStatus);
}

export async function createFeedbackSubmission(
  user: SessionUser,
  input: {
    category: FeedbackCategory;
    title: string;
    message: string;
    userName?: string;
  },
): Promise<FeedbackSubmissionRecord> {
  const now = new Date().toISOString();
  const cleanTitle = input.title.trim().slice(0, 140);
  const cleanMessage = input.message.trim().slice(0, 5000);
  const cleanName = (input.userName || user.displayName || user.email).trim().slice(0, 80);

  if (!cleanTitle) throw new Error('Feedback title is required.');
  if (!cleanMessage) throw new Error('Feedback description is required.');

  const supa = getSupabaseRestForUser(user);
  if (supa) {
    const subRes = await fetch(`${supa.url}/rest/v1/feedback_submissions`, {
      method: 'POST',
      headers: {
        ...supa.headers,
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        user_id: user.userId,
        user_name: cleanName,
        user_email: user.email,
        category: input.category,
        title: cleanTitle,
        message: cleanMessage,
        status: 'Pending',
        created_at: now,
        updated_at: now,
      }),
    });

    if (subRes.ok) {
      const rows = (await subRes.json()) as SupabaseSubmissionRow[];
      if (rows[0]) {
        const submission = mapSubmission(rows[0]);
        await fetch(`${supa.url}/rest/v1/feedback_messages`, {
          method: 'POST',
          headers: supa.headers,
          body: JSON.stringify({
            feedback_id: submission.id,
            sender_user_id: user.userId,
            sender_role: 'user',
            sender_name: cleanName,
            sender_email: user.email,
            body: cleanMessage,
            created_at: now,
          }),
        }).catch(() => {});
        return { ...submission, messageCount: 1, lastReplyAt: null };
      }
    }
  }

  const store = readLocalFeedback();
  const submission: FeedbackSubmissionRecord = {
    id: `fb_${crypto.randomUUID()}`,
    userId: user.userId,
    userName: cleanName,
    userEmail: user.email,
    category: input.category,
    title: cleanTitle,
    message: cleanMessage,
    status: 'Pending',
    createdAt: now,
    updatedAt: now,
  };
  const initialMessage: FeedbackMessageRecord = {
    id: `fbm_${crypto.randomUUID()}`,
    feedbackId: submission.id,
    senderUserId: user.userId,
    senderRole: 'user',
    senderName: cleanName,
    senderEmail: user.email,
    body: cleanMessage,
    createdAt: now,
  };
  store.submissions.unshift(submission);
  store.messages.push(initialMessage);
  writeLocalFeedback(store);

  return { ...submission, messageCount: 1, lastReplyAt: null };
}

export async function listUserFeedbackSubmissions(
  user: SessionUser,
): Promise<FeedbackSubmissionRecord[]> {
  const supa = getSupabaseRestForUser(user);
  if (supa) {
    try {
      const res = await fetch(
        `${supa.url}/rest/v1/feedback_submissions?user_id=eq.${encodeURIComponent(user.userId)}&order=updated_at.desc`,
        { headers: supa.headers },
      );
      if (res.ok) {
        const rows = (await res.json()) as SupabaseSubmissionRow[];
        return rows.map(mapSubmission);
      }
    } catch {
      // fallback below
    }
  }

  const store = readLocalFeedback();
  return store.submissions
    .filter((s) => s.userId === user.userId)
    .map((s) => {
      const threadMsgs = store.messages.filter((m) => m.feedbackId === s.id);
      const adminReplies = threadMsgs.filter((m) => m.senderRole === 'admin');
      return {
        ...s,
        messageCount: threadMsgs.length,
        lastReplyAt: adminReplies.length > 0 ? adminReplies[adminReplies.length - 1].createdAt : null,
      };
    })
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export async function getUserFeedbackThread(
  user: SessionUser,
  feedbackId: string,
): Promise<{
  submission: FeedbackSubmissionRecord;
  messages: FeedbackMessageRecord[];
} | null> {
  const supa = getSupabaseRestForUser(user);
  if (supa) {
    try {
      const subRes = await fetch(
        `${supa.url}/rest/v1/feedback_submissions?id=eq.${encodeURIComponent(feedbackId)}&user_id=eq.${encodeURIComponent(user.userId)}`,
        { headers: supa.headers },
      );
      if (subRes.ok) {
        const rows = (await subRes.json()) as SupabaseSubmissionRow[];
        if (!rows[0]) return null;
        const msgRes = await fetch(
          `${supa.url}/rest/v1/feedback_messages?feedback_id=eq.${encodeURIComponent(feedbackId)}&order=created_at.asc`,
          { headers: supa.headers },
        );
        const msgs = msgRes.ok ? ((await msgRes.json()) as SupabaseMessageRow[]).map(mapMessage) : [];
        return {
          submission: mapSubmission(rows[0]),
          messages: msgs,
        };
      }
    } catch {
      // fallback below
    }
  }

  const store = readLocalFeedback();
  const submission = store.submissions.find((s) => s.id === feedbackId && s.userId === user.userId);
  if (!submission) return null;
  const messages = store.messages
    .filter((m) => m.feedbackId === feedbackId)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  return { submission, messages };
}

export async function addUserFeedbackReply(
  user: SessionUser,
  feedbackId: string,
  body: string,
): Promise<{
  submission: FeedbackSubmissionRecord;
  message: FeedbackMessageRecord;
} | null> {
  const cleanBody = body.trim().slice(0, 5000);
  if (!cleanBody) {
    throw new Error('Reply message cannot be empty.');
  }
  const now = new Date().toISOString();

  const existing = await getUserFeedbackThread(user, feedbackId);
  if (!existing) return null;

  const supa = getSupabaseRestForUser(user);
  const adminSupa = getSupabaseAdminRest();
  if (supa) {
    const msgRes = await fetch(`${supa.url}/rest/v1/feedback_messages`, {
      method: 'POST',
      headers: {
        ...supa.headers,
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        feedback_id: feedbackId,
        sender_user_id: user.userId,
        sender_role: 'user',
        sender_name: user.displayName,
        sender_email: user.email,
        body: cleanBody,
        created_at: now,
      }),
    });
    if (msgRes.ok) {
      const msgRows = (await msgRes.json()) as SupabaseMessageRow[];
      if (adminSupa) {
        await fetch(
          `${adminSupa.url}/rest/v1/feedback_submissions?id=eq.${encodeURIComponent(feedbackId)}`,
          {
            method: 'PATCH',
            headers: adminSupa.headers,
            body: JSON.stringify({ updated_at: now }),
          },
        ).catch(() => {});
      }
      if (msgRows[0]) {
        return {
          submission: { ...existing.submission, updatedAt: now },
          message: mapMessage(msgRows[0]),
        };
      }
    }
  }

  const store = readLocalFeedback();
  const sub = store.submissions.find((s) => s.id === feedbackId && s.userId === user.userId);
  if (!sub) return null;
  sub.updatedAt = now;
  const msg: FeedbackMessageRecord = {
    id: `fbm_${crypto.randomUUID()}`,
    feedbackId,
    senderUserId: user.userId,
    senderRole: 'user',
    senderName: user.displayName,
    senderEmail: user.email,
    body: cleanBody,
    createdAt: now,
  };
  store.messages.push(msg);
  writeLocalFeedback(store);

  return { submission: sub, message: msg };
}

export async function listAllFeedbackAdmin(filters?: {
  category?: string;
  status?: string;
  search?: string;
}): Promise<FeedbackSubmissionRecord[]> {
  let list: FeedbackSubmissionRecord[] = [];
  const adminSupa = getSupabaseAdminRest();

  if (adminSupa) {
    try {
      const res = await fetch(
        `${adminSupa.url}/rest/v1/feedback_submissions?order=updated_at.desc`,
        { headers: adminSupa.headers },
      );
      if (res.ok) {
        const rows = (await res.json()) as SupabaseSubmissionRow[];
        list = rows.map(mapSubmission);
      }
    } catch {
      // fallback
    }
  }

  if (list.length === 0) {
    const store = readLocalFeedback();
    list = store.submissions.map((s) => {
      const threadMsgs = store.messages.filter((m) => m.feedbackId === s.id);
      const adminReplies = threadMsgs.filter((m) => m.senderRole === 'admin');
      return {
        ...s,
        messageCount: threadMsgs.length,
        lastReplyAt: adminReplies.length > 0 ? adminReplies[adminReplies.length - 1].createdAt : null,
      };
    });
  }

  const categoryFilter = filters?.category?.trim();
  const statusFilter = filters?.status?.trim();
  const searchFilter = filters?.search?.trim().toLowerCase();

  return list
    .filter((item) => {
      if (categoryFilter && categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false;
      }
      if (statusFilter && statusFilter !== 'All' && item.status !== statusFilter) {
        return false;
      }
      if (searchFilter) {
        const hay = `${item.title} ${item.message} ${item.userName} ${item.userEmail}`.toLowerCase();
        if (!hay.includes(searchFilter)) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export async function getFeedbackThreadAdmin(feedbackId: string): Promise<{
  submission: FeedbackSubmissionRecord;
  messages: FeedbackMessageRecord[];
} | null> {
  const adminSupa = getSupabaseAdminRest();
  if (adminSupa) {
    try {
      const subRes = await fetch(
        `${adminSupa.url}/rest/v1/feedback_submissions?id=eq.${encodeURIComponent(feedbackId)}`,
        { headers: adminSupa.headers },
      );
      if (subRes.ok) {
        const rows = (await subRes.json()) as SupabaseSubmissionRow[];
        if (!rows[0]) return null;
        const msgRes = await fetch(
          `${adminSupa.url}/rest/v1/feedback_messages?feedback_id=eq.${encodeURIComponent(feedbackId)}&order=created_at.asc`,
          { headers: adminSupa.headers },
        );
        const msgs = msgRes.ok ? ((await msgRes.json()) as SupabaseMessageRow[]).map(mapMessage) : [];
        return {
          submission: mapSubmission(rows[0]),
          messages: msgs,
        };
      }
    } catch {
      // fallback
    }
  }

  const store = readLocalFeedback();
  const submission = store.submissions.find((s) => s.id === feedbackId);
  if (!submission) return null;
  const messages = store.messages
    .filter((m) => m.feedbackId === feedbackId)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  return { submission, messages };
}

export async function updateFeedbackStatusAdmin(
  feedbackId: string,
  status: FeedbackStatus,
): Promise<FeedbackSubmissionRecord | null> {
  const now = new Date().toISOString();
  const adminSupa = getSupabaseAdminRest();
  if (adminSupa) {
    try {
      const res = await fetch(
        `${adminSupa.url}/rest/v1/feedback_submissions?id=eq.${encodeURIComponent(feedbackId)}`,
        {
          method: 'PATCH',
          headers: {
            ...adminSupa.headers,
            Prefer: 'return=representation',
          },
          body: JSON.stringify({ status, updated_at: now }),
        },
      );
      if (res.ok) {
        const rows = (await res.json()) as SupabaseSubmissionRow[];
        if (rows[0]) return mapSubmission(rows[0]);
      }
    } catch {
      // fallback
    }
  }

  const store = readLocalFeedback();
  const sub = store.submissions.find((s) => s.id === feedbackId);
  if (!sub) return null;
  sub.status = status;
  sub.updatedAt = now;
  writeLocalFeedback(store);
  return sub;
}

export async function addAdminFeedbackReply(
  adminUser: SessionUser,
  feedbackId: string,
  input: { body: string; status?: FeedbackStatus },
): Promise<{
  submission: FeedbackSubmissionRecord;
  message: FeedbackMessageRecord;
} | null> {
  const cleanBody = input.body.trim().slice(0, 5000);
  if (!cleanBody) {
    throw new Error('Reply message cannot be empty.');
  }
  const now = new Date().toISOString();

  const existing = await getFeedbackThreadAdmin(feedbackId);
  if (!existing) return null;

  const nextStatus: FeedbackStatus =
    input.status && isValidFeedbackStatus(input.status)
      ? input.status
      : existing.submission.status === 'Pending'
        ? 'In Progress'
        : existing.submission.status;

  const adminSupa = getSupabaseAdminRest();
  if (adminSupa) {
    try {
      const msgRes = await fetch(`${adminSupa.url}/rest/v1/feedback_messages`, {
        method: 'POST',
        headers: {
          ...adminSupa.headers,
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          feedback_id: feedbackId,
          sender_user_id: adminUser.userId,
          sender_role: 'admin',
          sender_name: adminUser.displayName || 'Ebook AI Admin',
          sender_email: adminUser.email,
          body: cleanBody,
          created_at: now,
        }),
      });
      if (msgRes.ok) {
        const msgRows = (await msgRes.json()) as SupabaseMessageRow[];
        const subPatchRes = await fetch(
          `${adminSupa.url}/rest/v1/feedback_submissions?id=eq.${encodeURIComponent(feedbackId)}`,
          {
            method: 'PATCH',
            headers: {
              ...adminSupa.headers,
              Prefer: 'return=representation',
            },
            body: JSON.stringify({ status: nextStatus, updated_at: now }),
          },
        );
        const subRows = subPatchRes.ok ? ((await subPatchRes.json()) as SupabaseSubmissionRow[]) : [];
        if (msgRows[0]) {
          return {
            submission: subRows[0]
              ? mapSubmission(subRows[0])
              : { ...existing.submission, status: nextStatus, updatedAt: now },
            message: mapMessage(msgRows[0]),
          };
        }
      }
    } catch {
      // fallback
    }
  }

  const store = readLocalFeedback();
  const sub = store.submissions.find((s) => s.id === feedbackId);
  if (!sub) return null;
  sub.status = nextStatus;
  sub.updatedAt = now;
  const msg: FeedbackMessageRecord = {
    id: `fbm_${crypto.randomUUID()}`,
    feedbackId,
    senderUserId: adminUser.userId,
    senderRole: 'admin',
    senderName: adminUser.displayName || 'Ebook AI Admin',
    senderEmail: adminUser.email,
    body: cleanBody,
    createdAt: now,
  };
  store.messages.push(msg);
  writeLocalFeedback(store);

  return { submission: sub, message: msg };
}
