import fs from 'fs';
import path from 'path';
import { getServerEnv } from '../config/env.js';
import { getEffectiveSupabaseConfig, resolveProviderValues } from '../integrationsStore.js';

export type SubscriptionPlanTier = 'free' | 'starter' | 'pro' | 'studio';

export const PLAN_MONTHLY_CREDITS: Record<'starter' | 'pro' | 'studio', number> = {
  starter: 30,
  pro: 120,
  studio: 500,
};

export interface CreditEntitlementView {
  balance: number;
  hasActiveSubscription: boolean;
  planTier: SubscriptionPlanTier;
  billingEnabled: boolean;
}

interface LocalWallet {
  balance: number;
  lifetimeGranted: number;
  updatedAt: string;
}

interface LocalSubscription {
  userId: string;
  paddleSubscriptionId: string | null;
  planTier: SubscriptionPlanTier;
  status: string;
  currentPeriodEnd: string | null;
  updatedAt: string;
}

interface LocalPaymentTx {
  paddleTransactionId: string;
  userId: string | null;
  amountCents: number | null;
  currency: string | null;
  status: string;
  createdAt: string;
}

interface LocalLedgerEntry {
  id: string;
  userId: string;
  delta: number;
  reason: string;
  referenceId: string | null;
  createdAt: string;
}

interface LocalLedgerFile {
  wallets: Record<string, LocalWallet>;
  ledger: LocalLedgerEntry[];
  subscriptions?: Record<string, LocalSubscription>;
  paymentTransactions?: LocalPaymentTx[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const LOCAL_LEDGER_PATH = path.join(DATA_DIR, 'credit_ledger.json');

function readLocalLedger(): LocalLedgerFile {
  if (!fs.existsSync(LOCAL_LEDGER_PATH)) {
    return { wallets: {}, ledger: [], subscriptions: {}, paymentTransactions: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(LOCAL_LEDGER_PATH, 'utf8')) as LocalLedgerFile;
    return {
      wallets: parsed.wallets ?? {},
      ledger: parsed.ledger ?? [],
      subscriptions: parsed.subscriptions ?? {},
      paymentTransactions: parsed.paymentTransactions ?? [],
    };
  } catch {
    return { wallets: {}, ledger: [], subscriptions: {}, paymentTransactions: [] };
  }
}

function writeLocalLedger(data: LocalLedgerFile): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(LOCAL_LEDGER_PATH, JSON.stringify(data, null, 2), { mode: 0o600 });
}

function getSupabaseServiceClient() {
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

/**
 * Server-side entitlement & credit ledger enforcement.
 * Enforces DEFAULT_FREE_GENERATIONS until a paid Paddle subscription is activated.
 */
export async function getUserEntitlement(userId: string): Promise<CreditEntitlementView> {
  const env = getServerEnv();
  const paddle = await resolveProviderValues('paddle');
  const billingEnabled = paddle.configStatus === 'enabled';
  const supa = getSupabaseServiceClient();

  if (supa) {
    try {
      let hasActiveSubscription = false;
      let planTier: SubscriptionPlanTier = 'free';

      const subRes = await fetch(
        `${supa.url}/rest/v1/subscriptions?user_id=eq.${encodeURIComponent(userId)}&status=eq.active&select=plan_tier`,
        { headers: supa.headers },
      );
      if (subRes.ok) {
        const rows = (await subRes.json()) as Array<{ plan_tier?: SubscriptionPlanTier }>;
        if (rows[0]?.plan_tier) {
          hasActiveSubscription = true;
          planTier = rows[0].plan_tier;
        }
      }

      const walletRes = await fetch(
        `${supa.url}/rest/v1/credit_wallets?user_id=eq.${encodeURIComponent(userId)}&select=balance,lifetime_granted`,
        { headers: supa.headers },
      );
      if (walletRes.ok) {
        const wallets = (await walletRes.json()) as Array<{
          balance: number;
          lifetime_granted: number;
        }>;
        if (wallets.length > 0) {
          return {
            balance: wallets[0].balance,
            hasActiveSubscription,
            planTier,
            billingEnabled,
          };
        }

        const initialGrant = env.defaultFreeGenerations;
        await fetch(`${supa.url}/rest/v1/credit_wallets`, {
          method: 'POST',
          headers: { ...supa.headers, Prefer: 'resolution=ignore-duplicates' },
          body: JSON.stringify({
            user_id: userId,
            balance: initialGrant,
            lifetime_granted: initialGrant,
          }),
        });
        await fetch(`${supa.url}/rest/v1/credit_ledger`, {
          method: 'POST',
          headers: supa.headers,
          body: JSON.stringify({
            user_id: userId,
            delta: initialGrant,
            reason: 'default_free_generations_grant',
            reference_id: null,
          }),
        });

        return {
          balance: initialGrant,
          hasActiveSubscription,
          planTier,
          billingEnabled,
        };
      }
    } catch {
      // Fall through to local ledger if migrations aren't applied yet
    }
  }

  const store = readLocalLedger();
  if (!store.wallets[userId]) {
    const initialGrant = env.defaultFreeGenerations;
    const now = new Date().toISOString();
    store.wallets[userId] = {
      balance: initialGrant,
      lifetimeGranted: initialGrant,
      updatedAt: now,
    };
    store.ledger.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      userId,
      delta: initialGrant,
      reason: 'default_free_generations_grant',
      referenceId: null,
      createdAt: now,
    });
    writeLocalLedger(store);
  }

