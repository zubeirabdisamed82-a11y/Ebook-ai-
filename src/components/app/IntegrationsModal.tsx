import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clipboard,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../utils/apiFetch';
import { ProviderLogo } from './ProviderLogos';

export type AdminProviderStatus =
  | 'Not configured'
  | 'Misconfigured'
  | 'Enabled'
  | 'Verified'
  | 'Error';

export interface SafeProviderField {
  key: string;
  envVar: string;
  label: string;
  isSecret: boolean;
  required: boolean;
  type: 'text' | 'password' | 'select' | 'email' | 'url';
  options?: string[];
  placeholder: string;
  helpUrl: string;
  helpLabel: string;
  source: 'env' | 'store' | 'none';
  readOnly?: boolean;
  hasValue: boolean;
  displayValue: string;
}

export interface SafeProviderSummary {
  id: string;
  name: string;
  purpose: string;
  bootstrapEnvOnly: boolean;
  readOnlyDeployment: boolean;
  configStatus?: 'disabled' | 'misconfigured' | 'enabled';
  status: AdminProviderStatus;
  lastVerifiedAt: string | null;
  lastError: string | null;
  fields: SafeProviderField[];
  deploymentInfo?: {
    serviceName: string;
    revision: string;
    appUrl: string;
    port: string;
    nodeEnv: string;
  };
}

export interface AuditLogItem {
  id: string;
  actorEmail: string;
  provider: string;
  action: string;
  outcome: string;
  detail: string;
  createdAt: string;
}

interface IntegrationsModalProps {
  open: boolean;
  appUrl: string;
  initialProviderId?: string | null;
  onClose: () => void;
  onUpdated: () => void;
}

