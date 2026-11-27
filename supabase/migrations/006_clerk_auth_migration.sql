-- Ebook AI: Clerk Auth Migration (Preserve existing UUIDs & link verified emails)
-- Run in Supabase SQL Editor after 001 through 005.

-- 1. Backfill any existing auth.users rows missing from public.profiles
INSERT INTO public.profiles (id, email, display_name, avatar_url, auth_provider, role)
SELECT
  u.id,
  lower(btrim(COALESCE(u.email, ''))),
  COALESCE(
    NULLIF(u.raw_user_meta_data->>'full_name', ''),
    NULLIF(u.raw_user_meta_data->>'name', ''),
    split_part(COALESCE(u.email, ''), '@', 1)
  ),
  COALESCE(
    NULLIF(u.raw_user_meta_data->>'avatar_url', ''),
    NULLIF(u.raw_user_meta_data->>'picture', '')
  ),
  'email',
  'user'
FROM auth.users u
WHERE u.email IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = u.id)
ON CONFLICT (id) DO NOTHING;

-- 2. Ensure no case-insensitive duplicate emails block unique linking
DO $$
DECLARE
  dup_count integer;
BEGIN
  SELECT count(*) INTO dup_count
  FROM (
    SELECT lower(btrim(email)) AS normalized_email
    FROM public.profiles
    WHERE btrim(email) <> ''
    GROUP BY lower(btrim(email))
    HAVING count(*) > 1
  ) d;

  IF dup_count > 0 THEN
    RAISE EXCEPTION 'Cannot create unique email index: % case-insensitive duplicate email(s) exist in public.profiles. Resolve duplicates before running 006_clerk_auth_migration.sql.', dup_count;
  END IF;
END $$;

UPDATE public.profiles
SET email = lower(btrim(email))
WHERE email <> lower(btrim(email));

-- 3. Add clerk_user_id column and unique indexes
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS clerk_user_id text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_clerk_user_id_unique
  ON public.profiles (clerk_user_id)
  WHERE clerk_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_email_lower_unique
  ON public.profiles (lower(email));

-- 4. Remove Supabase Auth signup trigger that coupled new auth.users inserts to profiles
DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
DROP FUNCTION IF EXISTS public.handle_new_auth_user();

-- 5. Decouple public.profiles(id) from auth.users(id) and allow server-generated UUIDs
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.profiles'::regclass
      AND c.contype = 'f'
      AND c.confrelid = 'auth.users'::regclass
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.profiles
  ALTER COLUMN id SET DEFAULT gen_random_uuid();

-- 6. Repoint all 12 child table foreign keys from auth.users(id) to public.profiles(id)
-- Preserving ON DELETE SET NULL for financial/audit trails and ON DELETE CASCADE for user data.
DO $$
DECLARE
  t_spec record;
  fk_row record;
BEGIN
  FOR t_spec IN
    SELECT *
    FROM (VALUES
      ('books', 'user_id', 'CASCADE'),
      ('book_assets', 'user_id', 'CASCADE'),
      ('subscriptions', 'user_id', 'CASCADE'),
      ('credit_wallets', 'user_id', 'CASCADE'),
      ('credit_ledger', 'user_id', 'CASCADE'),
      ('payment_transactions', 'user_id', 'SET NULL'),
      ('email_events', 'user_id', 'SET NULL'),
      ('user_integrations', 'user_id', 'CASCADE'),
      ('user_preferences', 'user_id', 'CASCADE'),
      ('notification_preferences', 'user_id', 'CASCADE'),
      ('feedback_submissions', 'user_id', 'CASCADE'),
      ('feedback_messages', 'sender_user_id', 'CASCADE')
    ) AS specs(tbl_name, col_name, del_rule)
  LOOP
    IF to_regclass(format('public.%I', t_spec.tbl_name)) IS NULL THEN
      CONTINUE;
    END IF;

    -- Drop any existing FK referencing auth.users on this table
    FOR fk_row IN
      SELECT c.conname
      FROM pg_constraint c
      WHERE c.conrelid = format('public.%I', t_spec.tbl_name)::regclass
        AND c.contype = 'f'
        AND c.confrelid = 'auth.users'::regclass
    LOOP
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', t_spec.tbl_name, fk_row.conname);
    END LOOP;

    -- Add FK referencing public.profiles(id) if not already present
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint c
      WHERE c.conrelid = format('public.%I', t_spec.tbl_name)::regclass
        AND c.contype = 'f'
        AND c.confrelid = 'public.profiles'::regclass
        AND c.conname = format('%s_%s_profiles_fkey', t_spec.tbl_name, t_spec.col_name)
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.profiles(id) ON DELETE %s',
        t_spec.tbl_name,
        format('%s_%s_profiles_fkey', t_spec.tbl_name, t_spec.col_name),
        t_spec.col_name,
        t_spec.del_rule
      );
    END IF;
  END LOOP;
END $$;

