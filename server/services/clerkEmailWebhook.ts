import crypto from 'crypto';
import type { Request, Response } from 'express';
import { verifyWebhook, type WebhookEvent } from '@clerk/express/webhooks';
import { getServerEnv } from '../config/env.js';
import { sendClerkOtpEmail } from './resend.js';

interface ClerkEmailPayload {
  id?: string;
  slug?: string;
  delivered_by_clerk?: boolean;
  to_email_address?: string;
  data?: Record<string, unknown>;
}

export interface ClerkOtpSendResult {
  sent: boolean;
  status: 'disabled' | 'sent' | 'failed';
  providerId?: string | null;
  errorMessage?: string | null;
  statusCode?: number;
}

export interface ClerkWebhookResponse {
  statusCode: number;
  body: Record<string, unknown>;
}

export interface RecentEmailDeliveryStatus {
  status: 'sent' | 'failed';
  ttlSeconds: number | null;
  templateSlug: string | null;
  errorMessage: string | null;
  updatedAt: number;
}

interface ProcessedDeliveryEntry {
  status: 'in_flight' | 'sent' | 'failed';
  createdAt: number;
  promise?: Promise<ClerkWebhookResponse>;
}

const DELIVERY_DEDUPE_TTL_MS = 1000 * 60 * 15;
const EMAIL_STATUS_TTL_MS = 1000 * 60 * 5;
const EPHEMERAL_HASH_KEY = crypto.randomBytes(32);

const processedDeliveries = new Map<string, ProcessedDeliveryEntry>();
const recentEmailDeliveryStatuses = new Map<string, RecentEmailDeliveryStatus>();

function hashEmailForStatusLookup(email: string): string {
  const keyMaterial =
    getServerEnv().clerk.webhookSigningSecret ||
    getServerEnv().clerk.secretKey ||
    EPHEMERAL_HASH_KEY;
  return crypto
    .createHmac('sha256', keyMaterial)
    .update(email.trim().toLowerCase())
    .digest('hex');
}

function pruneExpiredEntries(now: number): void {
  for (const [key, entry] of processedDeliveries.entries()) {
    if (entry.status !== 'in_flight' && now - entry.createdAt > DELIVERY_DEDUPE_TTL_MS) {
      processedDeliveries.delete(key);
    }
  }
  for (const [key, entry] of recentEmailDeliveryStatuses.entries()) {
    if (now - entry.updatedAt > EMAIL_STATUS_TTL_MS) {
      recentEmailDeliveryStatuses.delete(key);
    }
  }
}

function recordRecentEmailStatus(
  email: string,
  status: 'sent' | 'failed',
  ttlSeconds: number | null,
  templateSlug: string | null,
  errorMessage: string | null,
): void {
  const now = Date.now();
  pruneExpiredEntries(now);
  recentEmailDeliveryStatuses.set(hashEmailForStatusLookup(email), {
    status,
    ttlSeconds,
    templateSlug,
    errorMessage,
    updatedAt: now,
  });
}

export function getRecentEmailDeliveryStatus(email: string): RecentEmailDeliveryStatus | null {
  const trimmed = email.trim().toLowerCase();
  if (!trimmed) return null;
  const now = Date.now();
  pruneExpiredEntries(now);
  const entry = recentEmailDeliveryStatuses.get(hashEmailForStatusLookup(trimmed));
  if (!entry || now - entry.updatedAt > EMAIL_STATUS_TTL_MS) {
    return null;
  }
  return entry;
}

export function clearClerkWebhookMemoryCaches(): void {
  processedDeliveries.clear();
  recentEmailDeliveryStatuses.clear();
}

function isSupportedOtpTemplateSlug(slug: string, payloadData: Record<string, unknown> | null): boolean {
  if (slug === 'verification_code' || slug === 'reset_password_code') {
    return true;
  }
  const hasOtpField = Boolean(extractOtpCode(payloadData));
  if (!hasOtpField) return false;
  return (
    slug.includes('verification') ||
    slug.includes('email_code') ||
    slug.includes('otp') ||
    slug.includes('reset_password') ||
    slug.includes('sign_in') ||
    slug.includes('sign_up')
  );
}

function extractOtpCode(payloadData: Record<string, unknown> | null | undefined): string | null {
  if (!payloadData || typeof payloadData !== 'object') return null;
  const candidates = [
    payloadData.otp_code,
    payloadData.verification_code,
    payloadData.reset_password_code,
    payloadData.code,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
    if (typeof candidate === 'number' && Number.isFinite(candidate)) {
      return String(candidate);
    }
  }
  return null;
}

