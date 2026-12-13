CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.process_expired_orders()
RETURNS TABLE (auto_cancelled_count integer, auto_completed_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_review_hours integer;
  v_review_started_at timestamptz;
  v_listing_count integer;
  v_cancelled integer := 0;
  v_completed integer := 0;
BEGIN
  -- 1. BR-003 & BR-013：逾出貨期限自動取消並將刊登轉為 INACTIVE
  WITH expired_ship AS (
    SELECT id, listing_id
    FROM public.orders
    WHERE status = 'PENDING_SHIPMENT'
      AND ship_deadline <= NOW()
    FOR UPDATE SKIP LOCKED
  ),
  upd_orders AS (
    UPDATE public.orders o
    SET status = 'CANCELLED',
        updated_at = NOW()
    FROM expired_ship e
    WHERE o.id = e.id
    RETURNING e.listing_id
  ),
  upd_listings AS (
    UPDATE public.listings l
    SET status = 'INACTIVE',
        updated_at = NOW()
    FROM upd_orders u
    WHERE l.id = u.listing_id AND l.status = 'LOCKED'
    RETURNING l.id
  )
  SELECT (SELECT count(*) FROM upd_orders), (SELECT count(*) FROM upd_listings)
    INTO v_cancelled, v_listing_count;
  IF v_cancelled <> v_listing_count THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:LISTING_NOT_LOCKED';
  END IF;

  -- 2. BR-005 & BR-012：逾確認期限且未進入爭議之訂單自動完成，並讀取現行評價期限
  SELECT review_deadline_hours INTO v_review_hours
  FROM public.system_settings
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:DEADLINE_SETTINGS_MISSING';
  END IF;
  v_review_started_at := clock_timestamp();

  WITH expired_confirm AS (
    SELECT id, listing_id
    FROM public.orders
    WHERE status = 'PENDING_CONFIRMATION'
      AND confirm_deadline <= NOW()
    FOR UPDATE SKIP LOCKED
  ),
  upd_done_orders AS (
    UPDATE public.orders o
    SET status = 'COMPLETED',
        review_deadline = v_review_started_at + make_interval(hours => v_review_hours),
        updated_at = v_review_started_at
    FROM expired_confirm e
    WHERE o.id = e.id
    RETURNING e.listing_id
  ),
  upd_sold_listings AS (
    UPDATE public.listings l
    SET status = 'SOLD',
        updated_at = v_review_started_at
    FROM upd_done_orders u
    WHERE l.id = u.listing_id AND l.status = 'LOCKED'
    RETURNING l.id
  )
  SELECT (SELECT count(*) FROM upd_done_orders), (SELECT count(*) FROM upd_sold_listings)
    INTO v_completed, v_listing_count;
  IF v_completed <> v_listing_count THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:LISTING_NOT_LOCKED';
  END IF;

  RETURN QUERY SELECT v_cancelled, v_completed;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_expired_orders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_expired_orders() TO service_role;

-- 每 30 秒執行一次，確保所有到期訂單於 60 秒內完成狀態收斂
SELECT cron.schedule(
  'process-expired-orders',
  '30 seconds',
  $$SELECT public.process_expired_orders();$$
);
