CREATE OR REPLACE FUNCTION public.consume_email_verification_token(p_token_hash text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_token_id uuid;
  v_user_id  uuid;
  v_checked_at timestamptz;
BEGIN
  SELECT user_id INTO v_user_id
  FROM public.email_verification_tokens
  WHERE token_hash = p_token_hash;

  -- 與重寄、刪帳共用帳號先於 Token 的鎖定順序
  PERFORM 1 FROM public.users
  WHERE id = v_user_id AND deleted_at IS NULL AND is_active
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_OR_EXPIRED_VERIFICATION_TOKEN';
  END IF;

  v_checked_at := clock_timestamp();
  SELECT id INTO v_token_id
  FROM public.email_verification_tokens
  WHERE token_hash = p_token_hash
    AND user_id = v_user_id
    AND used_at IS NULL
    AND expires_at > v_checked_at
  FOR UPDATE;

  IF v_token_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_OR_EXPIRED_VERIFICATION_TOKEN';
  END IF;

  UPDATE public.email_verification_tokens
  SET used_at = v_checked_at
  WHERE id = v_token_id;

  UPDATE public.users
  SET is_email_verified = true,
      updated_at = v_checked_at
  WHERE id = v_user_id
    AND deleted_at IS NULL;

  RETURN v_user_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.consume_email_verification_token(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_email_verification_token(text) TO service_role;

CREATE OR REPLACE FUNCTION public.rotate_email_verification_token(
  p_user_id uuid,
  p_token_hash text
)
RETURNS TABLE (email text, nickname text, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user public.users;
  v_issued_at timestamptz;
  v_expires_at timestamptz;
  v_latest_at timestamptz;
BEGIN
  SELECT u.* INTO v_user FROM public.users u
  WHERE u.id = p_user_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_user.is_active OR v_user.deleted_at IS NOT NULL OR v_user.email IS NULL THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;
  IF v_user.is_email_verified THEN
    RAISE EXCEPTION 'EMAIL_ALREADY_VERIFIED';
  END IF;
  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_TOKEN_HASH';
  END IF;

  SELECT max(t.created_at) INTO v_latest_at
  FROM public.email_verification_tokens t
  WHERE t.user_id = p_user_id;

  v_issued_at := clock_timestamp();
  IF v_latest_at IS NOT NULL AND v_issued_at < v_latest_at + interval '60 seconds' THEN
    RAISE EXCEPTION 'VERIFICATION_RESEND_COOLDOWN';
  END IF;
  v_expires_at := v_issued_at + interval '24 hours';

  UPDATE public.email_verification_tokens
  SET used_at = v_issued_at
  WHERE user_id = p_user_id AND used_at IS NULL;

  INSERT INTO public.email_verification_tokens (user_id, token_hash, created_at, expires_at)
  VALUES (p_user_id, p_token_hash, v_issued_at, v_expires_at);

  RETURN QUERY SELECT v_user.email, v_user.nickname, v_expires_at;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.rotate_email_verification_token(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rotate_email_verification_token(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.delete_user_account_data(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_active_admin boolean;
  v_has_unfinished_orders boolean;
  v_has_pending_disputes  boolean;
BEGIN
  -- 1. 沿用 Admin §6.3 的有效管理員集合鎖，再鎖使用者列
  PERFORM pg_catalog.pg_advisory_xact_lock(2026, 1);
  SELECT role = 'ADMIN' AND is_active INTO v_is_active_admin
  FROM public.users
  WHERE id = p_user_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  IF v_is_active_admin AND NOT EXISTS (
    SELECT 1 FROM public.users
    WHERE id <> p_user_id AND role = 'ADMIN' AND is_active AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'LAST_ACTIVE_ADMIN';
  END IF;

  -- 2. 依刊登 ID 固定順序鎖定並下架，保留 seller_id
  PERFORM id FROM public.listings
  WHERE seller_id = p_user_id AND status = 'ACTIVE'
  ORDER BY id
  FOR UPDATE;
  UPDATE public.listings
  SET status = 'INACTIVE',
      updated_at = NOW()
  WHERE seller_id = p_user_id
    AND status = 'ACTIVE';

  -- 3. 檢查是否存在未結束訂單或未結爭議（若有則 RAISE EXCEPTION，自動回滾步驟 2）
  SELECT EXISTS (
    SELECT 1
    FROM public.orders
    WHERE (buyer_id = p_user_id OR seller_id = p_user_id)
      AND status IN ('PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION', 'DISPUTED')
  ) INTO v_has_unfinished_orders;

  SELECT EXISTS (
    SELECT 1
    FROM public.disputes d
    JOIN public.orders o ON o.id = d.order_id
    WHERE (o.buyer_id = p_user_id OR o.seller_id = p_user_id)
      AND d.ruling = 'PENDING'
  ) INTO v_has_pending_disputes;

  IF v_has_unfinished_orders OR v_has_pending_disputes THEN
    RAISE EXCEPTION 'ACCOUNT_HAS_ACTIVE_TRANSACTIONS';
  END IF;

  -- 4. 清除驗證 Token 並將個人檔案去識別化（保留歷史訂單、評價與稽核日誌外鍵）
  DELETE FROM public.email_verification_tokens WHERE user_id = p_user_id;

  UPDATE public.users
  SET email = NULL,
      nickname = '已刪除使用者',
      is_active = false,
      is_email_verified = false,
      deleted_at = NOW(),
      updated_at = NOW()
  WHERE id = p_user_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.delete_user_account_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_account_data(uuid) TO service_role;

CREATE FUNCTION public.set_user_active_status(p_actor_id uuid, p_target_user_id uuid, p_is_active boolean)
RETURNS public.users
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user public.users;
  v_previous boolean;
  v_delisted integer := 0;
  v_updated_at timestamptz;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(2026, 1);
  PERFORM id FROM public.users WHERE id IN (p_actor_id, p_target_user_id) ORDER BY id FOR UPDATE;

  PERFORM 1 FROM public.users
  WHERE id = p_actor_id AND role = 'ADMIN' AND is_active AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN:ADMIN_REQUIRED';
  END IF;
  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:ACCOUNT_STATUS_REQUIRED';
  END IF;

  SELECT * INTO v_user FROM public.users WHERE id = p_target_user_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:USER_NOT_FOUND';
  END IF;
  IF NOT p_is_active AND p_actor_id = p_target_user_id THEN
    RAISE EXCEPTION 'CONFLICT:CANNOT_SUSPEND_SELF';
  END IF;

  v_previous := v_user.is_active;
  IF v_previous = p_is_active THEN
    RETURN v_user;
  END IF;
  IF NOT p_is_active AND v_user.role = 'ADMIN' AND NOT EXISTS (
    SELECT 1 FROM public.users
    WHERE id <> v_user.id AND role = 'ADMIN' AND is_active AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'CONFLICT:LAST_ACTIVE_ADMIN';
  END IF;

  v_updated_at := clock_timestamp();
  UPDATE public.users SET is_active = p_is_active, updated_at = v_updated_at
  WHERE id = v_user.id RETURNING * INTO v_user;

  IF NOT p_is_active THEN
    PERFORM id FROM public.listings
    WHERE seller_id = v_user.id AND status = 'ACTIVE' ORDER BY id FOR UPDATE;
    UPDATE public.listings SET status = 'INACTIVE', updated_at = v_updated_at
    WHERE seller_id = v_user.id AND status = 'ACTIVE';
    GET DIAGNOSTICS v_delisted = ROW_COUNT;
  END IF;

  PERFORM public.append_audit_log(
    p_actor_id, CASE WHEN p_is_active THEN 'USER_RESTORE' ELSE 'USER_SUSPEND' END,
    'USER', v_user.id, jsonb_build_object('isActive', v_previous),
    CASE WHEN p_is_active THEN jsonb_build_object('isActive', true)
      ELSE jsonb_build_object('isActive', false, 'delistedCount', v_delisted) END,
    NULL
  );
  RETURN v_user;
END;
$$;

CREATE FUNCTION public.grant_user_admin(p_actor_id uuid, p_target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target public.users;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(2026, 1);
  PERFORM id FROM public.users WHERE id IN (p_actor_id, p_target_user_id) ORDER BY id FOR UPDATE;

  PERFORM 1 FROM public.users
  WHERE id = p_actor_id AND role = 'ADMIN' AND is_active AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN:ADMIN_REQUIRED';
  END IF;

  SELECT * INTO v_target FROM public.users WHERE id = p_target_user_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:USER_NOT_FOUND';
  END IF;
  IF NOT v_target.is_active THEN
    RAISE EXCEPTION 'CONFLICT:USER_MUST_BE_ACTIVE';
  END IF;
  IF v_target.role = 'ADMIN' THEN
    RETURN;
  END IF;

  UPDATE public.users SET role = 'ADMIN', updated_at = clock_timestamp() WHERE id = v_target.id;
  PERFORM public.append_audit_log(
    p_actor_id, 'USER_ADMIN_GRANT', 'USER', v_target.id,
    jsonb_build_object('role', v_target.role), jsonb_build_object('role', 'ADMIN'), NULL
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_user_active_status(uuid, uuid, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_active_status(uuid, uuid, boolean)
  TO service_role;

REVOKE EXECUTE ON FUNCTION public.grant_user_admin(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_user_admin(uuid, uuid) TO service_role;
