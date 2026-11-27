import fs from 'fs';
import path from 'path';
import {
  getServerEnv,
  normalizeEnvValue,
  type IntegrationConfigStatus,
} from './config/env.js';
import { decryptJson, encryptJson, maskSecret } from './crypto.js';

export type ProviderId =
  | 'supabase'
  | 'gemini'
  | 'openai'
  | 'paddle'
  | 'resend'
  | 'posthog'
  | 'cloud_run';
export type ProviderStatus = 'Not configured' | 'Misconfigured' | 'Enabled' | 'Verified' | 'Error';

export interface ProviderFieldDefinition {
  key: string;
  envVar: string;
  label: string;
  isSecret: boolean;
  required: boolean;
  type: 'text' | 'password' | 'select' | 'email' | 'url';
  options?: string[];
  placeholder: string;
  helpUrl: string;
  helpLabel: string;
}

export interface ProviderDefinition {
  id: ProviderId;
  name: string;
  purpose: string;
  bootstrapEnvOnly?: boolean;
  readOnlyDeployment?: boolean;
  fields: ProviderFieldDefinition[];
}

export const PROVIDER_DEFINITIONS: ProviderDefinition[] = [
  {
    id: 'supabase',
    name: 'Supabase',
    purpose: 'PostgreSQL database, storage and RLS (Clerk handles Authentication)',
    fields: [
      {
        key: 'url',
        envVar: 'SUPABASE_URL / VITE_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL',
        label: 'Project URL',
        isSecret: false,
        required: true,
        type: 'url',
        placeholder: 'https://your-project.supabase.co',
        helpUrl: 'https://supabase.com/dashboard/project/_/settings/api',
        helpLabel: 'Where do I find this?',
      },
      {
        key: 'anonKey',
        envVar: 'SUPABASE_ANON_KEY / VITE_SUPABASE_ANON_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY',
        label: 'Anon / Publishable key (public)',
        isSecret: false,
        required: true,
        type: 'text',
        placeholder: 'sb_publishable_... or eyJ...',
        helpUrl: 'https://supabase.com/dashboard/project/_/settings/api',
        helpLabel: 'Where do I find this?',
      },
      {
        key: 'serviceRoleKey',
        envVar: 'SUPABASE_SERVICE_ROLE_KEY',
        label: 'Service-role / Secret key (required for server database & storage)',
        isSecret: true,
        required: true,
        type: 'password',
        placeholder: 'sb_secret_... or eyJ...',
        helpUrl: 'https://supabase.com/dashboard/project/_/settings/api',
        helpLabel: 'Where do I find this?',
      },
    ],
  },
  {
    id: 'gemini',
    name: 'Gemini API',
    purpose: 'Dual AI provider #1 — book planning, writing and generation',
    fields: [
      {
        key: 'apiKey',
        envVar: 'GEMINI_API_KEY',
        label: 'API key (secret)',
        isSecret: true,
        required: true,
        type: 'password',
        placeholder: 'AIza...',
        helpUrl: 'https://aistudio.google.com/apikey',
        helpLabel: 'Where do I find this?',
      },
      {
        key: 'model',
        envVar: 'GEMINI_MODEL',
        label: 'Default model name',
        isSecret: false,
        required: false,
        type: 'text',
        placeholder: 'gemini-4-hydrogen',
        helpUrl: 'https://ai.google.dev/gemini-api/docs/models',
        helpLabel: 'Where do I find this?',
      },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    purpose: 'Dual AI provider #2 — book planning, writing and editing',
    fields: [
      {
        key: 'apiKey',
        envVar: 'OPENAI_API_KEY',
        label: 'API key (secret)',
        isSecret: true,
        required: true,
        type: 'password',
        placeholder: 'sk-proj-...',
        helpUrl: 'https://platform.openai.com/api-keys',
        helpLabel: 'Where do I find this?',
      },
      {
        key: 'model',
        envVar: 'OPENAI_MODEL',
        label: 'Default model name',
        isSecret: false,
        required: false,
        type: 'text',
        placeholder: 'gpt-4o-mini',
        helpUrl: 'https://platform.openai.com/docs/models',
        helpLabel: 'Where do I find this?',
      },
    ],
  },
  {
    id: 'paddle',
    name: 'Paddle',
    purpose: 'Payments and subscriptions (optional)',
    fields: [
      {
        key: 'env',
        envVar: 'NEXT_PUBLIC_PADDLE_ENV / PADDLE_ENV',
        label: 'Environment',
        isSecret: false,
        required: true,
        type: 'select',
        options: ['sandbox', 'production'],
        placeholder: 'sandbox',
        helpUrl: 'https://vendors.paddle.com/',
        helpLabel: 'Where do I find this?',
      },
      {
        key: 'clientToken',
        envVar: 'NEXT_PUBLIC_PADDLE_CLIENT_TOKEN / PADDLE_CLIENT_TOKEN',
        label: 'Client-side token',
        isSecret: false,
        required: true,
        type: 'text',
        placeholder: 'live_... or test_...',
        helpUrl: 'https://vendors.paddle.com/authentication-v2',
        helpLabel: 'Where do I find this?',
      },
      {
        key: 'apiKey',
        envVar: 'PADDLE_API_KEY',
        label: 'API key (secret)',
        isSecret: true,
        required: true,
        type: 'password',
        placeholder: 'pdl_live_apikey_... or pdl_sdbx_apikey_...',
        helpUrl: 'https://vendors.paddle.com/authentication-v2',
        helpLabel: 'Where do I find this?',
      },
      {
        key: 'webhookSecret',
        envVar: 'PADDLE_WEBHOOK_SECRET',
        label: 'Webhook secret (secret)',
        isSecret: true,
        required: true,
        type: 'password',
        placeholder: 'pdl_ntfset_...',
        helpUrl: 'https://vendors.paddle.com/notifications',
        helpLabel: 'Where do I find this?',
      },
      {
        key: 'priceStarter',
        envVar: 'PADDLE_PRICE_ID_STARTER / PADDLE_PRICE_STARTER',
        label: 'Starter Price ID ($20/month)',
        isSecret: false,
        required: true,
        type: 'text',
        placeholder: 'pri_...',
        helpUrl: 'https://vendors.paddle.com/products',
        helpLabel: 'Where do I find this?',
      },
      {
        key: 'pricePro',
        envVar: 'PADDLE_PRICE_ID_PRO / PADDLE_PRICE_PRO',
        label: 'Pro Price ID ($39/month)',
        isSecret: false,
        required: true,
        type: 'text',
        placeholder: 'pri_...',
        helpUrl: 'https://vendors.paddle.com/products',
        helpLabel: 'Where do I find this?',
      },
      {
        key: 'priceStudio',
        envVar: 'PADDLE_PRICE_ID_STUDIO / PADDLE_PRICE_STUDIO',
        label: 'Studio Price ID ($79/month)',
        isSecret: false,
        required: true,
        type: 'text',
        placeholder: 'pri_...',
        helpUrl: 'https://vendors.paddle.com/products',
        helpLabel: 'Where do I find this?',
      },
    ],
  },
  {
    id: 'resend',
    name: 'Resend',
    purpose: 'Transactional email (optional)',
    fields: [
      {
        key: 'apiKey',
        envVar: 'RESEND_API_KEY',
        label: 'API key (secret)',
        isSecret: true,
        required: true,
        type: 'password',
        placeholder: 're_...',
        helpUrl: 'https://resend.com/api-keys',
        helpLabel: 'Where do I find this?',
      },
      {
        key: 'fromEmail',
        envVar: 'RESEND_FROM_EMAIL',
        label: 'Verified sender email',
        isSecret: false,
        required: true,
        type: 'email',
        placeholder: 'noreply@ebook-ai.com',
        helpUrl: 'https://resend.com/domains',
        helpLabel: 'Where do I find this?',
      },
    ],
  },
  {
    id: 'posthog',
    name: 'PostHog',
    purpose: 'Product analytics (optional)',
    fields: [
      {
        key: 'key',
        envVar: 'NEXT_PUBLIC_POSTHOG_KEY / POSTHOG_KEY',
        label: 'Project API key (public)',
        isSecret: false,
        required: true,
        type: 'text',
        placeholder: 'phc_...',
        helpUrl: 'https://app.posthog.com/project/settings',
        helpLabel: 'Where do I find this?',
      },
      {
        key: 'host',
        envVar: 'NEXT_PUBLIC_POSTHOG_HOST / POSTHOG_HOST',
        label: 'Host URL',
        isSecret: false,
        required: true,
        type: 'url',
        placeholder: 'https://us.i.posthog.com',
        helpUrl: 'https://app.posthog.com/project/settings',
        helpLabel: 'Where do I find this?',
      },
    ],
  },
  {
    id: 'cloud_run',
    name: 'Google Cloud Run',
    purpose: 'Hosting and deployment status',
    readOnlyDeployment: true,
    fields: [],
  },
];

interface StoredProviderRecord {
  provider: ProviderId;
  encryptedSecrets: string;
  maskedSecrets: Record<string, string>;
  publicFields: Record<string, string>;
  status: ProviderStatus;
  lastVerifiedAt: string | null;
  lastError: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorEmail: string;
  provider: ProviderId;
  action: 'save' | 'replace' | 'test' | 'remove';
  outcome: 'success' | 'error';
  detail: string;
  createdAt: string;
}

interface LocalStoreSchema {
  providers: Partial<Record<ProviderId, StoredProviderRecord>>;
  verificationMeta: Partial<
    Record<ProviderId, { status: ProviderStatus; lastVerifiedAt: string | null; lastError: string | null }>
  >;
  auditLogs: AuditLogEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'integration_secrets.enc.json');

function ensureLocalStore(): LocalStoreSchema {
  if (!fs.existsSync(STORE_PATH)) {
    return {
      providers: {},
      verificationMeta: {},
      auditLogs: [],
    };
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as LocalStoreSchema;
    return {
      providers: parsed.providers ?? {},
      verificationMeta: parsed.verificationMeta ?? {},
      auditLogs: parsed.auditLogs ?? [],
    };
  } catch {
    return { providers: {}, verificationMeta: {}, auditLogs: [] };
  }
}

function writeLocalStore(store: LocalStoreSchema): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), { mode: 0o600 });
}

