import { useEffect, useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import type { AppRoute, FeedbackCategory } from '../../types';
import { apiFetch } from '../../utils/apiFetch';

interface FeedbackModalProps {
  open: boolean;
  authenticated: boolean;
  onClose: () => void;
  onNavigate: (to: AppRoute) => void;
}

const CATEGORIES: readonly FeedbackCategory[] = [
  'General Feedback',
  'Bug Report',
  'Feature Request',
  'Improvement Idea',
];

export function FeedbackModal({
  open,
  authenticated,
  onClose,
  onNavigate,
}: FeedbackModalProps) {
  const [category, setCategory] = useState<FeedbackCategory>('General Feedback');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedInfo, setSubmittedInfo] = useState<{
    emailSent: boolean;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authenticated) {
      setError('Please log in first to submit feedback and track replies.');
      return;
    }
    if (!title.trim()) {
      setError('Please enter a brief title.');
      return;
    }
    if (!message.trim()) {
      setError('Please enter a description before submitting.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          category,
          title: title.trim(),
          message: message.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit feedback.');
      }
      setSubmittedInfo({ emailSent: Boolean(data.notification?.sent) });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAndClose = () => {
    setSubmittedInfo(null);
    setTitle('');
    setMessage('');
    setError('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-dialog-title"
      onClick={handleResetAndClose}
    >
      <div
        className="w-full max-w-[500px] rounded-[20px] border border-[#E8E8E8] bg-white p-6 shadow-[0_20px_50px_rgba(10,10,10,0.14)] dark:border-[#262628] dark:bg-[#141416] sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="feedback-dialog-title"
              className="font-display text-[20px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]"
            >
              Send Feedback
            </h2>
            <p className="mt-1 text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
              Share a bug report, feature request, or improvement idea.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Close feedback dialog"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#6B6B6B] transition-colors hover:bg-[#F4F4F4] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E22] dark:hover:text-[#F5F5F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {submittedInfo ? (
          <div className="mt-6 rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] p-5 text-left dark:border-[#262628] dark:bg-[#1A1A1D]">
            <div className="flex items-center gap-2.5 text-[#0A0A0A] dark:text-[#F5F5F5]">
              <Check className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
              <p className="font-display text-[15px] font-bold">Feedback submitted</p>
            </div>
            <p className="mt-2 text-[14px] leading-[1.6] text-[#6B6B6B] dark:text-[#A1A1AA]">
              {submittedInfo.emailSent
                ? 'Your feedback has been saved and our team has been notified by email. You can track status and replies in Settings -> Support & Feedback.'
                : 'Your feedback has been saved. You can view updates and administrator replies anytime in Settings -> Support & Feedback.'}
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  handleResetAndClose();
                  onNavigate('/app/settings');
                }}
                className="cursor-pointer rounded-full border border-[#E8E8E8] px-4 py-2 text-[13px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262628] dark:text-[#F5F5F5]"
              >
                View My Feedback
              </button>
              <button
                type="button"
                onClick={handleResetAndClose}
                className="cursor-pointer rounded-full bg-[#0A0A0A] px-5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="feedback-category"
                className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
              >
                Category
              </label>
              <select
                id="feedback-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
                className="mt-1.5 h-11 w-full rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[14px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
              >
                {CATEGORIES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="feedback-title"
                className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
              >
                Title
              </label>
              <input
                id="feedback-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError('');
                }}
                maxLength={140}
                placeholder="Brief summary of your feedback"
                className="mt-1.5 h-11 w-full rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[14px] text-[#0A0A0A] placeholder:text-[#8C8C8C] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
              />
            </div>

            <div>
              <label
                htmlFor="feedback-message"
                className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
              >
                Details
              </label>
              <textarea
                id="feedback-message"
                rows={4}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Tell us what happened or what you'd like to see..."
                className="mt-1.5 w-full resize-none rounded-xl border border-[#E8E8E8] bg-white p-3.5 text-[14px] leading-[1.55] text-[#0A0A0A] placeholder:text-[#8C8C8C] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
              />
              {error && (
                <p role="alert" className="mt-1.5 text-[13px] font-medium text-[#991B1B] dark:text-[#F87171]">
                  {error}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate('/app/settings');
                }}
                className="cursor-pointer text-[12px] font-medium text-[#6B6B6B] underline underline-offset-4 hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
              >
                View past submissions
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-6 py-2.5 text-[14px] font-semibold text-white transition-all duration-150 hover:bg-[#262626] disabled:opacity-60 dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{submitting ? 'Sending...' : 'Send Feedback'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
