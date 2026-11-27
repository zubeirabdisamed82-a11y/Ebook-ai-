# Ebook AI — Complete Architecture & Technical Logic Documentation

This document explains the complete architecture, data flows, security model, billing pipeline, and AI book-generation engine behind **Ebook AI**.

---

## 1. High-Level Stack & Runtime Entry Point

| Layer | Technology | Role |
|---|---|---|
| **Frontend SPA** | React 19 + TypeScript + Vite 8 + Tailwind CSS v4 | Single-page application for landing, authentication, Book Blueprint planning, sequential book editing, Settings Center, and Support Feedback |
| **Backend Server** | Node.js + Express 4 (`server.ts`, executed via `tsx`) | Serves Vite middleware in dev (`dist/` static bundle in prod), validates env vars, enforces auth/RLS/credits, encrypts provider secrets, proxies Dual AI + Paddle + Resend |
| **Auth & Database** | Supabase (Auth, PostgreSQL + Row Level Security, Storage, Edge Functions) | Stores user profiles, preferences, books, book assets, subscriptions, credit ledger, feedback threads, and encrypted admin secrets |
| **Dual AI Providers** | Google Gemini (`@google/genai`) + OpenAI (`gpt-4o-mini` / configurable) | Powers structured Book Blueprint planning, sequential rolling-continuity chapter drafting, single-chapter generation, and contextual chapter rewriting |
| **Optional Services** | Paddle Billing v2, Resend + Edge Function, PostHog | Subscription checkouts & webhook credit fulfillment, transactional & feedback support emails, and product analytics |

---

## 2. Startup Configuration & Secret Management

### 2.1 One-Pass Environment Validation (`server/config/env.ts`)
- Every environment variable is read and validated **once** using **Zod** (`RawEnvSchema`) and normalized by `normalizeEnvValue()`.
- Empty strings, whitespace, and template placeholders (`your-key-here`, `changeme`, `xxx`, `<...>`, `https://your-project.supabase.co`, `AIza...`, etc.) are automatically rejected as **not set**.
- **Required Production Core**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, plus at least one AI key (`GEMINI_API_KEY` or `OPENAI_API_KEY`). In production (`NODE_ENV=production`) or when `STRICT_STARTUP_ENV=true`, missing Supabase secrets halt boot immediately with the exact missing variable names and a pointer to `docs/INTEGRATIONS.md`.
- **Optional Integrations Status**: Each service computes `'disabled'` (no fields set), `'misconfigured'` (partial or invalid format), or `'enabled'`. Missing or partial optional keys **never** crash startup.
- **Safe Public Exposure (`GET /api/config`)**: Returns ONLY public identifiers (`supabaseUrl`, `supabaseAnonKey`, `paddleEnv`, `paddleClientToken`, `posthogKey`, `posthogHost`), runtime boolean feature flags (`{ paddle, resend, posthog, gemini, openai, ai }`), and current user session metadata. Server secrets (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `INTEGRATIONS_ENCRYPTION_KEY`) are **never** returned to any browser client.

### 2.2 Admin Encrypted Integrations Vault (`server/crypto.ts`, `server/integrationsStore.ts`)
When both `INTEGRATIONS_ENCRYPTION_KEY` (32-byte base64 or 64-char hex) and `ADMIN_EMAILS` are configured:
- Admins can save/test/remove credentials dynamically inside the **Integrations Modal**.
- Payloads are encrypted at rest with **AES-256-GCM** (`aes-256-gcm` + random 12-byte IV + 16-byte authentication tag) and stored in `public.integration_secrets` (with `REVOKE ALL` from `anon` and `authenticated`, accessible only to the server via `service_role`).
- Non-secret public values (`public_fields`) and masked previews (`masked_fields`, e.g., last 4 chars) are separated from ciphertexts so the UI can show verified status without ever reading plaintext secrets back out.
- All configuration changes record non-secret audit events into `public.integration_audit_logs`.

---

## 3. Authentication & Security Model (`server/auth.ts`, `src/utils/supabaseClient.ts`, `src/App.tsx`)

