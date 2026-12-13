CREATE TABLE public.audit_logs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at     timestamptz NOT NULL DEFAULT clock_timestamp(),
  operator_id    uuid NOT NULL REFERENCES public.users(id),
  action_type    text NOT NULL CHECK (action_type IN (
                   'USER_SUSPEND',
                   'USER_RESTORE',
                   'USER_ADMIN_GRANT',
                   'LISTING_FORCE_DELIST',
                   'DISPUTE_ADJUDICATE',
                   'DEADLINE_SETTING_UPDATE',
                   'RECIPIENT_PII_VIEW'
                 )),
  target_entity  text NOT NULL CHECK (target_entity IN (
                   'USER', 'LISTING', 'ORDER', 'DISPUTE', 'SYSTEM_SETTING'
                 )),
  target_id      uuid NOT NULL,
  previous_state jsonb,
  new_state      jsonb,
  note           text
);

CREATE INDEX idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX idx_audit_logs_operator_id ON public.audit_logs (operator_id);
CREATE INDEX idx_audit_logs_target ON public.audit_logs (target_entity, target_id);

-- 敏感表由後台專用 RPC 受控查詢；service_role 只需直接追加
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_logs FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT ON public.audit_logs TO service_role;

-- 永久保留與不可竄改保護：即使使用 service_role 亦禁止 UPDATE 或 DELETE
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and immutable (NFR-006)';
END;
$$;

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_audit_log_mutation();

CREATE FUNCTION public.append_audit_log(
  p_operator_id uuid, p_action_type text, p_target_entity text, p_target_id uuid,
  p_previous_state jsonb, p_new_state jsonb, p_note text
) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$
  INSERT INTO public.audit_logs (
    operator_id, action_type, target_entity, target_id, previous_state, new_state, note
  ) VALUES (
    p_operator_id, p_action_type, p_target_entity, p_target_id, p_previous_state, p_new_state, p_note
  );
$$;

REVOKE EXECUTE ON FUNCTION public.append_audit_log(uuid, text, text, uuid, jsonb, jsonb, text)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.append_audit_log(uuid, text, text, uuid, jsonb, jsonb, text)
  TO service_role;

REVOKE EXECUTE ON FUNCTION public.prevent_audit_log_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.list_audit_logs_for_admin(p_actor_id uuid, p_page integer, p_page_size integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET timezone = 'UTC'
AS $$
DECLARE
  v_offset bigint;
BEGIN
  PERFORM 1 FROM public.users
  WHERE id = p_actor_id AND role = 'ADMIN' AND is_active AND deleted_at IS NULL
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN:ADMIN_REQUIRED';
  END IF;
  IF p_page IS NULL OR p_page < 1 OR p_page_size IS NULL OR p_page_size NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_AUDIT_PAGE';
  END IF;

  v_offset := (p_page::bigint - 1) * p_page_size;
  RETURN (
    SELECT jsonb_build_object(
      'total', (SELECT count(*) FROM public.audit_logs),
      'items', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', page.id,
          'createdAt', page.created_at,
          'operatorId', page.operator_id,
          'actionType', page.action_type,
          'targetEntity', page.target_entity,
          'targetId', page.target_id,
          'previousState', page.previous_state,
          'newState', page.new_state,
          'note', page.note
        ) ORDER BY page.created_at DESC, page.id DESC)
        FROM (
          SELECT id, created_at, operator_id, action_type, target_entity, target_id,
                 previous_state, new_state, note
          FROM public.audit_logs
          ORDER BY created_at DESC, id DESC
          LIMIT p_page_size OFFSET v_offset
        ) AS page
      ), '[]'::jsonb)
    )
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.list_audit_logs_for_admin(uuid, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_audit_logs_for_admin(uuid, integer, integer)
  TO service_role;
