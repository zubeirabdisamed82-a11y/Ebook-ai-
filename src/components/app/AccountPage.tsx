import { useEffect, useState } from 'react';
import { ArrowRight, LogOut, Settings, User } from 'lucide-react';
import type { AppRoute, SafeSessionInfo } from '../../types';
import { apiFetch } from '../../utils/apiFetch';

interface AccountPageProps {
  session: SafeSessionInfo;
  onLogout: () => Promise<void>;
  onNavigate: (to: AppRoute) => void;
}

interface CreditEntitlement {
  balance: number;
  hasActiveSubscription: boolean;
  planTier: 'free' | 'starter' | 'pro' | 'studio';
  billingEnabled: boolean;
}

function getEmailInitial(email: string | null): string {
  const first = (email || 'U').trim().charAt(0);
  return (first || 'U').toUpperCase();
}

export function AccountPage({
  session,
  onLogout,
  onNavigate,
}: AccountPageProps) {
  const [entitlement, setEntitlement] = useState<CreditEntitlement | null>(null);

  useEffect(() => {
    if (!session.authenticated) {
      setEntitlement(null);
      return;
    }
    let active = true;
    apiFetch('/api/credits')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CreditEntitlement | null) => {
        if (active && data) setEntitlement(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session.authenticated]);

  const providerLabel = session.authenticated
    ? 'Email Code & Password (Clerk)'
    : 'Not signed in';

  const planDisplay = entitlement
    ? entitlement.hasActiveSubscription
      ? `${entitlement.planTier.charAt(0).toUpperCase()}${entitlement.planTier.slice(1)} Plan`
      : 'Free Launch Allowance'
    : session.authenticated
      ? 'Loading...'
      : 'Not signed in';

  return (
    <div className="mx-auto max-w-[760px] px-5 py-10 sm:px-8 sm:py-12">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8E8E8] pb-6 dark:border-[#262628]">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5]">
            Account
          </h1>
          <p className="mt-1.5 text-[15px] text-[#6B6B6B] dark:text-[#A1A1AA]">
            Profile overview, connected authentication provider, and current generation allowance.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('/app/settings')}
          className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#E8E8E8] bg-white px-4 py-2 text-[13px] font-semibold text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5]"
        >
          <Settings className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          <span>Open Settings Center</span>
        </button>
      </header>

      <div className="mt-8 space-y-6">
        {/* Profile Card */}
        <section className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416]">
          <h2 className="font-display text-[17px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
            Profile
          </h2>
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#0A0A0A] font-display text-[18px] font-bold text-white dark:bg-[#F5F5F5] dark:text-[#0A0A0A]">
              {session.authenticated ? (
                getEmailInitial(session.email)
              ) : (
                <User className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="font-display truncate text-[17px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                {session.displayName || session.email || 'Guest Preview Session'}
              </p>
              {session.email && (
                <p className="mt-0.5 truncate text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                  {session.email}
                </p>
              )}
              <p className="mt-1 text-[12px] font-medium text-[#6B6B6B] dark:text-[#A1A1AA]">
                {session.authenticated
                  ? `${session.isAdmin ? 'Administrator' : 'Standard User'} · ${providerLabel}`
                  : 'Not signed in — sign in via Log In to attach a session'}
              </p>
            </div>
          </div>

          {session.authenticated && (
            <dl className="mt-5 grid grid-cols-1 gap-3 border-t border-[#E8E8E8] pt-4 text-[13px] dark:border-[#262628] sm:grid-cols-2">
              <div>
                <dt className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                  User ID
                </dt>
                <dd className="mt-0.5 truncate font-mono text-[12px] text-[#0A0A0A] dark:text-[#F5F5F5]">
                  {session.userId || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                  Account Created
                </dt>
                <dd className="mt-0.5 tabular-nums text-[#0A0A0A] dark:text-[#F5F5F5]">
                  {session.createdAt ? new Date(session.createdAt).toLocaleDateString() : 'Active session'}
                </dd>
              </div>
            </dl>
          )}
        </section>

        {/* Plan & Credits Card */}
        <section className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-[17px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                Plan & Credits
              </h2>
              <p className="mt-1 text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                Current Plan:{' '}
                <span className="font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                  {planDisplay}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/app/upgrade')}
              className="cursor-pointer rounded-full bg-[#0A0A0A] px-5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
            >
              View Plans
            </button>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 border-t border-[#E8E8E8] pt-5 dark:border-[#262628] sm:grid-cols-2">
            <div>
              <p className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                Billing Status
              </p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-[14px] font-medium text-[#0A0A0A] dark:text-[#F5F5F5]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    entitlement?.billingEnabled
                      ? 'bg-[#0A0A0A] dark:bg-[#F5F5F5]'
                      : 'border border-[#6B6B6B] dark:border-[#A1A1AA]'
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {entitlement?.billingEnabled
                    ? entitlement.hasActiveSubscription
                      ? 'Active subscription'
                      : 'Billing connected (Free tier)'
                    : 'Billing not connected (Using default allowance)'}
                </span>
              </p>
            </div>
            <div>
              <p className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                Generations Remaining
              </p>
              <p className="mt-1 tabular-nums text-[14px] font-medium text-[#0A0A0A] dark:text-[#F5F5F5]">
                {entitlement
                  ? `${entitlement.balance} generation credit${entitlement.balance === 1 ? '' : 's'} remaining`
                  : session.authenticated
                    ? 'Loading...'
                    : 'Sign in to view credits'}
              </p>
            </div>
          </div>
        </section>

        {/* Tools & Integrations Link */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416]">
          <div>
            <h2 className="font-display text-[16px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
              Tools & Integrations
            </h2>
            <p className="mt-1 text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
              View connected storage and export presets.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/app/integrations')}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
          >
            <span>Manage Integrations</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
          </button>
        </section>

        {/* Sign Out */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416]">
          <div>
            <h2 className="font-display text-[16px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
              Session
            </h2>
            <p className="mt-1 text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
              Sign out cleanly and return to the sign-in page.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await onLogout();
            }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
          >
            <LogOut className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </section>
      </div>
    </div>
  );
}
