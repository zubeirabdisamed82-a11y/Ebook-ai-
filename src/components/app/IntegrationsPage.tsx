import { useEffect, useState } from 'react';
import { ArrowLeft, Cloud, FileText, Layers, Plug } from 'lucide-react';
import type { AppRoute } from '../../types';
import { apiFetch } from '../../utils/apiFetch';
import type { SafeProviderSummary } from './IntegrationsModal';
import { ProviderLogo } from './ProviderLogos';

interface IntegrationsPageProps {
  canManageIntegrations: boolean;
  onNavigate: (to: AppRoute) => void;
  onOpenAdminIntegrations: (providerId?: string | null) => void;
}

const USER_INTEGRATIONS = [
  {
    id: 'google-drive',
    name: 'Google Drive',
    category: 'Reference Storage',
    description: 'Import research docs, outlines, and manuscript drafts directly from Drive.',
    status: 'Not connected' as const,
    icon: Cloud,
  },
  {
    id: 'notion',
    name: 'Notion',
    category: 'Notes & Knowledge Base',
    description: 'Pull structured project pages and world-building notes into your book plan.',
    status: 'Not connected' as const,
    icon: FileText,
  },
  {
    id: 'kdp-export',
    name: 'Print & EPUB Presets',
    category: 'Export Formatting',
    description: 'Standard trim sizes and reflowable EPUB packaging profiles.',
    status: 'Connected' as const,
    icon: Layers,
  },
];

export function IntegrationsPage({
  canManageIntegrations,
  onNavigate,
  onOpenAdminIntegrations,
}: IntegrationsPageProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const [adminProviders, setAdminProviders] = useState<SafeProviderSummary[]>([]);
  const showAdminSection = canManageIntegrations;

  useEffect(() => {
    if (!showAdminSection) {
      setAdminProviders([]);
      return;
    }
    apiFetch('/api/admin/integrations')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.providers) {
          setAdminProviders(data.providers);
        }
      })
      .catch(() => {});
  }, [showAdminSection]);

  return (
    <div className="mx-auto max-w-[900px] px-5 py-10 sm:px-8 sm:py-12">
      <button
        type="button"
        onClick={() => onNavigate('/app/settings')}
        className="inline-flex cursor-pointer items-center gap-2 text-[14px] font-medium text-[#6B6B6B] transition-colors hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        <span>Back to Settings</span>
      </button>

      <header className="mt-5 border-b border-[#E8E8E8] pb-6 dark:border-[#262628]">
        <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5]">
          Tools & Integrations
        </h1>
        <p className="mt-1.5 text-[15px] text-[#6B6B6B] dark:text-[#A1A1AA]">
          Connect external cloud storage and publishing tools for your book workspace.
        </p>
      </header>

      {notice && (
        <div className="mt-6 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] px-5 py-3.5 text-[14px] text-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]">
          {notice}
        </div>
      )}

      {/* User-Facing Integrations (Visible to all users) */}
      <section className="mt-8">
        <h2 className="font-display text-[17px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
          Cloud Storage & Publishing
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {USER_INTEGRATIONS.map((item) => {
            const Icon = item.icon;
            const isConnected = item.status === 'Connected';
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] grayscale dark:border-[#262628] dark:bg-[#0B0B0C]">
                      <Icon
                        className="h-5 w-5 text-[#0A0A0A] dark:text-[#F5F5F5]"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#0A0A0A] dark:text-[#F5F5F5]">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isConnected
                            ? 'bg-[#0A0A0A] dark:bg-[#F5F5F5]'
                            : 'border border-[#6B6B6B] bg-transparent dark:border-[#A1A1AA]'
                        }`}
                        aria-hidden="true"
                      />
                      <span
                        className={
                          isConnected
                            ? 'text-[#0A0A0A] dark:text-[#F5F5F5]'
                            : 'text-[#6B6B6B] dark:text-[#A1A1AA]'
                        }
                      >
                        {item.status}
                      </span>
                    </span>
                  </div>

                  <p className="mt-4 text-[12px] font-medium text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {item.category}
                  </p>
                  <h3 className="font-display mt-0.5 text-[17px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                    {item.name}
                  </h3>
                  <p className="mt-2 text-[14px] leading-[1.6] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {item.description}
                  </p>
                </div>

                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() =>
                      setNotice(`${item.name} user connection is not connected yet in this preview.`)
                    }
                    className={`w-full cursor-pointer rounded-full py-2 text-[13px] font-semibold transition-colors ${
                      isConnected
                        ? 'border border-[#E8E8E8] bg-white text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5]'
                        : 'bg-[#0A0A0A] text-white hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]'
                    }`}
                  >
                    {isConnected ? 'Configured' : 'Connect'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Admin-Only Platform Services Section (Never visible to non-admin users) */}
      {showAdminSection && (
        <section className="mt-12 border-t border-[#E8E8E8] pt-8 dark:border-[#262628]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-[17px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                Platform Services (Admin Only)
              </h2>
              <p className="mt-1 text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                Manage encrypted API keys and environment settings for the six platform providers.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenAdminIntegrations(null)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
            >
              <Plug className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              <span>Open Integrations Panel</span>
            </button>
          </div>

          <div className="mt-5 divide-y divide-[#E8E8E8] rounded-[20px] border border-[#E8E8E8] bg-white dark:divide-[#262628] dark:border-[#262628] dark:bg-[#141416]">
            {adminProviders.map((provider) => {
              const isErr = provider.status === 'Error' || provider.status === 'Misconfigured';
              const isActive = provider.status === 'Verified' || provider.status === 'Enabled';
              return (
                <div
                  key={provider.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] dark:border-[#262628] dark:bg-[#0B0B0C]">
                      <ProviderLogo providerId={provider.id} />
                    </div>
                    <div>
                      <p className="font-display text-[15px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                        {provider.name}
                      </p>
                      <p className="text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        {provider.purpose}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <span
                      className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                        isErr
                          ? 'text-[#991B1B] dark:text-[#F87171]'
                          : isActive
                            ? 'text-[#0A0A0A] dark:text-[#F5F5F5]'
                            : 'text-[#6B6B6B] dark:text-[#A1A1AA]'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isErr
                            ? 'bg-[#991B1B] dark:bg-[#F87171]'
                            : provider.status === 'Verified'
                              ? 'bg-[#0A0A0A] dark:bg-[#F5F5F5]'
                              : provider.status === 'Enabled'
                                ? 'bg-[#525252] dark:bg-[#A1A1AA]'
                                : 'border border-[#8C8C8C]'
                        }`}
                      />
                      <span>{provider.status}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenAdminIntegrations(provider.id)}
                      className="cursor-pointer rounded-full border border-[#E8E8E8] bg-white px-4 py-1.5 text-[12px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5]"
                    >
                      Configure
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
