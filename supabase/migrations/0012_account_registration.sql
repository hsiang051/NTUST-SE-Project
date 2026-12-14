-- Account SDS §3.1. Commit the profile and first token together after GoTrue creates the identity.
CREATE FUNCTION public.register_user_with_verification_token(
  p_user_id uuid,
  p_email text,
  p_nickname text,
  p_token_hash text,
  p_expires_at timestamptz
)
RETURNS public.users
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_profile public.users;
  v_constraint text;
BEGIN
  IF p_email IS NULL OR p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_REGISTRATION_PAYLOAD';
  END IF;

  BEGIN
    INSERT INTO public.users (id, email, nickname)
    VALUES (p_user_id, p_email, p_nickname)
    RETURNING * INTO v_profile;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    IF v_constraint = 'uq_users_email_active' THEN
      RAISE EXCEPTION 'EMAIL_ALREADY_REGISTERED';
    END IF;
    RAISE;
  END;

  INSERT INTO public.email_verification_tokens (user_id, token_hash, expires_at)
  VALUES (v_profile.id, p_token_hash, p_expires_at);

  RETURN v_profile;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.register_user_with_verification_token(uuid, text, text, text, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_user_with_verification_token(uuid, text, text, text, timestamptz)
  TO service_role;