export interface EffectiveSupabaseConfig {
  url: string | undefined;
  anonKey: string | undefined;
  serviceRoleKey: string | undefined;
  clientConfigured: boolean;
  fullEnabled: boolean;
}

let cachedEffectiveSupabase: EffectiveSupabaseConfig | null = null;

export function invalidateEffectiveSupabaseCache(): void {
  cachedEffectiveSupabase = null;
}

/**
 * Resolves effective Supabase connection values synchronously (env takes priority over encrypted local store).
 * Used across server data stores so saved Supabase keys take effect immediately.
 */
export function getEffectiveSupabaseConfig(): EffectiveSupabaseConfig {
  if (cachedEffectiveSupabase) return cachedEffectiveSupabase;

  const env = getServerEnv();
  let storedPublic: Record<string, string> = {};
  let storedSecrets: Record<string, string> = {};

  const localStore = ensureLocalStore();
  const supaRecord = localStore.providers.supabase;
  if (supaRecord) {
    storedPublic = supaRecord.publicFields ?? {};
    const canDecrypt = Boolean(env.integrationsPanel.encryptionKey || !env.isProduction);
    if (supaRecord.encryptedSecrets && canDecrypt) {
      try {
        storedSecrets = decryptJson(supaRecord.encryptedSecrets);
      } catch {
        storedSecrets = {};
      }
    }
  }

  const rawUrl = env.isProduction
    ? env.supabase.url ?? normalizeEnvValue(storedPublic.url)
    : normalizeEnvValue(storedPublic.url) ?? env.supabase.url;
  let url: string | undefined;
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        url = rawUrl.replace(/\/$/, '');
      }
    } catch {
      url = undefined;
    }
  }

  const anonKey = env.isProduction
    ? env.supabase.anonKey ?? normalizeEnvValue(storedPublic.anonKey)
    : normalizeEnvValue(storedPublic.anonKey) ?? env.supabase.anonKey;
  const serviceRoleKey = env.isProduction
    ? env.supabase.serviceRoleKey ?? normalizeEnvValue(storedSecrets.serviceRoleKey)
    : normalizeEnvValue(storedSecrets.serviceRoleKey) ?? env.supabase.serviceRoleKey;

  const clientConfigured = Boolean(url && anonKey);
  const fullEnabled = Boolean(url && serviceRoleKey);

  cachedEffectiveSupabase = {
    url,
    anonKey,
    serviceRoleKey,
    clientConfigured,
    fullEnabled,
  };
  return cachedEffectiveSupabase;
}

