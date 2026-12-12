-- SDS After-sales §6.2. Only the server can call the four public write RPCs.
-- Shared Infra verifies the Storage objects before the request reaches PostgreSQL.
CREATE FUNCTION public.assert_dispute_evidence_paths(p_actor_id uuid, p_paths text[], p_minimum integer)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_uuid_pattern constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
BEGIN
  IF p_paths IS NULL OR cardinality(p_paths) NOT BETWEEN p_minimum AND 10 OR EXISTS (
    SELECT 1 FROM unnest(p_paths) AS evidence(path)
    WHERE path IS NULL
      OR path !~ ('^(listing_photo|dispute_evidence)/' || v_uuid_pattern || '/' || v_uuid_pattern || '[.](jpg|png|webp)$')
  ) OR cardinality(p_paths) <> (
    SELECT count(DISTINCT path) FROM unnest(p_paths) AS evidence(path)
  ) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_EVIDENCE_PATHS';
  END IF;

  IF EXISTS (
    SELECT 1 FROM unnest(p_paths) AS evidence(path)
    WHERE split_part(path, '/', 1) <> 'dispute_evidence'
      OR split_part(path, '/', 2) <> p_actor_id::text
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN:EVIDENCE_OWNER_MISMATCH';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.assert_dispute_evidence_paths(uuid, text[], integer) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.create_dispute_atomic(
  p_buyer_id uuid,
  p_order_id uuid,
  p_description text,
  p_evidence_paths text[],
  p_received_at timestamptz
)
RETURNS public.disputes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
  v_dispute public.disputes;
  v_description text := regexp_replace(p_description, '^[[:space:]]+|[[:space:]]+$', '', 'g');
BEGIN
  PERFORM 1 FROM public.users
    WHERE id = p_buyer_id AND is_active AND deleted_at IS NULL
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;
  IF v_order.buyer_id <> p_buyer_id THEN
    RAISE EXCEPTION 'FORBIDDEN:ONLY_BUYER_CAN_RAISE_DISPUTE';
  END IF;
  IF v_order.status <> 'PENDING_CONFIRMATION' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:EXPECTED_PENDING_CONFIRMATION';
  END IF;
  IF p_received_at IS NULL OR NOT isfinite(p_received_at)
     OR v_order.confirm_deadline IS NULL OR p_received_at >= v_order.confirm_deadline THEN
    RAISE EXCEPTION 'DEADLINE_EXPIRED:CONFIRM_DEADLINE_PASSED';
  END IF;

  IF v_description IS NULL OR char_length(v_description) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_DISPUTE_DESCRIPTION';
  END IF;
  PERFORM public.assert_dispute_evidence_paths(p_buyer_id, p_evidence_paths, 1);

  INSERT INTO public.disputes (order_id, initiator_id, buyer_description, buyer_evidence_paths)
  VALUES (v_order.id, p_buyer_id, v_description, p_evidence_paths)
  ON CONFLICT (order_id) DO NOTHING
  RETURNING * INTO v_dispute;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONFLICT:DISPUTE_ALREADY_EXISTS';
  END IF;

  UPDATE public.orders SET status = 'DISPUTED', updated_at = clock_timestamp()
    WHERE id = v_order.id;
  RETURN v_dispute;
END;
$$;

