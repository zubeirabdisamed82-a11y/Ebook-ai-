export type AppRoute =
  | '/'
  | '/create'
  | '/signup'
  | '/login'
  | '/auth/callback'
  | '/privacy'
  | '/terms'
  | '/cookies'
  | '/contact'
  | '/blog'
  | '/tools'
  | '/ebook-types'
  | '/glossary'
  | '/for/creators'
  | '/for/authors'
  | '/for/educators'
  | '/for/publishers'
  | '/app'
  | '/app/create'
  | '/app/books'
  | '/app/colouring-books'
  | '/app/templates'
  | '/app/account'
  | '/app/settings'
  | '/app/integrations'
  | '/app/api-mcp'
  | '/app/upgrade'
  | '/app/admin/feedback';

export type CreationMode = 'Plan' | 'Build';

export type ThemePreference = 'light' | 'dark' | 'system';

export type PlanTierId = 'starter' | 'pro' | 'studio';

export type ChapterDepth = 'concise' | 'standard' | 'deep';

export type FeedbackCategory =
  | 'General Feedback'
  | 'Bug Report'
  | 'Feature Request'
  | 'Improvement Idea';

export type FeedbackStatus = 'Pending' | 'In Progress' | 'Resolved';

export interface NavigateOptions {
  promptDraft?: string;
  selectedPlan?: string | null;
  selectedTemplateName?: string | null;
  pendingId?: string | null;
  hash?: string;
  query?: string;
}

export interface AttachedChatFile {
  id: string;
  name: string;
  kind: 'image' | 'reference';
  sizeLabel: string;
  file?: File;
}

export interface ServiceFlags {
  clerk: boolean;
  emailDelivery: boolean;
  paddle: boolean;
  resend: boolean;
  posthog: boolean;
  gemini: boolean;
  openai: boolean;
  ai: boolean;
}

export interface SafeSessionInfo {
  authenticated: boolean;
  userId: string | null;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  identityProvider: 'email' | null;
  createdAt: string | null;
  isAdmin: boolean;
  authProvider: 'clerk' | null;
}

export interface SafeAppConfig {
  appUrl: string;
  clerkPublishableKey: string | null;
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  paddleEnv: 'sandbox' | 'production' | null;
  paddleClientToken: string | null;
  posthogKey: string | null;
  posthogHost: string | null;
  flags: ServiceFlags;
  integrationsPanelEnabled: boolean;
  canManageIntegrations?: boolean;
  allRequiredVerified: boolean;
  session: SafeSessionInfo;
}

export interface ChapterBrief {
  title: string;
  objective: string;
  keyPoints: string[];
  visualPrompt?: string;
}

export interface BookCoverConcept {
  headline: string;
  blurb: string;
  artDirection: string;
}

export interface BookBlueprint {
  subtitle: string;
  summary: string;
  targetAudience: string;
  tone: string;
  writingStyle: string;
  chapterDepth: ChapterDepth;
  trimSize: '6x9' | '8.5x11' | 'A4';
  keyThemes: string[];
  glossary: string[];
  referenceContext: string;
  coverConcept: BookCoverConcept;
  chapterBriefs: ChapterBrief[];
}

export interface BookChapter {
  id: string;
  title: string;
  content: string;
  brief?: string;
  summary?: string;
  visualPrompt?: string;
  wordCount?: number;
  updatedAt: string;
}

export interface BookRecord {
  id: string;
  userId: string;
  title: string;
  prompt: string;
  bookType: string;
  status: 'Draft' | 'In Progress' | 'Completed';
  planChapters: string[];
  planApproved: boolean;
  chapters: BookChapter[];
  blueprint?: Partial<BookBlueprint>;
  createdAt: string;
  updatedAt: string;
}

export interface UserSettingsBundle {
  profile: {
    userId: string;
    email: string;
    displayName: string;
    avatarUrl: string | null;
    authProvider: 'email';
    role: 'user' | 'admin';
    createdAt: string | null;
    updatedAt: string | null;
  };
  preferences: {
    theme: ThemePreference;
    language: string;
    defaultBookType: string;
    autoSave: boolean;
  };
  notifications: {
    emailNotifications: boolean;
    feedbackReplyNotifications: boolean;
    productAnnouncements: boolean;
    securityAlertsLocked: true;
  };
}

export interface FeedbackSubmission {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  category: FeedbackCategory;
  title: string;
  message: string;
  status: FeedbackStatus;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
  lastReplyAt?: string | null;
}

export interface FeedbackMessage {
  id: string;
  feedbackId: string;
  senderUserId: string;
  senderRole: 'user' | 'admin';
  senderName: string;
  senderEmail: string;
  body: string;
  createdAt: string;
}
