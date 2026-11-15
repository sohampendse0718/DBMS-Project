-- =====================================================================
-- Campus Canteen Pre-Order System
-- 05_supabase_auth.sql  —  Use Supabase Auth for logins
-- Run AFTER 00_full_setup.sql (or 01 + 02 + 03). Safe to run again.
-- =====================================================================
-- * Every account now lives in Supabase  Authentication -> Users.
-- * public.users keeps the profile + ROLE and is linked by users.auth_id.
-- * New sign-ups (Supabase signUp) get a STUDENT row automatically.
--   The role is never read from sign-up data, so nobody can make
--   themselves STAFF or ADMIN.
-- * Existing users are copied into auth.users with their SAME password
--   (Supabase Auth also uses bcrypt), already email-confirmed.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;   -- passwords now live in auth.users

-- ---------- New Supabase user  ->  public.users (always STUDENT) ----------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.users (first_name, last_name, email, phone, role, auth_id)
  VALUES (
    LEFT(COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'first_name'), ''), SPLIT_PART(NEW.email, '@', 1)), 50),
    LEFT(COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'last_name'),  ''), '-'), 50),
    LOWER(NEW.email),
    LEFT(NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), ''), 15),
    'STUDENT',
    NEW.id)
  -- an existing profile with this email (not yet linked) is linked instead
  ON CONFLICT (email) DO UPDATE SET auth_id = EXCLUDED.auth_id WHERE users.auth_id IS NULL;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ---------- Helpers used by the web app (admin + password change) ----------
-- Create a confirmed Supabase user. p_hash = an existing bcrypt hash (migration), else p_password is hashed.
CREATE OR REPLACE FUNCTION public.create_auth_user(p_email TEXT, p_password TEXT, p_meta JSONB DEFAULT '{}'::jsonb, p_hash TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, auth AS $$
DECLARE v_id UUID := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', LOWER(p_email),
          COALESCE(p_hash, crypt(p_password, gen_salt('bf', 10))), now(),
          '{"provider":"email","providers":["email"]}'::jsonb, COALESCE(p_meta, '{}'::jsonb), now(), now(),
          '', '', '', '');
  INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  VALUES (gen_random_uuid(), v_id, v_id::text,
          jsonb_build_object('sub', v_id::text, 'email', LOWER(p_email), 'email_verified', true),
          'email', now(), now(), now());
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.set_auth_password(p_auth UUID, p_password TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public, extensions, auth AS $$
  UPDATE auth.users SET encrypted_password = crypt(p_password, gen_salt('bf', 10)), updated_at = now() WHERE id = p_auth;
$$;

CREATE OR REPLACE FUNCTION public.set_auth_email(p_auth UUID, p_email TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public, auth AS $$
  UPDATE auth.users SET email = LOWER(p_email), updated_at = now() WHERE id = p_auth;
  UPDATE auth.identities SET identity_data = identity_data || jsonb_build_object('email', LOWER(p_email))
   WHERE user_id = p_auth AND provider = 'email';
$$;

CREATE OR REPLACE FUNCTION public.delete_auth_user(p_auth UUID)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public, auth AS $$
  DELETE FROM auth.users WHERE id = p_auth;
$$;

-- These run with owner rights: never expose them through the public REST API
REVOKE ALL ON FUNCTION public.handle_new_auth_user()                       FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_auth_user(TEXT, TEXT, JSONB, TEXT)   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_auth_password(UUID, TEXT)               FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_auth_email(UUID, TEXT)                  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_auth_user(UUID)                      FROM PUBLIC, anon, authenticated;

-- ---------- Copy existing accounts into Supabase Auth (same passwords) ----------
DO $$
DECLARE r RECORD; v UUID;
BEGIN
  FOR r IN SELECT * FROM users WHERE auth_id IS NULL ORDER BY user_id LOOP
    SELECT id INTO v FROM auth.users WHERE LOWER(email) = LOWER(r.email);
    IF v IS NULL THEN
      -- the trigger links the new auth user to this row by email
      PERFORM public.create_auth_user(r.email, NULL,
        jsonb_build_object('first_name', r.first_name, 'last_name', r.last_name, 'phone', r.phone),
        CASE WHEN r.password_hash LIKE '$2%' THEN r.password_hash
             ELSE extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf', 10)) END);
    ELSE
      UPDATE users SET auth_id = v WHERE user_id = r.user_id;
    END IF;
  END LOOP;
END $$;

-- Check: every row should have an auth_id
-- SELECT user_id, email, role, auth_id FROM users ORDER BY user_id;
