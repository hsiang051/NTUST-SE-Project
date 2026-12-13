CREATE TABLE public.system_settings (
  id uuid PRIMARY KEY
    CHECK (id = '00000000-0000-4000-8000-000000000001'::uuid),
  ship_deadline_hours integer NOT NULL DEFAULT 72
    CHECK (ship_deadline_hours BETWEEN 1 AND 720),
  confirm_deadline_hours integer NOT NULL DEFAULT 72
    CHECK (confirm_deadline_hours BETWEEN 1 AND 720),
  review_deadline_hours integer NOT NULL DEFAULT 336
    CHECK (review_deadline_hours BETWEEN 1 AND 720),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.system_settings (id)
VALUES ('00000000-0000-4000-8000-000000000001');

ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.system_settings FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.system_settings TO authenticated, service_role;

CREATE POLICY system_settings_admin_select ON public.system_settings
  FOR SELECT TO authenticated USING (public.is_admin());

CREATE FUNCTION public.update_deadline_hours(
  p_actor_id uuid, p_kind text, p_hours integer
) RETURNS public.system_settings
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_settings public.system_settings;
  v_previous integer;
BEGIN
  PERFORM 1 FROM public.users
  WHERE id = p_actor_id AND role = 'ADMIN' AND is_active AND deleted_at IS NULL
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN:ADMIN_REQUIRED';
  END IF;

  IF p_kind IS NULL OR p_kind NOT IN ('ship', 'confirm', 'review')
    OR p_hours IS NULL OR p_hours NOT BETWEEN 1 AND 720 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_DEADLINE';
  END IF;

  SELECT * INTO STRICT v_settings
  FROM public.system_settings
  WHERE id = '00000000-0000-4000-8000-000000000001'::uuid
  FOR UPDATE;

  v_previous := CASE p_kind
    WHEN 'ship' THEN v_settings.ship_deadline_hours
    WHEN 'confirm' THEN v_settings.confirm_deadline_hours
    WHEN 'review' THEN v_settings.review_deadline_hours
  END;
  IF v_previous = p_hours THEN
    RETURN v_settings;
  END IF;

  UPDATE public.system_settings
  SET ship_deadline_hours = CASE WHEN p_kind = 'ship' THEN p_hours ELSE ship_deadline_hours END,
      confirm_deadline_hours = CASE WHEN p_kind = 'confirm' THEN p_hours ELSE confirm_deadline_hours END,
      review_deadline_hours = CASE WHEN p_kind = 'review' THEN p_hours ELSE review_deadline_hours END,
      updated_at = clock_timestamp()
  WHERE id = v_settings.id
  RETURNING * INTO STRICT v_settings;

  PERFORM public.append_audit_log(
    p_actor_id, 'DEADLINE_SETTING_UPDATE', 'SYSTEM_SETTING', v_settings.id,
    jsonb_build_object('kind', p_kind, 'hours', v_previous),
    jsonb_build_object('kind', p_kind, 'hours', p_hours),
    NULL
  );
  RETURN v_settings;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_deadline_hours(uuid, text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_deadline_hours(uuid, text, integer)
  TO service_role;
