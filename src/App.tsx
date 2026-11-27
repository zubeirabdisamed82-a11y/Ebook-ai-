/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ClerkProvider, useAuth } from '@clerk/react';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { BrandLogo } from './components/BrandLogo';
import { Footer } from './components/Footer';
import { Hero } from './components/Hero';
import { LandingSections } from './components/LandingSections';
import { LegalPage, type InfoRoute } from './components/LegalPages';
import { Navbar } from './components/Navbar';
import { PublicCreatePage } from './components/PublicCreatePage';
import { SignupPlaceholder } from './components/SignupPlaceholder';
import { AccountPage } from './components/app/AccountPage';
import { AdminFeedbackPage } from './components/app/AdminFeedbackPage';
import { ApiMcpPage } from './components/app/ApiMcpPage';
import { AppLayout } from './components/app/AppLayout';
import { ColouringBooksPage } from './components/app/ColouringBooksPage';
import { CreateEbookPage } from './components/app/CreateEbookPage';
import { IntegrationsModal } from './components/app/IntegrationsModal';
import { IntegrationsPage } from './components/app/IntegrationsPage';
import { MyBooksPage } from './components/app/MyBooksPage';
import { SettingsPage } from './components/app/SettingsPage';
import { TemplatesPage, type BookTemplate } from './components/app/TemplatesPage';
import { UpgradePage } from './components/app/UpgradePage';
import type {
  AppRoute,
  NavigateOptions,
  SafeAppConfig,
  UserSettingsBundle,
} from './types';
import { identify, initAnalytics } from './utils/analytics';
import { apiFetch, registerAuthTokenGetter } from './utils/apiFetch';
import { consumePendingCheckoutTier, normalizePlanTier } from './utils/paddleCheckout';
import {
  applyThemePreference,
  getStoredThemePreference,
  subscribeSystemThemeChanges,
} from './utils/theme';

const INFO_ROUTES: ReadonlySet<string> = new Set<InfoRoute>([
  'privacy',
  'terms',
  'cookies',
  'contact',
  'blog',
  'tools',
  'ebook-types',
  'glossary',
  'for/creators',
  'for/authors',
  'for/educators',
  'for/publishers',
]);

const APP_ROUTES: ReadonlySet<AppRoute> = new Set<AppRoute>([
  '/app',
  '/app/create',
  '/app/books',
  '/app/colouring-books',
  '/app/templates',
  '/app/account',
  '/app/settings',
  '/app/integrations',
  '/app/api-mcp',
  '/app/upgrade',
  '/app/admin/feedback',
]);

const PRIVATE_APP_ROUTES: ReadonlySet<AppRoute> = new Set<AppRoute>([
  '/app/books',
  '/app/account',
  '/app/settings',
  '/app/integrations',
  '/app/api-mcp',
  '/app/admin/feedback',
]);