### 3.1 Hybrid Session + Bearer Architecture (iFrame-Safe)
- Standard browsers running inside embedded iframes sometimes block third-party `Set-Cookie` headers (`SameSite=Lax`). To guarantee reliable authentication everywhere:
  1. **HttpOnly Signed Session Cookie (`ebook_ai_session`)**: Issued on `/api/auth/session` using HMAC-SHA256 verification.
  2. **Automatic Bearer Header Injection (`src/utils/apiFetch.ts`)**: Reads the active Supabase access token from the browser client and sends `Authorization: Bearer <jwt>` on every `/api/*` request.
  3. **Server Verification (`attachSession`)**: Verifies either the HMAC session cookie OR validates the live Supabase JWT against `/auth/v1/user` (with a 30s verified cache), then loads role and profile metadata.
- **CSRF / Same-Origin Guard (`verifySameOriginOnMutation`)**: All non-webhook state-changing `/api/*` requests (`POST`, `PATCH`, `DELETE`, `PUT`) verify matching `Origin`/`Referer` host against the server host.

### 3.2 Google OAuth & Email PKCE Flow (`src/components/SignupPlaceholder.tsx`, `src/App.tsx`)
1. `getSupabaseBrowserClient()` initializes a singleton `@supabase/supabase-js` client with `flowType: 'pkce'`, `detectSessionInUrl: true`, and `persistSession: true`.
2. **Continue with Google** triggers `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: '${origin}/auth/callback?plan=...', queryParams: { prompt: 'select_account' } } })`.
3. When redirected back to `/auth/callback`, `App.tsx` waits for `/api/config`, lets `supabase.auth.getSession()` consume the PKCE callback once (guarding `exchangeCodeForSession(code)` with `exchangedCodeRef` so React StrictMode double-renders cannot burn single-use codes), calls `POST /api/auth/session` to set the session cookie & sync `public.profiles`, and preserves any pending `?plan=` tier for checkout redirect.

---

## 4. Pricing → Payment Checkout → Credit Fulfillment Flow

This end-to-end pipeline turns any pricing click on Landing (`#pricing`) or `/app/upgrade` into a live subscription checkout and verified generation credit balance.

### 4.1 Frontend Checkout Routing (`src/utils/paddleCheckout.ts`, `LandingSections.tsx`, `SignupPlaceholder.tsx`, `UpgradePage.tsx`)
1. **Unauthenticated User Clicks a Plan CTA** (`Get Starter`, `Get Pro`, or `Get Studio`):
   - Persists the selected tier (`starter` | `pro` | `studio`) into `sessionStorage` (`ebook_ai_pending_plan`) and navigates to `/signup?plan=<tier>`.
   - Switching between `/signup` and `/login`, or authenticating via **Google OAuth**, preserves `?plan=<tier>` across `/auth/callback`.
   - Immediately upon authentication, the user lands on `/app/upgrade?plan=<tier>&checkout=1`, which highlights the selected tier and **automatically initiates checkout** (if Paddle is enabled).
2. **Authenticated User Clicks a Plan CTA**:
   - **Paddle Enabled (`flags.paddle === true`)**: Calls `POST /api/billing/checkout` with `{ tier }`.
   - **Paddle Disabled (`flags.paddle === false`)**: Redirects to `/app/upgrade?plan=<tier>` where admins see a direct **"Configure Paddle in Integrations"** shortcut and non-admin users see a clear billing readiness notice.

### 4.2 Server Checkout & Webhook Ledger (`server/services/paddle.ts`, `server/services/creditLedger.ts`)
1. **`POST /api/billing/checkout`**:
   - Resolves the configured Price ID (`PADDLE_PRICE_ID_STARTER`, `PADDLE_PRICE_ID_PRO`, `PADDLE_PRICE_ID_STUDIO`).
   - Calls Paddle Billing v2 `POST /transactions` (targeting `https://api.paddle.com` or `https://sandbox-api.paddle.com`) attaching `custom_data: { user_id, user_email, plan_tier }` and `checkout.url`.
   - Returns `{ transactionId, checkoutUrl, paddleEnv, clientToken }`.
   - On the client, `launchPaddleCheckout()` lazily injects `https://cdn.paddle.com/paddle/v2/paddle.js`, initializes `Paddle.Environment` + `Paddle.Initialize({ token })`, and opens the in-app **Paddle Overlay Checkout** (`Paddle.Checkout.open({ transactionId })`) — falling back cleanly to `checkoutUrl` redirect if the overlay is unavailable.