function getSupabaseAdminHeaders(): { url: string; headers: Record<string, string> } | null {
  const supa = getEffectiveSupabaseConfig();
  if (!supa.url || !supa.serviceRoleKey) return null;
  return {
    url: supa.url,
    headers: {
      apikey: supa.serviceRoleKey,
      Authorization: `Bearer ${supa.serviceRoleKey}`,
      'Content-Type': 'application/json',
    },
  };
}

async function readSupabaseProviderRecord(
  provider: ProviderId,
): Promise<StoredProviderRecord | null> {
  const supa = getSupabaseAdminHeaders();
  if (!supa || provider === 'supabase' || provider === 'cloud_run') return null;

  try {
    const res = await fetch(
      `${supa.url}/rest/v1/integration_secrets?provider=eq.${encodeURIComponent(provider)}&select=*`,
      { headers: supa.headers },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      provider: ProviderId;
      encrypted_payload: string;
      masked_fields: Record<string, string>;
      public_fields: Record<string, string>;
      status: ProviderStatus;
      last_verified_at: string | null;
      last_error: string | null;
      updated_by: string | null;
      updated_at: string;
    }>;
    const row = rows[0];
    if (!row) return null;
    return {
      provider: row.provider,
      encryptedSecrets: row.encrypted_payload,
      maskedSecrets: row.masked_fields ?? {},
      publicFields: row.public_fields ?? {},
      status: row.status,
      lastVerifiedAt: row.last_verified_at,
      lastError: row.last_error,
      updatedBy: row.updated_by,
      updatedAt: row.updated_at,
    };
  } catch {
    return null;
  }
}

