# Ebook AI — Google Cloud Run Deployment Guide

This guide covers building and deploying **Ebook AI** (Node.js + TypeScript Express server and Vite React frontend) to **Google Cloud Run**, including Secret Manager configuration.

---

## 1. Prerequisites

- Google Cloud project with **Cloud Run** and **Secret Manager** APIs enabled
- `gcloud` CLI authenticated against your project
- A configured **Supabase** project with `supabase/migrations/001_integrations.sql` applied

---

## 2. Build & Local Verification

```bash
npm install
npm run lint
npm run build
npm run start
```

- `npm run build` compiles the Vite React client into `dist/` and bundles `server.ts` into `dist/server.js`.
- `npm run start` launches the production Express server on `0.0.0.0:${PORT:-3000}`.

---

## 3. Configure Secrets in Google Cloud Secret Manager

Store sensitive server-only values in Secret Manager rather than plaintext environment variables:

```bash
# Required core secrets
printf "%s" "<32-byte-hex-or-base64-key>" | gcloud secrets create INTEGRATIONS_ENCRYPTION_KEY --data-file=-
printf "%s" "<supabase-service-role-key>" | gcloud secrets create SUPABASE_SERVICE_ROLE_KEY --data-file=-

# Optional provider secrets (can also be saved encrypted in integration_secrets via the admin panel)
printf "%s" "<gemini-api-key>" | gcloud secrets create GEMINI_API_KEY --data-file=-
printf "%s" "<paddle-api-key>" | gcloud secrets create PADDLE_API_KEY --data-file=-
printf "%s" "<paddle-webhook-secret>" | gcloud secrets create PADDLE_WEBHOOK_SECRET --data-file=-
printf "%s" "<resend-api-key>" | gcloud secrets create RESEND_API_KEY --data-file=-
```

> **Priority reminder**: Environment variables and mounted Secret Manager secrets always override values saved in the encrypted `integration_secrets` table.

---

## 4. Deploy to Google Cloud Run

```bash
gcloud run deploy ebook-ai \
  --source . \
  --region europe-west1 \
  --platform managed \
  --allow-unauthenticated \
  --port 3000 \
  --set-env-vars="NODE_ENV=production,ADMIN_EMAILS=owner@example.com,SUPABASE_URL=https://your-project.supabase.co,SUPABASE_ANON_KEY=your-anon-key,PADDLE_ENV=production,POSTHOG_HOST=https://us.i.posthog.com,GEMINI_MODEL=gemini-2.5-flash" \
  --set-secrets="INTEGRATIONS_ENCRYPTION_KEY=INTEGRATIONS_ENCRYPTION_KEY:latest,SUPABASE_SERVICE_ROLE_KEY=SUPABASE_SERVICE_ROLE_KEY:latest"
```

After deployment completes, set `APP_URL` to your Cloud Run service URL:

```bash
gcloud run services update ebook-ai \
  --region europe-west1 \
  --update-env-vars="APP_URL=https://your-cloud-run-url.run.app"
```

---

## 5. Post-Deploy Webhook & Callback Checklist

1. **Supabase Auth**: Add `https://your-cloud-run-url.run.app/auth/callback` to Google sign-in redirect URLs.
2. **Paddle Webhooks**: Point Paddle notifications to `https://your-cloud-run-url.run.app/api/webhooks/paddle`.
3. **Admin Verification**: Sign in with an email listed in `ADMIN_EMAILS`, open the **Integrations** button in the top-right toolbar, and run **Test connection** on each configured provider to verify status turns **Verified**.