  const localSub = store.subscriptions?.[userId];
  const hasActiveSubscription = Boolean(localSub && localSub.status === 'active');

  return {
    balance: store.wallets[userId].balance,
    hasActiveSubscription,
    planTier: hasActiveSubscription ? localSub!.planTier : 'free',
    billingEnabled,
  };
}

export async function consumeGenerationCredit(
  userId: string,
  reason: string,
  referenceId: string | null,
): Promise<{ ok: true; remainingBalance: number } | { ok: false; error: string }> {
  const entitlement = await getUserEntitlement(userId);
  if (entitlement.balance < 1) {
    return {
      ok: false,
      error: entitlement.billingEnabled
        ? 'Your generation credits are exhausted. Upgrade your plan to continue generating.'
        : 'You have reached the included launch generation allowance.',
    };
  }

  const nextBalance = entitlement.balance - 1;
  const supa = getSupabaseServiceClient();

  if (supa) {
    try {
      const updateRes = await fetch(
        `${supa.url}/rest/v1/credit_wallets?user_id=eq.${encodeURIComponent(userId)}&balance=gte.1`,
        {
          method: 'PATCH',
          headers: { ...supa.headers, Prefer: 'return=representation' },
          body: JSON.stringify({
            balance: nextBalance,
            updated_at: new Date().toISOString(),
          }),
        },
      );
      if (updateRes.ok) {
        const updatedRows = (await updateRes.json()) as Array<{ balance: number }>;
        if (updatedRows.length === 0) {
          return {
            ok: false,
            error: 'You have reached the included launch generation allowance.',
          };
        }
        await fetch(`${supa.url}/rest/v1/credit_ledger`, {
          method: 'POST',
          headers: supa.headers,
          body: JSON.stringify({
            user_id: userId,
            delta: -1,
            reason,
            reference_id: referenceId,
          }),
        });
        return { ok: true, remainingBalance: updatedRows[0].balance };
      }
    } catch {
      // Fall back to local ledger
    }
  }

  const store = readLocalLedger();
  const wallet = store.wallets[userId];
  if (!wallet || wallet.balance < 1) {
    return {
      ok: false,
      error: 'You have reached the included launch generation allowance.',
    };
  }
  wallet.balance -= 1;
  wallet.updatedAt = new Date().toISOString();
  store.ledger.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    userId,
    delta: -1,
    reason,
    referenceId,
    createdAt: wallet.updatedAt,
  });
  writeLocalLedger(store);
  return { ok: true, remainingBalance: wallet.balance };
}