function extractTtlRequestedSeconds(
  payloadData: Record<string, unknown> | null | undefined,
): number | null {
  if (!payloadData || typeof payloadData !== 'object') return null;
  const raw = payloadData.ttl_requested;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const parsed = Number.parseInt(raw.trim(), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export async function processClerkEmailWebhookEvent(
  evt: WebhookEvent,
  options?: {
    svixId?: string | null;
    sendOtpEmail?: (params: {
      to: string;
      code: string;
      ttlRequested?: number | null;
      templateSlug?: string | null;
    }) => Promise<ClerkOtpSendResult>;
  },
): Promise<ClerkWebhookResponse> {
  if (evt.type !== 'email.created') {
    return {
      statusCode: 200,
      body: { received: true, ignored: 'unhandled_event_type', eventType: evt.type },
    };
  }

  const emailData = evt.data as ClerkEmailPayload;
  const slug = typeof emailData.slug === 'string' ? emailData.slug.trim().toLowerCase() : '';

  if (emailData.delivered_by_clerk === true) {
    return {
      statusCode: 200,
      body: { received: true, ignored: 'delivered_by_clerk', templateSlug: slug || null },
    };
  }

  const payloadData =
    emailData.data && typeof emailData.data === 'object'
      ? (emailData.data as Record<string, unknown>)
      : null;

  if (!isSupportedOtpTemplateSlug(slug, payloadData)) {
    return {
      statusCode: 200,
      body: { received: true, ignored: 'unhandled_template', templateSlug: slug || null },
    };
  }

  const to =
    typeof emailData.to_email_address === 'string'
      ? emailData.to_email_address.trim().toLowerCase()
      : '';
  const code = extractOtpCode(payloadData);
  const ttlRequested = extractTtlRequestedSeconds(payloadData);

  if (!to || !code) {
    return {
      statusCode: 400,
      body: { error: 'Missing recipient or verification code in email.created payload.' },
    };
  }

  const now = Date.now();
  pruneExpiredEntries(now);

  const dedupeKeys = [
    emailData.id ? `email:${emailData.id}` : '',
    options?.svixId ? `svix:${options.svixId}` : '',
  ].filter(Boolean);

  for (const key of dedupeKeys) {
    const existing = processedDeliveries.get(key);
    if (!existing) continue;
    if (existing.status === 'sent') {
      return {
        statusCode: 200,
        body: { received: true, duplicate: true, templateSlug: slug },
      };
    }
    if (existing.status === 'in_flight' && existing.promise) {
      return existing.promise;
    }
  }

  const sendOtp = options?.sendOtpEmail ?? sendClerkOtpEmail;
  const runDelivery = (async (): Promise<ClerkWebhookResponse> => {
    const sendResult = await sendOtp({
      to,
      code,
      ttlRequested,
      templateSlug: slug,
    });

    if (sendResult.sent) {
      recordRecentEmailStatus(to, 'sent', ttlRequested, slug || null, null);
      for (const key of dedupeKeys) {
        processedDeliveries.set(key, { status: 'sent', createdAt: Date.now() });
      }
      return {
        statusCode: 200,
        body: {
          received: true,
          delivered: true,
          templateSlug: slug || null,
          ttlSeconds: ttlRequested,
          providerId: sendResult.providerId ?? null,
        },
      };
    }

    const safeError =
      sendResult.status === 'disabled'
        ? 'Email delivery provider is not configured.'
        : 'Failed to deliver verification email.';

    recordRecentEmailStatus(to, 'failed', ttlRequested, slug || null, safeError);
    for (const key of dedupeKeys) {
      processedDeliveries.set(key, { status: 'failed', createdAt: Date.now() });
    }

    return {
      statusCode: sendResult.status === 'disabled' ? 503 : 502,
      body: { error: safeError },
    };
  })();

  for (const key of dedupeKeys) {
    processedDeliveries.set(key, {
      status: 'in_flight',
      createdAt: now,
      promise: runDelivery,
    });
  }

  return runDelivery;
}

export async function handleClerkWebhookRequest(req: Request, res: Response): Promise<void> {
  const signingSecret = getServerEnv().clerk.webhookSigningSecret;
  if (!signingSecret) {
    res.status(503).json({
      error: 'Clerk webhook signing secret is not configured.',
    });
    return;
  }

  let evt: WebhookEvent;
  try {
    evt = await verifyWebhook(req, { signingSecret });
  } catch {
    res.status(400).json({ error: 'Invalid Clerk webhook signature.' });
    return;
  }

  const svixId =
    (typeof req.headers['svix-id'] === 'string' ? req.headers['svix-id'] : null) ||
    (typeof req.headers['webhook-id'] === 'string' ? req.headers['webhook-id'] : null);

  try {
    const result = await processClerkEmailWebhookEvent(evt, { svixId });
    res.status(result.statusCode).json(result.body);
  } catch {
    res.status(500).json({ error: 'Unable to process Clerk email webhook.' });
  }
}
