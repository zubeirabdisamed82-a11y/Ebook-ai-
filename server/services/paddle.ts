import crypto from 'crypto';
import { resolveProviderValues } from '../integrationsStore.js';

export type PlanTierId = 'starter' | 'pro' | 'studio';

/**
 * Creates a Paddle Billing v2 checkout transaction and returns both the transaction ID
 * (for Paddle.js overlay checkout) and hosted checkoutUrl (when configured).
 */
export async function createPaddleCheckoutTransaction(params: {
  userId: string;
  userEmail: string;
  tier: PlanTierId;
  appOrigin?: string;
}): Promise<
  | {
      ok: true;
      transactionId: string;
      checkoutUrl?: string;
      paddleEnv: 'sandbox' | 'production';
      clientToken: string;
    }
  | { ok: false; statusCode: number; error: string }
> {
  const { values, configStatus } = await resolveProviderValues('paddle');
  if (configStatus !== 'enabled') {
    return {
      ok: false,
      statusCode: 503,
      error: 'Billing is not connected yet. Configure Paddle credentials in Integrations first.',
    };
  }

  const priceMap: Record<PlanTierId, string> = {
    starter: values.priceStarter,
    pro: values.pricePro,
    studio: values.priceStudio,
  };
  const priceId = priceMap[params.tier];
  if (!priceId) {
    return { ok: false, statusCode: 400, error: 'Selected plan price ID is not configured.' };
  }

  const paddleEnv = values.env === 'production' ? 'production' : 'sandbox';
  const baseUrl =
    paddleEnv === 'production' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';

  const cleanOrigin = params.appOrigin?.replace(/\/$/, '');
  const payload: Record<string, unknown> = {
    items: [{ price_id: priceId, quantity: 1 }],
    custom_data: {
      user_id: params.userId,
      user_email: params.userEmail,
      plan_tier: params.tier,
    },
  };
  if (cleanOrigin) {
    payload.checkout = {
      url: `${cleanOrigin}/app/upgrade?plan=${encodeURIComponent(params.tier)}&checkout_status=success`,
    };
  }

  const res = await fetch(`${baseUrl}/transactions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${values.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({})) as {
      error?: { detail?: string };
    };
    const detail = errBody.error?.detail ? `: ${errBody.error.detail}` : '';
    return {
      ok: false,
      statusCode: 502,
      error: `Paddle rejected checkout creation (HTTP ${res.status})${detail}`,
    };
  }

  const body = (await res.json()) as {
    data?: { id?: string; checkout?: { url?: string } };
  };
  return {
    ok: true,
    transactionId: body.data?.id ?? '',
    checkoutUrl: body.data?.checkout?.url,
    paddleEnv,
    clientToken: values.clientToken,
  };
}

export async function resolvePlanTierFromPriceIds(
  priceIds: string[],
): Promise<PlanTierId | null> {
  const { values } = await resolveProviderValues('paddle');
  for (const pid of priceIds) {
    if (pid && pid === values.priceStudio) return 'studio';
    if (pid && pid === values.pricePro) return 'pro';
    if (pid && pid === values.priceStarter) return 'starter';
  }
  return null;
}

export function verifyPaddleSignatureHeader(
  rawBody: string,
  signatureHeader: string,
  webhookSecret: string,
): boolean {
  try {
    const parts = Object.fromEntries(
      signatureHeader.split(';').map((part) => {
        const [k, v] = part.split('=');
        return [k?.trim(), v?.trim()];
      }),
    );
    const ts = parts.ts;
    const h1 = parts.h1;
    if (!ts || !h1) return false;

    const signedPayload = `${ts}:${rawBody}`;
    const expected = crypto
      .createHmac('sha256', webhookSecret)
      .update(signedPayload)
      .digest('hex');

    const a = Buffer.from(h1, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