2. **`POST /api/webhooks/paddle`**:
   - Verifies the `Paddle-Signature` header (`ts:rawBody` HMAC-SHA256) using `crypto.timingSafeEqual` against `PADDLE_WEBHOOK_SECRET`.
   - Passes parsed events to `applyPaddleWebhookEvent()` which updates idempotently:
     - Records audit row in `public.payment_transactions` (unique `paddle_transaction_id`).
     - Upserts subscription tier and status (`active` / `canceled` / `past_due`) in `public.subscriptions`.
     - Grants monthly generation credits (`starter: 30`, `pro: 120`, `studio: 500`) to `public.credit_wallets` + `public.credit_ledger`, checking `reference_id` to prevent duplicate grants on webhook retries.

---

## 5. Advanced Book Logic & Publishing Engine

Ebook AI avoids shallow one-shot text dumps by splitting book creation into **4 structured phases**: *Book Bible Planning → Studio Refinement → Sequential Continuity Drafting → Editorial Polish & Multi-Format Packaging*.

### 5.1 Phase 1 — Book Bible Planning & Reference Grounding
- **Reference Extraction (`src/utils/referenceFiles.ts`)**: Uploaded `.txt`, `.md`, `.csv`, `.json`, `.html`, `.xml` source files are parsed directly in the browser (up to 12,000 chars) and passed to `POST /api/books/plan` as `referenceContext`. Raw attachments (images/documents up to 4MB) are simultaneously uploaded to the private Supabase Storage bucket `book-assets` (`POST /api/books/:id/assets`).
- **Dual AI Structured Blueprint (`server/services/bookEngine.ts`, `gemini.ts`, `openai.ts`)**:
  - Produces a complete **`BookBlueprint`** JSON schema: `title`, `subtitle`, `bookType`, `targetAudience`, `tone`, `writingStyle`, `summary`, `keyThemes[]`, `glossary[]` (canonical character/concept spell-lock), `coverConcept` (`headline`, `blurb`, `artDirection`), and `chapterBriefs[]` (`title`, `objective`, `keyPoints[]`, `visualPrompt`).
  - `server/services/aiProvider.ts` routes to Gemini (`gemini-4-hydrogen` / `GEMINI_MODEL`), OpenAI (`gpt-4o-mini` / `OPENAI_MODEL`), or Dual AI Auto mode (automatically falling back to the healthy provider if one fails).

### 5.2 Phase 2 — Interactive Creative Studios (`src/components/app/CreateEbookPage.tsx`)
Users inspect and refine every element of the Blueprint before writing a single word of chapter prose:
- **Chapter Outline Controls**: Edit titles, edit per-chapter objectives/beats, reorder chapters up/down, insert/remove chapters.
- **5 Creative Studio Panels**:
  1. *AI Writing and Editing*: Edit Audience, Tone, Writing Style, AI Provider (`Auto`, `Gemini`, `OpenAI`), and Chapter Depth (`Concise`, `Standard`, `Deep`).
  2. *AI Research Studio*: Edit Key Themes, Canonical Terms/Characters Glossary, and grounded Reference Material notes.
  3. *AI Cover Designer*: Customize Cover Headline, Back-Cover Blurb, and Cover Art Direction notes.
  4. *AI Page Designer*: Configure Print Trim Size (`6x9`, `8.5x11`, `A4`) and review word-budget projections.
  5. *AI Illustration Studio*: Attach custom illustration/diagram cues per chapter (`visualPrompt`).

### 5.3 Phase 3 — Sequential Rolling-Continuity Generation
- **Why Sequential Beats One-Shot**: Generating all chapters in a single JSON call causes truncation, generic prose, and plot/fact amnesia.
- **How `bookEngine.ts` Works**:
  1. **Genre-Adaptive Craft Rubrics (`getGenreWritingDirectives`)**: Applies tailored pacing, structure, and word-count rules based on book category:
     - *Novel / Fiction*: Literary "show-don't-tell" scenes, dialogue, escalating tension, closing hooks (forbids textbook bullets).
     - *Non-Fiction / Business / Educational*: `###` subheadings, real-world mechanisms/scenarios, closing `### Key Takeaways` (3 concise bullets).
     - *Workbook / Journal*: `### Concept` -> `### Example` -> `### Reflection & Practice` with numbered prompts and `- [ ]` checkboxes.
     - *Children's / Picture*: Rhythmic read-aloud pacing + `[Illustration Note: ...]` spread cues.
     - *Colouring Books*: Black-and-white clean line-art spread specs with zero gray shading cues.
  2. **Rolling Continuity Memory (`buildChapterContinuityRecap`)**: As Chapter `i` finishes, the engine extracts its opening premise + closing transition into `priorRecaps[]` (plus chapter summaries) and feeds the trailing window + `glossary[]` + `nextChapterTitle` forward into Chapter `i+1`. Each chapter picks up seamlessly where the previous chapter ended without repeating introductions!
  3. **Atomic Credit Safety (`POST /api/books/:id/generate` & `/chapters/assist`)**: Credits are decremented before AI calls and **automatically refunded** via `refundGenerationCredit()` if the AI provider errors out.

