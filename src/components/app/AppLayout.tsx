import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CreditCard,
  Download,
  FileText,
  HelpCircle,
  Loader2,
  LogOut,
  Menu,
  Plug,
  Printer,
  Settings,
  Terminal,
  Upload,
  X,
} from 'lucide-react';
import type { AppRoute, BookRecord, NavigateOptions, SafeSessionInfo } from '../../types';
import { apiFetch } from '../../utils/apiFetch';
import {
  countBookWords,
  exportBookAsDocx,
  exportBookAsEpub,
  exportBookAsMarkdown,
  printBookAsPdf,
} from '../../utils/bookExport';
import { BrandLogo } from '../BrandLogo';
import { FeedbackModal } from './FeedbackModal';
import { IntegrationsModal } from './IntegrationsModal';
import { ProviderLogo } from './ProviderLogos';
import { Sidebar } from './Sidebar';

interface AppLayoutProps {
  route: AppRoute;
  session: SafeSessionInfo;
  authenticated: boolean;
  isAdmin: boolean;
  canManageIntegrations: boolean;
  supabaseConfigured: boolean;
  allRequiredVerified: boolean;
  appUrl: string;
  integrationsModalOpen: boolean;
  integrationsInitialProvider: string | null;
  onOpenIntegrations: (providerId?: string | null) => void;
  onCloseIntegrations: () => void;
  onRefreshConfig: () => void;
  onLogout: () => Promise<void>;
  onNavigate: (to: AppRoute, options?: NavigateOptions) => void;
  children: React.ReactNode;
}

const ROUTE_TITLES: Partial<Record<AppRoute, string>> = {
  '/app': 'Create Ebook',
  '/app/create': 'Create Ebook',
  '/app/books': 'My Books',
  '/app/colouring-books': 'Colouring Books',
  '/app/templates': 'Templates',
  '/app/account': 'Account',
  '/app/settings': 'Settings',
  '/app/integrations': 'Tools & Integrations',
  '/app/api-mcp': 'API & MCP',
  '/app/upgrade': 'Upgrade',
  '/app/admin/feedback': 'Admin Feedback',
};

interface HeaderEntitlement {
  planTier: 'free' | 'starter' | 'pro' | 'studio';
  hasActiveSubscription: boolean;
}

function formatPlanLabel(entitlement: HeaderEntitlement | null): string {
  if (!entitlement || !entitlement.hasActiveSubscription || entitlement.planTier === 'free') {
    return 'Free plan';
  }
  const tier = entitlement.planTier;
  return `${tier.charAt(0).toUpperCase()}${tier.slice(1)} plan`;
}

