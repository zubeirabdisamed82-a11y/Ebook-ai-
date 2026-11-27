import { z } from 'zod';

export type IntegrationConfigStatus = 'disabled' | 'misconfigured' | 'enabled';

/**
 * Configurable launch default for free AI generations per user while Paddle billing is off.
 * Override via DEFAULT_FREE_GENERATIONS environment variable.
 * Default value awaits final owner confirmation; never invent/hardcode this number in UI copy.
 */
export const UNCONFIRMED_DEFAULT_FREE_GENERATIONS = 5;

const PLACEHOLDER_PATTERNS: RegExp[] = [
  /^your[-_ ]?(api[-_ ]?)?key([-_ ]?here)?$/i,
  /^your[-_ ]?.*[-_ ]?here$/i,
  /^https?:\/\/your-project\.supabase\.co\/?$/i,
  /^changeme$/i,
  /^change[-_ ]?me$/i,
  /^replace[-_ ]?me$/i,
  /^placeholder$/i,
  /^todo$/i,
  /^none$/i,
  /^null$/i,
  /^undefined$/i,
  /^x{3,}$/i,
  /^my_.*$/i,
  /^<.*>$/,
  /^\.\.\.$/,
  /^example$/i,
  /^(eyJ|AIza|sk-proj-|sk-|live_|test_|pdl_live_apikey_|pdl_sdbx_apikey_|pdl_ntfset_|pri_|phc_|re_)\.\.\.$/i,
];

/**
 * Treats empty strings, whitespace, and obvious template values as NOT SET.
 */
export function normalizeEnvValue(raw: string | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  for (const pattern of PLACEHOLDER_PATTERNS) {
    if (pattern.test(trimmed)) {
      return undefined;
    }
  }
  return trimmed;
}

function firstSetValue(...candidates: Array<string | undefined>): string | undefined {
  for (const c of candidates) {
    const val = normalizeEnvValue(c);
    if (val !== undefined) return val;
  }
  return undefined;
}

function isValidUrl(val: string | undefined): val is string {
  if (!val) return false;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function firstValidUrl(...candidates: Array<string | undefined>): string | undefined {
  for (const c of candidates) {
    const val = normalizeEnvValue(c);
    if (isValidUrl(val)) {
      return val.replace(/\/$/, '');
    }
  }
  return undefined;
}

function isValidEmail(val: string | undefined): val is string {
  if (!val) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
}

/**
 * Validates INTEGRATIONS_ENCRYPTION_KEY: 32-byte base64 (preferred) or 64-char hex.
 */
export function decodeEncryptionKey(raw: string | undefined): Buffer | null {
  const clean = normalizeEnvValue(raw);
  if (!clean) return null;

  const base64Buf = Buffer.from(clean, 'base64');
  if (
    base64Buf.length === 32 &&
    base64Buf.toString('base64').replace(/=+$/, '') === clean.replace(/=+$/, '')
  ) {
    return base64Buf;
  }
  if (/^[0-9a-fA-F]{64}$/.test(clean)) {
    return Buffer.from(clean, 'hex');
  }
  return null;
}

const RawEnvSchema = z.object({
  NODE_ENV: z.string().optional(),
  PORT: z.string().optional(),
  APP_URL: z.string().optional(),
  K_SERVICE: z.string().optional(),
  K_REVISION: z.string().optional(),
  STRICT_STARTUP_ENV: z.string().optional(),

  DEFAULT_FREE_GENERATIONS: z.string().optional(),

  // Clerk Authentication (supports CLERK_PUBLISHABLE_KEY / VITE_CLERK_PUBLISHABLE_KEY / NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)
  CLERK_PUBLISHABLE_KEY: z.string().optional(),
  VITE_CLERK_PUBLISHABLE_KEY: z.string().optional(),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().optional(),
  CLERK_SECRET_KEY: z.string().optional(),
  CLERK_WEBHOOK_SIGNING_SECRET: z.string().optional(),
  CLERK_AUTHORIZED_PARTIES: z.string().optional(),

  // Supabase Database & Storage (supports SUPABASE_*, NEXT_PUBLIC_SUPABASE_*, and VITE_SUPABASE_*)
  SUPABASE_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional(),
  VITE_SUPABASE_URL: z.string().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  VITE_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),

  // Dual AI Providers (Server-only)
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().optional(),

  // Admin Integrations Panel
  INTEGRATIONS_ENCRYPTION_KEY: z.string().optional(),
  ADMIN_EMAILS: z.string().optional(),

  // Paddle Billing (supports both PADDLE_* and NEXT_PUBLIC_PADDLE_* / PADDLE_PRICE_ID_*)
  PADDLE_ENV: z.string().optional(),
  NEXT_PUBLIC_PADDLE_ENV: z.string().optional(),
  PADDLE_CLIENT_TOKEN: z.string().optional(),
  NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: z.string().optional(),
  PADDLE_API_KEY: z.string().optional(),
  PADDLE_WEBHOOK_SECRET: z.string().optional(),
  PADDLE_PRICE_STARTER: z.string().optional(),
  PADDLE_PRICE_ID_STARTER: z.string().optional(),
  PADDLE_PRICE_PRO: z.string().optional(),
  PADDLE_PRICE_ID_PRO: z.string().optional(),
  PADDLE_PRICE_STUDIO: z.string().optional(),
  PADDLE_PRICE_ID_STUDIO: z.string().optional(),

  // Resend
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().optional(),

  // PostHog (supports both POSTHOG_* and NEXT_PUBLIC_POSTHOG_*)
  POSTHOG_KEY: z.string().optional(),
  NEXT_PUBLIC_POSTHOG_KEY: z.string().optional(),
  POSTHOG_HOST: z.string().optional(),
  NEXT_PUBLIC_POSTHOG_HOST: z.string().optional(),
});