### 5.4 Phase 4 — Single-Chapter Continuity Drafting, Editor & Multi-Format Export
- **In-Editor Chapter Intelligence (`BookEditor.tsx`)**:
  - **Draft Chapter with AI (`POST /api/books/:id/chapters/generate-one`)**: Empty chapters can be drafted individually using surrounding chapters' summaries and the Book Bible as context.
  - **Continuity-Aware Rewrites (`POST /api/books/:id/chapters/assist`)**: One-click editorial presets (*Expand Depth*, *Add Concrete Examples*, *Tighten & Polish*, *Key Takeaways*) and custom instructions pass the previous chapter recap and next chapter title so edits never break book flow.
  - **Undo AI Edit**: One-click restore to the pre-AI snapshot (`previousAiSnapshot`).
  - **Edit vs Book Preview Mode**: Toggle between Markdown authoring and a paginated, typeset **Book Preview** reader with Cover Preview, clickable Table of Contents, and word-count / reading-time metrics.
- **Zero-Dependency Client-Side Book Exporters (`src/utils/bookExport.ts`)**:
  - Implements a pure-TypeScript **CRC32 + Stored ZIP archive builder (`buildZipBlob`)** and XSS-safe Markdown-to-XHTML/HTML renderer (`renderMarkdownToHtml`) supporting:
    - **EPUB 3 (`.epub`)**: Valid `mimetype` (uncompressed first ZIP entry), `META-INF/container.xml`, `OEBPS/content.opf`, `OEBPS/nav.xhtml` Table of Contents, cover XHTML, and per-chapter XHTML files—ready for Apple Books, Kindle Previewer, Kobo, and Calibre.
    - **Word (`.docx`)**: Valid OOXML Word package (`[Content_Types].xml`, `_rels/.rels`, `word/document.xml`) with styled headings, cover page, chapter page breaks, and paragraphs.
    - **Print-Ready PDF**: Renders a trim-sized (`6x9`, `8.5x11`, or `A4` `@page` rules) printable manuscript into a hidden sandboxed `<iframe srcDoc>` and invokes `.print()` cleanly (never using `window.open`).
    - **Markdown (`.md`)**: Clean single-file manuscript export.

---

## 6. Settings Center & Support Feedback Architecture

### 6.1 Complete Working Settings Center (`src/components/app/SettingsPage.tsx`, `server/services/settingsStore.ts`)
- **Profile**: Updates `display_name` in `public.profiles` and syncs Supabase Auth `user_metadata`.
- **Appearance & Workspace Preferences**: Persists `theme` (`light` | `dark` | `system`, following `prefers-color-scheme`), `language`, `defaultBookType`, and `autoSave` in `public.user_preferences`.
- **Notifications**: Persists `email_notifications`, `feedback_reply_notifications`, and `product_announcements` in `public.notification_preferences` (while `security_alerts_locked` is enforced `true` in Postgres `CHECK` constraint).
- **Account Management**: Live sign-out and type-`DELETE` permanent account deletion (`DELETE /api/account`), deleting Supabase Auth identity + cascading user data.

