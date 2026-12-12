-- Account SDS §6.2 and Q-010: lock the address once an Auth identity has an email.
CREATE OR REPLACE FUNCTION public.prevent_auth_user_email_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (OLD.email IS DISTINCT FROM NEW.email AND OLD.email IS NOT NULL)
     OR (NEW.email_change IS NOT NULL AND NEW.email_change <> '') THEN
    RAISE EXCEPTION 'Email address cannot be modified after registration (Q-010)';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.prevent_auth_user_email_update() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_auth_users_immutable_email ON auth.users;
CREATE TRIGGER trg_auth_users_immutable_email
  BEFORE UPDATE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_auth_user_email_update();