export interface ParsedServerEnv {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  appUrl: string | undefined;
  kService: string | undefined;
  kRevision: string | undefined;
  strictStartupEnv: boolean;

  defaultFreeGenerations: number;
  defaultFreeGenerationsSource: 'env' | 'default';

  clerk: {
    publishableKey: string | undefined;
    secretKey: string | undefined;
    webhookSigningSecret: string | undefined;
    authorizedParties: string[];
    status: IntegrationConfigStatus;
  };
  supabase: {
    url: string | undefined;
    anonKey: string | undefined;
    serviceRoleKey: string | undefined;
    status: IntegrationConfigStatus;
  };
  gemini: {
    apiKey: string | undefined;
    model: string;
    status: IntegrationConfigStatus;
  };
  openai: {
    apiKey: string | undefined;
    model: string;
    status: IntegrationConfigStatus;
  };
  integrationsPanel: {
    encryptionKey: Buffer | null;
    adminEmails: string[];
    enabled: boolean;
    status: IntegrationConfigStatus;
  };
  paddle: {
    env: 'sandbox' | 'production' | undefined;
    clientToken: string | undefined;
    apiKey: string | undefined;
    webhookSecret: string | undefined;
    priceStarter: string | undefined;
    pricePro: string | undefined;
    priceStudio: string | undefined;
    status: IntegrationConfigStatus;
  };
  resend: {
    apiKey: string | undefined;
    fromEmail: string | undefined;
    status: IntegrationConfigStatus;
  };
  posthog: {
    key: string | undefined;
    host: string | undefined;
    status: IntegrationConfigStatus;
  };
}

function computePartialOrFullStatus(
  presentCount: number,
  totalRequired: number,
  allValid: boolean,
): IntegrationConfigStatus {
  if (presentCount === 0) return 'disabled';
  if (presentCount < totalRequired || !allValid) return 'misconfigured';
  return 'enabled';
}

