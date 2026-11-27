import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Check, CreditCard, Loader2, Plug } from 'lucide-react';
import type { AppRoute, NavigateOptions, PlanTierId } from '../../types';
import { apiFetch } from '../../utils/apiFetch';
import { launchPaddleCheckout, normalizePlanTier } from '../../utils/paddleCheckout';

interface UpgradePageProps {
  authenticated: boolean;
  paddleEnabled: boolean;
  paddleEnv?: 'sandbox' | 'production' | null;
  paddleClientToken?: string | null;
  userEmail?: string | null;
  canManageIntegrations?: boolean;
  onOpenPaddleSetup?: () => void;
  onNavigate?: (to: AppRoute, options?: NavigateOptions) => void;
}

interface EntitlementSummary {
  balance: number;
  hasActiveSubscription: boolean;
  planTier: 'free' | PlanTierId;
  billingEnabled: boolean;
}

const UPGRADE_TIERS = [
  {
    id: 'starter' as const,
    name: 'Starter',
    price: '$20',
    period: '/month',
    description: 'For first-time authors testing ideas and creating short books.',
    recommended: false,
    ctaLabel: 'Continue to Starter Checkout',
    features: [
      'Monthly credit allowance (30 credits/mo)',
      'Chapter-by-chapter continuity planning',
      'Reference file & image attachments',
      'EPUB, Print-PDF, DOCX & Markdown export',
    ],
  },
  {
    id: 'pro' as const,
    name: 'Pro',
    price: '$39',
    period: '/month',
    description: 'For regular creators writing illustrated and full-length books.',
    recommended: true,
    ctaLabel: 'Continue to Pro Checkout',
    features: [
      'Expanded monthly allowance (120 credits/mo)',
      'Deep chapter continuity & cover concepts',
      'Extended reference context & style memory',
      'EPUB, Print-PDF, DOCX & Markdown export',
    ],
  },
  {
    id: 'studio' as const,
    name: 'Studio',
    price: '$79',
    period: '/month',
    description: 'For independent publishers, educators, and multi-title workflows.',
    recommended: false,
    ctaLabel: 'Continue to Studio Checkout',
    features: [
      'High-volume monthly allowance (500 credits/mo)',
      'Print-ready 6x9, 8.5x11 & A4 book layouts',
      'Multi-book workspace organization',
      'Priority Dual-AI generation workflow',
    ],
  },
];