-- 7. Atomic RPC for resolving or safely linking Clerk identities to internal public.profiles UUIDs
CREATE OR REPLACE FUNCTION public.resolve_or_link_clerk_profile(
  p_clerk_user_id text,
  p_email text,
  p_display_name text DEFAULT NULL,
  p_avatar_url text DEFAULT NULL,
  p_default_role text DEFAULT 'user'
)
RETURNS TABLE (
  id uuid,
  clerk_user_id text,
  email text,
  display_name text,
  avatar_url text,
  auth_provider text,
  role text,
  created_at timestamptz,
  updated_at timestamptz,
  is_new boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_name text := NULLIF(btrim(COALESCE(p_display_name, '')), '');
  v_avatar text := NULLIF(btrim(COALESCE(p_avatar_url, '')), '');
  v_role text := CASE WHEN p_default_role = 'admin' THEN 'admin' ELSE 'user' END;
  v_row public.profiles%ROWTYPE;
BEGIN
  IF p_clerk_user_id IS NULL OR btrim(p_clerk_user_id) = '' THEN
    RAISE EXCEPTION 'p_clerk_user_id is required';
  END IF;
  IF v_email = '' THEN
    RAISE EXCEPTION 'p_email is required';
  END IF;

  -- A. Existing profile matched by clerk_user_id
  SELECT * INTO v_row
  FROM public.profiles p
  WHERE p.clerk_user_id = p_clerk_user_id
  FOR UPDATE;

  IF FOUND THEN
    UPDATE public.profiles p
    SET
      email = v_email,
      display_name = COALESCE(NULLIF(p.display_name, ''), v_name, split_part(v_email, '@', 1)),
      avatar_url = COALESCE(v_avatar, p.avatar_url),
      role = CASE WHEN p.role = 'admin' OR v_role = 'admin' THEN 'admin' ELSE 'user' END,
      updated_at = now()
    WHERE p.id = v_row.id
    RETURNING * INTO v_row;

    RETURN QUERY
    SELECT v_row.id, v_row.clerk_user_id, v_row.email, v_row.display_name, v_row.avatar_url,
           v_row.auth_provider, v_row.role, v_row.created_at, v_row.updated_at, false;
    RETURN;
  END IF;

  -- B. Legacy/pre-migration profile matched by verified email (link only if clerk_user_id IS NULL)
  SELECT * INTO v_row
  FROM public.profiles p
  WHERE lower(p.email) = v_email
  FOR UPDATE;

  IF FOUND THEN
    IF v_row.clerk_user_id IS NOT NULL AND v_row.clerk_user_id <> p_clerk_user_id THEN
      RAISE EXCEPTION 'Email % is already linked to another Clerk account', v_email
        USING ERRCODE = '23505';
    END IF;

    UPDATE public.profiles p
    SET
      clerk_user_id = p_clerk_user_id,
      email = v_email,
      display_name = COALESCE(NULLIF(p.display_name, ''), v_name, split_part(v_email, '@', 1)),
      avatar_url = COALESCE(v_avatar, p.avatar_url),
      role = CASE WHEN p.role = 'admin' OR v_role = 'admin' THEN 'admin' ELSE 'user' END,
      updated_at = now()
    WHERE p.id = v_row.id
    RETURNING * INTO v_row;

    RETURN QUERY
    SELECT v_row.id, v_row.clerk_user_id, v_row.email, v_row.display_name, v_row.avatar_url,
           v_row.auth_provider, v_row.role, v_row.created_at, v_row.updated_at, false;
    RETURN;
  END IF;

  -- C. Create fresh profile (with race-condition retry on unique constraint)
  BEGIN
    INSERT INTO public.profiles (
      clerk_user_id, email, display_name, avatar_url, auth_provider, role
    )
    VALUES (
      p_clerk_user_id,
      v_email,
      COALESCE(v_name, split_part(v_email, '@', 1)),
      v_avatar,
      'email',
      v_role
    )
    RETURNING * INTO v_row;

    RETURN QUERY
    SELECT v_row.id, v_row.clerk_user_id, v_row.email, v_row.display_name, v_row.avatar_url,
           v_row.auth_provider, v_row.role, v_row.created_at, v_row.updated_at, true;
    RETURN;
  EXCEPTION
    WHEN unique_violation THEN
      SELECT * INTO v_row
      FROM public.profiles p
      WHERE p.clerk_user_id = p_clerk_user_id
         OR (lower(p.email) = v_email AND (p.clerk_user_id IS NULL OR p.clerk_user_id = p_clerk_user_id))
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE;
      END IF;

      UPDATE public.profiles p
      SET
        clerk_user_id = COALESCE(p.clerk_user_id, p_clerk_user_id),
        updated_at = now()
      WHERE p.id = v_row.id
      RETURNING * INTO v_row;

      RETURN QUERY
      SELECT v_row.id, v_row.clerk_user_id, v_row.email, v_row.display_name, v_row.avatar_url,
             v_row.auth_provider, v_row.role, v_row.created_at, v_row.updated_at, false;
      RETURN;
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_or_link_clerk_profile(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_or_link_clerk_profile(text, text, text, text, text) TO service_role;