CREATE FUNCTION public.respond_dispute_atomic(
  p_seller_id uuid,
  p_dispute_id uuid,
  p_response text,
  p_evidence_paths text[] DEFAULT '{}'::text[]
)
RETURNS public.disputes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_dispute public.disputes;
  v_order_id uuid;
  v_order public.orders;
  v_response text := regexp_replace(p_response, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  v_paths text[] := coalesce(p_evidence_paths, '{}'::text[]);
BEGIN
  PERFORM 1 FROM public.users
    WHERE id = p_seller_id AND is_active AND deleted_at IS NULL
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  SELECT order_id INTO v_order_id FROM public.disputes WHERE id = p_dispute_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:DISPUTE_NOT_FOUND';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;

  SELECT * INTO v_dispute FROM public.disputes
    WHERE id = p_dispute_id AND order_id = v_order.id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:DISPUTE_NOT_FOUND';
  END IF;
  IF v_order.seller_id <> p_seller_id THEN
    RAISE EXCEPTION 'FORBIDDEN:ONLY_SELLER_CAN_RESPOND';
  END IF;
  IF v_order.status <> 'DISPUTED' OR v_dispute.ruling <> 'PENDING' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:DISPUTE_NOT_OPEN';
  END IF;

  IF v_response IS NULL OR char_length(v_response) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_SELLER_RESPONSE';
  END IF;
  PERFORM public.assert_dispute_evidence_paths(p_seller_id, v_paths, 0);

  UPDATE public.disputes
    SET seller_response = v_response,
        seller_evidence_paths = v_paths,
        updated_at = clock_timestamp()
    WHERE id = v_dispute.id
    RETURNING * INTO v_dispute;
  RETURN v_dispute;
END;
$$;

CREATE FUNCTION public.adjudicate_dispute_atomic(
  p_admin_id uuid,
  p_dispute_id uuid,
  p_ruling text
)
RETURNS public.disputes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_dispute public.disputes;
  v_order_id uuid;
  v_order public.orders;
  v_review_hours integer;
  v_new_order_status text;
  v_new_listing_status public.listing_status;
  v_review_deadline timestamptz;
  v_stage_started_at timestamptz;
BEGIN
  IF p_ruling IS NULL OR p_ruling NOT IN ('BUYER_FAVORED', 'SELLER_FAVORED') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_DISPUTE_RULING';
  END IF;

  -- Lock the active operator, then the order, dispute and listing.
  PERFORM 1 FROM public.users
    WHERE id = p_admin_id AND is_active AND deleted_at IS NULL AND role = 'ADMIN'
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN:ADMIN_REQUIRED';
  END IF;

  SELECT order_id INTO v_order_id FROM public.disputes WHERE id = p_dispute_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:DISPUTE_NOT_FOUND';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;

  SELECT * INTO v_dispute FROM public.disputes
    WHERE id = p_dispute_id AND order_id = v_order.id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:DISPUTE_NOT_FOUND';
  END IF;
  IF v_order.status <> 'DISPUTED' OR v_dispute.ruling <> 'PENDING' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:DISPUTE_NOT_OPEN';
  END IF;

  PERFORM 1 FROM public.listings WHERE id = v_order.listing_id AND status = 'LOCKED' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INTERNAL_ERROR:LISTING_NOT_LOCKED';
  END IF;

  IF p_ruling = 'BUYER_FAVORED' THEN
    v_new_order_status := 'CANCELLED';
    v_new_listing_status := 'INACTIVE';
    v_stage_started_at := clock_timestamp();
  ELSE
    SELECT review_deadline_hours INTO v_review_hours FROM public.system_settings LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INTERNAL_ERROR:DEADLINE_SETTINGS_MISSING';
    END IF;

    v_new_order_status := 'COMPLETED';
    v_new_listing_status := 'SOLD';
    v_stage_started_at := clock_timestamp();
    v_review_deadline := v_stage_started_at + make_interval(hours => v_review_hours);
  END IF;

  UPDATE public.listings
    SET status = v_new_listing_status, updated_at = v_stage_started_at
    WHERE id = v_order.listing_id;
  UPDATE public.orders
    SET status = v_new_order_status, review_deadline = v_review_deadline,
        updated_at = v_stage_started_at
    WHERE id = v_order.id;
  UPDATE public.disputes
    SET ruling = p_ruling, ruled_by_admin_id = p_admin_id, ruled_at = v_stage_started_at,
        updated_at = v_stage_started_at
    WHERE id = v_dispute.id
    RETURNING * INTO v_dispute;

  PERFORM public.append_audit_log(
    p_admin_id, 'DISPUTE_ADJUDICATE', 'DISPUTE', v_dispute.id,
    jsonb_build_object('ruling', 'PENDING', 'orderStatus', 'DISPUTED', 'listingStatus', 'LOCKED'),
    jsonb_build_object('ruling', p_ruling, 'orderStatus', v_new_order_status, 'listingStatus', v_new_listing_status),
    CASE p_ruling WHEN 'BUYER_FAVORED' THEN '買家有理' ELSE '賣家有理' END
  );

  RETURN v_dispute;
END;
$$;

CREATE FUNCTION public.submit_review_atomic(
  p_order_id uuid,
  p_reviewer_id uuid,
  p_rating smallint,
  p_received_at timestamptz,
  p_comment text DEFAULT NULL
)
RETURNS TABLE (
  review_id uuid,
  order_id uuid,
  reviewer_id uuid,
  reviewee_id uuid,
  rating smallint,
  comment text,
  created_at timestamptz,
  updated_average_rating numeric(2, 1)
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_buyer_id uuid;
  v_seller_id uuid;
  v_reviewee_id uuid;
  v_order public.orders;
  v_review public.reviews;
  v_comment text := NULLIF(regexp_replace(p_comment, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
  v_avg numeric(2, 1);
BEGIN
  -- Identify the two account rows before locking. Confirm the same parties under the order lock.
  SELECT orders.buyer_id, orders.seller_id INTO v_buyer_id, v_seller_id
    FROM public.orders AS orders WHERE orders.id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;

  IF p_reviewer_id = v_buyer_id THEN
    v_reviewee_id := v_seller_id;
  ELSIF p_reviewer_id = v_seller_id THEN
    v_reviewee_id := v_buyer_id;
  ELSE
    RAISE EXCEPTION 'FORBIDDEN:NOT_ORDER_PARTICIPANT';
  END IF;

  -- Consistent UUID ordering avoids deadlocks between reciprocal reviews.
  -- The reviewee's row lock serializes its average across different orders.
  PERFORM id FROM public.users
    WHERE id IN (p_reviewer_id, v_reviewee_id)
    ORDER BY id
    FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM public.users WHERE id = p_reviewer_id AND is_active AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:ORDER_NOT_FOUND';
  END IF;
  IF v_order.buyer_id IS DISTINCT FROM v_buyer_id OR v_order.seller_id IS DISTINCT FROM v_seller_id THEN
    RAISE EXCEPTION 'FORBIDDEN:ORDER_PARTICIPANTS_CHANGED';
  END IF;
  IF v_order.status <> 'COMPLETED' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:ONLY_COMPLETED_ORDER_REVIEWABLE';
  END IF;
  IF p_received_at IS NULL OR NOT isfinite(p_received_at)
     OR v_order.review_deadline IS NULL OR p_received_at >= v_order.review_deadline THEN
    RAISE EXCEPTION 'DEADLINE_EXPIRED:REVIEW_DEADLINE_PASSED';
  END IF;
  IF p_rating IS NULL OR p_rating NOT BETWEEN 1 AND 5 OR char_length(v_comment) > 500 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_REVIEW';
  END IF;

  INSERT INTO public.reviews (order_id, reviewer_id, reviewee_id, rating, comment)
  VALUES (v_order.id, p_reviewer_id, v_reviewee_id, p_rating, v_comment)
  ON CONFLICT ON CONSTRAINT uq_reviews_order_reviewer DO NOTHING
  RETURNING * INTO v_review;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONFLICT:ALREADY_REVIEWED';
  END IF;

  SELECT ROUND(AVG(reviews.rating)::numeric, 1) INTO v_avg
    FROM public.reviews AS reviews
    WHERE reviews.reviewee_id = v_reviewee_id;

  UPDATE public.users
    SET average_rating = v_avg, updated_at = clock_timestamp()
    WHERE id = v_reviewee_id;

  RETURN QUERY
  SELECT v_review.id, v_review.order_id, v_review.reviewer_id, v_review.reviewee_id,
         v_review.rating, v_review.comment, v_review.created_at, v_avg;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_dispute_atomic(uuid, uuid, text, text[], timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_dispute_atomic(uuid, uuid, text, text[], timestamptz) TO service_role;

REVOKE EXECUTE ON FUNCTION public.respond_dispute_atomic(uuid, uuid, text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.respond_dispute_atomic(uuid, uuid, text, text[]) TO service_role;

REVOKE EXECUTE ON FUNCTION public.adjudicate_dispute_atomic(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjudicate_dispute_atomic(uuid, uuid, text) TO service_role;

REVOKE EXECUTE ON FUNCTION public.submit_review_atomic(uuid, uuid, smallint, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_review_atomic(uuid, uuid, smallint, timestamptz, text) TO service_role;
