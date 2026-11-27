import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  CreditCard,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Monitor,
  Moon,
  Palette,
  Send,
  Shield,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import type {
  AppRoute,
  FeedbackCategory,
  FeedbackMessage,
  FeedbackSubmission,
  SafeAppConfig,
  ThemePreference,
  UserSettingsBundle,
} from '../../types';
import { apiFetch } from '../../utils/apiFetch';
import { applyThemePreference, resolveEffectiveTheme } from '../../utils/theme';

export type SettingsSectionId =
  | 'profile'
  | 'account'
  | 'appearance'
  | 'notifications'
  | 'security'
  | 'feedback';

interface SettingsPageProps {
  appConfig: SafeAppConfig;
  initialSection?: SettingsSectionId;
  onSessionUpdated: () => Promise<void>;
  onLogout: () => Promise<void>;
  onNavigate: (to: AppRoute) => void;
}

const SETTINGS_NAV: Array<{
  id: SettingsSectionId;
  label: string;
  description: string;
  icon: typeof User;
}> = [
  { id: 'profile', label: 'Profile', description: 'Avatar & display name', icon: User },
  { id: 'account', label: 'Account', description: 'Provider & deletion', icon: CreditCard },
  { id: 'appearance', label: 'Appearance', description: 'Theme & defaults', icon: Palette },
  { id: 'notifications', label: 'Notifications', description: 'Email preferences', icon: Bell },
  { id: 'security', label: 'Privacy & Security', description: 'OTP auth & sessions', icon: Shield },
  { id: 'feedback', label: 'Support & Feedback', description: 'Bugs, ideas & replies', icon: MessageSquare },
];

const FEEDBACK_CATEGORIES: FeedbackCategory[] = [
  'General Feedback',
  'Bug Report',
  'Feature Request',
  'Improvement Idea',
];

function getInitialSection(propSection?: SettingsSectionId): SettingsSectionId {
  if (propSection) return propSection;
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const s = params.get('section') || params.get('tab');
    if (
      s === 'profile' ||
      s === 'account' ||
      s === 'appearance' ||
      s === 'notifications' ||
      s === 'security' ||
      s === 'feedback'
    ) {
      return s;
    }
  }
  return 'profile';
}