export function UpgradePage({
  authenticated,
  paddleEnabled,
  paddleEnv = null,
  paddleClientToken = null,
  userEmail = null,
  canManageIntegrations = false,
  onOpenPaddleSetup,
  onNavigate,
}: UpgradePageProps) {
  const [loadingTier, setLoadingTier] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [entitlement, setEntitlement] = useState<EntitlementSummary | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<PlanTierId | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return normalizePlanTier(params.get('plan'));
  });
  const [autoCheckoutRan, setAutoCheckoutRan] = useState(false);

  const loadEntitlement = useCallback(async () => {
    if (!authenticated) {
      setEntitlement(null);
      return;
    }
    try {
      const res = await apiFetch('/api/credits');
      if (res.ok) {
        const data = (await res.json()) as EntitlementSummary;
        setEntitlement(data);
      }
    } catch {
      // Non-blocking
    }
  }, [authenticated]);

  useEffect(() => {
    void loadEntitlement();
  }, [loadEntitlement]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const planParam = normalizePlanTier(params.get('plan'));
    if (planParam) setSelectedPlan(planParam);

    if (params.get('checkout_status') === 'success') {
      const label = planParam ? `${planParam.charAt(0).toUpperCase()}${planParam.slice(1)}` : 'Paid';
      setStatusNotice(
        `Checkout submitted for the ${label} plan. Credits and subscription status update as soon as the Paddle webhook confirms payment.`,
      );
      void loadEntitlement();
    }
  }, [loadEntitlement]);

  const handleSelectPlan = useCallback(
    async (tierId: PlanTierId) => {
      setSelectedPlan(tierId);
      setErrorMsg(null);
      setStatusNotice(null);

      if (!authenticated) {
        onNavigate?.('/signup', {
          selectedPlan: tierId,
          query: `?plan=${encodeURIComponent(tierId)}`,
        });
        return;
      }

      if (!paddleEnabled) {
        setErrorMsg(
          'Paddle billing credentials are not connected yet. Add your Paddle Client Token, API Key, Webhook Secret, and Price IDs to activate live checkout.',
        );
        return;
      }

      setLoadingTier(tierId);
      try {
        const res = await apiFetch('/api/billing/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ tier: tierId }),
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || 'Unable to start checkout.');
          return;
        }

        const launched = await launchPaddleCheckout({
          transactionId: data.transactionId,
          checkoutUrl: data.checkoutUrl,
          paddleEnv: data.paddleEnv ?? paddleEnv,
          clientToken: data.clientToken ?? paddleClientToken,
          customerEmail: userEmail,
          successUrl: `${window.location.origin}/app/upgrade?plan=${encodeURIComponent(tierId)}&checkout_status=success`,
        });

        if (launched === 'overlay') {
          setStatusNotice(`Paddle checkout opened for transaction ${data.transactionId}.`);
        } else if (launched === 'none') {
          setStatusNotice(
            `Checkout transaction created (${data.transactionId}). Configure a Default Payment Link in Paddle Dashboard to host browser redirects.`,
          );
        }
      } catch {
        setErrorMsg('Network error starting checkout.');
      } finally {
        setLoadingTier(null);
      }
    },
    [authenticated, paddleEnabled, paddleEnv, paddleClientToken, userEmail, onNavigate],
  );

  // Auto-open checkout when returning from /signup?plan=pro or /login?plan=pro
  useEffect(() => {
    if (typeof window === 'undefined' || autoCheckoutRan) return;
    if (!authenticated || !paddleEnabled) return;
    const params = new URLSearchParams(window.location.search);
    const shouldAuto = params.get('checkout') === '1';
    const planParam = normalizePlanTier(params.get('plan'));
    if (shouldAuto && planParam) {
      setAutoCheckoutRan(true);
      const cleanSearch = `?plan=${encodeURIComponent(planParam)}`;
      window.history.replaceState({}, '', `${window.location.pathname}${cleanSearch}`);
      void handleSelectPlan(planParam);
    }
  }, [authenticated, paddleEnabled, autoCheckoutRan, handleSelectPlan]);

  return (
    <div className="mx-auto max-w-[1040px] px-5 py-10 sm:px-8 sm:py-12">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8E8E8] pb-6 dark:border-[#262628]">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5]">
            Upgrade & Checkout
          </h1>
          <p className="mt-1.5 text-[15px] text-[#6B6B6B] dark:text-[#A1A1AA]">
            Select a plan to proceed directly to payment checkout for your Ebook AI workspace.
          </p>
        </div>

        {entitlement && (
          <div className="flex items-center gap-3 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-2.5 text-[13px] dark:border-[#262628] dark:bg-[#141416]">
            <CreditCard className="h-4 w-4 text-[#0A0A0A] dark:text-[#F5F5F5]" aria-hidden="true" />
            <div>
              <span className="font-semibold capitalize text-[#0A0A0A] dark:text-[#F5F5F5]">
                {entitlement.planTier} Plan
              </span>
              <span className="mx-2 text-[#8C8C8C]">·</span>
              <span className="tabular-nums text-[#6B6B6B] dark:text-[#A1A1AA]">
                {entitlement.balance} credits remaining
              </span>
            </div>
          </div>
        )}
      </header>

      {!paddleEnabled && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] px-5 py-4 dark:border-[#262628] dark:bg-[#141416]">
          <div className="max-w-[640px] text-[13px] leading-[1.6] text-[#0A0A0A] dark:text-[#F5F5F5]">
            <p className="font-semibold">Payment checkout awaits Paddle credentials</p>
            <p className="mt-0.5 text-[#6B6B6B] dark:text-[#A1A1AA]">
              Connect Paddle Environment, Client Token, API Key, Webhook Secret, and Starter/Pro/Studio Price IDs to open live checkout for subscribers.
            </p>
          </div>
          {canManageIntegrations && onOpenPaddleSetup && (
            <button
              type="button"
              onClick={onOpenPaddleSetup}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-5 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
            >
              <Plug className="h-3.5 w-3.5" />
              <span>Connect Paddle Billing</span>
            </button>
          )}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="mt-6 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] px-5 py-4 text-[14px] font-medium text-[#991B1B] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F87171]"
        >
          {errorMsg}
        </div>
      )}

      {statusNotice && (
        <div className="mt-6 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] px-5 py-4 text-[14px] text-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]">
          {statusNotice}
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-stretch">
        {UPGRADE_TIERS.map((tier) => {
          const isSelected = selectedPlan === tier.id;
          const isCurrentPlan =
            entitlement?.hasActiveSubscription && entitlement.planTier === tier.id;

          return (
            <div
              key={tier.id}
              className={`flex flex-col justify-between rounded-[20px] bg-white p-7 dark:bg-[#141416] ${
                isSelected || (!selectedPlan && tier.recommended)
                  ? 'border-2 border-[#0A0A0A] shadow-[0_12px_36px_rgba(10,10,10,0.07)] dark:border-[#F5F5F5]'
                  : 'border border-[#E8E8E8] dark:border-[#262628]'
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-[20px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                    {tier.name}
                  </h2>
                  {isCurrentPlan ? (
                    <span className="rounded-md bg-[#0A0A0A] px-2.5 py-0.5 text-[12px] font-semibold text-white dark:bg-[#F5F5F5] dark:text-[#0A0A0A]">
                      Active
                    </span>
                  ) : isSelected ? (
                    <span className="rounded-md bg-[#F4F4F4] px-2.5 py-0.5 text-[12px] font-semibold text-[#0A0A0A] dark:bg-[#1E1E22] dark:text-[#F5F5F5]">
                      Selected
                    </span>
                  ) : tier.recommended ? (
                    <span className="rounded-md bg-[#F4F4F4] px-2.5 py-0.5 text-[12px] font-semibold text-[#0A0A0A] dark:bg-[#1E1E22] dark:text-[#F5F5F5]">
                      Recommended
                    </span>
                  ) : null}
                </div>

                <div className="mt-5 flex items-baseline gap-1">
                  <span className="font-display tabular-nums text-[38px] font-extrabold leading-none tracking-[-0.03em] text-[#0A0A0A] dark:text-[#F5F5F5]">
                    {tier.price}
                  </span>
                  <span className="text-[15px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {tier.period}
                  </span>
                </div>

                <p className="mt-4 text-[14px] leading-[1.6] text-[#6B6B6B] dark:text-[#A1A1AA]">
                  {tier.description}
                </p>

                <ul className="mt-6 space-y-3 border-t border-[#E8E8E8] pt-6 dark:border-[#262628]">
                  {tier.features.map((feat) => (
                    <li
                      key={feat}
                      className="flex items-start gap-2.5 text-[14px] text-[#0A0A0A] dark:text-[#E5E5E5]"
                    >
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#0A0A0A] dark:text-[#F5F5F5]"
                        strokeWidth={2.2}
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8">
                <button
                  type="button"
                  disabled={loadingTier === tier.id}
                  onClick={() => handleSelectPlan(tier.id)}
                  className={`flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-[14px] font-semibold transition-all duration-150 ${
                    paddleEnabled || !authenticated
                      ? 'bg-[#0A0A0A] text-white hover:-translate-y-0.5 hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]'
                      : 'border border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#FAFAFA] dark:border-[#F5F5F5] dark:bg-[#1A1A1D] dark:text-[#F5F5F5]'
                  }`}
                >
                  {loadingTier === tier.id && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>
                    {loadingTier === tier.id
                      ? 'Opening Checkout...'
                      : !authenticated
                        ? `Sign up for ${tier.name}`
                        : paddleEnabled
                          ? tier.ctaLabel
                          : 'Billing not connected yet'}
                  </span>
                  {loadingTier !== tier.id && (
                    <ArrowRight className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <section className="mt-10 rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416]">
        <h2 className="font-display text-[16px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
          How credits & billing work
        </h2>
        <p className="mt-2 text-[14px] leading-[1.65] text-[#6B6B6B] dark:text-[#A1A1AA]">
          While billing is disconnected, accounts run on the server-configured default generation allowance so you can plan, write, edit, and export books without subscribing first. When Paddle billing is connected, clicking any plan opens checkout and automatically credits your wallet via verified webhook events.
        </p>
      </section>
    </div>
  );
}
