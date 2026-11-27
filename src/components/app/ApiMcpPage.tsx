import { useState } from 'react';
import { ArrowLeft, Check, Clipboard, Loader2, Terminal } from 'lucide-react';
import type { AppRoute, SafeAppConfig } from '../../types';
import { apiFetch } from '../../utils/apiFetch';

interface ApiMcpPageProps {
  appConfig: SafeAppConfig;
  onNavigate: (to: AppRoute) => void;
}

const ENDPOINTS = [
  { method: 'GET', path: '/api/books', purpose: 'List all saved books owned by your account' },
  { method: 'POST', path: '/api/books/plan', purpose: 'Generate a structured book blueprint' },
  { method: 'POST', path: '/api/books/:id/generate', purpose: 'Generate chapters sequentially with continuity' },
  { method: 'GET', path: '/api/credits', purpose: 'Check active plan tier and generation balance' },
  { method: 'GET', path: '/api/settings', purpose: 'Fetch profile, theme, and notification preferences' },
];

export function ApiMcpPage({ appConfig, onNavigate }: ApiMcpPageProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : appConfig.appUrl;

  const mcpConfigJson = JSON.stringify(
    {
      mcpServers: {
        'ebook-ai': {
          url: `${origin}/api`,
          headers: {
            Authorization: 'Bearer <YOUR_CLERK_SESSION_TOKEN>',
          },
        },
      },
    },
    null,
    2,
  );

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleVerifySessionApi = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiFetch('/api/books');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTestResult({
          ok: false,
          text: data.error || `API returned HTTP ${res.status}.`,
        });
        return;
      }
      const count = Array.isArray(data.books) ? data.books.length : 0;
      setTestResult({
        ok: true,
        text: `Verified live workspace API access (HTTP 200 · ${count} book${count === 1 ? '' : 's'} accessible).`,
      });
    } catch {
      setTestResult({ ok: false, text: 'Network error testing API endpoint.' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[900px] px-5 py-10 sm:px-8 sm:py-12">
      <button
        type="button"
        onClick={() => onNavigate('/app/create')}
        className="inline-flex cursor-pointer items-center gap-2 text-[14px] font-medium text-[#6B6B6B] transition-colors hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        <span>Back to Workspace</span>
      </button>

      <header className="mt-5 flex flex-wrap items-end justify-between gap-4 border-b border-[#E8E8E8] pb-6 dark:border-[#262628]">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5]">
            API &amp; MCP
          </h1>
          <p className="mt-1.5 text-[15px] text-[#6B6B6B] dark:text-[#A1A1AA]">
            Workspace API endpoints, dual-AI capabilities, and MCP client configuration for your account.
          </p>
        </div>

        <button
          type="button"
          onClick={handleVerifySessionApi}
          disabled={testing}
          className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-5 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-60 dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
        >
          {testing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{testing ? 'Checking...' : 'Verify API Access'}</span>
        </button>
      </header>

      {testResult && (
        <div
          role={testResult.ok ? 'status' : 'alert'}
          className={`mt-6 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] px-5 py-3.5 text-[13.5px] font-medium dark:border-[#262628] dark:bg-[#141416] ${
            testResult.ok
              ? 'text-[#0A0A0A] dark:text-[#F5F5F5]'
              : 'text-[#991B1B] dark:text-[#F87171]'
          }`}
        >
          {testResult.text}
        </div>
      )}

      <div className="mt-8 space-y-6">
        {/* Base URL & Active Providers */}
        <section className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416]">
          <h2 className="font-display text-[17px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
            Workspace Endpoint &amp; AI Runtime
          </h2>
          <p className="mt-1 text-[13.5px] text-[#6B6B6B] dark:text-[#A1A1AA]">
            Requests authenticate with your active Clerk session Bearer token or HttpOnly session cookie. Provider API keys remain strictly on the server.
          </p>

          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-2.5 dark:border-[#262628] dark:bg-[#0B0B0C]">
            <code className="truncate font-mono text-[13px] text-[#0A0A0A] dark:text-[#F5F5F5]">
              {origin}/api
            </code>
            <button
              type="button"
              onClick={() => void handleCopy('base-url', `${origin}/api`)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-[12.5px] font-semibold text-[#0A0A0A] hover:underline dark:text-[#F5F5F5]"
            >
              {copiedId === 'base-url' ? (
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

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#E8E8E8] px-4 py-3 dark:border-[#262628]">
              <p className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                Gemini Engine
              </p>
              <p className="mt-0.5 text-[14px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                {appConfig.flags.gemini ? 'Enabled on server' : 'Not configured'}
              </p>
            </div>
            <div className="rounded-xl border border-[#E8E8E8] px-4 py-3 dark:border-[#262628]">
              <p className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                OpenAI Engine
              </p>
              <p className="mt-0.5 text-[14px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                {appConfig.flags.openai ? 'Enabled on server' : 'Not configured'}
              </p>
            </div>
          </div>
        </section>

        {/* Available Endpoints */}
        <section className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416]">
          <h2 className="font-display text-[17px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
            Authenticated Endpoints
          </h2>
          <div className="mt-4 divide-y divide-[#E8E8E8] rounded-xl border border-[#E8E8E8] dark:divide-[#262628] dark:border-[#262628]">
            {ENDPOINTS.map((ep) => (
              <div
                key={ep.path}
                className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="flex items-center gap-2.5">
                  <span className="rounded-md bg-[#F4F4F4] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0A0A0A] dark:bg-[#1E1E22] dark:text-[#F5F5F5]">
                    {ep.method}
                  </span>
                  <code className="font-mono text-[13px] text-[#0A0A0A] dark:text-[#F5F5F5]">
                    {ep.path}
                  </code>
                </div>
                <span className="text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                  {ep.purpose}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* MCP Client Snippet */}
        <section className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[17px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                MCP Client Configuration
              </h2>
              <p className="mt-1 text-[13.5px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                Use your authenticated Clerk session token when connecting external tools.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy('mcp-json', mcpConfigJson)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#E8E8E8] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262628] dark:text-[#F5F5F5]"
            >
              {copiedId === 'mcp-json' ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Clipboard className="h-3.5 w-3.5" />
                  <span>Copy JSON</span>
                </>
              )}
            </button>
          </div>
          <pre className="mt-4 overflow-x-auto rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 font-mono text-[12.5px] leading-[1.6] text-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]">
            {mcpConfigJson}
          </pre>
        </section>
      </div>
    </div>
  );
}
