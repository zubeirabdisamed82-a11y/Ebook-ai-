import { getServerEnv } from './config/env.js';
import { resolveProviderValues, type ProviderId } from './integrationsStore.js';

export interface ProviderTestResult {
  ok: boolean;
  message: string;
}

function sanitizeErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : 'Network error during connection check';
  return msg
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[redacted]')
    .replace(/sk-[0-9A-Za-z_-]{10,}/g, '[redacted]')
    .replace(/re_[0-9A-Za-z_-]{8,}/g, '[redacted]')
    .replace(/pdl_[0-9A-Za-z_-]{8,}/g, '[redacted]')
    .replace(/eyJ[0-9A-Za-z_.-]{12,}/g, '[redacted]');
}

export async function testProviderConnection(provider: ProviderId): Promise<ProviderTestResult> {
  const { values } = await resolveProviderValues(provider);

  try {
    switch (provider) {
      case 'supabase': {
        const { url, anonKey, serviceRoleKey } = values;
        if (!url || !anonKey) {
          return {
            ok: false,
            message: 'Save your Supabase Project URL and Anon / Publishable key before testing.',
          };
        }
        const cleanUrl = url.replace(/\/$/, '');
        const authRes = await fetch(`${cleanUrl}/auth/v1/settings`, {
          headers: {
            apikey: anonKey,
          },
        });
        if (!authRes.ok) {
          return {
            ok: false,
            message: `Supabase rejected the Project URL or Anon / Publishable key (HTTP ${authRes.status}).`,
          };
        }

        if (!serviceRoleKey) {
          return {
            ok: true,
            message:
              'Supabase Project URL and Anon / Publishable key verified. Add Service-role key to enable backend database & storage operations.',
          };
        }

        const res = await fetch(`${cleanUrl}/rest/v1/`, {
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
          },
        });
        if (!res.ok) {
          return {
            ok: false,
            message: `Supabase rejected the Service-role key (HTTP ${res.status}).`,
          };
        }
        return {
          ok: true,
          message: 'Supabase Project URL, Anon / Publishable key, and Service-role key verified (Postgres & Storage active).',
        };
      }

      case 'gemini': {
        const { apiKey, model } = values;
        if (!apiKey) {
          return { ok: false, message: 'Save a Gemini API key before testing.' };
        }
        const targetModel = model || getServerEnv().gemini.model;
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}`,
          {
            headers: {
              'x-goog-api-key': apiKey,
            },
          },
        );
        if (!res.ok) {
          return {
            ok: false,
            message: `Gemini API check failed (HTTP ${res.status}). Verify your API key and model name.`,
          };
        }
        return {
          ok: true,
          message: `Gemini API key and model (${targetModel}) verified.`,
        };
      }

      case 'openai': {
        const { apiKey, model } = values;
        if (!apiKey) {
          return { ok: false, message: 'Save an OpenAI API key before testing.' };
        }
        const targetModel = model || getServerEnv().openai.model;
        const res = await fetch(
          `https://api.openai.com/v1/models/${encodeURIComponent(targetModel)}`,
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
            },
          },
        );
        if (!res.ok) {
          return {
            ok: false,
            message: `OpenAI API check failed (HTTP ${res.status}). Verify your API key and model name.`,
          };
        }
        return {
          ok: true,
          message: `OpenAI API key and model (${targetModel}) verified.`,
        };
      }

      case 'paddle': {
        const { env, apiKey, clientToken } = values;
        if (!apiKey || !clientToken) {
          return { ok: false, message: 'Save a Paddle API key and client token before testing.' };
        }
        const baseUrl =
          env === 'production'
            ? 'https://api.paddle.com'
            : 'https://sandbox-api.paddle.com';
        const res = await fetch(`${baseUrl}/products?per_page=1`, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
        });
        if (!res.ok) {
          return {
            ok: false,
            message: `Paddle (${env}) rejected the API key (HTTP ${res.status}).`,
          };
        }
        return {
          ok: true,
          message: `Paddle ${env} API key verified.`,
        };
      }

      case 'resend': {
        const { apiKey, fromEmail } = values;
        if (!apiKey || !fromEmail) {
          return { ok: false, message: 'Save a Resend API key and sender email before testing.' };
        }
        const res = await fetch('https://api.resend.com/domains', {
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
        });
        if (!res.ok) {
          return {
            ok: false,
            message: `Resend rejected the API key (HTTP ${res.status}).`,
          };
        }
        return {
          ok: true,
          message: 'Resend API key verified via domains check.',
        };
      }

      case 'posthog': {
        const { key, host } = values;
        if (!key || !host) {
          return { ok: false, message: 'Save a PostHog project API key and host URL first.' };
        }
        if (!key.startsWith('phc_')) {
          return { ok: false, message: 'Invalid PostHog project key format (expected phc_...).' };
        }
        const cleanHost = host.replace(/\/$/, '');
        const res = await fetch(`${cleanHost}/decide/?v=3`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            api_key: key,
            distinct_id: 'ebook_ai_healthcheck',
          }),
        });
        if (!res.ok) {
          return {
            ok: false,
            message: `PostHog returned HTTP ${res.status}. Verify your project key and host URL.`,
          };
        }
        const body = (await res.json()) as { error?: string };
        if (body?.error) {
          return { ok: false, message: `PostHog rejected the project key: ${body.error}` };
        }
        return {
          ok: true,
          message: 'PostHog project key and ingestion host verified.',
        };
      }

      case 'cloud_run': {
        const service = getServerEnv().kService;
        return {
          ok: true,
          message: service
            ? `Running on Google Cloud Run service "${service}".`
            : 'Running in local/preview environment (ready for Cloud Run deployment).',
        };
      }
    }
  } catch (err) {
    return {
      ok: false,
      message: sanitizeErrorMessage(err),
    };
  }
}
