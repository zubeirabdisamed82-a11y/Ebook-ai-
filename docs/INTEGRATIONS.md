# Ebook AI — Lean Launch Configuration & Integrations

This document describes the required core variables, Dual AI providers, optional platform integrations, environment aliases, startup validation behavior, and database migrations for **Ebook AI**.

---

## 1. Core Launch Services (Required)

Priority order: **Authentication -> Database Storage -> AI Book Generation -> Book Editing -> Saving Books**.

### 1. Clerk (Authentication, Identity, OTP Generation & Verification)
- **Environment Variables**:
  - `CLERK_PUBLISHABLE_KEY` (also accepts `VITE_CLERK_PUBLISHABLE_KEY` or `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`) (**REQUIRED**, public)
  - `CLERK_SECRET_KEY` (**REQUIRED**, server-only; never expose to browser or `VITE_*`)
  - `CLERK_WEBHOOK_SIGNING_SECRET` (**REQUIRED** for Ebook AI-controlled OTP delivery via Resend, server-only)
  - `CLERK_AUTHORIZED_PARTIES` (**OPTIONAL**, comma-separated origin URLs allowed in JWT `azp` checks)
- **Ebook AI-Controlled OTP Email Delivery**:
  - Clerk generates and verifies all 6-digit verification codes and manages sessions.
  - Ebook AI delivers verification and password reset emails through **Resend** using verified sender `RESEND_FROM_EMAIL`.
  - In **Clerk Dashboard -> Configure -> Emails -> Verification code** (and **Reset password code**), disable **Delivered by Clerk** so Clerk dispatches `email.created` webhooks instead of sending its default emails. Do not disable unrelated templates unless you handle them.
  - In **Clerk Dashboard -> Configure -> Webhooks**, add endpoint `<APP_URL>/api/webhooks/clerk` subscribed to `email.created`, and copy its **Signing Secret** into `CLERK_WEBHOOK_SIGNING_SECRET`.
  - Keep **Google** / social providers disabled if using Email OTP & Password only, and enable Email code sign-in/sign-up + Password in Clerk User & Authentication settings.

### 2. Supabase (PostgreSQL, Storage & RLS — Database Only)
- **Backend & Server**:
  - `SUPABASE_URL` (also accepts `NEXT_PUBLIC_SUPABASE_URL` or `VITE_SUPABASE_URL`) (**REQUIRED**, public)
  - `SUPABASE_ANON_KEY` (also accepts `NEXT_PUBLIC_SUPABASE_ANON_KEY` or `VITE_SUPABASE_ANON_KEY`) (**REQUIRED**, public)
  - `SUPABASE_SERVICE_ROLE_KEY` (**REQUIRED**, server-only; never prefix with `VITE_` or `NEXT_PUBLIC_`) — used by the Express server to enforce user-scoped DB & Storage operations while preserving existing `public.profiles.id` UUIDs.
- **Database Migrations**: Run `supabase/migrations/001_integrations.sql` through `supabase/migrations/006_clerk_auth_migration.sql` in the Supabase SQL Editor.

### 3. Dual AI Providers (Server-Only: Gemini + OpenAI)
- `GEMINI_API_KEY` (server-only) — Google AI Studio -> API Keys (`AIza...`)
- `GEMINI_MODEL` (**OPTIONAL**, defaults to `gemini-4-hydrogen`)
- `OPENAI_API_KEY` (server-only) — OpenAI Platform -> API Keys (`sk-proj-...`)
- `OPENAI_MODEL` (**OPTIONAL**, defaults to `gpt-4o-mini`)
- Configure at least one AI provider (`GEMINI_API_KEY` or `OPENAI_API_KEY`). When both are set, **Auto (Dual AI)** routes requests across providers with automatic fallback, and writers can also choose Gemini or OpenAI directly inside the plan & chapter editor.
- If neither AI key is configured, the app still starts and planning, manual editing, and saving existing books work; AI generation buttons display `"AI generation is not configured"`.

### 4. Configurable Default Free Allowance
- `DEFAULT_FREE_GENERATIONS` (**OPTIONAL**, server-only integer) — Enforced server-side via `credit_wallets` and `credit_ledger` while Paddle billing is disconnected.

---

## 2. Admin Feedback & Integrations Configuration

Required for the Admin Feedback Dashboard (`/app/admin/feedback`):
- `ADMIN_EMAILS` (comma-separated owner/admin email addresses; or set `profiles.role = 'admin'` in Postgres)

Required **only** if you also want to enable the encrypted in-app **Integrations** panel:
- `INTEGRATIONS_ENCRYPTION_KEY` (server-only, 32-byte base64 secret for AES-256-GCM encryption)

If `INTEGRATIONS_ENCRYPTION_KEY` is missing, the Integrations panel stays hidden while the Admin Feedback Dashboard and the rest of the application continue running normally.

---

## 3. Optional Platform Integrations (Disabled Until Configured)

Missing, empty, or partial optional credentials **never** block startup. Each integration reports `"disabled"`, `"misconfigured"`, or `"enabled"`:

1. **Paddle Billing (Server & Client)**
   - `NEXT_PUBLIC_PADDLE_ENV` or `PADDLE_ENV` (`sandbox` or `production`)
   - `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` or `PADDLE_CLIENT_TOKEN`
   - `PADDLE_API_KEY` (server-only)
   - `PADDLE_WEBHOOK_SECRET` (server-only)
   - `PADDLE_PRICE_ID_STARTER` or `PADDLE_PRICE_STARTER`
   - `PADDLE_PRICE_ID_PRO` or `PADDLE_PRICE_PRO`
   - `PADDLE_PRICE_ID_STUDIO` or `PADDLE_PRICE_STUDIO`
   - Webhook URL: `<APP_URL>/api/webhooks/paddle`
   - When disabled: plan buttons on Upgrade show `"Billing not connected yet"` (disabled); `/api/webhooks/paddle` and `/api/billing/checkout` return `503`.
2. **Resend (Transactional Email & Clerk OTP Delivery)**
   - `RESEND_API_KEY`, `RESEND_FROM_EMAIL`
   - Required together with `CLERK_WEBHOOK_SIGNING_SECRET` so Ebook AI sends verification codes from your verified sender address via `<APP_URL>/api/webhooks/clerk`.
   - Also sends admin feedback alerts and feedback reply notifications (via `feedback-notify` Edge Function or direct Resend API fallback).
3. **PostHog Analytics**
   - `NEXT_PUBLIC_POSTHOG_KEY` or `POSTHOG_KEY`
   - `NEXT_PUBLIC_POSTHOG_HOST` or `POSTHOG_HOST`
   - When disabled: no analytics script is loaded and `track()` / `identify()` are silent no-ops.

---

## 4. Security & Startup Rules

- All environment variables are parsed and validated once via `server/config/env.ts` using `zod`.
- Empty strings and template values (`your-key-here`, `changeme`, `xxx`, `https://your-project.supabase.co`, `eyJ...`, `AIza...`, `sk-proj-...`, etc.) are treated as **not set**.
- In production (`NODE_ENV=production`), missing required Clerk or Supabase secrets halt startup with a single error listing the missing variable names and pointing to this file.
- `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SIGNING_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `RESEND_API_KEY`, and `INTEGRATIONS_ENCRYPTION_KEY` are strictly server-only and are never returned by `/api/config` or exposed to browser code.