function buildParsedEnv(): ParsedServerEnv {
  const parsed = RawEnvSchema.parse(process.env);

  const nodeEnv = normalizeEnvValue(parsed.NODE_ENV) ?? 'development';
  const isProduction = nodeEnv === 'production';
  const portRaw = Number(normalizeEnvValue(parsed.PORT) ?? '3000');
  const port = Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 3000;

  const appUrlRaw = normalizeEnvValue(parsed.APP_URL);
  const appUrl = isValidUrl(appUrlRaw) ? appUrlRaw.replace(/\/$/, '') : undefined;

  const freeGenRaw = normalizeEnvValue(parsed.DEFAULT_FREE_GENERATIONS);
  let defaultFreeGenerations = UNCONFIRMED_DEFAULT_FREE_GENERATIONS;
  let defaultFreeGenerationsSource: 'env' | 'default' = 'default';
  if (freeGenRaw !== undefined) {
    const num = Number(freeGenRaw);
    if (Number.isInteger(num) && num >= 0) {
      defaultFreeGenerations = num;
      defaultFreeGenerationsSource = 'env';
    }
  }

  // 0. Clerk Authentication
  const clerkPublishableKey = firstSetValue(
    parsed.CLERK_PUBLISHABLE_KEY,
    parsed.VITE_CLERK_PUBLISHABLE_KEY,
    parsed.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  );
  const clerkSecretKey = normalizeEnvValue(parsed.CLERK_SECRET_KEY);
  const clerkWebhookSigningSecret = normalizeEnvValue(parsed.CLERK_WEBHOOK_SIGNING_SECRET);
  const clerkAuthorizedParties = (normalizeEnvValue(parsed.CLERK_AUTHORIZED_PARTIES) ?? '')
    .split(',')
    .map((entry) => entry.trim().replace(/\/$/, ''))
    .filter((entry) => isValidUrl(entry));
  const clerkPresent = [clerkPublishableKey, clerkSecretKey].filter(Boolean).length;
  const clerkValid =
    Boolean(
      clerkPublishableKey &&
        (clerkPublishableKey.startsWith('pk_test_') || clerkPublishableKey.startsWith('pk_live_')) &&
        clerkPublishableKey.length >= 16,
    ) &&
    Boolean(
      clerkSecretKey &&
        (clerkSecretKey.startsWith('sk_test_') || clerkSecretKey.startsWith('sk_live_')) &&
        clerkSecretKey.length >= 16,
    );
  const clerkStatus = computePartialOrFullStatus(clerkPresent, 2, clerkValid);

  // 1. Supabase (Database & Storage; supports SUPABASE_URL / VITE_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL, etc.)
  const supaUrl = firstValidUrl(
    parsed.SUPABASE_URL,
    parsed.VITE_SUPABASE_URL,
    parsed.NEXT_PUBLIC_SUPABASE_URL,
  );
  const supaAnon = firstSetValue(
    parsed.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    parsed.VITE_SUPABASE_ANON_KEY,
    parsed.SUPABASE_ANON_KEY,
  );
  const supaService = normalizeEnvValue(parsed.SUPABASE_SERVICE_ROLE_KEY);
  const supaPresent = [supaUrl, supaAnon, supaService].filter(Boolean).length;
  const supaValid = isValidUrl(supaUrl) && Boolean(supaAnon) && Boolean(supaService);
  const supaStatus = computePartialOrFullStatus(supaPresent, 3, supaValid);

  // 2. Gemini API (Server-only)
  const geminiKey = normalizeEnvValue(parsed.GEMINI_API_KEY);
  const geminiModel = normalizeEnvValue(parsed.GEMINI_MODEL) ?? 'gemini-4-hydrogen';
  const geminiStatus: IntegrationConfigStatus = !geminiKey
    ? 'disabled'
    : /\s/.test(geminiKey) || geminiKey.length < 16
      ? 'misconfigured'
      : 'enabled';

  // 3. OpenAI API (Server-only)
  const openaiKey = normalizeEnvValue(parsed.OPENAI_API_KEY);
  const openaiModel = normalizeEnvValue(parsed.OPENAI_MODEL) ?? 'gpt-4o-mini';
  const openaiStatus: IntegrationConfigStatus = !openaiKey
    ? 'disabled'
    : /\s/.test(openaiKey) || !openaiKey.startsWith('sk-') || openaiKey.length < 16
      ? 'misconfigured'
      : 'enabled';

  // 4. Admin Integrations Panel
  const encKeyRaw = normalizeEnvValue(parsed.INTEGRATIONS_ENCRYPTION_KEY);
  const encKey = decodeEncryptionKey(encKeyRaw);
  const adminEmailsRaw = normalizeEnvValue(parsed.ADMIN_EMAILS);
  const adminEmails = (adminEmailsRaw ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => isValidEmail(e));
  const panelPresent = (encKeyRaw ? 1 : 0) + (adminEmailsRaw ? 1 : 0);
  const panelValid = Boolean(encKey) && adminEmails.length > 0;
  const panelStatus = computePartialOrFullStatus(panelPresent, 2, panelValid);

  // 5. Paddle Billing (supports NEXT_PUBLIC_PADDLE_* & PADDLE_PRICE_ID_*)
  const paddleEnvRaw = firstSetValue(parsed.NEXT_PUBLIC_PADDLE_ENV, parsed.PADDLE_ENV)?.toLowerCase();
  const paddleEnv =
    paddleEnvRaw === 'sandbox' || paddleEnvRaw === 'production' ? paddleEnvRaw : undefined;
  const paddleClientToken = firstSetValue(
    parsed.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN,
    parsed.PADDLE_CLIENT_TOKEN,
  );
  const paddleApiKey = normalizeEnvValue(parsed.PADDLE_API_KEY);
  const paddleWebhookSecret = normalizeEnvValue(parsed.PADDLE_WEBHOOK_SECRET);
  const paddlePriceStarter = firstSetValue(
    parsed.PADDLE_PRICE_ID_STARTER,
    parsed.PADDLE_PRICE_STARTER,
  );
  const paddlePricePro = firstSetValue(parsed.PADDLE_PRICE_ID_PRO, parsed.PADDLE_PRICE_PRO);
  const paddlePriceStudio = firstSetValue(
    parsed.PADDLE_PRICE_ID_STUDIO,
    parsed.PADDLE_PRICE_STUDIO,
  );
  const paddleFields = [
    paddleEnvRaw,
    paddleClientToken,
    paddleApiKey,
    paddleWebhookSecret,
    paddlePriceStarter,
    paddlePricePro,
    paddlePriceStudio,
  ];
  const paddlePresent = paddleFields.filter(Boolean).length;
  const paddleValid =
    Boolean(paddleEnv) &&
    Boolean(paddleClientToken && paddleClientToken.length >= 10) &&
    Boolean(paddleApiKey && paddleApiKey.length >= 12) &&
    Boolean(paddleWebhookSecret && paddleWebhookSecret.length >= 10) &&
    Boolean(paddlePriceStarter?.startsWith('pri_')) &&
    Boolean(paddlePricePro?.startsWith('pri_')) &&
    Boolean(paddlePriceStudio?.startsWith('pri_'));
  const paddleStatus = computePartialOrFullStatus(paddlePresent, 7, paddleValid);

  // 6. Resend (optional)
  const resendApiKey = normalizeEnvValue(parsed.RESEND_API_KEY);
  const resendFromEmail = normalizeEnvValue(parsed.RESEND_FROM_EMAIL);
  const resendPresent = [resendApiKey, resendFromEmail].filter(Boolean).length;
  const resendValid =
    Boolean(resendApiKey && resendApiKey.startsWith('re_') && resendApiKey.length >= 12) &&
    isValidEmail(resendFromEmail);
  const resendStatus = computePartialOrFullStatus(resendPresent, 2, resendValid);

  // 7. PostHog (supports NEXT_PUBLIC_POSTHOG_*)
  const posthogKey = firstSetValue(parsed.NEXT_PUBLIC_POSTHOG_KEY, parsed.POSTHOG_KEY);
  const posthogHostRaw = firstSetValue(parsed.NEXT_PUBLIC_POSTHOG_HOST, parsed.POSTHOG_HOST);
  const posthogHost = firstValidUrl(parsed.NEXT_PUBLIC_POSTHOG_HOST, parsed.POSTHOG_HOST);
  const posthogPresent = [posthogKey, posthogHostRaw].filter(Boolean).length;
  const posthogValid =
    Boolean(posthogKey && posthogKey.startsWith('phc_') && posthogKey.length >= 10) &&
    Boolean(posthogHost);
  const posthogStatus = computePartialOrFullStatus(posthogPresent, 2, posthogValid);

  return {
    nodeEnv,
    isProduction,
    port,
    appUrl,
    kService: normalizeEnvValue(parsed.K_SERVICE),
    kRevision: normalizeEnvValue(parsed.K_REVISION),
    strictStartupEnv: normalizeEnvValue(parsed.STRICT_STARTUP_ENV) === 'true',
    defaultFreeGenerations,
    defaultFreeGenerationsSource,
    clerk: {
      publishableKey: clerkPublishableKey,
      secretKey: clerkSecretKey,
      webhookSigningSecret: clerkWebhookSigningSecret,
      authorizedParties: clerkAuthorizedParties,
      status: clerkStatus,
    },
    supabase: {
      url: isValidUrl(supaUrl) ? supaUrl.replace(/\/$/, '') : undefined,
      anonKey: supaAnon,
      serviceRoleKey: supaService,
      status: supaStatus,
    },
    gemini: {
      apiKey: geminiKey,
      model: geminiModel,
      status: geminiStatus,
    },
    openai: {
      apiKey: openaiKey,
      model: openaiModel,
      status: openaiStatus,
    },
    integrationsPanel: {
      encryptionKey: encKey,
      adminEmails,
      enabled: panelStatus === 'enabled',
      status: panelStatus,
    },
    paddle: {
      env: paddleEnv,
      clientToken: paddleClientToken,
      apiKey: paddleApiKey,
      webhookSecret: paddleWebhookSecret,
      priceStarter: paddlePriceStarter,
      pricePro: paddlePricePro,
      priceStudio: paddlePriceStudio,
      status: paddleStatus,
    },
    resend: {
      apiKey: resendApiKey,
      fromEmail: resendFromEmail,
      status: resendStatus,
    },
    posthog: {
      key: posthogKey,
      host: posthogHost,
      status: posthogStatus,
    },
  };
}