export async function refundGenerationCredit(
  userId: string,
  reason: string,
  referenceId: string | null,
): Promise<void> {
  const entitlement = await getUserEntitlement(userId);
  const supa = getSupabaseServiceClient();
  const now = new Date().toISOString();

  if (supa) {
    try {
      await fetch(`${supa.url}/rest/v1/credit_wallets?user_id=eq.${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        headers: supa.headers,
        body: JSON.stringify({
          balance: entitlement.balance + 1,
          updated_at: now,
        }),
      });
      await fetch(`${supa.url}/rest/v1/credit_ledger`, {
        method: 'POST',
        headers: supa.headers,
        body: JSON.stringify({
          user_id: userId,
          delta: 1,
          reason,
          reference_id: referenceId,
        }),
      });
      return;
    } catch {
      // Fall back to local ledger
    }
  }

  const store = readLocalLedger();
  const wallet = store.wallets[userId];
  if (!wallet) return;
  wallet.balance += 1;
  wallet.updatedAt = now;
  store.ledger.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    userId,
    delta: 1,
    reason,
    referenceId,
    createdAt: now,
  });
  writeLocalLedger(store);
}

/**
 * Applies a verified Paddle webhook event to subscriptions, payment_transactions,
 * credit_wallets, and credit_ledger idempotently.
 */
export async function applyPaddleWebhookEvent(params: {
  eventType: string;
  userId: string | null;
  planTier: 'starter' | 'pro' | 'studio' | null;
  paddleSubscriptionId: string | null;
  paddleTransactionId: string | null;
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  amountCents: number | null;
  currency: string | null;
  rawEvent: unknown;
}): Promise<{ applied: boolean; creditedAmount: number }> {
  const now = new Date().toISOString();
  const supa = getSupabaseServiceClient();
  let creditedAmount = 0;

  const isCompletedTx = params.eventType === 'transaction.completed';
  const isSubEvent =
    params.eventType === 'subscription.created' ||
    params.eventType === 'subscription.activated' ||
    params.eventType === 'subscription.updated' ||
    params.eventType === 'subscription.canceled' ||
    params.eventType === 'subscription.past_due';

  if (supa) {
    try {
      if (params.paddleTransactionId) {
        await fetch(`${supa.url}/rest/v1/payment_transactions`, {
          method: 'POST',
          headers: { ...supa.headers, Prefer: 'resolution=ignore-duplicates' },
          body: JSON.stringify({
            user_id: params.userId,
            paddle_transaction_id: params.paddleTransactionId,
            amount_cents: params.amountCents,
            currency: params.currency,
            status: isCompletedTx ? 'completed' : params.eventType,
            raw_event: params.rawEvent,
          }),
        });
      }

      if (params.userId && isSubEvent && params.paddleSubscriptionId) {
        const mappedStatus =
          params.eventType === 'subscription.canceled'
            ? 'canceled'
            : params.subscriptionStatus || 'active';

        await fetch(`${supa.url}/rest/v1/subscriptions?on_conflict=paddle_subscription_id`, {
          method: 'POST',
          headers: { ...supa.headers, Prefer: 'resolution=merge-duplicates' },
          body: JSON.stringify({
            user_id: params.userId,
            paddle_subscription_id: params.paddleSubscriptionId,
            plan_tier: params.planTier ?? 'starter',
            status: mappedStatus,
            current_period_end: params.currentPeriodEnd,
            updated_at: now,
          }),
        });
      }

      if (isCompletedTx && params.userId && params.planTier) {
        const referenceId = params.paddleTransactionId || params.paddleSubscriptionId;
        let alreadyCredited = false;
        if (referenceId) {
          const checkRes = await fetch(
            `${supa.url}/rest/v1/credit_ledger?user_id=eq.${encodeURIComponent(params.userId)}&reference_id=eq.${encodeURIComponent(referenceId)}&select=id`,
            { headers: supa.headers },
          );
          if (checkRes.ok) {
            const existing = (await checkRes.json()) as Array<{ id: string }>;
            alreadyCredited = existing.length > 0;
          }
        }

        if (!alreadyCredited) {
          const current = await getUserEntitlement(params.userId);
          creditedAmount = PLAN_MONTHLY_CREDITS[params.planTier];
          await fetch(`${supa.url}/rest/v1/credit_wallets?user_id=eq.${encodeURIComponent(params.userId)}`, {
            method: 'PATCH',
            headers: supa.headers,
            body: JSON.stringify({
              balance: current.balance + creditedAmount,
              lifetime_granted: current.balance + creditedAmount,
              updated_at: now,
            }),
          });
          await fetch(`${supa.url}/rest/v1/credit_ledger`, {
            method: 'POST',
            headers: supa.headers,
            body: JSON.stringify({
              user_id: params.userId,
              delta: creditedAmount,
              reason: `paddle_${params.planTier}_grant`,
              reference_id: referenceId,
            }),
          });
          if (params.paddleSubscriptionId) {
            await fetch(`${supa.url}/rest/v1/subscriptions?on_conflict=paddle_subscription_id`, {
              method: 'POST',
              headers: { ...supa.headers, Prefer: 'resolution=merge-duplicates' },
              body: JSON.stringify({
                user_id: params.userId,
                paddle_subscription_id: params.paddleSubscriptionId,
                plan_tier: params.planTier,
                status: 'active',
                current_period_end: params.currentPeriodEnd,
                updated_at: now,
              }),
            });
          }
        }
      }

      return { applied: true, creditedAmount };
    } catch {
      // Fall back to local persistence
    }
  }

  const store = readLocalLedger();
  if (!store.subscriptions) store.subscriptions = {};
  if (!store.paymentTransactions) store.paymentTransactions = [];

  if (
    params.paddleTransactionId &&
    !store.paymentTransactions.some((t) => t.paddleTransactionId === params.paddleTransactionId)
  ) {
    store.paymentTransactions.unshift({
      paddleTransactionId: params.paddleTransactionId,
      userId: params.userId,
      amountCents: params.amountCents,
      currency: params.currency,
      status: isCompletedTx ? 'completed' : params.eventType,
      createdAt: now,
    });
  }

  if (params.userId && (isSubEvent || (isCompletedTx && params.planTier))) {
    const existingSub = store.subscriptions[params.userId];
    store.subscriptions[params.userId] = {
      userId: params.userId,
      paddleSubscriptionId: params.paddleSubscriptionId ?? existingSub?.paddleSubscriptionId ?? null,
      planTier: params.planTier ?? existingSub?.planTier ?? 'starter',
      status:
        params.eventType === 'subscription.canceled'
          ? 'canceled'
          : params.subscriptionStatus ?? 'active',
      currentPeriodEnd: params.currentPeriodEnd ?? existingSub?.currentPeriodEnd ?? null,
      updatedAt: now,
    };
  }

  if (isCompletedTx && params.userId && params.planTier) {
    const referenceId = params.paddleTransactionId || params.paddleSubscriptionId;
    const alreadyCredited = Boolean(
      referenceId &&
        store.ledger.some(
          (entry) => entry.userId === params.userId && entry.referenceId === referenceId,
        ),
    );
    if (!alreadyCredited) {
      if (!store.wallets[params.userId]) {
        const initialGrant = getServerEnv().defaultFreeGenerations;
        store.wallets[params.userId] = {
          balance: initialGrant,
          lifetimeGranted: initialGrant,
          updatedAt: now,
        };
      }
      creditedAmount = PLAN_MONTHLY_CREDITS[params.planTier];
      store.wallets[params.userId].balance += creditedAmount;
      store.wallets[params.userId].lifetimeGranted += creditedAmount;
      store.wallets[params.userId].updatedAt = now;
      store.ledger.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        userId: params.userId,
        delta: creditedAmount,
        reason: `paddle_${params.planTier}_grant`,
        referenceId,
        createdAt: now,
      });
    }
  }

  writeLocalLedger(store);
  return { applied: true, creditedAmount };
}
