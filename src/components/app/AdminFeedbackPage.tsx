import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Loader2,
  Mail,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
} from 'lucide-react';
import type {
  AppRoute,
  FeedbackCategory,
  FeedbackMessage,
  FeedbackStatus,
  FeedbackSubmission,
  SafeAppConfig,
} from '../../types';
import { apiFetch } from '../../utils/apiFetch';

interface AdminFeedbackPageProps {
  appConfig: SafeAppConfig;
  onNavigate: (to: AppRoute) => void;
}

const CATEGORY_FILTERS: ReadonlyArray<'All' | FeedbackCategory> = [
  'All',
  'General Feedback',
  'Bug Report',
  'Feature Request',
  'Improvement Idea',
];

const STATUS_FILTERS: ReadonlyArray<'All' | FeedbackStatus> = [
  'All',
  'Pending',
  'In Progress',
  'Resolved',
];

const STATUS_OPTIONS: readonly FeedbackStatus[] = ['Pending', 'In Progress', 'Resolved'];

function statusBadgeClasses(status: FeedbackStatus): string {
  switch (status) {
    case 'Resolved':
      return 'border border-[#0A0A0A] bg-[#0A0A0A] text-white dark:border-[#F5F5F5] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]';
    case 'In Progress':
      return 'border border-[#0A0A0A] bg-white text-[#0A0A0A] dark:border-[#A1A1AA] dark:bg-[#1E1E22] dark:text-[#F5F5F5]';
    default:
      return 'border border-[#E8E8E8] bg-[#F4F4F4] text-[#6B6B6B] dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#A1A1AA]';
  }
}