export function SettingsPage({
  appConfig,
  initialSection,
  onSessionUpdated,
  onLogout,
  onNavigate,
}: SettingsPageProps) {
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(() =>
    getInitialSection(initialSection),
  );
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [bundle, setBundle] = useState<UserSettingsBundle | null>(null);

  // A. Profile
  const [displayName, setDisplayName] = useState(appConfig.session.displayName || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileStatus, setProfileStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // B. Account Deletion
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // C. Appearance & Workspace Preferences
  const [theme, setTheme] = useState<ThemePreference>('light');
  const [language, setLanguage] = useState('English (US)');
  const [defaultBookType, setDefaultBookType] = useState('Non-Fiction / Business');
  const [autoSave, setAutoSave] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsStatus, setPrefsStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // D. Notifications
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [feedbackReplyNotifications, setFeedbackReplyNotifications] = useState(true);
  const [productAnnouncements, setProductAnnouncements] = useState(true);
  const [savingNotifs, setSavingNotifs] = useState(false);
  const [notifStatus, setNotifStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // E. Privacy & Security
  const [signingOutAll, setSigningOutAll] = useState(false);
  const [sessionsFeedback, setSessionsFeedback] = useState<string | null>(null);

  // F. Support & Feedback
  const [fbCategory, setFbCategory] = useState<FeedbackCategory>('General Feedback');
  const [fbTitle, setFbTitle] = useState('');
  const [fbMessage, setFbMessage] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);
  const [fbSubmitNotice, setFbSubmitNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [submissions, setSubmissions] = useState<FeedbackSubmission[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<FeedbackMessage[]>([]);
  const [selectedSubmission, setSelectedSubmission] = useState<FeedbackSubmission | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoadingSettings(true);
    setLoadError(null);
    try {
      const res = await apiFetch('/api/settings', { credentials: 'include' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Unable to load your settings.');
      }
      const data = (await res.json()) as UserSettingsBundle;
      setBundle(data);
      setDisplayName(data.profile.displayName || '');
      setTheme(data.preferences.theme);
      applyThemePreference(data.preferences.theme, true);
      setLanguage(data.preferences.language);
      setDefaultBookType(data.preferences.defaultBookType);
      setAutoSave(data.preferences.autoSave);
      setEmailNotifications(data.notifications.emailNotifications);
      setFeedbackReplyNotifications(data.notifications.feedbackReplyNotifications);
      setProductAnnouncements(data.notifications.productAnnouncements);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load settings.');
    } finally {
      setLoadingSettings(false);
    }
  }, []);

  const loadFeedbackSubmissions = useCallback(async () => {
    setLoadingThreads(true);
    try {
      const res = await apiFetch('/api/feedback', { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as { submissions?: FeedbackSubmission[] };
        setSubmissions(data.submissions ?? []);
      }
    } catch {
      // ignore
    } finally {
      setLoadingThreads(false);
    }
  }, []);

  const openThread = useCallback(async (feedbackId: string) => {
    setSelectedThreadId(feedbackId);
    setLoadingMessages(true);
    setReplyError(null);
    try {
      const res = await apiFetch(`/api/feedback/${encodeURIComponent(feedbackId)}`, {
        credentials: 'include',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          submission: FeedbackSubmission;
          messages: FeedbackMessage[];
        };
        setSelectedSubmission(data.submission);
        setThreadMessages(data.messages);
      }
    } catch {
      // ignore
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    if (appConfig.session.authenticated) {
      loadSettings();
      loadFeedbackSubmissions();
    } else {
      setLoadingSettings(false);
    }
  }, [appConfig.session.authenticated, loadSettings, loadFeedbackSubmissions]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setProfileStatus({ type: 'error', text: 'Display name cannot be empty.' });
      return;
    }
    setSavingProfile(true);
    setProfileStatus(null);
    try {
      const res = await apiFetch('/api/settings/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ displayName: displayName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to update profile.');
      }
      setBundle((prev) => (prev ? { ...prev, profile: data.profile } : prev));
      await onSessionUpdated();
      setProfileStatus({ type: 'success', text: 'Profile saved.' });
    } catch (err) {
      setProfileStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update profile.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const persistPreferences = async (next: {
    theme?: ThemePreference;
    language?: string;
    defaultBookType?: string;
    autoSave?: boolean;
  }) => {
    setSavingPrefs(true);
    setPrefsStatus(null);
    try {
      const res = await apiFetch('/api/settings/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(next),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save preferences.');
      }
      setBundle((prev) => (prev ? { ...prev, preferences: data.preferences } : prev));
      setPrefsStatus({ type: 'success', text: 'Preferences saved.' });
    } catch (err) {
      setPrefsStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save preferences.',
      });
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleThemeSelect = async (nextTheme: ThemePreference) => {
    setTheme(nextTheme);
    applyThemePreference(nextTheme, true);
    await persistPreferences({ theme: nextTheme });
  };

  const handleSaveWorkspacePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistPreferences({ theme, language, defaultBookType, autoSave });
  };

  const handleSaveNotifications = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNotifs(true);
    setNotifStatus(null);
    try {
      const res = await apiFetch('/api/settings/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          emailNotifications,
          feedbackReplyNotifications,
          productAnnouncements,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to save notification preferences.');
      }
      setBundle((prev) => (prev ? { ...prev, notifications: data.notifications } : prev));
      setNotifStatus({ type: 'success', text: 'Notification preferences updated.' });
    } catch (err) {
      setNotifStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update notification preferences.',
      });
    } finally {
      setSavingNotifs(false);
    }
  };

  const handleSignOutAllDevices = async () => {
    setSigningOutAll(true);
    setSessionsFeedback(null);
    try {
      await onLogout();
    } catch {
      setSessionsFeedback('Unable to sign out of active sessions cleanly.');
    } finally {
      setSigningOutAll(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmText.trim() !== 'DELETE') {
      setDeleteError('Type DELETE in all caps to confirm permanent deletion.');
      return;
    }
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      const res = await apiFetch('/api/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ confirmText: 'DELETE' }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete account.');
      }
      const clerkGlobal = (
        window as unknown as { Clerk?: { signOut?: () => Promise<void> } }
      ).Clerk;
      if (clerkGlobal?.signOut) {
        await clerkGlobal.signOut().catch(() => {});
      }
      await onSessionUpdated();
      onNavigate('/');
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete account.');
      setDeletingAccount(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setFbSubmitNotice(null);
    if (!fbTitle.trim()) {
      setFbSubmitNotice({ type: 'error', text: 'Please add a short feedback title.' });
      return;
    }
    if (!fbMessage.trim()) {
      setFbSubmitNotice({ type: 'error', text: 'Please enter feedback details.' });
      return;
    }

    setSubmittingFb(true);
    try {
      const res = await apiFetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          category: fbCategory,
          title: fbTitle.trim(),
          message: fbMessage.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to submit feedback.');
      }

      setFbTitle('');
      setFbMessage('');
      const notifStatusText = data.notification?.sent
        ? 'Administrator email notification sent.'
        : 'Saved to your feedback history (admin email skipped because Resend is not configured).';

      setFbSubmitNotice({
        type: 'success',
        text: `Feedback submitted. ${notifStatusText}`,
      });
      await loadFeedbackSubmissions();
      if (data.submission?.id) {
        await openThread(data.submission.id);
      }
    } catch (err) {
      setFbSubmitNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to submit feedback.',
      });
    } finally {
      setSubmittingFb(false);
    }
  };

  const handleUserReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedThreadId || !replyText.trim()) return;
    setSendingReply(true);
    setReplyError(null);
    try {
      const res = await apiFetch(`/api/feedback/${encodeURIComponent(selectedThreadId)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ body: replyText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to send reply.');
      }
      setReplyText('');
      setThreadMessages((prev) => [...prev, data.message]);
      await loadFeedbackSubmissions();
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  if (!appConfig.session.authenticated) {
    return (
      <div className="mx-auto max-w-[640px] px-5 py-16 text-center sm:px-8">
        <div className="rounded-[20px] border border-[#E8E8E8] bg-white p-8 dark:border-[#262628] dark:bg-[#141416]">
          <h1 className="font-display text-[24px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
            Sign in to access Settings
          </h1>
          <p className="mt-2 text-[14px] leading-[1.6] text-[#6B6B6B] dark:text-[#A1A1AA]">
            Manage your profile, appearance theme, notification preferences, security, and feedback conversations after signing in.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="cursor-pointer rounded-full bg-[#0A0A0A] px-6 py-2.5 text-[14px] font-semibold text-white hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E4E4E7]"
            >
              Log In
            </button>
          </div>
        </div>
      </div>
    );
  }

  const profile = bundle?.profile;
  const effectiveTheme = resolveEffectiveTheme(theme);
  const avatarInitials = ((appConfig.session.email || 'U').trim().charAt(0) || 'U').toUpperCase();

  return (
    <div className="mx-auto max-w-[1060px] px-5 py-10 sm:px-8 sm:py-12">
      <header className="border-b border-[#E8E8E8] pb-6 dark:border-[#262628]">
        <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5]">
          Settings
        </h1>
        <p className="mt-1.5 text-[15px] text-[#6B6B6B] dark:text-[#A1A1AA]">
          Manage your profile, account security, appearance theme, notifications, and feedback.
        </p>
      </header>

      {loadError && (
        <div
          role="alert"
          className="mt-6 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3 text-[13px] font-medium text-[#991B1B] dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#F87171]"
        >
          {loadError}
        </div>
      )}

      <div className="mt-8 flex flex-col gap-8 lg:flex-row lg:items-start">
        {/* Settings Sidebar / Navigation */}
        <nav
          aria-label="Settings sections"
          className="flex shrink-0 gap-1.5 overflow-x-auto pb-2 lg:w-[240px] lg:flex-col lg:overflow-visible lg:pb-0"
        >
          {SETTINGS_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex shrink-0 cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors ${
                  active
                    ? 'bg-[#F4F4F4] text-[#0A0A0A] dark:bg-[#1E1E22] dark:text-[#F5F5F5]'
                    : 'text-[#6B6B6B] hover:bg-[#FAFAFA] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:bg-[#141416] dark:hover:text-[#F5F5F5]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <div className="min-w-0">
                  <p className={`whitespace-nowrap text-[13px] ${active ? 'font-semibold' : 'font-medium'}`}>
                    {item.label}
                  </p>
                  <p className="hidden truncate text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA] lg:block">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Main Content Area */}
        <div className="min-w-0 flex-1 space-y-6">
          {loadingSettings ? (
            <div className="flex items-center gap-2 rounded-[20px] border border-[#E8E8E8] bg-white p-8 text-[14px] text-[#6B6B6B] dark:border-[#262628] dark:bg-[#141416] dark:text-[#A1A1AA]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Loading your settings...</span>
            </div>
          ) : (
            <>
              {/* A. PROFILE SETTINGS */}
              {activeSection === 'profile' && (
                <form
                  onSubmit={handleSaveProfile}
                  className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416] sm:p-7"
                >
                  <h2 className="font-display text-[18px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                    Profile Settings
                  </h2>
                  <p className="mt-1 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    Update how your name appears in Ebook AI and feedback conversations.
                  </p>

                  <div className="mt-6 flex items-center gap-4 border-b border-[#E8E8E8] pb-6 dark:border-[#262628]">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#0A0A0A] font-display text-[20px] font-bold text-white dark:bg-[#F5F5F5] dark:text-[#0A0A0A]">
                      {avatarInitials}
                    </div>
                    <div className="min-w-0">
                      <p className="font-display truncate text-[16px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                        {displayName || appConfig.session.email}
                      </p>
                      <p className="mt-0.5 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Email OTP account · {profile?.role === 'admin' ? 'Administrator' : 'Member'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-6 space-y-5">
                    <div>
                      <label
                        htmlFor="profile-display-name"
                        className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
                      >
                        Display Name
                      </label>
                      <input
                        id="profile-display-name"
                        type="text"
                        value={displayName}
                        onChange={(e) => {
                          setDisplayName(e.target.value);
                          setProfileStatus(null);
                        }}
                        maxLength={80}
                        placeholder="Your name"
                        className="mt-1.5 h-11 w-full rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[14px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] dark:focus:border-[#F5F5F5]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="profile-email"
                        className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
                      >
                        Email Address
                      </label>
                      <input
                        id="profile-email"
                        type="email"
                        readOnly
                        value={profile?.email || appConfig.session.email || ''}
                        className="mt-1.5 h-11 w-full cursor-not-allowed rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] px-3.5 text-[14px] text-[#6B6B6B] focus:outline-none dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#A1A1AA]"
                      />
                      <p className="mt-1.5 text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Primary sign-in email address associated with this account.
                      </p>
                    </div>
                  </div>

                  {profileStatus && (
                    <p
                      role={profileStatus.type === 'error' ? 'alert' : undefined}
                      className={`mt-5 rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3 text-[13px] dark:border-[#262628] dark:bg-[#1A1A1D] ${
                        profileStatus.type === 'error'
                          ? 'font-medium text-[#991B1B] dark:text-[#F87171]'
                          : 'font-medium text-[#0A0A0A] dark:text-[#F5F5F5]'
                      }`}
                    >
                      {profileStatus.text}
                    </p>
                  )}

                  <div className="mt-6 flex justify-end border-t border-[#E8E8E8] pt-5 dark:border-[#262628]">
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-60 dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E4E4E7]"
                    >
                      {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>{savingProfile ? 'Saving...' : 'Save Changes'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* B. ACCOUNT SETTINGS */}
              {activeSection === 'account' && (
                <div className="space-y-6">
                  <section className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416] sm:p-7">
                    <h2 className="font-display text-[18px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                      Account Information
                    </h2>
                    <p className="mt-1 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      Details about your authentication provider, account status, and registration.
                    </p>

                    <dl className="mt-6 grid grid-cols-1 gap-5 border-t border-[#E8E8E8] pt-5 dark:border-[#262628] sm:grid-cols-2">
                      <div>
                        <dt className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Connected Provider
                        </dt>
                        <dd className="mt-1 text-[14px] font-medium text-[#0A0A0A] dark:text-[#F5F5F5]">
                          Email Code &amp; Password (Clerk)
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Account Status
                        </dt>
                        <dd className="mt-1 text-[14px] font-medium text-[#0A0A0A] dark:text-[#F5F5F5]">
                          Active
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Account Created
                        </dt>
                        <dd className="mt-1 tabular-nums text-[14px] font-medium text-[#0A0A0A] dark:text-[#F5F5F5]">
                          {profile?.createdAt
                            ? new Date(profile.createdAt).toLocaleDateString(undefined, {
                                year: 'numeric',
                                month: 'long',
                                day: 'numeric',
                              })
                            : 'Available after sign-in'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Unique User ID
                        </dt>
                        <dd className="mt-1 truncate font-mono text-[12px] text-[#0A0A0A] dark:text-[#F5F5F5]">
                          {profile?.userId || appConfig.session.userId}
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E8E8E8] pt-5 dark:border-[#262628]">
                      <div>
                        <p className="text-[14px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                          Sign Out
                        </p>
                        <p className="mt-0.5 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                          End your session on this browser.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await onLogout();
                        }}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#E8E8E8] bg-white px-5 py-2.5 text-[13px] font-semibold text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5]"
                      >
                        <LogOut className="h-4 w-4" aria-hidden="true" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </section>

                  {/* Account Deletion Section */}
                  <section className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416] sm:p-7">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <h3 className="font-display text-[17px] font-bold text-[#991B1B] dark:text-[#F87171]">
                          Delete Account
                        </h3>
                        <p className="mt-1 text-[13px] leading-[1.6] text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Permanently remove your account, saved books, preferences, and feedback conversations. This action cannot be undone.
                        </p>
                      </div>
                      {!deleteDialogOpen && (
                        <button
                          type="button"
                          onClick={() => setDeleteDialogOpen(true)}
                          className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#991B1B] px-4 py-2 text-[13px] font-semibold text-[#991B1B] transition-colors hover:bg-[#991B1B] hover:text-white dark:border-[#F87171] dark:text-[#F87171] dark:hover:bg-[#991B1B] dark:hover:text-white"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Delete Account</span>
                        </button>
                      )}
                    </div>

                    {deleteDialogOpen && (
                      <form
                        onSubmit={handleDeleteAccount}
                        className="mt-5 space-y-4 border-t border-[#E8E8E8] pt-5 dark:border-[#262628]"
                      >
                        <div>
                          <label
                            htmlFor="delete-confirm-input"
                            className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
                          >
                            Type <span className="font-mono">DELETE</span> to permanently delete your account
                          </label>
                          <input
                            id="delete-confirm-input"
                            type="text"
                            value={deleteConfirmText}
                            onChange={(e) => {
                              setDeleteConfirmText(e.target.value);
                              setDeleteError(null);
                            }}
                            placeholder="DELETE"
                            className="mt-1.5 h-11 w-full rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[14px] text-[#0A0A0A] focus:border-[#991B1B] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                          />
                        </div>
                        {deleteError && (
                          <p role="alert" className="text-[13px] font-medium text-[#991B1B] dark:text-[#F87171]">
                            {deleteError}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center justify-end gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteDialogOpen(false);
                              setDeleteConfirmText('');
                              setDeleteError(null);
                            }}
                            className="cursor-pointer rounded-full border border-[#E8E8E8] px-4 py-2 text-[13px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262628] dark:text-[#F5F5F5]"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={deletingAccount || deleteConfirmText.trim() !== 'DELETE'}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#991B1B] px-5 py-2 text-[13px] font-semibold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {deletingAccount && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            <span>Confirm Permanent Deletion</span>
                          </button>
                        </div>
                      </form>
                    )}
                  </section>
                </div>
              )}

              {/* C. APPEARANCE SETTINGS */}
              {activeSection === 'appearance' && (
                <div className="space-y-6">
                  <section className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416] sm:p-7">
                    <h2 className="font-display text-[18px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                      Theme
                    </h2>
                    <p className="mt-1 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      Choose how Ebook AI looks across all workspace and public pages. Currently showing{' '}
                      <span className="font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                        {effectiveTheme === 'dark' ? 'Dark' : 'Light'}
                      </span>{' '}
                      mode.
                    </p>

                    <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {(
                        [
                          {
                            id: 'light',
                            label: 'Light',
                            desc: 'Crisp pure white canvas',
                            icon: Sun,
                          },
                          {
                            id: 'dark',
                            label: 'Dark',
                            desc: 'Monochrome charcoal surface',
                            icon: Moon,
                          },
                          {
                            id: 'system',
                            label: 'System Default',
                            desc: 'Follows your OS setting',
                            icon: Monitor,
                          },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const selected = theme === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleThemeSelect(opt.id)}
                            aria-pressed={selected}
                            className={`flex cursor-pointer flex-col items-start rounded-2xl border p-4 text-left transition-colors ${
                              selected
                                ? 'border-[#0A0A0A] bg-[#F4F4F4] dark:border-[#F5F5F5] dark:bg-[#1E1E22]'
                                : 'border-[#E8E8E8] bg-white hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:hover:border-[#F5F5F5]'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between">
                              <Icon
                                className="h-4 w-4 text-[#0A0A0A] dark:text-[#F5F5F5]"
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                              {selected && (
                                <Check
                                  className="h-4 w-4 text-[#0A0A0A] dark:text-[#F5F5F5]"
                                  strokeWidth={2.2}
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                            <p className="mt-3 text-[14px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                              {opt.label}
                            </p>
                            <p className="mt-0.5 text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                              {opt.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Workspace Preferences */}
                  <form
                    onSubmit={handleSaveWorkspacePreferences}
                    className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416] sm:p-7"
                  >
                    <h2 className="font-display text-[17px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                      Workspace Preferences
                    </h2>

                    <div className="mt-5 space-y-5">
                      <div>
                        <label
                          htmlFor="settings-language"
                          className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
                        >
                          Language
                        </label>
                        <select
                          id="settings-language"
                          value={language}
                          onChange={(e) => setLanguage(e.target.value)}
                          className="mt-1.5 h-11 w-full rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[14px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                        >
                          <option>English (US)</option>
                          <option>English (UK)</option>
                          <option>Spanish</option>
                          <option>French</option>
                          <option>German</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="settings-book-type"
                          className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
                        >
                          Default Book Type
                        </label>
                        <select
                          id="settings-book-type"
                          value={defaultBookType}
                          onChange={(e) => setDefaultBookType(e.target.value)}
                          className="mt-1.5 h-11 w-full rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[14px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                        >
                          <option>Non-Fiction / Business</option>
                          <option>Children's Story</option>
                          <option>Colouring Book</option>
                          <option>Workbook / Journal</option>
                          <option>Fiction Novel</option>
                          <option>Educational Guide</option>
                        </select>
                      </div>

                      <div className="flex items-center justify-between gap-4 border-t border-[#E8E8E8] pt-5 dark:border-[#262628]">
                        <div>
                          <p className="text-[14px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                            Auto-save drafts
                          </p>
                          <p className="mt-0.5 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                            Keep prompt and draft settings saved while editing.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={autoSave}
                          aria-label="Toggle auto-save drafts"
                          onClick={() => setAutoSave((prev) => !prev)}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                            autoSave
                              ? 'bg-[#0A0A0A] dark:bg-[#F5F5F5]'
                              : 'bg-[#D4D4D4] dark:bg-[#3F3F46]'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform dark:bg-[#0A0A0A] ${
                              autoSave ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E8E8E8] pt-5 dark:border-[#262628]">
                      <div>
                        {prefsStatus && (
                          <span
                            className={`text-[13px] font-medium ${
                              prefsStatus.type === 'error'
                                ? 'text-[#991B1B] dark:text-[#F87171]'
                                : 'text-[#0A0A0A] dark:text-[#F5F5F5]'
                            }`}
                          >
                            {prefsStatus.text}
                          </span>
                        )}
                      </div>
                      <button
                        type="submit"
                        disabled={savingPrefs}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-60 dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E4E4E7]"
                      >
                        {savingPrefs && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>Save Preferences</span>
                      </button>
                    </div>
                  </form>

                  <section className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416]">
                    <div>
                      <h3 className="font-display text-[16px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                        Tools & Integrations
                      </h3>
                      <p className="mt-1 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Review publishing presets and connected document workflows.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('/app/integrations')}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#E8E8E8] px-4 py-2 text-[13px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262628] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5]"
                    >
                      <span>Open Integrations</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </section>
                </div>
              )}

              {/* D. NOTIFICATION SETTINGS */}
              {activeSection === 'notifications' && (
                <form
                  onSubmit={handleSaveNotifications}
                  className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416] sm:p-7"
                >
                  <h2 className="font-display text-[18px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                    Notification Preferences
                  </h2>
                  <p className="mt-1 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    Control which optional emails Ebook AI sends to {profile?.email || appConfig.session.email}.
                  </p>

                  <div className="mt-6 divide-y divide-[#E8E8E8] border-t border-[#E8E8E8] dark:divide-[#262628] dark:border-[#262628]">
                    <div className="flex items-center justify-between gap-4 py-4">
                      <div>
                        <p className="text-[14px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                          Email notifications
                        </p>
                        <p className="mt-0.5 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Master switch for optional product and support email updates.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={emailNotifications}
                        aria-label="Toggle email notifications"
                        onClick={() => setEmailNotifications((v) => !v)}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                          emailNotifications
                            ? 'bg-[#0A0A0A] dark:bg-[#F5F5F5]'
                            : 'bg-[#D4D4D4] dark:bg-[#3F3F46]'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform dark:bg-[#0A0A0A] ${
                            emailNotifications ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-4">
                      <div>
                        <p className="text-[14px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                          Feedback reply notifications
                        </p>
                        <p className="mt-0.5 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Email you whenever an administrator replies to your feedback or bug reports.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={feedbackReplyNotifications}
                        aria-label="Toggle feedback reply notifications"
                        onClick={() => setFeedbackReplyNotifications((v) => !v)}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                          feedbackReplyNotifications
                            ? 'bg-[#0A0A0A] dark:bg-[#F5F5F5]'
                            : 'bg-[#D4D4D4] dark:bg-[#3F3F46]'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform dark:bg-[#0A0A0A] ${
                            feedbackReplyNotifications ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-4">
                      <div>
                        <p className="text-[14px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                          Product announcements
                        </p>
                        <p className="mt-0.5 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Occasional updates about new book templates and writing tools.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={productAnnouncements}
                        aria-label="Toggle product announcements"
                        onClick={() => setProductAnnouncements((v) => !v)}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                          productAnnouncements
                            ? 'bg-[#0A0A0A] dark:bg-[#F5F5F5]'
                            : 'bg-[#D4D4D4] dark:bg-[#3F3F46]'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform dark:bg-[#0A0A0A] ${
                            productAnnouncements ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-4">
                      <div>
                        <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                          <Lock className="h-3.5 w-3.5 text-[#6B6B6B] dark:text-[#A1A1AA]" aria-hidden="true" />
                          <span>Important account & security notifications</span>
                        </p>
                        <p className="mt-0.5 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Required alerts for authentication notices, account deletions, and security updates are always enabled.
                        </p>
                      </div>
                      <span className="shrink-0 text-[12px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                        Always On
                      </span>
                    </div>
                  </div>

                  {notifStatus && (
                    <p
                      role={notifStatus.type === 'error' ? 'alert' : undefined}
                      className={`mt-4 rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3 text-[13px] font-medium dark:border-[#262628] dark:bg-[#1A1A1D] ${
                        notifStatus.type === 'error'
                          ? 'text-[#991B1B] dark:text-[#F87171]'
                          : 'text-[#0A0A0A] dark:text-[#F5F5F5]'
                      }`}
                    >
                      {notifStatus.text}
                    </p>
                  )}

                  <div className="mt-6 flex justify-end border-t border-[#E8E8E8] pt-5 dark:border-[#262628]">
                    <button
                      type="submit"
                      disabled={savingNotifs}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-60 dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E4E4E7]"
                    >
                      {savingNotifs && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>Save Notification Preferences</span>
                    </button>
                  </div>
                </form>
              )}

              {/* E. PRIVACY & SECURITY */}
              {activeSection === 'security' && (
                <div className="space-y-6">
                  <section className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416] sm:p-7">
                    <h2 className="font-display text-[18px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                      Privacy & Security
                    </h2>
                    <p className="mt-1 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      Your books, preferences, and feedback threads are isolated to your account with Supabase Row Level Security.
                    </p>

                    <div className="mt-5 rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 dark:border-[#262628] dark:bg-[#1A1A1D]">
                      <p className="text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                        Authentication Method: Email Code &amp; Password (Clerk)
                      </p>
                      <p className="mt-1 text-[13px] leading-[1.55] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Your account ({' '}
                        <span className="font-medium text-[#0A0A0A] dark:text-[#F5F5F5]">
                          {profile?.email || appConfig.session.email}
                        </span>
                        ) supports single-use six-digit email verification codes via Ebook AI email delivery as well as password sign-in and password recovery.
                      </p>
                    </div>

                    {/* Active Sessions */}
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E8E8E8] pt-6 dark:border-[#262628]">
                      <div>
                        <p className="text-[14px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                          Active Sessions
                        </p>
                        <p className="mt-0.5 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Revoke active sessions across all browsers and devices.
                        </p>
                        {sessionsFeedback && (
                          <p className="mt-2 text-[13px] font-medium text-[#991B1B] dark:text-[#F87171]">
                            {sessionsFeedback}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handleSignOutAllDevices}
                        disabled={signingOutAll}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-60 dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E4E4E7]"
                      >
                        {signingOutAll && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>Sign Out of All Devices</span>
                      </button>
                    </div>
                  </section>

                  <section className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416]">
                    <div>
                      <h3 className="font-display text-[16px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                        Data & Account Removal
                      </h3>
                      <p className="mt-1 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Permanently delete your Ebook AI profile and all saved records.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSection('account');
                        setDeleteDialogOpen(true);
                      }}
                      className="cursor-pointer rounded-full border border-[#991B1B] px-4 py-2 text-[13px] font-semibold text-[#991B1B] hover:bg-[#991B1B] hover:text-white dark:border-[#F87171] dark:text-[#F87171]"
                    >
                      Manage Account Deletion
                    </button>
                  </section>
                </div>
              )}

              {/* F. SUPPORT & FEEDBACK */}
              {activeSection === 'feedback' && (
                <div className="space-y-6">
                  {/* Submit Feedback Form */}
                  <form
                    onSubmit={handleSubmitFeedback}
                    className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416] sm:p-7"
                  >
                    <h2 className="font-display text-[18px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                      Submit Feedback or Report an Issue
                    </h2>
                    <p className="mt-1 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      Submitting as {profile?.displayName || appConfig.session.displayName} ({profile?.email || appConfig.session.email}).
                    </p>

                    <div className="mt-5 space-y-4">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="settings-fb-category"
                            className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
                          >
                            Category
                          </label>
                          <select
                            id="settings-fb-category"
                            value={fbCategory}
                            onChange={(e) => setFbCategory(e.target.value as FeedbackCategory)}
                            className="mt-1.5 h-11 w-full rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[14px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                          >
                            {FEEDBACK_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="settings-fb-title"
                            className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
                          >
                            Title
                          </label>
                          <input
                            id="settings-fb-title"
                            type="text"
                            value={fbTitle}
                            onChange={(e) => setFbTitle(e.target.value)}
                            maxLength={140}
                            placeholder="Short summary..."
                            className="mt-1.5 h-11 w-full rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[14px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="settings-fb-message"
                          className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
                        >
                          Detailed Description
                        </label>
                        <textarea
                          id="settings-fb-message"
                          rows={4}
                          value={fbMessage}
                          onChange={(e) => setFbMessage(e.target.value)}
                          placeholder="Describe your idea, improvement, or steps to reproduce a bug..."
                          className="mt-1.5 w-full resize-y rounded-xl border border-[#E8E8E8] bg-white p-3.5 text-[14px] leading-[1.55] text-[#0A0A0A] placeholder:text-[#8C8C8C] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                        />
                      </div>
                    </div>

                    {fbSubmitNotice && (
                      <p
                        role={fbSubmitNotice.type === 'error' ? 'alert' : undefined}
                        className={`mt-4 rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3 text-[13px] font-medium dark:border-[#262628] dark:bg-[#1A1A1D] ${
                          fbSubmitNotice.type === 'error'
                            ? 'text-[#991B1B] dark:text-[#F87171]'
                            : 'text-[#0A0A0A] dark:text-[#F5F5F5]'
                        }`}
                      >
                        {fbSubmitNotice.text}
                      </p>
                    )}

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Direct support: support@ebook-ai.com
                      </span>
                      <button
                        type="submit"
                        disabled={submittingFb}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-60 dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E4E4E7]"
                      >
                        {submittingFb && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>{submittingFb ? 'Submitting...' : 'Submit Feedback'}</span>
                      </button>
                    </div>
                  </form>

                  {/* Previous Feedback & Conversation History */}
                  <section className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416] sm:p-7">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E8E8] pb-4 dark:border-[#262628]">
                      <div>
                        <h3 className="font-display text-[17px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                          Your Feedback & Replies
                        </h3>
                        <p className="mt-0.5 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Select any submission to read administrator replies or continue the conversation.
                        </p>
                      </div>
                      {appConfig.session.isAdmin && (
                        <button
                          type="button"
                          onClick={() => onNavigate('/app/admin/feedback')}
                          className="cursor-pointer text-[13px] font-semibold text-[#0A0A0A] underline underline-offset-4 dark:text-[#F5F5F5]"
                        >
                          Open Admin Feedback Dashboard
                        </button>
                      )}
                    </div>

                    {loadingThreads ? (
                      <div className="flex items-center gap-2 py-6 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Loading your feedback...</span>
                      </div>
                    ) : submissions.length === 0 ? (
                      <p className="py-6 text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                        You have not submitted any feedback yet. Use the form above to send a note.
                      </p>
                    ) : (
                      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-5">
                        {/* Submissions list */}
                        <div className="space-y-2 lg:col-span-2">
                          {submissions.map((item) => {
                            const active = selectedThreadId === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => openThread(item.id)}
                                className={`w-full cursor-pointer rounded-xl border p-3.5 text-left transition-colors ${
                                  active
                                    ? 'border-[#0A0A0A] bg-[#F4F4F4] dark:border-[#F5F5F5] dark:bg-[#1E1E22]'
                                    : 'border-[#E8E8E8] bg-white hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:hover:border-[#F5F5F5]'
                                }`}
                              >
                                <p className="truncate text-[14px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                                  {item.title}
                                </p>
                                <p className="mt-1 tabular-nums text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                                  {item.category} · {item.status} ·{' '}
                                  {new Date(item.createdAt).toLocaleDateString()}
                                </p>
                              </button>
                            );
                          })}
                        </div>

                        {/* Conversation viewer */}
                        <div className="rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 dark:border-[#262628] dark:bg-[#0B0B0C] lg:col-span-3">
                          {!selectedSubmission ? (
                            <p className="py-10 text-center text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                              Select a feedback thread on the left to view replies.
                            </p>
                          ) : loadingMessages ? (
                            <div className="flex items-center gap-2 py-6 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                              <Loader2 className="h-4 w-4 animate-spin" />
                              <span>Loading conversation...</span>
                            </div>
                          ) : (
                            <div className="space-y-4">
                              <div className="border-b border-[#E8E8E8] pb-3 dark:border-[#262628]">
                                <h4 className="font-display text-[15px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                                  {selectedSubmission.title}
                                </h4>
                                <p className="mt-0.5 tabular-nums text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                                  {selectedSubmission.category} · Status: {selectedSubmission.status}
                                </p>
                              </div>

                              <div className="max-h-[300px] space-y-3 overflow-y-auto pr-1">
                                {threadMessages.map((msg) => (
                                  <div
                                    key={msg.id}
                                    className={`rounded-xl border p-3 ${
                                      msg.senderRole === 'admin'
                                        ? 'border-[#0A0A0A] bg-white dark:border-[#F5F5F5] dark:bg-[#1E1E22]'
                                        : 'border-[#E8E8E8] bg-white dark:border-[#262628] dark:bg-[#141416]'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                                      <span className="font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                                        {msg.senderRole === 'admin'
                                          ? `${msg.senderName} (Administrator)`
                                          : msg.senderName}
                                      </span>
                                      <span className="tabular-nums">
                                        {new Date(msg.createdAt).toLocaleString()}
                                      </span>
                                    </div>
                                    <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-[1.55] text-[#0A0A0A] dark:text-[#F5F5F5]">
                                      {msg.body}
                                    </p>
                                  </div>
                                ))}
                              </div>

                              <form onSubmit={handleUserReply} className="space-y-2.5 border-t border-[#E8E8E8] pt-3 dark:border-[#262628]">
                                <label htmlFor="user-thread-reply" className="sr-only">
                                  Reply to conversation
                                </label>
                                <textarea
                                  id="user-thread-reply"
                                  rows={2}
                                  value={replyText}
                                  onChange={(e) => setReplyText(e.target.value)}
                                  placeholder="Write a follow-up reply..."
                                  className="w-full resize-none rounded-xl border border-[#E8E8E8] bg-white p-3 text-[13px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]"
                                />
                                {replyError && (
                                  <p role="alert" className="text-[12px] font-medium text-[#991B1B] dark:text-[#F87171]">
                                    {replyError}
                                  </p>
                                )}
                                <div className="flex justify-end">
                                  <button
                                    type="submit"
                                    disabled={sendingReply || !replyText.trim()}
                                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#262626] disabled:opacity-50 dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
                                  >
                                    <Send className="h-3 w-3" aria-hidden="true" />
                                    <span>{sendingReply ? 'Sending...' : 'Send Reply'}</span>
                                  </button>
                                </div>
                              </form>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </section>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
