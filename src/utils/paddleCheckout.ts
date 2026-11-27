import type { PlanTierId } from '../types';

const PENDING_PLAN_STORAGE_KEY = 'ebook_ai_pending_plan';

export function isPlanTierId(value: string | null | undefined): value is PlanTierId {
  return value === 'starter' || value === 'pro' || value === 'studio';
}

export function normalizePlanTier(value: string | null | undefined): PlanTierId | null {
  if (!value) return null;
  const lower = value.trim().toLowerCase();
  if (lower === 'starter' || lower === 'pro' || lower === 'studio') {
    return lower;
  }
  return null;
}

export function setPendingCheckoutTier(tier: PlanTierId | null): void {
  try {
    if (!tier) {
      sessionStorage.removeItem(PENDING_PLAN_STORAGE_KEY);
    } else {
      sessionStorage.setItem(PENDING_PLAN_STORAGE_KEY, tier);
    }
  } catch {
    // Ignore storage unavailability
  }
}

export function getPendingCheckoutTier(): PlanTierId | null {
  try {
    return normalizePlanTier(sessionStorage.getItem(PENDING_PLAN_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function consumePendingCheckoutTier(): PlanTierId | null {
  const tier = getPendingCheckoutTier();
  setPendingCheckoutTier(null);
  return tier;
}

declare global {
  interface Window {
    Paddle?: {
      Environment?: { set?: (env: 'sandbox' | 'production') => void };
      Initialize?: (opts: { token: string }) => void;
      Checkout?: {
        open?: (opts: {
          transactionId: string;
          customer?: { email?: string };
          settings?: {
            displayMode?: 'overlay' | 'inline';
            theme?: 'light' | 'dark';
            successUrl?: string;
          };
        }) => void;
      };
    };
  }
}

let paddleScriptPromise: Promise<boolean> | null = null;

/**
 * Lazily loads Paddle.js v2 script only when Paddle checkout is actually invoked
 * with an active client token.
 */
async function ensurePaddleJsLoaded(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.Paddle?.Checkout?.open) return true;
  if (paddleScriptPromise) return paddleScriptPromise;

  paddleScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://cdn.paddle.com/paddle/v2/paddle.js"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Paddle)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Paddle));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return paddleScriptPromise;
}

export async function launchPaddleCheckout(params: {
  transactionId: string;
  checkoutUrl?: string;
  paddleEnv?: 'sandbox' | 'production' | null;
  clientToken?: string | null;
  customerEmail?: string | null;
  successUrl?: string;
}): Promise<'overlay' | 'redirect' | 'none'> {
  if (params.checkoutUrl) {
    window.location.assign(params.checkoutUrl);
    return 'redirect';
  }

  if (params.clientToken && params.transactionId) {
    const loaded = await ensurePaddleJsLoaded();
    if (loaded && window.Paddle?.Initialize && window.Paddle?.Checkout?.open) {
      if (params.paddleEnv === 'sandbox' && window.Paddle.Environment?.set) {
        window.Paddle.Environment.set('sandbox');
      }
      window.Paddle.Initialize({ token: params.clientToken });
      window.Paddle.Checkout.open({
        transactionId: params.transactionId,
        ...(params.customerEmail ? { customer: { email: params.customerEmail } } : {}),
        settings: {
          displayMode: 'overlay',
          theme: 'light',
          ...(params.successUrl ? { successUrl: params.successUrl } : {}),
        },
      });
      return 'overlay';
    }
  }

  return 'none';
}