function StatusIndicator({ status }: { status: AdminProviderStatus }) {
  const isError = status === 'Error' || status === 'Misconfigured';
  const isActive = status === 'Verified' || status === 'Enabled';

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
        isError ? 'text-[#991B1B]' : isActive ? 'text-[#0A0A0A]' : 'text-[#6B6B6B]'
      }`}
    >
      <span
        className={`h-2 w-2 rounded-full ${
          isError
            ? 'bg-[#991B1B]'
            : status === 'Verified'
              ? 'bg-[#0A0A0A]'
              : status === 'Enabled'
                ? 'bg-[#525252]'
                : 'border border-[#8C8C8C] bg-transparent'
        }`}
        aria-hidden="true"
      />
      <span>{status}</span>
    </span>
  );
}

export function IntegrationsModal({
  open,
  appUrl,
  initialProviderId = null,
  onClose,
  onUpdated,
}: IntegrationsModalProps) {
  const [providers, setProviders] = useState<SafeProviderSummary[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [replacingSecret, setReplacingSecret] = useState<Record<string, boolean>>({});
  const [showSecret, setShowSecret] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const openConfigure = useCallback((provider: SafeProviderSummary) => {
    const initialVals: Record<string, string> = {};
    const initialReplace: Record<string, boolean> = {};
    for (const f of provider.fields) {
      if (f.isSecret) {
        initialVals[f.key] = '';
        initialReplace[f.key] = !f.hasValue;
      } else {
        initialVals[f.key] = f.displayValue || (f.options?.[0] ?? '');
      }
    }
    setFormValues(initialVals);
    setReplacingSecret(initialReplace);
    setShowSecret({});
    setConfirmRemove(false);
    setActionMessage(null);
    setSelectedId(provider.id);
  }, []);

  const fetchProviders = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch('/api/admin/integrations', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) {
        setLoadError(data.error || 'Unable to load integrations.');
        setLoading(false);
        return;
      }
      const nextProviders = (data.providers ?? []) as SafeProviderSummary[];
      setProviders(nextProviders);
      setAuditLogs(data.auditLogs ?? []);
      if (initialProviderId) {
        const target = nextProviders.find((p) => p.id === initialProviderId);
        if (target) {
          openConfigure(target);
        }
      }
    } catch {
      setLoadError('Network error while loading integrations.');
    } finally {
      setLoading(false);
    }
  }, [initialProviderId, openConfigure]);

  useEffect(() => {
    if (open) {
      setSelectedId(null);
      setActionMessage(null);
      setConfirmRemove(false);
      fetchProviders();
    }
  }, [open, fetchProviders]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const selectedProvider = providers.find((p) => p.id === selectedId) ?? null;

  const handlePaste = async (fieldKey: string) => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setFormValues((prev) => ({ ...prev, [fieldKey]: text.trim() }));
      }
    } catch {
      setActionMessage({
        type: 'error',
        text: 'Clipboard access blocked by browser. Paste manually with Ctrl/Cmd+V.',
      });
    }
  };

  const handleCopyUrl = async (urlToCopy: string) => {
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopiedUrl(urlToCopy);
      window.setTimeout(() => setCopiedUrl(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProvider) return;

    setSaving(true);
    setActionMessage(null);
    try {
      const res = await apiFetch(`/api/admin/integrations/${selectedProvider.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ fields: formValues }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMessage({ type: 'error', text: data.error || 'Failed to save configuration.' });
        return;
      }
      setProviders(data.providers ?? []);
      setAuditLogs(data.auditLogs ?? []);
      const refreshed = (data.providers as SafeProviderSummary[])?.find(
        (p) => p.id === selectedProvider.id,
      );
      if (refreshed) {
        openConfigure(refreshed);
      }
      setActionMessage({
        type: 'success',
        text: 'Keys encrypted and saved. Click "Test connection" to verify with the provider.',
      });
      onUpdated();
    } catch {
      setActionMessage({ type: 'error', text: 'Network error while saving keys.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!selectedProvider) return;
    setTesting(true);
    setActionMessage(null);
    try {
      const res = await apiFetch(`/api/admin/integrations/${selectedProvider.id}/test`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (data.providers) setProviders(data.providers);
      if (data.auditLogs) setAuditLogs(data.auditLogs);
      onUpdated();

      if (!res.ok || !data.ok) {
        setActionMessage({
          type: 'error',
          text: data.message || data.error || 'Connection test failed.',
        });
      } else {
        setActionMessage({
          type: 'success',
          text: data.message || 'Connection verified.',
        });
      }
    } catch {
      setActionMessage({ type: 'error', text: 'Network error while testing connection.' });
    } finally {
      setTesting(false);
    }
  };

  const handleRemove = async () => {
    if (!selectedProvider) return;
    setSaving(true);
    setActionMessage(null);
    try {
      const res = await apiFetch(`/api/admin/integrations/${selectedProvider.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMessage({ type: 'error', text: data.error || 'Failed to remove keys.' });
        return;
      }
      setProviders(data.providers ?? []);
      setAuditLogs(data.auditLogs ?? []);
      const refreshed = (data.providers as SafeProviderSummary[])?.find(
        (p) => p.id === selectedProvider.id,
      );
      if (refreshed) {
        openConfigure(refreshed);
      }
      setConfirmRemove(false);
      setActionMessage({ type: 'success', text: 'Stored encrypted keys removed.' });
      onUpdated();
    } catch {
      setActionMessage({ type: 'error', text: 'Network error while removing keys.' });
    } finally {
      setSaving(false);
    }
  };

  const normalizedOrigin = appUrl.replace(/\/$/, '');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="integrations-panel-title"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full flex-col bg-white sm:h-auto sm:max-h-[88vh] sm:max-w-[740px] sm:rounded-[20px] sm:border sm:border-[#E8E8E8] sm:shadow-[0_24px_60px_rgba(10,10,10,0.16)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-[#E8E8E8] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            {selectedProvider && (
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setActionMessage(null);
                }}
                aria-label="Back to services list"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#0A0A0A] hover:bg-[#F4F4F4]"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div>
              <h2
                id="integrations-panel-title"
                className="font-display text-[18px] font-bold text-[#0A0A0A]"
              >
                {selectedProvider ? selectedProvider.name : 'Integrations'}
              </h2>
              <p className="text-[13px] text-[#6B6B6B]">
                {selectedProvider
                  ? selectedProvider.purpose
                  : 'Admin-only encrypted API keys, environment configuration, and live checks.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close integrations panel"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#6B6B6B] transition-colors hover:bg-[#F4F4F4] hover:text-[#0A0A0A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-[14px] text-[#6B6B6B]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#0A0A0A]" />
              <span>Loading provider statuses...</span>
            </div>
          ) : loadError ? (
            <div className="rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] p-5">
              <p className="text-[14px] font-medium text-[#991B1B]">{loadError}</p>
            </div>
          ) : !selectedProvider ? (
            <div className="space-y-6">
              {/* 6 Service Rows */}
              <div className="divide-y divide-[#E8E8E8] rounded-2xl border border-[#E8E8E8] bg-white">
                {providers.map((provider) => (
                  <div
                    key={provider.id}
                    className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E8E8E8] bg-[#FAFAFA]">
                        <ProviderLogo providerId={provider.id} />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="font-display text-[15px] font-bold text-[#0A0A0A]">
                            {provider.name}
                          </h3>
                          <StatusIndicator status={provider.status} />
                        </div>
                        <p className="mt-0.5 text-[13px] text-[#6B6B6B]">{provider.purpose}</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openConfigure(provider)}
                      className="shrink-0 cursor-pointer self-start rounded-full border border-[#E8E8E8] bg-white px-4 py-1.5 text-[13px] font-semibold text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] hover:bg-[#FAFAFA] sm:self-center"
                    >
                      {provider.readOnlyDeployment ? 'Inspect' : 'Configure'}
                    </button>
                  </div>
                ))}
              </div>

              {/* Audit Log */}
              {auditLogs.length > 0 && (
                <div>
                  <h3 className="font-display text-[13px] font-bold text-[#0A0A0A]">
                    Recent Key Audit Log
                  </h3>
                  <div className="mt-2.5 divide-y divide-[#E8E8E8] rounded-xl border border-[#E8E8E8] bg-[#FAFAFA]">
                    {auditLogs.slice(0, 6).map((log) => (
                      <div
                        key={log.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-[12px]"
                      >
                        <div className="text-[#0A0A0A]">
                          <span className="font-semibold">{log.provider}</span> · {log.action} ·{' '}
                          <span className={log.outcome === 'error' ? 'text-[#991B1B]' : 'text-[#6B6B6B]'}>
                            {log.detail}
                          </span>
                        </div>
                        <span className="text-[#6B6B6B]">{log.actorEmail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Selected Provider Detail Form */
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3">
                <StatusIndicator status={selectedProvider.status} />
                {selectedProvider.lastVerifiedAt && (
                  <span className="text-[12px] text-[#6B6B6B]">
                    Verified {new Date(selectedProvider.lastVerifiedAt).toLocaleString()}
                  </span>
                )}
              </div>

              {selectedProvider.lastError && !actionMessage && (
                <p role="alert" className="text-[13px] font-medium text-[#991B1B]">
                  Last error: {selectedProvider.lastError}
                </p>
              )}

              {actionMessage && (
                <div
                  role={actionMessage.type === 'error' ? 'alert' : undefined}
                  className="rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3 text-[13px]"
                >
                  <p
                    className={
                      actionMessage.type === 'error'
                        ? 'font-medium text-[#991B1B]'
                        : 'font-medium text-[#0A0A0A]'
                    }
                  >
                    {actionMessage.text}
                  </p>
                </div>
              )}

              {/* Callback / Webhook URLs where needed */}
              {selectedProvider.id === 'supabase' && (
                <div className="rounded-xl border border-[#E8E8E8] bg-white p-4">
                  <p className="text-[12px] font-semibold text-[#0A0A0A]">
                    Clerk Email Webhook Endpoint (Clerk Dashboard &rarr; Webhooks &rarr; email.created)
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[#E8E8E8] bg-[#FAFAFA] px-3 py-2 text-[12px] text-[#0A0A0A]">
                    <code className="truncate">{normalizedOrigin}/api/webhooks/clerk</code>
                    <button
                      type="button"
                      onClick={() => handleCopyUrl(`${normalizedOrigin}/api/webhooks/clerk`)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 font-medium text-[#0A0A0A] hover:underline"
                    >
                      {copiedUrl === `${normalizedOrigin}/api/webhooks/clerk` ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Clipboard className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-3 text-[12px] leading-[1.55] text-[#6B6B6B]">
                    Paste your Supabase <strong className="font-semibold text-[#0A0A0A]">Project URL</strong>,{' '}
                    <strong className="font-semibold text-[#0A0A0A]">Anon / Publishable key</strong>, and{' '}
                    <strong className="font-semibold text-[#0A0A0A]">Service-role key</strong> from Dashboard &rarr; Project Settings &rarr; API for PostgreSQL database &amp; Storage. Clerk handles authentication; disable <strong className="font-semibold text-[#0A0A0A]">Delivered by Clerk</strong> on your verification and password-reset email templates so Ebook AI delivers OTP codes via Resend.
                  </p>
                </div>
              )}

              {selectedProvider.id === 'paddle' && (
                <div className="rounded-xl border border-[#E8E8E8] bg-white p-4">
                  <p className="text-[12px] font-semibold text-[#0A0A0A]">
                    Paddle Webhook URL (copy into Paddle Notifications)
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[#E8E8E8] bg-[#FAFAFA] px-3 py-2 text-[12px] text-[#0A0A0A]">
                    <code className="truncate">{normalizedOrigin}/api/webhooks/paddle</code>
                    <button
                      type="button"
                      onClick={() => handleCopyUrl(`${normalizedOrigin}/api/webhooks/paddle`)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 font-medium text-[#0A0A0A] hover:underline"
                    >
                      {copiedUrl === `${normalizedOrigin}/api/webhooks/paddle` ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Clipboard className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Read-only Google Cloud Run Deployment Info */}
              {selectedProvider.readOnlyDeployment && selectedProvider.deploymentInfo ? (
                <div className="space-y-4">
                  <div className="divide-y divide-[#E8E8E8] rounded-xl border border-[#E8E8E8]">
                    <div className="flex items-center justify-between px-4 py-3 text-[13px]">
                      <span className="text-[#6B6B6B]">Service Name (K_SERVICE)</span>
                      <span className="font-medium text-[#0A0A0A]">
                        {selectedProvider.deploymentInfo.serviceName}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3 text-[13px]">
                      <span className="text-[#6B6B6B]">Revision (K_REVISION)</span>
                      <span className="font-medium text-[#0A0A0A]">
                        {selectedProvider.deploymentInfo.revision}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3 text-[13px]">
                      <span className="text-[#6B6B6B]">APP_URL</span>
                      <span className="font-medium text-[#0A0A0A]">
                        {selectedProvider.deploymentInfo.appUrl}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3 text-[13px]">
                      <span className="text-[#6B6B6B]">PORT / NODE_ENV</span>
                      <span className="tabular-nums font-medium text-[#0A0A0A]">
                        {selectedProvider.deploymentInfo.port} · {selectedProvider.deploymentInfo.nodeEnv}
                      </span>
                    </div>
                  </div>
                  <p className="text-[13px] leading-[1.6] text-[#6B6B6B]">
                    Environment variables and Secret Manager bindings in Google Cloud Run take priority over keys saved in the database. No keys are pasted here.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSave} className="space-y-4">
                  {selectedProvider.fields.map((field) => {
                    const isEnvReadOnly = Boolean(field.readOnly);
                    const showReplace =
                      field.isSecret && !isEnvReadOnly && !replacingSecret[field.key] && field.hasValue;

                    return (
                      <div key={field.key}>
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`field-${field.key}`}
                            className="text-[13px] font-semibold text-[#0A0A0A]"
                          >
                            {field.label}
                          </label>
                          {field.source === 'env' && (
                            <span className="text-[11px] font-medium text-[#6B6B6B]">
                              {isEnvReadOnly
                                ? `Set via environment (${field.envVar})`
                                : `Loaded from environment (${field.envVar})`}
                            </span>
                          )}
                          {field.source === 'store' && (
                            <span className="text-[11px] font-medium text-[#0A0A0A]">
                              Saved
                            </span>
                          )}
                        </div>

                        {isEnvReadOnly ? (
                          <div className="mt-1.5 flex h-10 items-center justify-between rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] px-3.5 text-[13px] text-[#6B6B6B]">
                            <span className="truncate">
                              {field.hasValue
                                ? field.displayValue
                                : 'Not set in environment'}
                            </span>
                            <span className="ml-2 shrink-0 text-[11px] font-medium text-[#0A0A0A]">
                              Read-only
                            </span>
                          </div>
                        ) : showReplace ? (
                          <div className="mt-1.5 flex h-10 items-center justify-between rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] px-3.5">
                            <span className="font-mono text-[13px] text-[#0A0A0A]">
                              {field.displayValue}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setReplacingSecret((prev) => ({ ...prev, [field.key]: true }))
                              }
                              className="cursor-pointer text-[12px] font-semibold text-[#0A0A0A] underline-offset-4 hover:underline"
                            >
                              Replace key
                            </button>
                          </div>
                        ) : field.type === 'select' && field.options ? (
                          <select
                            id={`field-${field.key}`}
                            value={formValues[field.key] ?? field.options[0]}
                            onChange={(e) =>
                              setFormValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                            }
                            className="mt-1.5 h-10 w-full rounded-xl border border-[#E8E8E8] bg-white px-3 text-[14px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
                          >
                            {field.options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="mt-1.5 flex items-center gap-2">
                            <div className="relative flex-1">
                              <input
                                id={`field-${field.key}`}
                                type={
                                  field.isSecret && !showSecret[field.key]
                                    ? 'password'
                                    : 'text'
                                }
                                value={formValues[field.key] ?? ''}
                                onChange={(e) =>
                                  setFormValues((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.value,
                                  }))
                                }
                                placeholder={field.placeholder}
                                autoComplete="off"
                                className="h-10 w-full rounded-xl border border-[#E8E8E8] bg-white pl-3.5 pr-10 text-[14px] text-[#0A0A0A] placeholder:text-[#8C8C8C] focus:border-[#0A0A0A] focus:outline-none"
                              />
                              {field.isSecret && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowSecret((prev) => ({
                                      ...prev,
                                      [field.key]: !prev[field.key],
                                    }))
                                  }
                                  aria-label={
                                    showSecret[field.key] ? 'Hide secret' : 'Show secret'
                                  }
                                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-[#6B6B6B] hover:text-[#0A0A0A]"
                                >
                                  {showSecret[field.key] ? (
                                    <EyeOff className="h-4 w-4" />
                                  ) : (
                                    <Eye className="h-4 w-4" />
                                  )}
                                </button>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handlePaste(field.key)}
                              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#E8E8E8] bg-white px-3 text-[12px] font-medium text-[#0A0A0A] hover:border-[#0A0A0A]"
                            >
                              <Clipboard className="h-3.5 w-3.5" />
                              <span>Paste</span>
                            </button>
                          </div>
                        )}

                        <a
                          href={field.helpUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-[12px] text-[#6B6B6B] hover:text-[#0A0A0A] hover:underline"
                        >
                          <span>{field.helpLabel}</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      </div>
                    );
                  })}

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E8E8E8] pt-5">
                    <div>
                      {confirmRemove ? (
                        <div className="flex items-center gap-2 text-[12px]">
                          <span className="font-medium text-[#991B1B]">
                            Remove stored keys?
                          </span>
                          <button
                            type="button"
                            onClick={() => setConfirmRemove(false)}
                            className="cursor-pointer rounded-lg px-2 py-1 font-medium text-[#6B6B6B] hover:bg-[#F4F4F4]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleRemove}
                            disabled={saving}
                            className="cursor-pointer rounded-lg px-2 py-1 font-semibold text-[#991B1B] hover:bg-[#FAFAFA]"
                          >
                            Confirm remove
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemove(true)}
                          disabled={saving || testing}
                          className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-[#6B6B6B] hover:text-[#991B1B]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove keys</span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleTest}
                        disabled={testing || saving}
                        className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-[#E8E8E8] bg-white px-4 text-[13px] font-semibold text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] disabled:opacity-50"
                      >
                        {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>Test connection</span>
                      </button>

                      <button
                        type="submit"
                        disabled={saving || testing}
                        className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-5 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-50"
                      >
                        {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
