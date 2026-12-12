-- SDS Account §6.1. Keep the profile independent of auth.users so that
-- removing an Auth identity cannot delete historical transaction references.
CREATE TABLE public.users (
  id uuid PRIMARY KEY,
  email text,
  nickname text NOT NULL CHECK (char_length(btrim(nickname)) BETWEEN 1 AND 50),
  role text NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('MEMBER', 'ADMIN')),
  is_email_verified boolean NOT NULL DEFAULT false,
  average_rating numeric(2, 1) CHECK (average_rating BETWEEN 1.0 AND 5.0),
  is_active boolean NOT NULL DEFAULT true,
  registered_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Anonymization clears the email and releases it for reuse.
CREATE UNIQUE INDEX uq_users_email_active ON public.users (lower(email))
  WHERE email IS NOT NULL;

CREATE TABLE public.email_verification_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE, -- SHA-256 hex digest only
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_evt_user_created
  ON public.email_verification_tokens (user_id, created_at DESC);

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_verification_tokens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.users, public.email_verification_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.users, public.email_verification_tokens TO service_role;

-- No private rows are visible until 0001 adds users_select_own_or_admin
-- after defining public.is_admin().
GRANT SELECT ON public.users TO authenticated;

-- Owner permissions deliberately expose only these three fields, including
-- anonymized profiles referenced by historical reviews.
CREATE VIEW public.public_user_profiles AS
  SELECT id, nickname, average_rating
  FROM public.users;

REVOKE ALL ON public.public_user_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_user_profiles TO anon, authenticated;
