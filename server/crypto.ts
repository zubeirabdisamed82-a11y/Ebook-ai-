import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getServerEnv } from './config/env.js';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DEV_SESSION_KEY_PATH = path.join(DATA_DIR, 'dev-session.key');

let ephemeralSessionKey: Buffer | null = null;

const DEV_INTEGRATIONS_KEY_PATH = path.join(DATA_DIR, 'dev-integrations.key');

let ephemeralIntegrationsKey: Buffer | null = null;

/**
 * Encryption key for admin Integrations Panel secrets.
 * Strictly requires INTEGRATIONS_ENCRYPTION_KEY in production.
 * In local/preview development (!isProduction), falls back to a local 0o600 key file
 * so the Integrations modal works out of the box without exposing unencrypted secrets.
 */
export function getIntegrationEncryptionKey(): Buffer {
  const env = getServerEnv();
  if (env.integrationsPanel.encryptionKey) {
    return env.integrationsPanel.encryptionKey;
  }
  if (env.isProduction) {
    throw new Error(
      'INTEGRATIONS_ENCRYPTION_KEY is missing or invalid (expected 32-byte base64).',
    );
  }
  if (ephemeralIntegrationsKey) return ephemeralIntegrationsKey;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(DEV_INTEGRATIONS_KEY_PATH)) {
    const hex = fs.readFileSync(DEV_INTEGRATIONS_KEY_PATH, 'utf8').trim();
    if (/^[0-9a-fA-F]{64}$/.test(hex)) {
      ephemeralIntegrationsKey = Buffer.from(hex, 'hex');
      return ephemeralIntegrationsKey;
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(DEV_INTEGRATIONS_KEY_PATH, generated.toString('hex'), { mode: 0o600 });
  ephemeralIntegrationsKey = generated;
  return ephemeralIntegrationsKey;
}

/**
 * Key for signing server-side HttpOnly session cookies.
 * Uses INTEGRATIONS_ENCRYPTION_KEY when set, or a randomly generated ephemeral/local key
 * (never a hardcoded secret).
 */
function getSessionSigningKey(): Buffer {
  const env = getServerEnv();
  if (env.integrationsPanel.encryptionKey) {
    return env.integrationsPanel.encryptionKey;
  }

  const fallbackSecret = env.supabase.serviceRoleKey || env.clerk.secretKey;
  if (fallbackSecret && env.isProduction) {
    return crypto
      .createHmac('sha256', fallbackSecret)
      .update('ebook-ai-session-signing-v1')
      .digest();
  }

  if (env.isProduction) {
    throw new Error(
      'Missing production session signing secret (CLERK_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY, or INTEGRATIONS_ENCRYPTION_KEY).',
    );
  }

  if (ephemeralSessionKey) return ephemeralSessionKey;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(DEV_SESSION_KEY_PATH)) {
    const hex = fs.readFileSync(DEV_SESSION_KEY_PATH, 'utf8').trim();
    if (/^[0-9a-fA-F]{64}$/.test(hex)) {
      ephemeralSessionKey = Buffer.from(hex, 'hex');
      return ephemeralSessionKey;
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(DEV_SESSION_KEY_PATH, generated.toString('hex'), { mode: 0o600 });
  ephemeralSessionKey = generated;
  return ephemeralSessionKey;
}

export function encryptJson(payload: Record<string, string>): string {
  const key = getIntegrationEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const serialized = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(serialized, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    'v1',
    iv.toString('base64'),
    authTag.toString('base64'),
    encrypted.toString('base64'),
  ].join(':');
}

export function decryptJson(token: string): Record<string, string> {
  const parts = token.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid encrypted payload format');
  }

  const [, ivB64, tagB64, dataB64] = parts;
  const key = getIntegrationEncryptionKey();
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const encrypted = Buffer.from(dataB64, 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8')) as Record<string, string>;
}

export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 4) return '••••••••';
  const tail = trimmed.slice(-4);
  return `••••••••${tail}`;
}

export interface SessionTokenPayload {
  email: string;
  userId: string;
  clerkUserId?: string;
  displayName?: string;
  avatarUrl?: string | null;
  identityProvider?: 'email';
  createdAt?: string | null;
  exp: number;
}

export function signSessionToken(payload: SessionTokenPayload): string {
  const key = getSessionSigningKey();
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  try {
    const [data, sig] = token.split('.');
    if (!data || !sig) return null;
    const key = getSessionSigningKey();
    const expected = crypto.createHmac('sha256', key).update(data).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (!parsed.email || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