async function upsertSupabaseProviderRecord(record: StoredProviderRecord): Promise<boolean> {
  const supa = getSupabaseAdminHeaders();
  if (!supa || record.provider === 'supabase' || record.provider === 'cloud_run') return false;

  try {
    const res = await fetch(`${supa.url}/rest/v1/integration_secrets`, {
      method: 'POST',
      headers: {
        ...supa.headers,
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        provider: record.provider,
        encrypted_payload: record.encryptedSecrets,
        masked_fields: record.maskedSecrets,
        public_fields: record.publicFields,
        status: record.status,
        last_verified_at: record.lastVerifiedAt,
        last_error: record.lastError,
        updated_by: record.updatedBy,
        updated_at: record.updatedAt,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function deleteSupabaseProviderRecord(provider: ProviderId): Promise<void> {
  const supa = getSupabaseAdminHeaders();
  if (!supa || provider === 'supabase' || provider === 'cloud_run') return;

  try {
    await fetch(
      `${supa.url}/rest/v1/integration_secrets?provider=eq.${encodeURIComponent(provider)}`,
      { method: 'DELETE', headers: supa.headers },
    );
  } catch {
    // Ignore cleanup errors
  }
}

export async function appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): Promise<void> {
  const logEntry: AuditLogEntry = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };

  const store = ensureLocalStore();
  store.auditLogs = [logEntry, ...store.auditLogs].slice(0, 50);
  writeLocalStore(store);

  const supa = getSupabaseAdminHeaders();
  if (supa) {
    try {
      await fetch(`${supa.url}/rest/v1/integration_audit_logs`, {
        method: 'POST',
        headers: supa.headers,
        body: JSON.stringify({
          actor_email: logEntry.actorEmail,
          provider: logEntry.provider,
          action: logEntry.action,
          outcome: logEntry.outcome,
          detail: logEntry.detail,
        }),
      });
    } catch {
      // Non-fatal if audit table is not yet migrated
    }
  }
}

export function getRecentAuditLogs(): AuditLogEntry[] {
  const store = ensureLocalStore();
  return store.auditLogs.slice(0, 15);
}

function getEnvValueForField(provider: ProviderId, key: string, envVar: string): string | undefined {
  const env = getServerEnv();
  if (provider === 'supabase') {
    if (key === 'url') return env.supabase.url;
    if (key === 'anonKey') return env.supabase.anonKey;
    if (key === 'serviceRoleKey') return env.supabase.serviceRoleKey;
  }
  if (provider === 'gemini') {
    if (key === 'apiKey') return env.gemini.apiKey;
    if (key === 'model') return normalizeEnvValue(process.env.GEMINI_MODEL);
  }
  if (provider === 'openai') {
    if (key === 'apiKey') return env.openai.apiKey;
    if (key === 'model') return normalizeEnvValue(process.env.OPENAI_MODEL);
  }
  if (provider === 'paddle') {
    if (key === 'env') return env.paddle.env;
    if (key === 'clientToken') return env.paddle.clientToken;
    if (key === 'apiKey') return env.paddle.apiKey;
    if (key === 'webhookSecret') return env.paddle.webhookSecret;
    if (key === 'priceStarter') return env.paddle.priceStarter;
    if (key === 'pricePro') return env.paddle.pricePro;
    if (key === 'priceStudio') return env.paddle.priceStudio;
  }
  if (provider === 'resend') {
    if (key === 'apiKey') return env.resend.apiKey;
    if (key === 'fromEmail') return env.resend.fromEmail;
  }
  if (provider === 'posthog') {
    if (key === 'key') return env.posthog.key;
    if (key === 'host') return env.posthog.host;
  }
  return normalizeEnvValue(process.env[envVar]);
}

/**
 * Resolves effective values for server-side execution ONLY.
 * Priority: (a) validated env (Cloud Run / Secret Manager) -> (b) encrypted integration_secrets store.
 * NEVER return the output of this function to the frontend.
 */
export async function resolveProviderValues(provider: ProviderId): Promise<{
  values: Record<string, string>;
  sources: Record<string, 'env' | 'store' | 'none'>;
  storedRecord: StoredProviderRecord | null;
  configStatus: IntegrationConfigStatus;
}> {
  const def = PROVIDER_DEFINITIONS.find((p) => p.id === provider);
  if (!def) {
    throw new Error(`Unknown provider: ${provider}`);
  }

  const localStore = ensureLocalStore();
  const supaRecord = await readSupabaseProviderRecord(provider);
  const storedRecord = supaRecord ?? localStore.providers[provider] ?? null;

  let decryptedSecrets: Record<string, string> = {};
  const canDecrypt = Boolean(getServerEnv().integrationsPanel.encryptionKey || !getServerEnv().isProduction);
  if (storedRecord?.encryptedSecrets && canDecrypt) {
    try {
      decryptedSecrets = decryptJson(storedRecord.encryptedSecrets);
    } catch {
      decryptedSecrets = {};
    }
  }

  const values: Record<string, string> = {};
  const sources: Record<string, 'env' | 'store' | 'none'> = {};

  const env = getServerEnv();
  for (const field of def.fields) {
    const envVal = getEnvValueForField(provider, field.key, field.envVar);
    const rawStored = field.isSecret
      ? decryptedSecrets[field.key]
      : storedRecord?.publicFields[field.key];
    const storedVal = normalizeEnvValue(rawStored);

    if (env.isProduction) {
      if (envVal) {
        values[field.key] = envVal;
        sources[field.key] = 'env';
        continue;
      }
      if (storedVal) {
        values[field.key] = storedVal;
        sources[field.key] = 'store';
        continue;
      }
    } else {
      if (storedVal) {
        values[field.key] = storedVal;
        sources[field.key] = 'store';
        continue;
      }
      if (envVal) {
        values[field.key] = envVal;
        sources[field.key] = 'env';
        continue;
      }
    }

    values[field.key] = '';
    sources[field.key] = 'none';
  }

  const requiredFields = def.fields.filter((f) => f.required);
  const anyPresent = def.fields.some((f) => Boolean(values[f.key]));
  const allRequiredPresent = requiredFields.every((f) => Boolean(values[f.key]));

  let configStatus: IntegrationConfigStatus = 'disabled';
  if (provider === 'cloud_run') {
    configStatus = 'enabled';
  } else if (!anyPresent) {
    configStatus = 'disabled';
  } else if (!allRequiredPresent) {
    configStatus = 'misconfigured';
  } else {
    const validationErr = validateResolvedValues(provider, values);
    configStatus = validationErr ? 'misconfigured' : 'enabled';
  }

  if (provider === 'gemini' && !values.model) {
    values.model = getServerEnv().gemini.model;
  }
  if (provider === 'openai' && !values.model) {
    values.model = getServerEnv().openai.model;
  }

  return { values, sources, storedRecord, configStatus };
}

function validateResolvedValues(provider: ProviderId, values: Record<string, string>): string | null {
  return validateProviderInput(provider, values, {});
}

export function validateProviderInput(
  provider: ProviderId,
  input: Record<string, string>,
  existingSecrets: Record<string, string>,
): string | null {
  if (provider === 'cloud_run') {
    return 'Google Cloud Run settings are read-only deployment indicators.';
  }

  const getVal = (key: string) =>
    normalizeEnvValue(input[key]) ??
    normalizeEnvValue(existingSecrets[key]) ??
    getEnvValueForField(provider, key, key) ??
    '';

  if (provider === 'supabase') {
    const rawUrl = getVal('url');
    if (!rawUrl) {
      return 'Enter your Supabase Project URL (e.g. https://your-project-ref.supabase.co).';
    }
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return 'Supabase Project URL must start with https:// or http://.';
      }
    } catch {
      return 'Enter a valid Supabase Project URL.';
    }

    const anonKey = getVal('anonKey');
    if (!anonKey || /\s/.test(anonKey) || anonKey.length < 16) {
      return 'Enter a valid Supabase Anon / Publishable key (sb_publishable_... or eyJ...) without spaces.';
    }

    const serviceRoleKey = getVal('serviceRoleKey');
    if (serviceRoleKey && (/\s/.test(serviceRoleKey) || serviceRoleKey.length < 16)) {
      return 'Supabase Service-role / Secret key looks invalid (expected no spaces).';
    }
  }

  if (provider === 'paddle') {
    const env = getVal('env');
    if (env !== 'sandbox' && env !== 'production') {
      return 'Paddle environment must be "sandbox" or "production".';
    }
    const clientToken = getVal('clientToken');
    if (!clientToken || clientToken.length < 10) {
      return 'Enter a valid Paddle client-side token (starts with test_ or live_).';
    }
    const apiKey = getVal('apiKey');
    if (!apiKey || (!apiKey.startsWith('pdl_') && apiKey.length < 16)) {
      return 'Paddle API key should start with "pdl_".';
    }
    const webhookSecret = getVal('webhookSecret');
    if (!webhookSecret || (!webhookSecret.startsWith('pdl_ntfset_') && webhookSecret.length < 12)) {
      return 'Paddle webhook secret should start with "pdl_ntfset_".';
    }
    for (const priceKey of ['priceStarter', 'pricePro', 'priceStudio']) {
      const priceId = getVal(priceKey);
      if (!priceId || !priceId.startsWith('pri_')) {
        return 'All Paddle Price IDs (Starter, Pro, Studio) must start with "pri_".';
      }
    }
  }

  if (provider === 'resend') {
    const apiKey = getVal('apiKey');
    if (!apiKey || !apiKey.startsWith('re_') || apiKey.length < 12) {
      return 'Resend API key must start with "re_".';
    }
    const fromEmail = getVal('fromEmail');
    if (!fromEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) {
      return 'Enter a valid verified sender email address.';
    }
  }

  if (provider === 'posthog') {
    const key = getVal('key');
    if (!key || !key.startsWith('phc_') || key.length < 10) {
      return 'PostHog Project API key must start with "phc_".';
    }
    const host = getVal('host');
    if (!host || !/^https?:\/\/.+/.test(host)) {
      return 'PostHog Host URL must start with https:// or http://.';
    }
  }

  if (provider === 'gemini') {
    const apiKey = getVal('apiKey');
    if (!apiKey || /\s/.test(apiKey) || apiKey.length < 16) {
      return 'Gemini API key looks invalid (expected an AIza... key without spaces).';
    }
  }

  if (provider === 'openai') {
    const apiKey = getVal('apiKey');
    if (!apiKey || /\s/.test(apiKey) || !apiKey.startsWith('sk-') || apiKey.length < 16) {
      return 'OpenAI API key looks invalid (expected an sk-... or sk-proj-... key without spaces).';
    }
  }

  return null;
}

export async function saveProviderConfig(
  provider: ProviderId,
  input: Record<string, string>,
  actorEmail: string,
): Promise<void> {
  const def = PROVIDER_DEFINITIONS.find((p) => p.id === provider);
  if (!def || def.readOnlyDeployment) {
    throw new Error(`${provider} cannot be saved via the integrations panel.`);
  }

  const localStore = ensureLocalStore();
  const prevRecord =
    (await readSupabaseProviderRecord(provider)) ?? localStore.providers[provider] ?? null;

  let existingSecrets: Record<string, string> = {};
  if (prevRecord?.encryptedSecrets) {
    try {
      existingSecrets = decryptJson(prevRecord.encryptedSecrets);
    } catch {
      existingSecrets = {};
    }
  }

  const validationError = validateProviderInput(provider, input, existingSecrets);
  if (validationError) {
    throw new Error(validationError);
  }

  const nextSecrets: Record<string, string> = { ...existingSecrets };
  const nextMasked: Record<string, string> = { ...(prevRecord?.maskedSecrets ?? {}) };
  const nextPublic: Record<string, string> = { ...(prevRecord?.publicFields ?? {}) };
  let replacedExistingSecret = false;

  for (const field of def.fields) {
    const raw = normalizeEnvValue(input[field.key]);
    if (field.isSecret) {
      if (raw) {
        if (existingSecrets[field.key]) {
          replacedExistingSecret = true;
        }
        nextSecrets[field.key] = raw;
        nextMasked[field.key] = maskSecret(raw);
      }
    } else if (raw !== undefined) {
      nextPublic[field.key] = raw;
    }
  }

  const record: StoredProviderRecord = {
    provider,
    encryptedSecrets: encryptJson(nextSecrets),
    maskedSecrets: nextMasked,
    publicFields: nextPublic,
    status: 'Enabled',
    lastVerifiedAt: null,
    lastError: null,
    updatedBy: actorEmail,
    updatedAt: new Date().toISOString(),
  };

  localStore.providers[provider] = record;
  localStore.verificationMeta[provider] = {
    status: 'Enabled',
    lastVerifiedAt: null,
    lastError: null,
  };
  writeLocalStore(localStore);
  if (provider === 'supabase') {
    invalidateEffectiveSupabaseCache();
  }

  await upsertSupabaseProviderRecord(record);
  await appendAuditLog({
    actorEmail,
    provider,
    action: replacedExistingSecret ? 'replace' : 'save',
    outcome: 'success',
    detail: replacedExistingSecret ? 'Replaced encrypted key(s)' : 'Saved configuration',
  });
}

export async function updateProviderVerificationStatus(
  provider: ProviderId,
  status: ProviderStatus,
  actorEmail: string,
  errorMsg: string | null,
): Promise<void> {
  const now = new Date().toISOString();
  const localStore = ensureLocalStore();
  localStore.verificationMeta[provider] = {
    status,
    lastVerifiedAt: status === 'Verified' ? now : null,
    lastError: errorMsg,
  };

  const existing =
    (await readSupabaseProviderRecord(provider)) ?? localStore.providers[provider] ?? null;
  if (existing) {
    const updated: StoredProviderRecord = {
      ...existing,
      status,
      lastVerifiedAt: status === 'Verified' ? now : existing.lastVerifiedAt,
      lastError: errorMsg,
      updatedBy: actorEmail,
      updatedAt: now,
    };
    localStore.providers[provider] = updated;
    await upsertSupabaseProviderRecord(updated);
  }

  writeLocalStore(localStore);
  await appendAuditLog({
    actorEmail,
    provider,
    action: 'test',
    outcome: status === 'Verified' ? 'success' : 'error',
    detail: status === 'Verified' ? 'Connection verified' : errorMsg ?? 'Verification failed',
  });
}

export async function removeProviderConfig(
  provider: ProviderId,
  actorEmail: string,
): Promise<void> {
  const def = PROVIDER_DEFINITIONS.find((p) => p.id === provider);
  if (!def || def.readOnlyDeployment) {
    throw new Error(`${provider} is managed via deployment environment.`);
  }

  const localStore = ensureLocalStore();
  delete localStore.providers[provider];
  delete localStore.verificationMeta[provider];
  writeLocalStore(localStore);
  if (provider === 'supabase') {
    invalidateEffectiveSupabaseCache();
  }

  await deleteSupabaseProviderRecord(provider);
  await appendAuditLog({
    actorEmail,
    provider,
    action: 'remove',
    outcome: 'success',
    detail: 'Removed stored encrypted keys',
  });
}

export interface SafeProviderFieldView {
  key: string;
  envVar: string;
  label: string;
  isSecret: boolean;
  required: boolean;
  type: ProviderFieldDefinition['type'];
  options?: string[];
  placeholder: string;
  helpUrl: string;
  helpLabel: string;
  source: 'env' | 'store' | 'none';
  readOnly: boolean;
  hasValue: boolean;
  displayValue: string;
}

export interface SafeProviderView {
  id: ProviderId;
  name: string;
  purpose: string;
  bootstrapEnvOnly: boolean;
  readOnlyDeployment: boolean;
  configStatus: IntegrationConfigStatus;
  status: ProviderStatus;
  lastVerifiedAt: string | null;
  lastError: string | null;
  fields: SafeProviderFieldView[];
  deploymentInfo?: {
    serviceName: string;
    revision: string;
    appUrl: string;
    port: string;
    nodeEnv: string;
  };
}

export async function getSafeAdminProvidersSummary(): Promise<{
  providers: SafeProviderView[];
  allRequiredVerified: boolean;
}> {
  const env = getServerEnv();
  const localStore = ensureLocalStore();
  const providers: SafeProviderView[] = [];

  for (const def of PROVIDER_DEFINITIONS) {
    if (def.id === 'cloud_run') {
      const appUrl = env.appUrl || `http://localhost:${env.port}`;
      const serviceName = env.kService || 'Local / Preview Server';
      const isCloudRun = Boolean(env.kService);

      providers.push({
        id: 'cloud_run',
        name: def.name,
        purpose: def.purpose,
        bootstrapEnvOnly: false,
        readOnlyDeployment: true,
        configStatus: 'enabled',
        status: isCloudRun ? 'Verified' : 'Enabled',
        lastVerifiedAt: null,
        lastError: null,
        fields: [],
        deploymentInfo: {
          serviceName,
          revision: env.kRevision || 'dev-local',
          appUrl,
          port: String(env.port),
          nodeEnv: env.nodeEnv,
        },
      });
      continue;
    }

    const { values, sources, storedRecord, configStatus } = await resolveProviderValues(def.id);
    const meta = localStore.verificationMeta[def.id];

    const fieldViews: SafeProviderFieldView[] = def.fields.map((field) => {
      const val = values[field.key] ?? '';
      const src = sources[field.key] ?? 'none';
      const hasValue = Boolean(val);

      let displayValue = '';
      if (hasValue) {
        displayValue = field.isSecret ? maskSecret(val) : val;
      }

      return {
        key: field.key,
        envVar: field.envVar,
        label: field.label,
        isSecret: field.isSecret,
        required: field.required,
        type: field.type,
        options: field.options,
        placeholder: field.placeholder,
        helpUrl: field.helpUrl,
        helpLabel: field.helpLabel,
        source: src,
        readOnly: env.isProduction && src === 'env',
        hasValue,
        displayValue,
      };
    });

    const lastError = meta?.lastError ?? storedRecord?.lastError ?? null;
    const lastVerifiedAt = meta?.lastVerifiedAt ?? storedRecord?.lastVerifiedAt ?? null;
    const recordedStatus = meta?.status ?? storedRecord?.status;

    let status: ProviderStatus = 'Not configured';
    if (configStatus === 'disabled') {
      status = lastError ? 'Error' : 'Not configured';
    } else if (configStatus === 'misconfigured') {
      status = 'Misconfigured';
    } else if (recordedStatus === 'Verified') {
      status = 'Verified';
    } else if (recordedStatus === 'Error') {
      status = 'Error';
    } else {
      status = 'Enabled';
    }

    providers.push({
      id: def.id,
      name: def.name,
      purpose: def.purpose,
      bootstrapEnvOnly: Boolean(def.bootstrapEnvOnly),
      readOnlyDeployment: false,
      configStatus,
      status,
      lastVerifiedAt,
      lastError,
      fields: fieldViews,
    });
  }

  const supaOk =
    providers.find((p) => p.id === 'supabase')?.configStatus === 'enabled';
  const aiOk =
    providers.find((p) => p.id === 'gemini')?.configStatus === 'enabled' ||
    providers.find((p) => p.id === 'openai')?.configStatus === 'enabled';

  return { providers, allRequiredVerified: supaOk && aiOk };
}

/**
 * Returns ONLY public values and feature flags safe to expose via GET /api/config.
 * Optional public keys (PostHog key/host, Paddle clientToken/env) are included ONLY when enabled.
 * NEVER returns any secret (SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY, OPENAI_API_KEY, etc.).
 */
export async function getPublicBrowserConfig() {
  const env = getServerEnv();
  const [supabase, paddle, posthog, gemini, openai, resend] = await Promise.all([
    resolveProviderValues('supabase'),
    resolveProviderValues('paddle'),
    resolveProviderValues('posthog'),
    resolveProviderValues('gemini'),
    resolveProviderValues('openai'),
    resolveProviderValues('resend'),
  ]);

  const supabaseEnabled = supabase.configStatus === 'enabled';
  const paddleEnabled = paddle.configStatus === 'enabled';
  const resendEnabled = resend.configStatus === 'enabled';
  const posthogEnabled = posthog.configStatus === 'enabled';
  const geminiEnabled = gemini.configStatus === 'enabled';
  const openaiEnabled = openai.configStatus === 'enabled';
  const clerkEnabled = env.clerk.status === 'enabled';
  const emailDeliveryEnabled =
    resendEnabled && Boolean(env.clerk.webhookSigningSecret);

  return {
    clerkPublishableKey: env.clerk.publishableKey ?? null,
    supabaseUrl: supabaseEnabled ? supabase.values.url : null,
    supabaseAnonKey: supabaseEnabled ? supabase.values.anonKey : null,
    paddleEnv: paddleEnabled ? paddle.values.env : null,
    paddleClientToken: paddleEnabled ? paddle.values.clientToken : null,
    posthogKey: posthogEnabled ? posthog.values.key : null,
    posthogHost: posthogEnabled ? posthog.values.host : null,
    flags: {
      clerk: clerkEnabled,
      emailDelivery: emailDeliveryEnabled,
      paddle: paddleEnabled,
      resend: resendEnabled,
      posthog: posthogEnabled,
      gemini: geminiEnabled,
      openai: openaiEnabled,
      ai: geminiEnabled || openaiEnabled,
    },
    statuses: {
      clerk: env.clerk.status,
      supabase: supabase.configStatus,
      paddle: paddle.configStatus,
      resend: resend.configStatus,
      posthog: posthog.configStatus,
      gemini: gemini.configStatus,
      openai: openai.configStatus,
    },
  };
}
