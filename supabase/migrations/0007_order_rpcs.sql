-- 1. 下單並原子鎖定刊登與凍結快照（FR-012, BR-002, BR-012, NFR-003）
CREATE OR REPLACE FUNCTION public.create_order_atomic(
  p_buyer_id uuid,
  p_listing_id uuid,
  p_delivery_type text,
  p_recipient_name text,
  p_recipient_phone text,
  p_recipient_address text DEFAULT NULL,
  p_store_chain text DEFAULT NULL,
  p_store_name text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_buyer record;
  v_seller_id uuid;
  v_listing record;
  v_book record;
  v_ship_hours integer;
  v_stage_started_at timestamptz;
  v_order public.orders;
BEGIN
  SELECT seller_id INTO v_seller_id FROM public.listings WHERE id = p_listing_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:LISTING_NOT_FOUND';
  END IF;

  PERFORM id FROM public.users
   WHERE id IN (p_buyer_id, v_seller_id)
   ORDER BY id
   FOR SHARE;

  -- 交易內再次確認買家狀態（防同時停用、未驗證或已刪帳）
  SELECT id, is_active, is_email_verified, deleted_at
    INTO v_buyer
    FROM public.users
   WHERE id = p_buyer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED:BUYER_NOT_FOUND';
  END IF;
  IF NOT v_buyer.is_active OR v_buyer.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED:BUYER_SUSPENDED';
  END IF;
  IF NOT v_buyer.is_email_verified THEN
    RAISE EXCEPTION 'EMAIL_NOT_VERIFIED:BUYER_UNVERIFIED';
  END IF;

  -- 取得刊登排他列鎖，防止並發重複售出
  SELECT *
    INTO v_listing
    FROM public.listings
   WHERE id = p_listing_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:LISTING_NOT_FOUND';
  END IF;
  IF v_listing.seller_id = p_buyer_id THEN
    RAISE EXCEPTION 'FORBIDDEN:SELF_PURCHASE_NOT_ALLOWED';
  END IF;
  IF v_listing.status IN ('LOCKED', 'SOLD') THEN
    RAISE EXCEPTION 'LISTING_ALREADY_ORDERED:此刊登已被下單，無法購買';
  END IF;
  IF v_listing.status <> 'ACTIVE' OR v_listing.seller_id <> v_seller_id OR NOT EXISTS (
    SELECT 1 FROM public.users WHERE id = v_seller_id AND is_active AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:LISTING_NOT_ACTIVE';
  END IF;

  SELECT *
    INTO v_book
    FROM public.books
   WHERE id = v_listing.book_id;

  SELECT ship_deadline_hours
    INTO v_ship_hours
    FROM public.system_settings
   LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:DEADLINE_SETTINGS_MISSING';
  END IF;
  v_stage_started_at := clock_timestamp();

  UPDATE public.listings
     SET status = 'LOCKED',
         updated_at = v_stage_started_at
   WHERE id = v_listing.id;

  INSERT INTO public.orders (
    listing_id, buyer_id, seller_id, closing_price,
    snapshot_book_title, snapshot_book_author, snapshot_book_isbn,
    snapshot_book_publisher, snapshot_book_edition, snapshot_book_category,
    snapshot_book_cover_url, snapshot_condition, status,
    delivery_type, recipient_name, recipient_phone,
    recipient_address, store_chain, store_name,
    created_at, updated_at, ship_deadline
  )
  VALUES (
    v_listing.id, p_buyer_id, v_listing.seller_id, v_listing.price,
    v_book.title, v_book.author, v_book.isbn,
    v_book.publisher, v_book.edition, v_book.category::text,
    v_book.cover_url, v_listing.condition_description, 'PENDING_SHIPMENT',
    p_delivery_type, btrim(p_recipient_name), btrim(p_recipient_phone),
    NULLIF(btrim(p_recipient_address), ''),
    NULLIF(btrim(p_store_chain), ''),
    NULLIF(btrim(p_store_name), ''),
    v_stage_started_at, v_stage_started_at, v_stage_started_at + make_interval(hours => v_ship_hours)
  )
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

-- 出貨／取貨共用的具名結果，欄位與順序明列，排除收件個資。
CREATE TYPE public.order_fulfillment_result AS (
  id uuid,
  listing_id uuid,
  buyer_id uuid,
  seller_id uuid,
  closing_price integer,
  snapshot_book_title text,
  snapshot_book_author text,
  snapshot_book_isbn text,
  snapshot_book_publisher text,
  snapshot_book_edition text,
  snapshot_book_category text,
  snapshot_book_cover_url text,
  snapshot_condition text,
  status text,
  delivery_type text,
  cancelled_by uuid,
  cancel_reason text,
  created_at timestamptz,
  updated_at timestamptz,
  ship_deadline timestamptz,
  confirm_deadline timestamptz,
  review_deadline timestamptz,
  shipment_id uuid,
  shipment_order_id uuid,
  shipping_method text,
  tracking_number text,
  shipment_status text,
  shipped_at timestamptz,
  picked_up_at timestamptz
);

-- 2. 賣家標記出貨（FR-013, BR-003）
CREATE OR REPLACE FUNCTION public.ship_order_atomic(
  p_order_id uuid,
  p_seller_id uuid,
  p_shipping_method text,
  p_tracking_number text,
  p_received_at timestamptz
)
RETURNS public.order_fulfillment_result
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
  v_shipment public.shipments;
  v_stage_started_at timestamptz;
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_seller_id AND is_active AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;
  IF v_order.seller_id <> p_seller_id THEN
    RAISE EXCEPTION 'FORBIDDEN:NOT_ORDER_SELLER';
  END IF;
  IF v_order.status <> 'PENDING_SHIPMENT' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:EXPECTED_PENDING_SHIPMENT';
  END IF;
  IF p_received_at IS NULL OR NOT isfinite(p_received_at) OR p_received_at >= v_order.ship_deadline THEN
    RAISE EXCEPTION 'DEADLINE_EXPIRED:SHIP_DEADLINE_PASSED';
  END IF;
  v_stage_started_at := clock_timestamp();

  INSERT INTO public.shipments (order_id, shipping_method, tracking_number, status, shipped_at)
  VALUES (v_order.id, btrim(p_shipping_method), btrim(p_tracking_number), 'SHIPPED', v_stage_started_at)
  RETURNING * INTO v_shipment;

  UPDATE public.orders
     SET status = 'SHIPPING',
         updated_at = v_stage_started_at
   WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN ROW(
    v_order.id, v_order.listing_id, v_order.buyer_id, v_order.seller_id, v_order.closing_price,
    v_order.snapshot_book_title, v_order.snapshot_book_author, v_order.snapshot_book_isbn,
    v_order.snapshot_book_publisher, v_order.snapshot_book_edition, v_order.snapshot_book_category,
    v_order.snapshot_book_cover_url, v_order.snapshot_condition, v_order.status, v_order.delivery_type,
    v_order.cancelled_by, v_order.cancel_reason, v_order.created_at, v_order.updated_at,
    v_order.ship_deadline, v_order.confirm_deadline, v_order.review_deadline,
    v_shipment.id, v_shipment.order_id, v_shipment.shipping_method, v_shipment.tracking_number,
    v_shipment.status, v_shipment.shipped_at, v_shipment.picked_up_at
  )::public.order_fulfillment_result;
END;
$$;

-- 3. 買家標記已取貨並啟動確認期限（FR-014, BR-004, BR-012）
CREATE OR REPLACE FUNCTION public.mark_order_picked_up_atomic(
  p_order_id uuid,
  p_buyer_id uuid
)
RETURNS public.order_fulfillment_result
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
  v_shipment public.shipments;
  v_confirm_hours integer;
  v_stage_started_at timestamptz;
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_buyer_id AND is_active AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;
  IF v_order.buyer_id <> p_buyer_id THEN
    RAISE EXCEPTION 'FORBIDDEN:NOT_ORDER_BUYER';
  END IF;
  IF v_order.status <> 'SHIPPING' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:EXPECTED_SHIPPING';
  END IF;

  SELECT confirm_deadline_hours INTO v_confirm_hours FROM public.system_settings LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:DEADLINE_SETTINGS_MISSING';
  END IF;
  v_stage_started_at := clock_timestamp();

  UPDATE public.shipments
     SET status = 'DELIVERED',
         picked_up_at = v_stage_started_at
   WHERE order_id = v_order.id AND status = 'SHIPPED'
  RETURNING * INTO v_shipment;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:SHIPPED_SHIPMENT_MISSING';
  END IF;

  UPDATE public.orders
     SET status = 'PENDING_CONFIRMATION',
         confirm_deadline = v_stage_started_at + make_interval(hours => v_confirm_hours),
         updated_at = v_stage_started_at
   WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN ROW(
    v_order.id, v_order.listing_id, v_order.buyer_id, v_order.seller_id, v_order.closing_price,
    v_order.snapshot_book_title, v_order.snapshot_book_author, v_order.snapshot_book_isbn,
    v_order.snapshot_book_publisher, v_order.snapshot_book_edition, v_order.snapshot_book_category,
    v_order.snapshot_book_cover_url, v_order.snapshot_condition, v_order.status, v_order.delivery_type,
    v_order.cancelled_by, v_order.cancel_reason, v_order.created_at, v_order.updated_at,
    v_order.ship_deadline, v_order.confirm_deadline, v_order.review_deadline,
    v_shipment.id, v_shipment.order_id, v_shipment.shipping_method, v_shipment.tracking_number,
    v_shipment.status, v_shipment.shipped_at, v_shipment.picked_up_at
  )::public.order_fulfillment_result;
END;
$$;

-- 4. 買家確認收貨並開啟評價期限（FR-015, BR-004, BR-012）
CREATE OR REPLACE FUNCTION public.confirm_order_receipt_atomic(
  p_order_id uuid,
  p_buyer_id uuid,
  p_received_at timestamptz
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
  v_review_hours integer;
  v_stage_started_at timestamptz;
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_buyer_id AND is_active AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;
  IF v_order.buyer_id <> p_buyer_id THEN
    RAISE EXCEPTION 'FORBIDDEN:NOT_ORDER_BUYER';
  END IF;
  IF v_order.status <> 'PENDING_CONFIRMATION' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:EXPECTED_PENDING_CONFIRMATION';
  END IF;
  IF p_received_at IS NULL OR NOT isfinite(p_received_at) OR v_order.confirm_deadline IS NULL OR p_received_at >= v_order.confirm_deadline THEN
    RAISE EXCEPTION 'DEADLINE_EXPIRED:CONFIRM_DEADLINE_PASSED';
  END IF;

  SELECT review_deadline_hours INTO v_review_hours FROM public.system_settings LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:DEADLINE_SETTINGS_MISSING';
  END IF;
  v_stage_started_at := clock_timestamp();

  UPDATE public.listings
     SET status = 'SOLD',
         updated_at = v_stage_started_at
   WHERE id = v_order.listing_id AND status = 'LOCKED';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:LISTING_NOT_LOCKED';
  END IF;

  UPDATE public.orders
     SET status = 'COMPLETED',
         review_deadline = v_stage_started_at + make_interval(hours => v_review_hours),
         updated_at = v_stage_started_at
   WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

-- 5. 買家或賣家於待出貨期間主動取消，聯動刊登轉 INACTIVE（FR-016, BR-013）
CREATE OR REPLACE FUNCTION public.cancel_order_atomic(
  p_order_id uuid,
  p_actor_id uuid,
  p_received_at timestamptz,
  p_reason text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
  v_stage_started_at timestamptz;
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_actor_id AND is_active AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;
  IF v_order.buyer_id <> p_actor_id AND v_order.seller_id <> p_actor_id THEN
    RAISE EXCEPTION 'FORBIDDEN:NOT_ORDER_PARTICIPANT';
  END IF;
  IF v_order.status <> 'PENDING_SHIPMENT' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:EXPECTED_PENDING_SHIPMENT';
  END IF;
  IF p_received_at IS NULL OR NOT isfinite(p_received_at) OR p_received_at >= v_order.ship_deadline THEN
    RAISE EXCEPTION 'DEADLINE_EXPIRED:SHIP_DEADLINE_PASSED';
  END IF;
  v_stage_started_at := clock_timestamp();

  UPDATE public.listings
     SET status = 'INACTIVE',
         updated_at = v_stage_started_at
   WHERE id = v_order.listing_id AND status = 'LOCKED';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:LISTING_NOT_LOCKED';
  END IF;

  UPDATE public.orders
     SET status = 'CANCELLED',
         cancelled_by = p_actor_id,
         cancel_reason = NULLIF(btrim(p_reason), ''),
         updated_at = v_stage_started_at
   WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

-- 強制撤銷公開與前端角色執行權，僅限 Nitro service_role 呼叫（對齊架構 v0.1.1）
REVOKE EXECUTE ON FUNCTION public.create_order_atomic(uuid, uuid, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_atomic(uuid, uuid, text, text, text, text, text, text) TO service_role;

REVOKE EXECUTE ON FUNCTION public.ship_order_atomic(uuid, uuid, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ship_order_atomic(uuid, uuid, text, text, timestamptz) TO service_role;

REVOKE EXECUTE ON FUNCTION public.mark_order_picked_up_atomic(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_order_picked_up_atomic(uuid, uuid) TO service_role;

REVOKE EXECUTE ON FUNCTION public.confirm_order_receipt_atomic(uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_order_receipt_atomic(uuid, uuid, timestamptz) TO service_role;

REVOKE EXECUTE ON FUNCTION public.cancel_order_atomic(uuid, uuid, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order_atomic(uuid, uuid, timestamptz, text) TO service_role;

-- Only a successful, audited transaction can return the sensitive projection.
CREATE FUNCTION public.read_order_recipient_pii_for_admin(
  p_actor_id uuid, p_order_id uuid, p_context text, p_dispute_id uuid DEFAULT NULL
)
RETURNS TABLE (
  delivery_type text, recipient_name text, recipient_phone text,
  recipient_address text, store_chain text, store_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
  v_note text;
BEGIN
  PERFORM 1 FROM public.users
  WHERE id = p_actor_id AND role = 'ADMIN' AND is_active AND deleted_at IS NULL
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN:ADMIN_REQUIRED';
  END IF;

  IF p_context IS NULL OR p_context NOT IN ('ORDER', 'DISPUTE')
    OR (p_context = 'ORDER' AND p_dispute_id IS NOT NULL)
    OR (p_context = 'DISPUTE' AND p_dispute_id IS NULL) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_RECIPIENT_CONTEXT';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;

  v_note := 'ORDER';
  IF p_context = 'DISPUTE' THEN
    -- The dispute relation is resolved when this branch runs after migration 0008.
    PERFORM 1 FROM public.disputes WHERE id = p_dispute_id AND order_id = p_order_id FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND:DISPUTE_NOT_FOUND';
    END IF;
    v_note := 'DISPUTE:' || p_dispute_id::text;
  END IF;

  PERFORM public.append_audit_log(
    p_actor_id, 'RECIPIENT_PII_VIEW', 'ORDER', p_order_id, NULL, NULL, v_note
  );

  RETURN QUERY SELECT v_order.delivery_type, v_order.recipient_name, v_order.recipient_phone,
    v_order.recipient_address, v_order.store_chain, v_order.store_name;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.read_order_recipient_pii_for_admin(uuid, uuid, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_order_recipient_pii_for_admin(uuid, uuid, text, uuid)
  TO service_role;