function resolveRoute(pathname: string): AppRoute {
  const cleanPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (cleanPath === '/app' || cleanPath === '/app/assets') return '/app/create';
  if (cleanPath === '/app/colouring') return '/app/colouring-books';
  if (APP_ROUTES.has(cleanPath as AppRoute)) return cleanPath as AppRoute;
  if (cleanPath === '/auth/callback') return '/auth/callback';
  if (cleanPath === '/create') return '/create';
  if (cleanPath === '/signup') return '/signup';
  if (cleanPath === '/login') return '/login';
  const trimmed = cleanPath.replace(/^\//, '');
  if (INFO_ROUTES.has(trimmed)) {
    return `/${trimmed}` as AppRoute;
  }
  return '/';
}

interface ClerkSessionBridgeProps {
  backendAuthenticated: boolean;
  onRefreshConfig: () => Promise<void>;
  clerkSignOutRef: MutableRefObject<(() => Promise<void>) | null>;
}

function ClerkSessionBridge({
  backendAuthenticated,
  onRefreshConfig,
  clerkSignOutRef,
}: ClerkSessionBridgeProps) {
  const { getToken, isLoaded, isSignedIn, userId, signOut } = useAuth();
  const syncedClerkUserIdRef = useRef<string | null>(null);
  const wasSignedInRef = useRef(false);

  useEffect(() => {
    registerAuthTokenGetter(() => getToken());
    clerkSignOutRef.current = async () => {
      syncedClerkUserIdRef.current = null;
      wasSignedInRef.current = false;
      await signOut();
    };
    return () => {
      registerAuthTokenGetter(null);
      clerkSignOutRef.current = null;
    };
  }, [getToken, signOut, clerkSignOutRef]);

  useEffect(() => {
    if (!isLoaded) return;

    if (isSignedIn && userId) {
      wasSignedInRef.current = true;
      if (backendAuthenticated || syncedClerkUserIdRef.current === userId) {
        return;
      }

      let active = true;
      syncedClerkUserIdRef.current = userId;
      void (async () => {
        try {
          const token = await getToken();
          if (!token || !active) {
            syncedClerkUserIdRef.current = null;
            return;
          }
          const res = await fetch('/api/auth/session', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            credentials: 'include',
            body: JSON.stringify({ sendWelcome: false }),
          });
          if (res.ok && active) {
            await onRefreshConfig();
          } else if (active) {
            syncedClerkUserIdRef.current = null;
          }
        } catch {
          if (active) {
            syncedClerkUserIdRef.current = null;
          }
        }
      })();

      return () => {
        active = false;
      };
    }

    if (!isSignedIn && wasSignedInRef.current) {
      wasSignedInRef.current = false;
      syncedClerkUserIdRef.current = null;
      if (backendAuthenticated) {
        void fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'include',
        })
          .then(() => onRefreshConfig())
          .catch(() => {});
      }
    }
  }, [isLoaded, isSignedIn, userId, backendAuthenticated, getToken, onRefreshConfig]);

  return null;
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => resolveRoute(window.location.pathname));
  const [promptDraft, setPromptDraft] = useState('');
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [selectedTemplateName, setSelectedTemplateName] = useState<string | null>(null);
  const [pendingHash, setPendingHash] = useState<string | null>(null);
  const [integrationsModalOpen, setIntegrationsModalOpen] = useState(false);
  const [integrationsInitialProvider, setIntegrationsInitialProvider] = useState<string | null>(null);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('mode') === 'update-password';
  });

  const clerkSignOutRef = useRef<(() => Promise<void>) | null>(null);

  const [appConfig, setAppConfig] = useState<SafeAppConfig>({
    appUrl: typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000',
    clerkPublishableKey: import.meta.env.VITE_CLERK_PUBLISHABLE_KEY?.trim() || null,
    supabaseUrl: import.meta.env.VITE_SUPABASE_URL?.trim() || null,
    supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || null,
    paddleEnv: null,
    paddleClientToken: null,
    posthogKey: null,
    posthogHost: null,
    flags: {
      clerk: false,
      emailDelivery: false,
      paddle: false,
      resend: false,
      posthog: false,
      gemini: false,
      openai: false,
      ai: false,
    },
    integrationsPanelEnabled: false,
    allRequiredVerified: false,
    session: {
      authenticated: false,
      userId: null,
      email: null,
      displayName: null,
      avatarUrl: null,
      identityProvider: null,
      createdAt: null,
      isAdmin: false,
      authProvider: null,
    },
  });

  const refreshConfig = useCallback(async () => {
    try {
      const res = await apiFetch('/api/config');
      if (!res.ok) return;
      const data = (await res.json()) as SafeAppConfig;
      setAppConfig(data);

      initAnalytics({
        enabled: Boolean(data.flags?.posthog),
        key: data.posthogKey,
        host: data.posthogHost,
      });
      if (data.session?.authenticated && data.session.email) {
        identify(data.session.email);
      }
    } catch {
      // Ignore transient config errors
    } finally {
      setConfigLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  // Re-sync session when returning to a tab
  useEffect(() => {
    const handleFocus = () => {
      if (!appConfig.session.authenticated) {
        void refreshConfig();
      }
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [appConfig.session.authenticated, refreshConfig]);

  // Apply stored theme immediately and follow OS dark/light preference when 'system'
  useEffect(() => {
    applyThemePreference(getStoredThemePreference(), true);
    return subscribeSystemThemeChanges(() => {
      if (getStoredThemePreference() === 'system') {
        applyThemePreference('system', false);
      }
    });
  }, []);

  // Hydrate saved user theme preference from /api/settings when signed in
  useEffect(() => {
    if (!appConfig.session.authenticated) return;
    let active = true;
    apiFetch('/api/settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((bundle: UserSettingsBundle | null) => {
        if (!active || !bundle?.preferences?.theme) return;
        applyThemePreference(bundle.preferences.theme, true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [appConfig.session.authenticated, appConfig.session.userId]);

  useEffect(() => {
    const handlePopState = () => {
      setRoute(resolveRoute(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (route === '/' && pendingHash) {
      const targetId = pendingHash.replace('#', '');
      window.requestAnimationFrame(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        setPendingHash(null);
      });
    }
  }, [route, pendingHash]);

  const navigate = useCallback((to: AppRoute, options?: NavigateOptions) => {
    const normalizedTo: AppRoute = to === '/app' ? '/app/create' : to;

    if (options?.promptDraft !== undefined) {
      setPromptDraft(options.promptDraft);
    }
    if (options?.selectedPlan !== undefined) {
      setSelectedPlan(options.selectedPlan);
    }
    if (options?.selectedTemplateName !== undefined) {
      setSelectedTemplateName(options.selectedTemplateName);
    }

    const queryStr = options?.query
      ? options.query.startsWith('?')
        ? options.query
        : `?${options.query}`
      : '';
    const url = options?.hash
      ? `${normalizedTo}${queryStr}${options.hash}`
      : `${normalizedTo}${queryStr}`;
    if (window.location.pathname + window.location.search + window.location.hash !== url) {
      window.history.pushState({}, '', url);
    }

    setRoute(normalizedTo);

    if (options?.hash) {
      setPendingHash(options.hash);
    } else if (!APP_ROUTES.has(normalizedTo)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  // Redirect already-authenticated users visiting /login, /signup, or /auth/callback straight to their workspace
  useEffect(() => {
    if (!configLoaded || !appConfig.session.authenticated) return;
    if (route !== '/login' && route !== '/signup' && route !== '/auth/callback') return;
    const recoveryQuery = new URLSearchParams(window.location.search).get('mode') === 'update-password';
    if (isPasswordRecovery || recoveryQuery) return;

    const urlPlan = normalizePlanTier(new URLSearchParams(window.location.search).get('plan'));
    const pendingPlan = urlPlan ?? normalizePlanTier(selectedPlan) ?? consumePendingCheckoutTier();
    if (pendingPlan) {
      const checkoutQuery = `?plan=${encodeURIComponent(pendingPlan)}&checkout=1`;
      window.history.replaceState({}, '', `/app/upgrade${checkoutQuery}`);
      navigate('/app/upgrade', { selectedPlan: pendingPlan, query: checkoutQuery });
    } else {
      window.history.replaceState({}, '', '/app/create');
      navigate('/app/create');
    }
  }, [
    configLoaded,
    appConfig.session.authenticated,
    route,
    selectedPlan,
    isPasswordRecovery,
    navigate,
  ]);

  const handleUseTemplate = (template: BookTemplate) => {
    navigate('/app/create', {
      promptDraft: template.starterPrompt,
      selectedTemplateName: template.title,
    });
  };

  const handleLogout = async () => {
    setAppConfig((prev) => ({
      ...prev,
      session: {
        authenticated: false,
        userId: null,
        email: null,
        displayName: null,
        avatarUrl: null,
        identityProvider: null,
        createdAt: null,
        isAdmin: false,
        authProvider: null,
      },
    }));

    if (clerkSignOutRef.current) {
      await clerkSignOutRef.current().catch(() => {});
    }

    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // Ignore network error
    }
    await refreshConfig();
    window.history.replaceState({}, '', '/login');
    navigate('/login');
  };

  const openIntegrationsModal = useCallback((providerId: string | null = null) => {
    setIntegrationsInitialProvider(providerId);
    setIntegrationsModalOpen(true);
  }, []);

  const closeIntegrationsModal = useCallback(() => {
    setIntegrationsModalOpen(false);
    setIntegrationsInitialProvider(null);
  }, []);

  const clerkPublishableKey =
    appConfig.clerkPublishableKey || import.meta.env.VITE_CLERK_PUBLISHABLE_KEY?.trim() || null;
  const clerkConfigured = Boolean(clerkPublishableKey && appConfig.flags.clerk);
  const canManageIntegrations = Boolean(
    appConfig.canManageIntegrations ?? (appConfig.session.isAdmin && appConfig.integrationsPanelEnabled),
  );
  const supabaseConfigured = Boolean(appConfig.supabaseUrl && appConfig.supabaseAnonKey);

  const renderMainContent = () => {
    if (route === '/auth/callback') {
      return (
        <div className="flex min-h-screen w-full flex-col items-center justify-center bg-white px-5 py-12 text-[#0A0A0A]">
          <div className="w-full max-w-[388px] text-center">
            <div className="flex justify-center">
              <BrandLogo size="md" forceLight />
            </div>
            <h1 className="font-display mt-8 text-[24px] font-bold tracking-[-0.02em] text-[#0A0A0A]">
              Sign in with your verification code
            </h1>
            <p className="mt-2.5 text-[14.5px] leading-[1.55] text-[#52525B]">
              Ebook AI uses 6-digit verification codes instead of sign-in links. Return to the sign-in screen to request or enter your code.
            </p>
            <button
              type="button"
              onClick={() => {
                window.history.replaceState({}, '', '/login');
                navigate('/login');
              }}
              className="mt-7 flex h-11 w-full cursor-pointer items-center justify-center rounded-lg bg-[#0A0A0A] px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-[#262626]"
            >
              Back to sign in
            </button>
          </div>
        </div>
      );
    }

    if (APP_ROUTES.has(route)) {
      const activeAppRoute: AppRoute = route === '/app' ? '/app/create' : route;
      const isPrivateLoading = !configLoaded && PRIVATE_APP_ROUTES.has(activeAppRoute);
      const isProtectedBlocked =
        configLoaded &&
        !appConfig.session.authenticated &&
        PRIVATE_APP_ROUTES.has(activeAppRoute);

      return (
        <AppLayout
          route={activeAppRoute}
          session={appConfig.session}
          authenticated={appConfig.session.authenticated}
          isAdmin={appConfig.session.isAdmin}
          canManageIntegrations={canManageIntegrations}
          supabaseConfigured={supabaseConfigured}
          allRequiredVerified={appConfig.allRequiredVerified}
          appUrl={appConfig.appUrl}
          integrationsModalOpen={integrationsModalOpen}
          integrationsInitialProvider={integrationsInitialProvider}
          onOpenIntegrations={openIntegrationsModal}
          onCloseIntegrations={closeIntegrationsModal}
          onRefreshConfig={refreshConfig}
          onLogout={handleLogout}
          onNavigate={navigate}
        >
          {isPrivateLoading ? (
            <div className="mx-auto flex min-h-[320px] max-w-[540px] items-center justify-center px-5 py-20 text-center">
              <p className="text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                Checking session...
              </p>
            </div>
          ) : isProtectedBlocked ? (
            <div className="mx-auto max-w-[540px] px-5 py-20 text-center sm:px-8">
              <div className="rounded-[20px] border border-[#E8E8E8] bg-white p-8 dark:border-[#262628] dark:bg-[#141416]">
                <h1 className="font-display text-[22px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                  Sign in to access your workspace
                </h1>
                <p className="mt-2.5 text-[14px] leading-[1.6] text-[#6B6B6B] dark:text-[#A1A1AA]">
                  Your books, account details, preferences, and feedback submissions are protected and isolated to your account.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    className="cursor-pointer rounded-full bg-[#0A0A0A] px-6 py-2.5 text-[14px] font-semibold text-white hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
                  >
                    Sign in with email
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {activeAppRoute === '/app/create' && (
                <CreateEbookPage
                  initialPrompt={promptDraft}
                  selectedTemplateName={selectedTemplateName}
                  geminiEnabled={appConfig.flags.gemini}
                  openaiEnabled={appConfig.flags.openai}
                  authenticated={appConfig.session.authenticated}
                  userEmail={appConfig.session.email}
                  onClearSelectedTemplate={() => setSelectedTemplateName(null)}
                  onNavigate={navigate}
                />
              )}
              {activeAppRoute === '/app/books' && (
                <MyBooksPage
                  authenticated={appConfig.session.authenticated}
                  geminiEnabled={appConfig.flags.gemini}
                  openaiEnabled={appConfig.flags.openai}
                  onNavigate={navigate}
                />
              )}
              {activeAppRoute === '/app/colouring-books' && (
                <ColouringBooksPage
                  authenticated={appConfig.session.authenticated}
                  geminiEnabled={appConfig.flags.gemini}
                  openaiEnabled={appConfig.flags.openai}
                  onNavigate={navigate}
                />
              )}
              {activeAppRoute === '/app/templates' && (
                <TemplatesPage onUseTemplate={handleUseTemplate} />
              )}
              {activeAppRoute === '/app/account' && (
                <AccountPage
                  session={appConfig.session}
                  onLogout={handleLogout}
                  onNavigate={navigate}
                />
              )}
              {activeAppRoute === '/app/settings' && (
                <SettingsPage
                  appConfig={appConfig}
                  onSessionUpdated={refreshConfig}
                  onLogout={handleLogout}
                  onNavigate={navigate}
                />
              )}
              {activeAppRoute === '/app/admin/feedback' && (
                <AdminFeedbackPage appConfig={appConfig} onNavigate={navigate} />
              )}
              {activeAppRoute === '/app/integrations' && (
                <IntegrationsPage
                  canManageIntegrations={canManageIntegrations}
                  onNavigate={navigate}
                  onOpenAdminIntegrations={openIntegrationsModal}
                />
              )}
              {activeAppRoute === '/app/api-mcp' && (
                <ApiMcpPage appConfig={appConfig} onNavigate={navigate} />
              )}
              {activeAppRoute === '/app/upgrade' && (
                <UpgradePage
                  authenticated={appConfig.session.authenticated}
                  paddleEnabled={appConfig.flags.paddle}
                  paddleEnv={appConfig.paddleEnv}
                  paddleClientToken={appConfig.paddleClientToken}
                  userEmail={appConfig.session.email}
                  canManageIntegrations={canManageIntegrations}
                  onOpenPaddleSetup={() => openIntegrationsModal('paddle')}
                  onNavigate={navigate}
                />
              )}
            </>
          )}
        </AppLayout>
      );
    }

    const isAuthRoute = route === '/signup' || route === '/login';

    if (isAuthRoute) {
      return (
        <>
          <SignupPlaceholder
            mode={route.replace('/', '') as 'signup' | 'login'}
            promptDraft={promptDraft}
            selectedPlan={selectedPlan}
            clerkConfigured={clerkConfigured}
            clerkPublishableKey={clerkPublishableKey}
            emailDeliveryConfigured={appConfig.flags.emailDelivery}
            configLoaded={configLoaded}
            isPasswordRecovery={isPasswordRecovery}
            onPasswordRecoveryComplete={() => setIsPasswordRecovery(false)}
            onSessionUpdated={refreshConfig}
            onNavigate={navigate}
          />

          {canManageIntegrations && (
            <IntegrationsModal
              open={integrationsModalOpen}
              appUrl={appConfig.appUrl}
              initialProviderId={integrationsInitialProvider}
              onClose={closeIntegrationsModal}
              onUpdated={refreshConfig}
            />
          )}
        </>
      );
    }

    const infoType = route.replace(/^\//, '') as InfoRoute;
    const isInfoRoute = INFO_ROUTES.has(infoType);

    return (
      <div className="flex min-h-screen flex-col bg-white text-[#0A0A0A] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]">
        <Navbar route={route} onNavigate={navigate} />

        <main className="flex-1">
          {route === '/' && (
            <>
              <Hero onNavigate={navigate} />
              <LandingSections
                authenticated={appConfig.session.authenticated}
                paddleEnabled={appConfig.flags.paddle}
                paddleEnv={appConfig.paddleEnv}
                paddleClientToken={appConfig.paddleClientToken}
                userEmail={appConfig.session.email}
                onNavigate={navigate}
              />
            </>
          )}

          {route === '/create' && <PublicCreatePage onNavigate={navigate} />}

          {isInfoRoute && <LegalPage type={infoType} onNavigate={navigate} />}
        </main>

        <Footer route={route} onNavigate={navigate} />

        {canManageIntegrations && (
          <IntegrationsModal
            open={integrationsModalOpen}
            appUrl={appConfig.appUrl}
            initialProviderId={integrationsInitialProvider}
            onClose={closeIntegrationsModal}
            onUpdated={refreshConfig}
          />
        )}
      </div>
    );
  };

  if (clerkPublishableKey) {
    return (
      <ClerkProvider publishableKey={clerkPublishableKey}>
        <ClerkSessionBridge
          backendAuthenticated={appConfig.session.authenticated}
          onRefreshConfig={refreshConfig}
          clerkSignOutRef={clerkSignOutRef}
        />
        {renderMainContent()}
      </ClerkProvider>
    );
  }

  return renderMainContent();
}
