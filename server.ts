import './server/config/loadEnv.js';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {
  attachSession,
  canBypassAdminInUnconfiguredDev,
  clearSessionCookie,
  invalidateClerkUserCache,
  isIntegrationsPanelEnabled,
  issueSessionCookie,
  requireAdmin,
  requireAuth,
  requireFeedbackAdmin,
  verifySameOriginOnMutation,
} from './server/auth.js';
import { getServerEnv, validateStartupEnv } from './server/config/env.js';
import {
  getEffectiveSupabaseConfig,
  getPublicBrowserConfig,
  getRecentAuditLogs,
  getSafeAdminProvidersSummary,
  PROVIDER_DEFINITIONS,
  removeProviderConfig,
  resolveProviderValues,
  saveProviderConfig,
  updateProviderVerificationStatus,
  type ProviderId,
} from './server/integrationsStore.js';
import { testProviderConnection } from './server/providerTests.js';
import {
  createUserBook,
  deleteUserBook,
  getUserBookById,
  listUserBooks,
  updateUserBook,
  uploadBookAssetToStorage,
  type BookChapter,
} from './server/services/booksStore.js';
import {
  applyPaddleWebhookEvent,
  consumeGenerationCredit,
  getUserEntitlement,
  refundGenerationCredit,
} from './server/services/creditLedger.js';
import {
  assistChapterEditWithDualAi,
  generateBookChaptersWithDualAi,
  generateBookPlanWithDualAi,
  generateSingleChapterWithDualAi,
  getAvailableAiProviders,
  type AiProviderChoice,
} from './server/services/aiProvider.js';
import {
  createPaddleCheckoutTransaction,
  resolvePlanTierFromPriceIds,
  verifyPaddleSignatureHeader,
  type PlanTierId,
} from './server/services/paddle.js';
import {
  sendFeedbackAdminNotification,
  sendFeedbackReplyEmail,
  sendTransactionalEmail,
} from './server/services/resend.js';
import {
  getRecentEmailDeliveryStatus,
  handleClerkWebhookRequest,
} from './server/services/clerkEmailWebhook.js';
import {
  deleteUserAccount,
  getUserSettings,
  syncUserProfileOnAuth,
  updateNotificationPreferences,
  updateUserPreferences,
  updateUserProfile,
} from './server/services/settingsStore.js';
import {
  addAdminFeedbackReply,
  addUserFeedbackReply,
  createFeedbackSubmission,
  getFeedbackThreadAdmin,
  getUserFeedbackThread,
  isValidFeedbackCategory,
  isValidFeedbackStatus,
  listAllFeedbackAdmin,
  listUserFeedbackSubmissions,
  updateFeedbackStatusAdmin,
} from './server/services/feedbackStore.js';

function isValidProviderId(val: string): val is ProviderId {
  return PROVIDER_DEFINITIONS.some((p) => p.id === val);
}

function parseAiChoice(raw: unknown): AiProviderChoice {
  return raw === 'gemini' || raw === 'openai' ? raw : 'auto';
}