let cachedEnv: ParsedServerEnv | null = null;

/**
 * Reads and validates all environment variables once (cached).
 */
export function getServerEnv(): ParsedServerEnv {
  if (!cachedEnv) {
    cachedEnv = buildParsedEnv();
  }
  return cachedEnv;
}

/**
 * Validates required startup secrets.
 * - In production (or STRICT_STARTUP_ENV=true), missing Supabase core secrets stop startup
 *   with ONE clear error listing exact variable NAMES and a pointer to docs/INTEGRATIONS.md.
 * - Missing AI keys (both GEMINI_API_KEY and OPENAI_API_KEY unset) allow startup in degraded mode
 *   ("AI generation is not configured", while planning, editing, and saving still work).
 */
export function validateStartupEnv(): {
  missingClerkNames: string[];
  missingSupabaseNames: string[];
  missingAllAiProviders: boolean;
  startupError: string | null;
} {
  const env = getServerEnv();
  const missingClerkNames: string[] = [];
  if (!env.clerk.publishableKey) {
    missingClerkNames.push(
      'CLERK_PUBLISHABLE_KEY (or VITE_CLERK_PUBLISHABLE_KEY / NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)',
    );
  }
  if (!env.clerk.secretKey) {
    missingClerkNames.push('CLERK_SECRET_KEY');
  }

  const missingSupabaseNames: string[] = [];
  if (!env.supabase.url) {
    missingSupabaseNames.push('SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL / VITE_SUPABASE_URL)');
  }
  if (!env.supabase.anonKey) {
    missingSupabaseNames.push(
      'SUPABASE_ANON_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY / VITE_SUPABASE_ANON_KEY)',
    );
  }
  if (!env.supabase.serviceRoleKey) missingSupabaseNames.push('SUPABASE_SERVICE_ROLE_KEY');

  const missingAllAiProviders =
    env.gemini.status !== 'enabled' && env.openai.status !== 'enabled';

  if (
    (missingClerkNames.length > 0 || missingSupabaseNames.length > 0) &&
    (env.isProduction || env.strictStartupEnv)
  ) {
    const coreMissing = [...missingClerkNames, ...missingSupabaseNames];
    const allMissing = missingAllAiProviders
      ? [...coreMissing, 'GEMINI_API_KEY / OPENAI_API_KEY']
      : coreMissing;
    return {
      missingClerkNames,
      missingSupabaseNames,
      missingAllAiProviders,
      startupError: `Missing required environment variables: ${allMissing.join(', ')}. See docs/INTEGRATIONS.md for setup instructions.`,
    };
  }

  return {
    missingClerkNames,
    missingSupabaseNames,
    missingAllAiProviders,
    startupError: null,
  };
}
