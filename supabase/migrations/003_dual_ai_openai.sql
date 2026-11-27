-- Allow OpenAI as a Dual AI provider inside existing integration_secrets tables

ALTER TABLE public.integration_secrets
  DROP CONSTRAINT IF EXISTS integration_secrets_provider_check;

ALTER TABLE public.integration_secrets
  ADD CONSTRAINT integration_secrets_provider_check
  CHECK (provider IN ('paddle', 'resend', 'posthog', 'gemini', 'openai'));