async function startServer() {
  // Read & validate environment configuration once at startup
  const env = getServerEnv();
  const startup = validateStartupEnv();

  if (startup.startupError) {
    console.error(`[Startup Error] ${startup.startupError}`);
    process.exit(1);
  }

  if (startup.missingClerkNames.length > 0) {
    console.warn(
      `[Startup Notice] Missing Clerk environment variables (${startup.missingClerkNames.join(', ')}). Authentication is disabled until configured. See docs/INTEGRATIONS.md.`,
    );
  }

  if (startup.missingSupabaseNames.length > 0) {
    const effectiveSupa = getEffectiveSupabaseConfig();
    if (effectiveSupa.fullEnabled) {
      console.warn(
        `[Startup Notice] Environment variables (${startup.missingSupabaseNames.join(', ')}) are unset; using saved Supabase credentials in dev. Set them as environment variables before production deployment. See docs/INTEGRATIONS.md.`,
      );
    } else {
      console.warn(
        `[Startup Notice] Missing core Supabase environment variables (${startup.missingSupabaseNames.join(', ')}). Database and storage persistence are disabled until configured. See docs/INTEGRATIONS.md.`,
      );
    }
  }
  if (startup.missingAllAiProviders) {
    console.warn(
      '[Startup Notice] Neither GEMINI_API_KEY nor OPENAI_API_KEY is set. AI generation buttons will show "AI generation is not configured" until configured. See docs/INTEGRATIONS.md.',
    );
  }

  const app = express();
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Clerk webhook endpoint (must precede express.json to preserve raw body for Svix verification)
  app.post(
    '/api/webhooks/clerk',
    express.raw({ type: 'application/json', limit: '2mb' }),
    handleClerkWebhookRequest,
  );

  // Capture raw body for Paddle webhook HMAC signature verification
  app.use(
    express.json({
      limit: '10mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    }),
  );
  app.use(attachSession);
  app.use('/api', verifySameOriginOnMutation);

  // Public safe browser config (NEVER returns secrets)
  app.get('/api/config', async (req, res) => {
    try {
      const publicConfig = await getPublicBrowserConfig();
      const panelEnabled = isIntegrationsPanelEnabled();
      const isAdminUser = Boolean(req.sessionUser?.isAdmin);
      const canAccessAdminPanel = Boolean(
        panelEnabled && (isAdminUser || canBypassAdminInUnconfiguredDev()),
      );
      const summary = canAccessAdminPanel ? await getSafeAdminProvidersSummary() : null;

      let displayName = req.sessionUser?.displayName ?? null;
      let avatarUrl = req.sessionUser?.avatarUrl ?? null;
      let identityProvider = req.sessionUser?.identityProvider ?? null;
      let createdAt = req.sessionUser?.createdAt ?? null;
      let syncedIsAdmin = isAdminUser;

      if (req.sessionUser) {
        const synced = await syncUserProfileOnAuth(req.sessionUser).catch(() => null);
        if (synced) {
          displayName = synced.displayName;
          avatarUrl = synced.avatarUrl;
          identityProvider = synced.authProvider;
          createdAt = synced.createdAt;
          if (synced.role === 'admin') syncedIsAdmin = true;
        }
      }

      res.json({
        appUrl: env.appUrl || `${req.protocol}://${req.get('host')}`,
        clerkPublishableKey: publicConfig.clerkPublishableKey,
        supabaseUrl: publicConfig.supabaseUrl,
        supabaseAnonKey: publicConfig.supabaseAnonKey,
        paddleEnv: publicConfig.paddleEnv,
        paddleClientToken: publicConfig.paddleClientToken,
        posthogKey: publicConfig.posthogKey,
        posthogHost: publicConfig.posthogHost,
        flags: publicConfig.flags,
        integrationsPanelEnabled: panelEnabled,
        canManageIntegrations: canAccessAdminPanel,
        allRequiredVerified: summary ? summary.allRequiredVerified : false,
        session: {
          authenticated: Boolean(req.sessionUser),
          userId: req.sessionUser?.userId ?? null,
          email: req.sessionUser?.email ?? null,
          displayName,
          avatarUrl,
          identityProvider,
          createdAt,
          isAdmin: syncedIsAdmin,
          authProvider: req.sessionUser?.authProvider ?? null,
        },
      });
    } catch {
      res.status(500).json({ error: 'Failed to load application configuration.' });
    }
  });

  // Safe, non-PII, OTP-free email delivery readiness and status check for auth UX
  app.get('/api/auth/delivery-status', async (req, res) => {
    try {
      const publicConfig = await getPublicBrowserConfig();
      const rawEmail = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
      const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawEmail);
      const lastDelivery = validEmail ? getRecentEmailDeliveryStatus(rawEmail) : null;

      res.json({
        emailDeliveryConfigured: Boolean(publicConfig.flags.emailDelivery),
        clerkConfigured: Boolean(publicConfig.flags.clerk),
        lastDelivery: lastDelivery
          ? {
              status: lastDelivery.status,
              ttlSeconds: lastDelivery.ttlSeconds,
              templateSlug: lastDelivery.templateSlug,
              errorMessage: lastDelivery.errorMessage,
              updatedAt: lastDelivery.updatedAt,
            }
          : null,
      });
    } catch {
      res.status(500).json({ error: 'Failed to check email delivery status.' });
    }
  });

  // Exchange a verified Clerk Bearer JWT for an HttpOnly session cookie
  app.post('/api/auth/session', async (req, res) => {
    if (env.clerk.status !== 'enabled') {
      res.status(503).json({ error: 'Clerk authentication is not configured.' });
      return;
    }
    if (!req.sessionUser || req.sessionUser.authProvider !== 'clerk') {
      res.status(401).json({ error: 'Valid Clerk authorization token required.' });
      return;
    }

    const syncedProfile = await syncUserProfileOnAuth(req.sessionUser);
    const effectiveAdmin = Boolean(req.sessionUser.isAdmin || syncedProfile.role === 'admin');

    issueSessionCookie(
      res,
      {
        email: req.sessionUser.email,
        userId: req.sessionUser.userId,
        clerkUserId: req.sessionUser.clerkUserId,
        displayName: syncedProfile.displayName,
        avatarUrl: syncedProfile.avatarUrl,
        identityProvider: syncedProfile.authProvider,
        createdAt: syncedProfile.createdAt,
      },
      req,
    );

    if (req.body?.sendWelcome === true) {
      await sendTransactionalEmail({
        userId: req.sessionUser.userId,
        to: req.sessionUser.email,
        template: 'welcome',
      });
    }

    res.json({
      authenticated: true,
      userId: req.sessionUser.userId,
      email: req.sessionUser.email,
      displayName: syncedProfile.displayName,
      avatarUrl: syncedProfile.avatarUrl,
      identityProvider: syncedProfile.authProvider,
      createdAt: syncedProfile.createdAt,
      isAdmin: effectiveAdmin,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(res, req);
    res.json({ ok: true });
  });

  // Complete Working Settings Center Endpoints (Profile, Appearance, Preferences, Notifications, Account Deletion)
  app.get('/api/settings', requireAuth, async (req, res) => {
    try {
      const settings = await getUserSettings(req.sessionUser!);
      res.json(settings);
    } catch {
      res.status(500).json({ error: 'Failed to load settings.' });
    }
  });

  app.patch('/api/settings/profile', requireAuth, async (req, res) => {
    try {
      const displayName =
        typeof req.body?.displayName === 'string' ? req.body.displayName : '';
      const profile = await updateUserProfile(req.sessionUser!, { displayName });
      issueSessionCookie(
        res,
        {
          email: profile.email,
          userId: profile.userId,
          clerkUserId: req.sessionUser!.clerkUserId,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
          identityProvider: profile.authProvider,
          createdAt: profile.createdAt,
        },
        req,
      );
      res.json({ profile });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to update profile.',
      });
    }
  });

  app.patch('/api/settings/preferences', requireAuth, async (req, res) => {
    try {
      const preferences = await updateUserPreferences(req.sessionUser!, {
        theme: req.body?.theme,
        language: req.body?.language,
        defaultBookType: req.body?.defaultBookType,
        autoSave: req.body?.autoSave,
      });
      res.json({ preferences });
    } catch {
      res.status(500).json({ error: 'Unable to save preferences.' });
    }
  });

  app.patch('/api/settings/notifications', requireAuth, async (req, res) => {
    try {
      const notifications = await updateNotificationPreferences(req.sessionUser!, {
        emailNotifications: req.body?.emailNotifications,
        feedbackReplyNotifications: req.body?.feedbackReplyNotifications,
        productAnnouncements: req.body?.productAnnouncements,
      });
      res.json({ notifications });
    } catch {
      res.status(500).json({ error: 'Unable to save notification preferences.' });
    }
  });

  app.delete('/api/account', requireAuth, async (req, res) => {
    const confirmText =
      typeof req.body?.confirmText === 'string' ? req.body.confirmText.trim() : '';
    if (confirmText !== 'DELETE') {
      res.status(400).json({ error: 'Type DELETE to confirm permanent account deletion.' });
      return;
    }

    try {
      await deleteUserAccount(req.sessionUser!);
      invalidateClerkUserCache(req.sessionUser!.clerkUserId);
      clearSessionCookie(res, req);
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete account.',
      });
    }
  });

  // User Feedback & Conversation Endpoints
  app.get('/api/feedback', requireAuth, async (req, res) => {
    try {
      const submissions = await listUserFeedbackSubmissions(req.sessionUser!);
      res.json({ submissions });
    } catch {
      res.status(500).json({ error: 'Failed to load feedback submissions.' });
    }
  });

  app.post('/api/feedback', requireAuth, async (req, res) => {
    const category = isValidFeedbackCategory(req.body?.category)
      ? req.body.category
      : 'General Feedback';
    const title = typeof req.body?.title === 'string' ? req.body.title : '';
    const message = typeof req.body?.message === 'string' ? req.body.message : '';

    try {
      const settings = await getUserSettings(req.sessionUser!).catch(() => null);
      const authorName = settings?.profile.displayName || req.sessionUser!.displayName;
      const submission = await createFeedbackSubmission(req.sessionUser!, {
        category,
        title,
        message,
        userName: authorName,
      });

      const appUrl = env.appUrl || `${req.protocol}://${req.get('host')}`;
      const notification = await sendFeedbackAdminNotification({
        userId: req.sessionUser!.userId,
        userName: authorName,
        userEmail: req.sessionUser!.email,
        category,
        title: submission.title,
        message: submission.message,
        appUrl,
      });

      res.status(201).json({ submission, notification });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to submit feedback.',
      });
    }
  });

  app.get('/api/feedback/:id', requireAuth, async (req, res) => {
    try {
      const thread = await getUserFeedbackThread(req.sessionUser!, String(req.params.id));
      if (!thread) {
        res.status(404).json({ error: 'Feedback conversation not found.' });
        return;
      }
      res.json(thread);
    } catch {
      res.status(500).json({ error: 'Failed to load conversation.' });
    }
  });

  app.post('/api/feedback/:id/messages', requireAuth, async (req, res) => {
    const body =
      typeof req.body?.body === 'string'
        ? req.body.body
        : typeof req.body?.message === 'string'
          ? req.body.message
          : '';
    try {
      const added = await addUserFeedbackReply(req.sessionUser!, String(req.params.id), body);
      if (!added) {
        res.status(404).json({ error: 'Feedback conversation not found.' });
        return;
      }

      const appUrl = env.appUrl || `${req.protocol}://${req.get('host')}`;
      await sendFeedbackAdminNotification({
        userId: req.sessionUser!.userId,
        userName: req.sessionUser!.displayName,
        userEmail: req.sessionUser!.email,
        category: added.submission.category,
        title: `Follow-up: ${added.submission.title}`,
        message: added.message.body,
        appUrl,
      }).catch(() => {});

      res.status(201).json(added);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to send reply.',
      });
    }
  });

  // Administrator-Only Feedback Management Endpoints
  app.get('/api/admin/feedback', requireFeedbackAdmin, async (req, res) => {
    try {
      const submissions = await listAllFeedbackAdmin({
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });
      res.json({ submissions });
    } catch {
      res.status(500).json({ error: 'Failed to load feedback queue.' });
    }
  });

  app.get('/api/admin/feedback/:id', requireFeedbackAdmin, async (req, res) => {
    try {
      const thread = await getFeedbackThreadAdmin(String(req.params.id));
      if (!thread) {
        res.status(404).json({ error: 'Feedback thread not found.' });
        return;
      }
      res.json(thread);
    } catch {
      res.status(500).json({ error: 'Failed to load feedback thread.' });
    }
  });

  app.patch('/api/admin/feedback/:id/status', requireFeedbackAdmin, async (req, res) => {
    if (!isValidFeedbackStatus(req.body?.status)) {
      res.status(400).json({ error: 'Invalid status. Expected Pending, In Progress, or Resolved.' });
      return;
    }
    try {
      const submission = await updateFeedbackStatusAdmin(
        String(req.params.id),
        req.body.status,
      );
      if (!submission) {
        res.status(404).json({ error: 'Feedback thread not found.' });
        return;
      }
      res.json({ submission });
    } catch {
      res.status(500).json({ error: 'Failed to update feedback status.' });
    }
  });

  app.post('/api/admin/feedback/:id/reply', requireFeedbackAdmin, async (req, res) => {
    const body =
      typeof req.body?.body === 'string'
        ? req.body.body
        : typeof req.body?.message === 'string'
          ? req.body.message
          : '';
    const status = isValidFeedbackStatus(req.body?.status) ? req.body.status : undefined;

    try {
      const result = await addAdminFeedbackReply(
        req.sessionUser!,
        String(req.params.id),
        { body, status },
      );
      if (!result) {
        res.status(404).json({ error: 'Feedback thread not found.' });
        return;
      }

      const appUrl = env.appUrl || `${req.protocol}://${req.get('host')}`;
      const emailResult = await sendFeedbackReplyEmail({
        recipientUserId: result.submission.userId,
        recipientEmail: result.submission.userEmail,
        title: result.submission.title,
        status: result.submission.status,
        replyBody: result.message.body,
        appUrl,
      });

      res.status(201).json({ ...result, emailNotification: emailResult, emailResult });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to send reply.',
      });
    }
  });

  // Server-side entitlements & credit ledger status
  app.get('/api/credits', requireAuth, async (req, res) => {
    try {
      const entitlement = await getUserEntitlement(req.sessionUser!.userId);
      res.json(entitlement);
    } catch {
      res.status(500).json({ error: 'Failed to load account entitlement.' });
    }
  });

  // Core Books CRUD & Planning/Generation Endpoints
  app.get('/api/books', requireAuth, async (req, res) => {
    try {
      const books = await listUserBooks(req.sessionUser!);
      res.json({ books });
    } catch {
      res.status(500).json({ error: 'Failed to load your books.' });
    }
  });

  app.get('/api/books/:id', requireAuth, async (req, res) => {
    try {
      const book = await getUserBookById(req.sessionUser!, String(req.params.id));
      if (!book) {
        res.status(404).json({ error: 'Book not found.' });
        return;
      }
      res.json({ book });
    } catch {
      res.status(500).json({ error: 'Failed to load book.' });
    }
  });

  app.post('/api/books/plan', requireAuth, async (req, res) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const templateName =
      typeof req.body?.templateName === 'string' ? req.body.templateName.trim() : null;
    const referenceContext =
      typeof req.body?.referenceContext === 'string'
        ? req.body.referenceContext.slice(0, 12000)
        : undefined;
    const targetAudience =
      typeof req.body?.targetAudience === 'string' ? req.body.targetAudience.trim() : undefined;
    const tone = typeof req.body?.tone === 'string' ? req.body.tone.trim() : undefined;
    const chapterCount =
      typeof req.body?.chapterCount === 'number' &&
      req.body.chapterCount >= 3 &&
      req.body.chapterCount <= 16
        ? Math.floor(req.body.chapterCount)
        : undefined;
    const providerChoice = parseAiChoice(req.body?.provider);

    if (!prompt) {
      res.status(400).json({ error: 'Describe the book you want to create first.' });
      return;
    }

    try {
      const avail = await getAvailableAiProviders();
      if (!avail.any) {
        const derivedTitle =
          prompt.length > 52 ? `${prompt.slice(0, 52).trim()}...` : prompt || 'Untitled Book Plan';
        const defaultChapters = [
          'Chapter 1: Opening Premise & Foundation',
          'Chapter 2: Core Exploration & Principles',
          'Chapter 3: Key Turning Point & Application',
          'Chapter 4: Synthesis & Next Steps',
        ];
        res.json({
          aiConfigured: false,
          providerUsed: null,
          plan: {
            title: derivedTitle,
            subtitle: '',
            bookType: templateName || 'Ebook',
            targetAudience: targetAudience || 'General readers',
            tone: tone || 'Clear & engaging',
            writingStyle: 'Structured editorial prose',
            summary: 'AI generation is not configured. Edit this blueprint manually and save your book.',
            keyThemes: [],
            glossary: [],
            coverConcept: {
              headline: derivedTitle,
              blurb: prompt.slice(0, 200),
              artDirection: 'Clean minimalist typography on light editorial background.',
            },
            chapters: defaultChapters,
            chapterBriefs: defaultChapters.map((title) => ({
              title,
              objective: 'Develop this chapter section clearly.',
              keyPoints: [],
            })),
          },
        });
        return;
      }

      const { plan, providerUsed } = await generateBookPlanWithDualAi({
        prompt,
        templateName,
        referenceContext,
        targetAudience,
        tone,
        chapterCount,
        provider: providerChoice,
      });
      res.json({ aiConfigured: true, providerUsed, plan });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to generate book plan.',
      });
    }
  });

  app.post('/api/books', requireAuth, async (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const bookType = typeof req.body?.bookType === 'string' ? req.body.bookType.trim() : 'Ebook';
    const planChapters = Array.isArray(req.body?.planChapters)
      ? req.body.planChapters.map((c: unknown) => String(c).trim()).filter(Boolean)
      : [];
    const planApproved = Boolean(req.body?.planApproved);
    const chapters = Array.isArray(req.body?.chapters) ? (req.body.chapters as BookChapter[]) : [];
    const blueprint =
      req.body?.blueprint && typeof req.body.blueprint === 'object'
        ? req.body.blueprint
        : undefined;
    const status =
      req.body?.status === 'Completed' || req.body?.status === 'In Progress'
        ? req.body.status
        : 'Draft';

    if (!title) {
      res.status(400).json({ error: 'Book title is required.' });
      return;
    }

    try {
      const book = await createUserBook(req.sessionUser!, {
        title,
        prompt,
        bookType,
        planChapters,
        planApproved,
        chapters,
        blueprint,
        status,
      });
      res.status(201).json({ book });
    } catch {
      res.status(500).json({ error: 'Failed to save book.' });
    }
  });

  app.patch('/api/books/:id', requireAuth, async (req, res) => {
    try {
      const patch: Parameters<typeof updateUserBook>[2] = {};
      if (typeof req.body?.title === 'string') patch.title = req.body.title.trim() || 'Untitled Book';
      if (typeof req.body?.prompt === 'string') patch.prompt = req.body.prompt;
      if (typeof req.body?.bookType === 'string') patch.bookType = req.body.bookType;
      if (
        req.body?.status === 'Draft' ||
        req.body?.status === 'In Progress' ||
        req.body?.status === 'Completed'
      ) {
        patch.status = req.body.status;
      }
      if (Array.isArray(req.body?.planChapters)) {
        patch.planChapters = req.body.planChapters
          .map((c: unknown) => String(c).trim())
          .filter(Boolean);
      }
      if (typeof req.body?.planApproved === 'boolean') {
        patch.planApproved = req.body.planApproved;
      }
      if (req.body?.blueprint && typeof req.body.blueprint === 'object') {
        patch.blueprint = req.body.blueprint;
      }
      if (Array.isArray(req.body?.chapters)) {
        patch.chapters = req.body.chapters.map((ch: Partial<BookChapter>, idx: number) => ({
          id: ch.id || `ch-${idx + 1}`,
          title: String(ch.title || `Chapter ${idx + 1}`),
          content: String(ch.content || ''),
          ...(typeof ch.brief === 'string' ? { brief: ch.brief } : {}),
          ...(typeof ch.summary === 'string' ? { summary: ch.summary } : {}),
          ...(typeof ch.visualPrompt === 'string' ? { visualPrompt: ch.visualPrompt } : {}),
          ...(typeof ch.wordCount === 'number' ? { wordCount: ch.wordCount } : {}),
          updatedAt: new Date().toISOString(),
        }));
      }

      const updated = await updateUserBook(req.sessionUser!, String(req.params.id), patch);
      if (!updated) {
        res.status(404).json({ error: 'Book not found.' });
        return;
      }
      res.json({ book: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update book.' });
    }
  });

  app.delete('/api/books/:id', requireAuth, async (req, res) => {
    try {
      const removed = await deleteUserBook(req.sessionUser!, String(req.params.id));
      if (!removed) {
        res.status(404).json({ error: 'Book not found.' });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to delete book.' });
    }
  });

  // Generate full chapters sequentially with rolling continuity memory
  app.post('/api/books/:id/generate', requireAuth, async (req, res) => {
    const bookId = String(req.params.id);
    const providerChoice = parseAiChoice(req.body?.provider);

    const avail = await getAvailableAiProviders();
    if (!avail.any) {
      res.status(503).json({ error: 'AI generation is not configured' });
      return;
    }

    const book = await getUserBookById(req.sessionUser!, bookId);
    if (!book) {
      res.status(404).json({ error: 'Book not found.' });
      return;
    }
    if (!book.planApproved) {
      res.status(400).json({ error: 'Approve your Book Plan before generating content.' });
      return;
    }

    const creditCheck = await consumeGenerationCredit(
      req.sessionUser!.userId,
      'generate_book_chapters',
      book.id,
    );
    if (creditCheck.ok === false) {
      res.status(402).json({ error: creditCheck.error });
      return;
    }

    try {
      const blueprint = req.body?.blueprint && typeof req.body.blueprint === 'object'
        ? { ...book.blueprint, ...req.body.blueprint }
        : book.blueprint;

      const { chapters: generated, providerUsed } = await generateBookChaptersWithDualAi({
        title: book.title,
        prompt: book.prompt,
        bookType: book.bookType,
        chapterTitles:
          book.planChapters.length > 0
            ? book.planChapters
            : ['Chapter 1: Introduction', 'Chapter 2: Main Section', 'Chapter 3: Conclusion'],
        blueprint,
        provider: providerChoice,
      });

      const now = new Date().toISOString();
      const chapters: BookChapter[] = generated.map((ch, idx) => ({
        id: book.chapters[idx]?.id || `ch-${idx + 1}`,
        title: ch.title,
        content: ch.content,
        brief: blueprint?.chapterBriefs?.[idx]?.objective,
        summary: ch.summary,
        visualPrompt: ch.visualPrompt,
        wordCount: ch.wordCount,
        updatedAt: now,
      }));

      const updatedBook = await updateUserBook(req.sessionUser!, book.id, {
        chapters,
        blueprint,
        status: 'In Progress',
      });

      res.json({
        book: updatedBook,
        providerUsed,
        remainingCredits: creditCheck.remainingBalance,
      });
    } catch (err) {
      await refundGenerationCredit(
        req.sessionUser!.userId,
        'refund_failed_book_generation',
        book.id,
      ).catch(() => {});
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI generation failed.',
      });
    }
  });

  // Draft or regenerate a single chapter with neighboring chapter continuity context
  app.post('/api/books/:id/chapters/generate-one', requireAuth, async (req, res) => {
    const avail = await getAvailableAiProviders();
    if (!avail.any) {
      res.status(503).json({ error: 'AI generation is not configured' });
      return;
    }

    const book = await getUserBookById(req.sessionUser!, String(req.params.id));
    if (!book) {
      res.status(404).json({ error: 'Book not found.' });
      return;
    }

    const chapterIndex =
      typeof req.body?.chapterIndex === 'number' && req.body.chapterIndex >= 0
        ? Math.floor(req.body.chapterIndex)
        : 0;
    const providerChoice = parseAiChoice(req.body?.provider);
    const allTitles = Array.isArray(req.body?.allChapterTitles)
      ? req.body.allChapterTitles.map((t: unknown) => String(t).trim()).filter(Boolean)
      : book.chapters.length > 0
        ? book.chapters.map((c) => c.title)
        : book.planChapters;
    const chapterTitle =
      (typeof req.body?.chapterTitle === 'string' && req.body.chapterTitle.trim()) ||
      allTitles[chapterIndex] ||
      `Chapter ${chapterIndex + 1}`;
    const priorRecaps = Array.isArray(req.body?.priorRecaps)
      ? req.body.priorRecaps.map((r: unknown) => String(r).trim()).filter(Boolean)
      : [];

    const creditCheck = await consumeGenerationCredit(
      req.sessionUser!.userId,
      'generate_single_chapter',
      book.id,
    );
    if (creditCheck.ok === false) {
      res.status(402).json({ error: creditCheck.error });
      return;
    }

    try {
      const { chapter, providerUsed } = await generateSingleChapterWithDualAi({
        title: book.title,
        prompt: book.prompt,
        bookType: book.bookType,
        chapterIndex,
        chapterTitle,
        allChapterTitles: allTitles.length > 0 ? allTitles : [chapterTitle],
        blueprint: book.blueprint,
        priorRecaps,
        nextChapterTitle:
          chapterIndex + 1 < allTitles.length ? allTitles[chapterIndex + 1] : null,
        provider: providerChoice,
      });

      res.json({
        chapter,
        providerUsed,
        remainingCredits: creditCheck.remainingBalance,
      });
    } catch (err) {
      await refundGenerationCredit(
        req.sessionUser!.userId,
        'refund_failed_chapter_generation',
        book.id,
      ).catch(() => {});
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI chapter generation failed.',
      });
    }
  });

  // Assist rewriting or expanding a single chapter in the editor (Dual AI + Continuity Aware)
  app.post('/api/books/:id/chapters/assist', requireAuth, async (req, res) => {
    const avail = await getAvailableAiProviders();
    if (!avail.any) {
      res.status(503).json({ error: 'AI generation is not configured' });
      return;
    }

    const book = await getUserBookById(req.sessionUser!, String(req.params.id));
    if (!book) {
      res.status(404).json({ error: 'Book not found.' });
      return;
    }

    const chapterTitle = typeof req.body?.chapterTitle === 'string' ? req.body.chapterTitle : '';
    const currentContent =
      typeof req.body?.currentContent === 'string' ? req.body.currentContent : '';
    const instruction =
      typeof req.body?.instruction === 'string' && req.body.instruction.trim()
        ? req.body.instruction.trim()
        : 'Improve clarity, pacing, and depth while preserving the book voice.';
    const previousSummary =
      typeof req.body?.previousSummary === 'string' ? req.body.previousSummary : undefined;
    const nextChapterTitle =
      typeof req.body?.nextChapterTitle === 'string' ? req.body.nextChapterTitle : undefined;
    const providerChoice = parseAiChoice(req.body?.provider);

    if (!chapterTitle) {
      res.status(400).json({ error: 'Chapter title is required.' });
      return;
    }

    const creditCheck = await consumeGenerationCredit(
      req.sessionUser!.userId,
      'assist_chapter_edit',
      book.id,
    );
    if (creditCheck.ok === false) {
      res.status(402).json({ error: creditCheck.error });
      return;
    }

    try {
      const { content: updatedText, providerUsed } = await assistChapterEditWithDualAi({
        bookTitle: book.title,
        bookType: book.bookType,
        chapterTitle,
        currentContent,
        instruction,
        previousSummary,
        nextChapterTitle,
        blueprint: book.blueprint,
        provider: providerChoice,
      });
      res.json({
        content: updatedText,
        providerUsed,
        remainingCredits: creditCheck.remainingBalance,
      });
    } catch (err) {
      await refundGenerationCredit(
        req.sessionUser!.userId,
        'refund_failed_chapter_assist',
        book.id,
      ).catch(() => {});
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI chapter editing failed.',
      });
    }
  });

  // Upload book asset to Supabase Storage (when Supabase is enabled)
  app.post('/api/books/:id/assets', requireAuth, async (req, res) => {
    const book = await getUserBookById(req.sessionUser!, String(req.params.id));
    if (!book) {
      res.status(404).json({ error: 'Book not found.' });
      return;
    }
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';
    const mimeType =
      typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'application/octet-stream';
    const base64Data = typeof req.body?.base64Data === 'string' ? req.body.base64Data : '';
    if (!fileName || !base64Data) {
      res.status(400).json({ error: 'File name and data are required.' });
      return;
    }

    try {
      const uploaded = await uploadBookAssetToStorage(
        req.sessionUser!,
        book.id,
        fileName,
        mimeType,
        base64Data,
      );
      res.status(201).json(uploaded);
    } catch {
      res.status(500).json({ error: 'Failed to store book asset.' });
    }
  });

  // Paddle Billing Checkout & Webhook Endpoints
  app.post('/api/billing/checkout', requireAuth, async (req, res) => {
    const tier = req.body?.tier as PlanTierId;
    if (tier !== 'starter' && tier !== 'pro' && tier !== 'studio') {
      res.status(400).json({ error: 'Invalid plan tier.' });
      return;
    }

    const appOrigin = env.appUrl || `${req.protocol}://${req.get('host')}`;
    const result = await createPaddleCheckoutTransaction({
      userId: req.sessionUser!.userId,
      userEmail: req.sessionUser!.email,
      tier,
      appOrigin,
    });
    if (result.ok === false) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    res.json({
      transactionId: result.transactionId,
      checkoutUrl: result.checkoutUrl,
      paddleEnv: result.paddleEnv,
      clientToken: result.clientToken,
    });
  });

  app.post('/api/webhooks/paddle', async (req, res) => {
    const { values, configStatus } = await resolveProviderValues('paddle');
    if (configStatus !== 'enabled' || !values.webhookSecret) {
      res.status(503).json({ error: 'Paddle billing is not configured' });
      return;
    }

    const signature = req.headers['paddle-signature'];
    const rawBody = (req as express.Request & { rawBody?: string }).rawBody ?? '';
    if (!signature || typeof signature !== 'string') {
      res.status(401).json({ error: 'Missing Paddle-Signature header.' });
      return;
    }
    if (!verifyPaddleSignatureHeader(rawBody, signature, values.webhookSecret)) {
      res.status(401).json({ error: 'Invalid Paddle webhook signature.' });
      return;
    }

    try {
      const payload = (typeof req.body === 'object' && req.body ? req.body : JSON.parse(rawBody)) as {
        event_type?: string;
        data?: {
          id?: string;
          status?: string;
          subscription_id?: string;
          currency_code?: string;
          custom_data?: { user_id?: string; plan_tier?: string };
          current_billing_period?: { ends_at?: string };
          details?: { totals?: { total?: string } };
          items?: Array<{ price?: { id?: string } }>;
        };
      };

      const eventType = String(payload.event_type ?? '');
      const data = payload.data ?? {};
      const customTier = data.custom_data?.plan_tier;
      const itemPriceIds = Array.isArray(data.items)
        ? data.items.map((it) => String(it.price?.id ?? '')).filter(Boolean)
        : [];
      const tierFromPrice = await resolvePlanTierFromPriceIds(itemPriceIds);
      const planTier =
        customTier === 'starter' || customTier === 'pro' || customTier === 'studio'
          ? customTier
          : tierFromPrice;

      const userId = typeof data.custom_data?.user_id === 'string' ? data.custom_data.user_id : null;
      const rawTotal = data.details?.totals?.total ? Number(data.details.totals.total) : null;
      const isTxEvent = eventType.startsWith('transaction.');
      const result = await applyPaddleWebhookEvent({
        eventType,
        userId,
        planTier,
        paddleSubscriptionId: isTxEvent
          ? data.subscription_id ?? null
          : data.id ?? null,
        paddleTransactionId: isTxEvent ? data.id ?? null : null,
        subscriptionStatus: data.status ?? null,
        currentPeriodEnd: data.current_billing_period?.ends_at ?? null,
        amountCents: Number.isFinite(rawTotal) ? rawTotal : null,
        currency: data.currency_code ?? null,
        rawEvent: payload,
      });

      res.status(200).json({ received: true, ...result });
    } catch {
      res.status(400).json({ error: 'Invalid Paddle webhook payload.' });
    }
  });

  // Admin-only Integrations Endpoints (Disabled when INTEGRATIONS_ENCRYPTION_KEY or ADMIN_EMAILS missing)
  app.get('/api/admin/integrations', requireAdmin, async (_req, res) => {
    try {
      const summary = await getSafeAdminProvidersSummary();
      res.json({
        ...summary,
        auditLogs: getRecentAuditLogs(),
      });
    } catch {
      res.status(500).json({ error: 'Failed to load integration statuses.' });
    }
  });

  app.post('/api/admin/integrations/:provider', requireAdmin, async (req, res) => {
    const provider = String(req.params.provider);
    if (!isValidProviderId(provider)) {
      res.status(404).json({ error: 'Unknown integration provider.' });
      return;
    }

    try {
      const fields = (req.body?.fields ?? {}) as Record<string, string>;
      const actorEmail = req.sessionUser?.email ?? 'local-preview@builder';
      await saveProviderConfig(provider, fields, actorEmail);
      const summary = await getSafeAdminProvidersSummary();
      res.json({
        ...summary,
        auditLogs: getRecentAuditLogs(),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to save provider settings.',
      });
    }
  });

  app.post('/api/admin/integrations/:provider/test', requireAdmin, async (req, res) => {
    const provider = String(req.params.provider);
    if (!isValidProviderId(provider)) {
      res.status(404).json({ error: 'Unknown integration provider.' });
      return;
    }

    try {
      const result = await testProviderConnection(provider);
      const actorEmail = req.sessionUser?.email ?? 'local-preview@builder';
      await updateProviderVerificationStatus(
        provider,
        result.ok ? 'Verified' : 'Error',
        actorEmail,
        result.ok ? null : result.message,
      );
      const summary = await getSafeAdminProvidersSummary();
      res.status(result.ok ? 200 : 400).json({
        ok: result.ok,
        message: result.message,
        ...summary,
        auditLogs: getRecentAuditLogs(),
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Failed to test provider connection.' });
    }
  });

  app.delete('/api/admin/integrations/:provider', requireAdmin, async (req, res) => {
    const provider = String(req.params.provider);
    if (!isValidProviderId(provider)) {
      res.status(404).json({ error: 'Unknown integration provider.' });
      return;
    }

    try {
      const actorEmail = req.sessionUser?.email ?? 'local-preview@builder';
      await removeProviderConfig(provider, actorEmail);
      const summary = await getSafeAdminProvidersSummary();
      res.json({
        ...summary,
        auditLogs: getRecentAuditLogs(),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to remove keys.',
      });
    }
  });

  // Ensure unmatched /api/* routes return JSON 404 rather than SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const httpServer = http.createServer(app);

  // Vite dev middleware or production static assets
  if (!env.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: hmrDisabled ? false : undefined,
        hmr: hmrDisabled ? false : { server: httpServer },
        watch: hmrDisabled ? null : undefined,
      },
      appType: 'spa',
    });

    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export class ErrorOverlay extends HTMLElement {}
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
`);
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(env.port, '0.0.0.0', () => {
    console.log(`Ebook AI server listening on http://0.0.0.0:${env.port}`);
  });
}

startServer();
