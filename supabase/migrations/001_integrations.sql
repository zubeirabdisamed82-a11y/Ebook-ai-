-- Ebook AI: Encrypted Integration Secrets & Audit Log Schema
-- Run this migration in your Supabase SQL Editor before saving keys to Supabase.

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Users can read only their own profile
CREATE POLICY "Users can read own profile"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

-- Encrypted platform integration secrets (Admin / service_role only)
CREATE TABLE IF NOT EXISTS public.integration_secrets (
  provider text PRIMARY KEY CHECK (
    provider IN ('paddle', 'resend', 'posthog', 'gemini', 'openai')
  ),
  encrypted_payload text NOT NULL,
  masked_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  public_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'Saved' CHECK (
    status IN ('Not configured', 'Saved', 'Verified', 'Error')
  ),
  last_verified_at timestamptz,
  last_error text,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.integration_secrets ENABLE ROW LEVEL SECURITY;

-- Explicitly deny anon and authenticated client roles from reading or writing secrets.
-- Only server-side requests using SUPABASE_SERVICE_ROLE_KEY bypass RLS.
REVOKE ALL ON public.integration_secrets FROM anon, authenticated;

-- Integration audit log (never stores secret values)
CREATE TABLE IF NOT EXISTS public.integration_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_email text NOT NULL,
  provider text NOT NULL,
  action text NOT NULL CHECK (action IN ('save', 'replace', 'test', 'remove')),
  outcome text NOT NULL CHECK (outcome IN ('success', 'error')),
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.integration_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.integration_audit_logs FROM anon, authenticated;