export function AppLayout({
  route,
  session,
  authenticated,
  isAdmin,
  canManageIntegrations,
  supabaseConfigured,
  allRequiredVerified,
  appUrl,
  integrationsModalOpen,
  integrationsInitialProvider,
  onOpenIntegrations,
  onCloseIntegrations,
  onRefreshConfig,
  onLogout,
  onNavigate,
  children,
}: AppLayoutProps) {
  const showIntegrationsControl = canManageIntegrations;
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth >= 768 && window.innerWidth < 1024;
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [publishBooks, setPublishBooks] = useState<BookRecord[]>([]);
  const [publishLoading, setPublishLoading] = useState(false);
  const [selectedExportBookId, setSelectedExportBookId] = useState<string>('');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [entitlement, setEntitlement] = useState<HeaderEntitlement | null>(null);

  const workspaceScrollRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    workspaceScrollRef.current?.scrollTo({ top: 0 });
    setAccountMenuOpen(false);
  }, [route]);

  useEffect(() => {
    if (!authenticated) {
      setEntitlement(null);
      setAccountMenuOpen(false);
      return;
    }
    let active = true;
    apiFetch('/api/credits')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: HeaderEntitlement | null) => {
        if (active && data) {
          setEntitlement(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authenticated, session.userId]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    if (!publishModalOpen || !authenticated) {
      setPublishBooks([]);
      return;
    }
    let active = true;
    setPublishLoading(true);
    apiFetch('/api/books')
      .then((res) => (res.ok ? res.json() : { books: [] }))
      .then((data: { books?: BookRecord[] }) => {
        if (!active) return;
        const list = Array.isArray(data.books) ? data.books : [];
        setPublishBooks(list);
        if (list.length > 0) {
          setSelectedExportBookId((prev) =>
            prev && list.some((b) => b.id === prev) ? prev : list[0].id,
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setPublishLoading(false);
      });
    return () => {
      active = false;
    };
  }, [publishModalOpen, authenticated]);

  const currentSectionLabel = ROUTE_TITLES[route] ?? 'Workspace';
  const activeExportBook =
    publishBooks.find((b) => b.id === selectedExportBookId) ?? publishBooks[0] ?? null;
  const emailAvatarLetter = (session.email?.trim().charAt(0) || 'U').toUpperCase();
  const subscriptionLabel = formatPlanLabel(entitlement);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-white text-[#0A0A0A] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]">
      {/* Desktop & Tablet Fixed Non-Overlapping Sidebar */}
      <div className="hidden h-full shrink-0 md:block">
        <Sidebar
          route={route}
          isAdmin={isAdmin}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((prev) => !prev)}
          onNavigate={onNavigate}
          onOpenFeedback={() => setFeedbackOpen(true)}
        />
      </div>

      {/* Mobile Drawer Sidebar with Backdrop */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/35 transition-opacity"
            aria-hidden="true"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative z-10 h-full">
            <Sidebar
              route={route}
              isAdmin={isAdmin}
              collapsed={false}
              onToggleCollapse={() => {}}
              onNavigate={onNavigate}
              onOpenFeedback={() => setFeedbackOpen(true)}
              isMobileDrawer
              onCloseMobile={() => setMobileDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col bg-white dark:bg-[#0B0B0C]">
        {/* Top Builder Toolbar */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#E8E8E8] bg-white px-4 dark:border-[#262628] dark:bg-[#0B0B0C] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#0A0A0A] transition-colors hover:bg-[#F4F4F4] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22] md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <a
              href="/app/create"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/app/create');
              }}
              className="md:hidden"
            >
              <BrandLogo />
            </a>

            <span className="hidden truncate font-display text-[14px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA] md:inline">
              {currentSectionLabel}
            </span>
          </div>

          {/* Top-Right Controls: Supabase + Integrations + Publish */}
          <div className="flex shrink-0 items-center gap-2.5">
            {showIntegrationsControl && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenIntegrations('supabase')}
                  aria-label="Supabase"
                  className="inline-flex h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border border-[#E8E8E8] bg-white px-3 text-[13px] font-semibold text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] hover:bg-[#FAFAFA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5] dark:hover:bg-[#1E1E22] sm:px-4"
                >
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center [&>svg]:h-4 [&>svg]:w-4 [&>svg]:text-[#0A0A0A] dark:[&>svg]:text-[#F5F5F5]">
                    <ProviderLogo providerId="supabase" />
                  </span>
                  <span className="hidden sm:inline">Supabase</span>
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      supabaseConfigured
                        ? 'bg-[#0A0A0A] dark:bg-[#F5F5F5]'
                        : 'border border-[#8C8C8C] bg-transparent'
                    }`}
                    title={
                      supabaseConfigured
                        ? 'Supabase connected'
                        : 'Configure Supabase Project URL and Anon / Publishable key'
                    }
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => onOpenIntegrations(null)}
                  aria-label="Integrations"
                  className="inline-flex h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border border-[#E8E8E8] bg-white px-3 text-[13px] font-semibold text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] hover:bg-[#FAFAFA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5] dark:hover:bg-[#1E1E22] sm:px-4"
                >
                  <Plug
                    className="h-3.5 w-3.5 shrink-0 text-[#0A0A0A] dark:text-[#F5F5F5]"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">Integrations</span>
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      allRequiredVerified
                        ? 'bg-[#0A0A0A] dark:bg-[#F5F5F5]'
                        : 'bg-[#8C8C8C]'
                    }`}
                    title={
                      allRequiredVerified
                        ? 'Core launch services enabled'
                        : 'Some platform keys missing or unverified'
                    }
                    aria-hidden="true"
                  />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setPublishModalOpen(true)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0A0A0A] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              <span>Publish</span>
            </button>

            {authenticated && session.email ? (
              <div ref={accountMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Open account menu"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#0A0A0A] font-display text-[14px] font-bold text-white transition-colors hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
                >
                  {emailAvatarLetter}
                </button>

                {accountMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Account menu"
                    className="absolute right-0 z-50 mt-2 w-[264px] rounded-2xl border border-[#E8E8E8] bg-white py-2 shadow-[0_16px_44px_rgba(10,10,10,0.12)] dark:border-[#262628] dark:bg-[#141416]"
                  >
                    {/* Email & Subscription Status */}
                    <div className="border-b border-[#E8E8E8] px-4 py-3 dark:border-[#262628]">
                      <p
                        title={session.email}
                        className="truncate text-[13.5px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
                      >
                        {session.email}
                      </p>
                      <p className="mt-0.5 text-[12px] font-medium text-[#6B6B6B] dark:text-[#A1A1AA]">
                        {subscriptionLabel}
                      </p>
                    </div>

                    {/* Menu Navigation */}
                    <div className="py-1.5">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onNavigate('/app/settings');
                        }}
                        className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2 text-left text-[13.5px] font-medium text-[#0A0A0A] transition-colors hover:bg-[#F4F4F4] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22]"
                      >
                        <Settings className="h-4 w-4 shrink-0 text-[#52525B] dark:text-[#A1A1AA]" aria-hidden="true" />
                        <span>Settings</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onNavigate('/app/api-mcp');
                        }}
                        className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2 text-left text-[13.5px] font-medium text-[#0A0A0A] transition-colors hover:bg-[#F4F4F4] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22]"
                      >
                        <Terminal className="h-4 w-4 shrink-0 text-[#52525B] dark:text-[#A1A1AA]" aria-hidden="true" />
                        <span>API &amp; MCP</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onNavigate('/app/integrations');
                        }}
                        className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2 text-left text-[13.5px] font-medium text-[#0A0A0A] transition-colors hover:bg-[#F4F4F4] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22]"
                      >
                        <Plug className="h-4 w-4 shrink-0 text-[#52525B] dark:text-[#A1A1AA]" aria-hidden="true" />
                        <span>Integrations</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onNavigate('/app/upgrade');
                        }}
                        className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2 text-left text-[13.5px] font-medium text-[#0A0A0A] transition-colors hover:bg-[#F4F4F4] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22]"
                      >
                        <CreditCard className="h-4 w-4 shrink-0 text-[#52525B] dark:text-[#A1A1AA]" aria-hidden="true" />
                        <span>Billing</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          setFeedbackOpen(true);
                        }}
                        className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2 text-left text-[13.5px] font-medium text-[#0A0A0A] transition-colors hover:bg-[#F4F4F4] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22]"
                      >
                        <HelpCircle className="h-4 w-4 shrink-0 text-[#52525B] dark:text-[#A1A1AA]" aria-hidden="true" />
                        <span>Help &amp; feedback</span>
                      </button>
                    </div>

                    <div className="border-t border-[#E8E8E8] pt-1.5 dark:border-[#262628]">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={async () => {
                          setAccountMenuOpen(false);
                          await onLogout();
                        }}
                        className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2 text-left text-[13.5px] font-medium text-[#991B1B] transition-colors hover:bg-[#FAFAFA] dark:text-[#F87171] dark:hover:bg-[#1E1E22]"
                      >
                        <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Sign out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="inline-flex h-9 cursor-pointer items-center whitespace-nowrap rounded-full border border-[#E8E8E8] bg-white px-4 text-[13px] font-semibold text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]"
              >
                Sign in
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main
          ref={workspaceScrollRef}
          className="min-h-0 flex-1 overflow-y-auto bg-white dark:bg-[#0B0B0C]"
        >
          {children}
        </main>
      </div>

      <FeedbackModal
        open={feedbackOpen}
        authenticated={authenticated}
        onClose={() => setFeedbackOpen(false)}
        onNavigate={onNavigate}
      />

      {showIntegrationsControl && (
        <IntegrationsModal
          open={integrationsModalOpen}
          appUrl={appUrl}
          initialProviderId={integrationsInitialProvider}
          onClose={onCloseIntegrations}
          onUpdated={onRefreshConfig}
        />
      )}

      {publishModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="publish-dialog-title"
          onClick={() => setPublishModalOpen(false)}
        >
          <div
            className="w-full max-w-[480px] rounded-[20px] border border-[#E8E8E8] bg-white p-6 shadow-[0_20px_50px_rgba(10,10,10,0.14)] dark:border-[#262628] dark:bg-[#141416]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#E8E8E8] pb-4 dark:border-[#262628]">
              <div>
                <h2
                  id="publish-dialog-title"
                  className="font-display text-[18px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]"
                >
                  Publish & Export
                </h2>
                <p className="mt-1 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                  Download your finished book in EPUB, Print-PDF, Word DOCX, or Markdown.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPublishModalOpen(false)}
                aria-label="Close publish dialog"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#6B6B6B] hover:bg-[#F4F4F4] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E22] dark:hover:text-[#F5F5F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!authenticated ? (
              <div className="mt-5 space-y-4">
                <p className="rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 text-[13px] leading-[1.6] text-[#6B6B6B] dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#A1A1AA]">
                  Log in to select a saved book and export it to EPUB, PDF, DOCX, or Markdown.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPublishModalOpen(false);
                      onNavigate('/login');
                    }}
                    className="cursor-pointer rounded-full bg-[#0A0A0A] px-5 py-2 text-[13px] font-semibold text-white hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
                  >
                    Log In
                  </button>
                </div>
              </div>
            ) : publishLoading ? (
              <div className="mt-6 flex items-center justify-center py-8 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                <span>Loading your saved books...</span>
              </div>
            ) : !activeExportBook ? (
              <div className="mt-5 space-y-4">
                <p className="rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 text-[13px] leading-[1.6] text-[#6B6B6B] dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#A1A1AA]">
                  You do not have any saved books yet. Create and save a Book Plan in Create Ebook first, then export it anytime from here.
                </p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setPublishModalOpen(false);
                      onNavigate('/app/create');
                    }}
                    className="cursor-pointer rounded-full bg-[#0A0A0A] px-5 py-2 text-[13px] font-semibold text-white hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
                  >
                    Create Ebook
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="publish-book-select"
                    className="block text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]"
                  >
                    Select Book to Export
                  </label>
                  <select
                    id="publish-book-select"
                    value={activeExportBook.id}
                    onChange={(e) => setSelectedExportBookId(e.target.value)}
                    className="mt-1.5 h-10 w-full cursor-pointer rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[14px] font-medium text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                  >
                    {publishBooks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title} ({b.chapters.length} ch · {b.status})
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 tabular-nums text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {activeExportBook.chapters.length} chapters ·{' '}
                    {countBookWords(activeExportBook).toLocaleString()} words
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => exportBookAsEpub(activeExportBook)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#E8E8E8] bg-white p-3.5 text-left transition-colors hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:hover:border-[#F5F5F5]"
                  >
                    <BookOpen className="h-4 w-4 shrink-0" />
                    <div>
                      <div className="text-[13px] font-semibold">EPUB (.epub)</div>
                      <div className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Standard e-reader
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => printBookAsPdf(activeExportBook)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#E8E8E8] bg-white p-3.5 text-left transition-colors hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:hover:border-[#F5F5F5]"
                  >
                    <Printer className="h-4 w-4 shrink-0" />
                    <div>
                      <div className="text-[13px] font-semibold">Print / PDF</div>
                      <div className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Typeset layout
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => exportBookAsDocx(activeExportBook)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#E8E8E8] bg-white p-3.5 text-left transition-colors hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:hover:border-[#F5F5F5]"
                  >
                    <FileText className="h-4 w-4 shrink-0" />
                    <div>
                      <div className="text-[13px] font-semibold">Word (.docx)</div>
                      <div className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Editable manuscript
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => exportBookAsMarkdown(activeExportBook)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#E8E8E8] bg-white p-3.5 text-left transition-colors hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:hover:border-[#F5F5F5]"
                  >
                    <Download className="h-4 w-4 shrink-0" />
                    <div>
                      <div className="text-[13px] font-semibold">Markdown (.md)</div>
                      <div className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Plain text archive
                      </div>
                    </div>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