export function AdminFeedbackPage({ appConfig, onNavigate }: AdminFeedbackPageProps) {
  const [categoryFilter, setCategoryFilter] = useState<'All' | FeedbackCategory>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | FeedbackStatus>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [submissions, setSubmissions] = useState<FeedbackSubmission[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeItem, setActiveItem] = useState<FeedbackSubmission | null>(null);
  const [messages, setMessages] = useState<FeedbackMessage[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);

  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    if (!appConfig.session.authenticated || !appConfig.session.isAdmin) return;
    setLoadingList(true);
    setListError(null);
    try {
      const params = new URLSearchParams();
      if (categoryFilter !== 'All') params.set('category', categoryFilter);
      if (statusFilter !== 'All') params.set('status', statusFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const res = await apiFetch(`/api/admin/feedback?${params.toString()}`, {
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load feedback submissions.');
      }
      const list = (data.submissions ?? []) as FeedbackSubmission[];
      setSubmissions(list);
      setSelectedId((prev) => {
        if (prev && list.some((s) => s.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Unable to load feedback inbox.');
    } finally {
      setLoadingList(false);
    }
  }, [
    appConfig.session.authenticated,
    appConfig.session.isAdmin,
    categoryFilter,
    statusFilter,
    searchQuery,
  ]);

  const loadThread = useCallback(
    async (id: string | null) => {
      if (!id || !appConfig.session.authenticated || !appConfig.session.isAdmin) {
        setActiveItem(null);
        setMessages([]);
        return;
      }
      setLoadingThread(true);
      setActionError(null);
      try {
        const res = await apiFetch(`/api/admin/feedback/${encodeURIComponent(id)}`, {
          credentials: 'include',
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load conversation.');
        }
        setActiveItem(data.submission as FeedbackSubmission);
        setMessages((data.messages ?? []) as FeedbackMessage[]);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Unable to open feedback thread.');
      } finally {
        setLoadingThread(false);
      }
    },
    [appConfig.session.authenticated, appConfig.session.isAdmin],
  );

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    loadThread(selectedId);
  }, [selectedId, loadThread]);

  const handleStatusChange = async (nextStatus: FeedbackStatus) => {
    if (!activeItem) return;
    setUpdatingStatus(true);
    setActionNotice(null);
    setActionError(null);
    try {
      const res = await apiFetch(
        `/api/admin/feedback/${encodeURIComponent(activeItem.id)}/status`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ status: nextStatus }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update status.');
      }
      const updated = data.submission as FeedbackSubmission;
      setActiveItem(updated);
      setSubmissions((prev) =>
        prev.map((item) => (item.id === updated.id ? { ...item, status: updated.status, updatedAt: updated.updatedAt } : item)),
      );
      setActionNotice(`Status updated to ${updated.status}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    const trimmed = replyText.trim();
    if (!trimmed) {
      setActionError('Please enter a reply before sending.');
      return;
    }

    setSendingReply(true);
    setActionNotice(null);
    setActionError(null);

    try {
      const res = await apiFetch(
        `/api/admin/feedback/${encodeURIComponent(activeItem.id)}/reply`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ body: trimmed }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to send reply.');
      }

      setReplyText('');
      if (data.submission) {
        setActiveItem(data.submission as FeedbackSubmission);
      }
      if (data.message) {
        setMessages((prev) => [...prev, data.message as FeedbackMessage]);
      } else {
        await loadThread(activeItem.id);
      }
      await loadList();

      const emailResult = data.emailNotification as
        | { sent: boolean; status: string; detail?: string }
        | undefined;
      if (emailResult?.status === 'sent') {
        setActionNotice(`Reply saved and email notification sent to ${activeItem.userEmail}.`);
      } else if (emailResult?.status === 'skipped_preference') {
        setActionNotice(
          `Reply saved in conversation history. User disabled feedback reply emails in their Notification Settings.`,
        );
      } else if (emailResult?.status === 'disabled') {
        setActionNotice(
          'Reply saved in conversation history. Email notification skipped because Resend / Edge Function email delivery is not configured yet.',
        );
      } else if (emailResult?.status === 'failed') {
        setActionNotice(
          `Reply saved, but email notification failed: ${emailResult.detail || 'Email delivery error.'}`,
        );
      } else {
        setActionNotice('Reply saved.');
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  if (!appConfig.session.authenticated) {
    return (
      <div className="mx-auto max-w-[640px] px-5 py-16 text-center sm:px-8">
        <div className="rounded-[20px] border border-[#E8E8E8] bg-white p-8 dark:border-[#262628] dark:bg-[#141416]">
          <ShieldAlert className="mx-auto h-7 w-7 text-[#0A0A0A] dark:text-[#F5F5F5]" strokeWidth={1.8} />
          <h1 className="font-display mt-4 text-[22px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
            Sign in required
          </h1>
          <p className="mt-2 text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
            Please log in with an administrator account to access the Admin Feedback Dashboard.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/login')}
            className="mt-6 cursor-pointer rounded-full bg-[#0A0A0A] px-6 py-2.5 text-[14px] font-semibold text-white hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
          >
            Go to Log In
          </button>
        </div>
      </div>
    );
  }

  if (!appConfig.session.isAdmin) {
    return (
      <div className="mx-auto max-w-[640px] px-5 py-16 text-center sm:px-8">
        <div className="rounded-[20px] border border-[#E8E8E8] bg-white p-8 dark:border-[#262628] dark:bg-[#141416]">
          <ShieldAlert className="mx-auto h-7 w-7 text-[#0A0A0A] dark:text-[#F5F5F5]" strokeWidth={1.8} />
          <h1 className="font-display mt-4 text-[22px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
            Administrator access required
          </h1>
          <p className="mt-2 text-[14px] leading-[1.6] text-[#6B6B6B] dark:text-[#A1A1AA]">
            This dashboard is restricted to Ebook AI administrators (`ADMIN_EMAILS` or `profiles.role = admin`). Your regular feedback submissions remain available under Settings.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/app/settings')}
              className="cursor-pointer rounded-full border border-[#E8E8E8] bg-white px-5 py-2.5 text-[13px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#F5F5F5]"
            >
              Open Settings & Feedback
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/app/create')}
              className="cursor-pointer rounded-full bg-[#0A0A0A] px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
            >
              Back to Workspace
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1160px] px-5 py-8 sm:px-8 sm:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8E8E8] pb-6 dark:border-[#262628]">
        <div>
          <button
            type="button"
            onClick={() => onNavigate('/app/settings')}
            className="mb-3 inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-[#6B6B6B] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Settings</span>
          </button>
          <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5]">
            Admin Feedback Dashboard
          </h1>
          <p className="mt-1 text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
            Review user bug reports, feature requests, and ideas, update ticket status, and reply with email notifications.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadList()}
          disabled={loadingList}
          className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-[#E8E8E8] bg-white px-4 text-[13px] font-semibold text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] disabled:opacity-60 dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </header>

      {/* Filters Bar */}
      <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-[1fr_200px_180px]">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B6B6B] dark:text-[#A1A1AA]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by user name, email, title, or message..."
            aria-label="Search feedback submissions"
            className="h-11 w-full rounded-xl border border-[#E8E8E8] bg-white pl-10 pr-4 text-[14px] text-[#0A0A0A] placeholder:text-[#8C8C8C] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'All' | FeedbackCategory)}
          aria-label="Filter by category"
          className="h-11 cursor-pointer rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[13px] font-medium text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]"
        >
          {CATEGORY_FILTERS.map((cat) => (
            <option key={cat} value={cat}>
              {cat === 'All' ? 'All Categories' : cat}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'All' | FeedbackStatus)}
          aria-label="Filter by status"
          className="h-11 cursor-pointer rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[13px] font-medium text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]"
        >
          {STATUS_FILTERS.map((st) => (
            <option key={st} value={st}>
              {st === 'All' ? 'All Statuses' : st}
            </option>
          ))}
        </select>
      </div>

      {listError && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-[#991B1B]/30 bg-[#FAFAFA] px-4 py-3 text-[13px] font-medium text-[#991B1B] dark:bg-[#1A1A1D] dark:text-[#F87171]"
        >
          {listError}
        </div>
      )}

      {/* Master-Detail Grid */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr]">
        {/* Submissions List */}
        <section
          aria-label="Submitted feedback list"
          className="max-h-[680px] overflow-y-auto rounded-[20px] border border-[#E8E8E8] bg-white p-3 dark:border-[#262628] dark:bg-[#141416]"
        >
          {loadingList && submissions.length === 0 ? (
            <div className="flex items-center justify-center py-16 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              <span>Loading submissions...</span>
            </div>
          ) : submissions.length === 0 ? (
            <div className="px-4 py-14 text-center">
              <MessageSquare
                className="mx-auto h-6 w-6 text-[#6B6B6B] dark:text-[#A1A1AA]"
                strokeWidth={1.8}
              />
              <p className="mt-3 font-display text-[15px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                No feedback found
              </p>
              <p className="mt-1 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                No submissions match the selected filters yet.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {submissions.map((item) => {
                const isSelected = selectedId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      setActionNotice(null);
                      setActionError(null);
                    }}
                    className={`w-full cursor-pointer rounded-2xl border p-4 text-left transition-colors ${
                      isSelected
                        ? 'border-[#0A0A0A] bg-[#F4F4F4] dark:border-[#F5F5F5] dark:bg-[#1E1E22]'
                        : 'border-[#E8E8E8] bg-white hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:hover:border-[#A1A1AA]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        {item.category}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClasses(
                          item.status,
                        )}`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <p className="font-display mt-2 truncate text-[15px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                      {item.title}
                    </p>
                    <p className="mt-1 truncate text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      {item.userName} ({item.userEmail})
                    </p>
                    <p className="mt-2 tabular-nums text-[11px] text-[#8C8C8C] dark:text-[#71717A]">
                      Updated {new Date(item.updatedAt).toLocaleString()}
                      {typeof item.messageCount === 'number' && ` · ${item.messageCount} messages`}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Thread Detail & Admin Actions */}
        <section
          aria-label="Feedback detail and reply"
          className="flex flex-col rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416]"
        >
          {!selectedId ? (
            <div className="flex flex-1 flex-col items-center justify-center py-20 text-center">
              <MessageSquare
                className="h-7 w-7 text-[#6B6B6B] dark:text-[#A1A1AA]"
                strokeWidth={1.7}
              />
              <p className="mt-3 font-display text-[16px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                Select a feedback submission
              </p>
              <p className="mt-1 max-w-[340px] text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                Choose a ticket on the left to inspect user details, update status, and send an administrator reply.
              </p>
            </div>
          ) : loadingThread || !activeItem ? (
            <div className="flex flex-1 items-center justify-center py-20 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              <span>Loading conversation...</span>
            </div>
          ) : (
            <>
              {/* Header + Status Control */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E8E8E8] pb-5 dark:border-[#262628]">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-[#E8E8E8] bg-[#FAFAFA] px-2.5 py-0.5 text-[11px] font-semibold text-[#0A0A0A] dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#F5F5F5]">
                      {activeItem.category}
                    </span>
                    <span className="tabular-nums text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      Submitted {new Date(activeItem.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <h2 className="font-display mt-2.5 text-[20px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                    {activeItem.title}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    <span>
                      From:{' '}
                      <strong className="font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                        {activeItem.userName}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{activeItem.userEmail}</span>
                    </span>
                  </div>
                </div>

                <div className="shrink-0">
                  <label
                    htmlFor="admin-feedback-status"
                    className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B6B6B] dark:text-[#A1A1AA]"
                  >
                    Status
                  </label>
                  <select
                    id="admin-feedback-status"
                    value={activeItem.status}
                    disabled={updatingStatus}
                    onChange={(e) => handleStatusChange(e.target.value as FeedbackStatus)}
                    className="mt-1 h-10 cursor-pointer rounded-xl border border-[#E8E8E8] bg-white px-3 text-[13px] font-semibold text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none disabled:opacity-60 dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Conversation History */}
              <div className="mt-5 flex-1 space-y-3 overflow-y-auto pr-1">
                {messages.length === 0 ? (
                  <div className="rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 dark:border-[#262628] dark:bg-[#1A1A1D]">
                    <p className="text-[12px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                      {activeItem.userName} ({activeItem.userEmail})
                    </p>
                    <p className="mt-2 whitespace-pre-wrap text-[14px] leading-[1.6] text-[#0A0A0A] dark:text-[#F5F5F5]">
                      {activeItem.message}
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isAdminReply = msg.senderRole === 'admin';
                    return (
                      <div
                        key={msg.id}
                        className={`rounded-2xl border p-4 ${
                          isAdminReply
                            ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white dark:border-[#F5F5F5] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]'
                            : 'border-[#E8E8E8] bg-[#FAFAFA] text-[#0A0A0A] dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#F5F5F5]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                          <span className="font-semibold">
                            {isAdminReply ? `Admin · ${msg.senderName}` : `${msg.senderName} (${msg.senderEmail})`}
                          </span>
                          <span
                            className={`tabular-nums ${
                              isAdminReply
                                ? 'text-white/75 dark:text-[#0A0A0A]/75'
                                : 'text-[#6B6B6B] dark:text-[#A1A1AA]'
                            }`}
                          >
                            {new Date(msg.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-[14px] leading-[1.6]">
                          {msg.body}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              {actionError && (
                <p
                  role="alert"
                  className="mt-4 text-[13px] font-medium text-[#991B1B] dark:text-[#F87171]"
                >
                  {actionError}
                </p>
              )}

              {actionNotice && (
                <div className="mt-4 rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-2.5 text-[13px] text-[#0A0A0A] dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#F5F5F5]">
                  {actionNotice}
                </div>
              )}

              {/* Admin Reply Composer */}
              <form
                onSubmit={handleSendReply}
                className="mt-5 border-t border-[#E8E8E8] pt-5 dark:border-[#262628]"
              >
                <label
                  htmlFor="admin-reply-input"
                  className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
                >
                  Reply to {activeItem.userName}
                </label>
                <textarea
                  id="admin-reply-input"
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write an official response. If email delivery is active and the user enabled reply alerts, an email will also be sent..."
                  className="mt-2 w-full resize-none rounded-xl border border-[#E8E8E8] bg-white p-3.5 text-[14px] leading-[1.55] text-[#0A0A0A] placeholder:text-[#8C8C8C] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    Replying updates status automatically if currently Pending.
                  </p>
                  <button
                    type="submit"
                    disabled={sendingReply || !replyText.trim()}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
                  >
                    {sendingReply ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    <span>{sendingReply ? 'Sending Reply...' : 'Send Reply'}</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