### 6.2 Feedback & Customer Support System (`FeedbackModal.tsx`, `AdminFeedbackPage.tsx`, `server/services/feedbackStore.ts`)
- **User Side**: Authenticated users submit categorized tickets (`General Feedback`, `Bug Report`, `Feature Request`, `Improvement Idea`) via `POST /api/feedback`, view submission history, and exchange replies (`POST /api/feedback/:id/messages`).
- **Admin Side**: Restricted by `ADMIN_EMAILS` / `profiles.role = 'admin'` (`requireFeedbackAdmin` middleware + RLS). Admins filter by category/status, search threads, reply (`POST /api/admin/feedback/:id/reply`), and update status (`Pending` -> `In Progress` -> `Resolved`).
- **Email Notifications (`server/services/resend.ts`, `supabase/functions/feedback-notify/index.ts`)**: Triggers Resend notifications to admins on new submissions/follow-ups and emails users when an admin replies (checking user notification preferences first).

---

## 7. Complete Database Schema & Migrations Summary

Run migrations sequentially in Supabase SQL Editor (`supabase/migrations/`):
1. **`001_integrations.sql`**:
   - `public.profiles` (`id`, `email`, `role`) — RLS read-own-profile.
   - `public.integration_secrets` & `public.integration_audit_logs` — `REVOKE ALL` from `anon`/`authenticated`; `service_role` only.
2. **`002_core_and_future_tables.sql`**:
   - `public.books` (strict owner RLS CRUD).
   - `public.book_assets` + private storage bucket `book-assets` (folder-prefix `auth.uid()` RLS).
   - `public.subscriptions`, `public.credit_wallets`, `public.credit_ledger`, `public.payment_transactions` (read-own-row RLS; writes controlled server-side via `service_role`).
   - `public.email_events` (`REVOKE ALL` server-only).
   - `public.user_integrations` (owner CRUD RLS).
3. **`003_dual_ai_openai.sql`**:
   - Extends `integration_secrets.provider` check constraint to permit `'openai'`.
4. **`004_settings_feedback.sql`**:
   - Extends `public.profiles` (`display_name`, `avatar_url`, `auth_provider`), adds `handle_new_auth_user()` trigger on `auth.users` and `is_admin_user()` helper.
   - Creates `public.user_preferences`, `public.notification_preferences`, `public.feedback_submissions`, and `public.feedback_messages` with strict user/admin RLS.
5. **`005_book_blueprint.sql`**:
   - Adds `blueprint jsonb NOT NULL DEFAULT '{}'::jsonb` to `public.books` (`booksStore.ts` remains backward-compatible even before this migration is run).

---

## 8. File & Route Reference Map

### Frontend Routes (`src/App.tsx`)
- Public: `/`, `/create`, `/signup`, `/login`, `/forgot-password`, `/reset-password`, `/auth/callback`, `/privacy`, `/terms`, `/cookies`, `/contact`, `/blog`, `/tools`, `/ebook-types`, `/glossary`, `/for/*`
- App Workspace: `/app/create`, `/app/books`, `/app/colouring-books`, `/app/templates`, `/app/assets`, `/app/account`, `/app/settings`, `/app/integrations`, `/app/upgrade`, `/app/admin/feedback`

### Key Backend Modules (`server.ts`, `server/`)
- Config & Security: `server/config/env.ts`, `server/auth.ts`, `server/crypto.ts`, `server/integrationsStore.ts`, `server/providerTests.ts`
- Book Engine & AI: `server/services/bookEngine.ts`, `server/services/gemini.ts`, `server/services/openai.ts`, `server/services/aiProvider.ts`, `server/services/booksStore.ts`
- Billing & Credits: `server/services/paddle.ts`, `server/services/creditLedger.ts`
- Settings & Support: `server/services/settingsStore.ts`, `server/services/feedbackStore.ts`, `server/services/resend.ts`

### Key Frontend Modules (`src/`)
- Core Utilities: `src/utils/apiFetch.ts`, `src/utils/supabaseClient.ts`, `src/utils/paddleCheckout.ts`, `src/utils/bookExport.ts`, `src/utils/referenceFiles.ts`, `src/utils/theme.ts`, `src/utils/analytics.ts`
- Major Flows: `src/components/LandingSections.tsx`, `src/components/SignupPlaceholder.tsx`, `src/components/app/UpgradePage.tsx`, `src/components/app/CreateEbookPage.tsx`, `src/components/app/BookEditor.tsx`, `src/components/app/ColouringBooksPage.tsx`, `src/components/app/MyBooksPage.tsx`, `src/components/app/SettingsPage.tsx`, `src/components/app/AdminFeedbackPage.tsx`
