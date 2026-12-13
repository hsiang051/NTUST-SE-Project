-- 1. 訂單主表（含完整 7 項書目快照、書況快照、收件個資與各階段期限快照）
CREATE TABLE public.orders (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id               uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  buyer_id                 uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  seller_id                uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  closing_price            integer NOT NULL CHECK (closing_price BETWEEN 1 AND 100000),

  -- 完整 7 項書目快照與書況快照（FR-012, Q-019）
  snapshot_book_title      text NOT NULL CHECK (char_length(btrim(snapshot_book_title)) BETWEEN 1 AND 200),
  snapshot_book_author     text NOT NULL CHECK (char_length(btrim(snapshot_book_author)) BETWEEN 1 AND 200),
  snapshot_book_isbn       text,
  snapshot_book_publisher  text CHECK (snapshot_book_publisher IS NULL OR char_length(btrim(snapshot_book_publisher)) <= 200),
  snapshot_book_edition    text CHECK (snapshot_book_edition IS NULL OR char_length(btrim(snapshot_book_edition)) <= 200),
  snapshot_book_category   text NOT NULL CHECK (snapshot_book_category IN (
                             'LITERATURE', 'BUSINESS', 'SCIENCE', 'HUMANITIES',
                             'ART_DESIGN', 'COMPUTER_IT', 'LANGUAGE', 'EXAM',
                             'COMIC_LIGHT_NOVEL', 'LIFESTYLE', 'CHILDREN', 'OTHER'
                           )),
  snapshot_book_cover_url  text,
  snapshot_condition       text NOT NULL CHECK (char_length(btrim(snapshot_condition)) BETWEEN 1 AND 2000),

  -- 6 狀態機（NFR-002）
  status                   text NOT NULL DEFAULT 'PENDING_SHIPMENT' CHECK (status IN (
                             'PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION',
                             'COMPLETED', 'CANCELLED', 'DISPUTED'
                           )),

  -- 收件個資最小化（NFR-008）
  delivery_type            text NOT NULL CHECK (delivery_type IN ('HOME_DELIVERY', 'CONVENIENCE_STORE')),
  recipient_name           text NOT NULL CHECK (char_length(btrim(recipient_name)) BETWEEN 1 AND 100),
  recipient_phone          text NOT NULL CHECK (
                             char_length(btrim(recipient_phone)) BETWEEN 7 AND 20
                             AND recipient_phone ~ '^[0-9+()[:space:]-]+$'
                           ),
  recipient_address        text CHECK (recipient_address IS NULL OR char_length(btrim(recipient_address)) <= 300),
  store_chain              text CHECK (store_chain IS NULL OR char_length(btrim(store_chain)) <= 50),
  store_name               text CHECK (store_name IS NULL OR char_length(btrim(store_name)) <= 100),

  -- 取消追蹤欄位（FR-016）
  cancelled_by             uuid REFERENCES public.users(id) ON DELETE SET NULL,
  cancel_reason            text CHECK (cancel_reason IS NULL OR char_length(btrim(cancel_reason)) <= 300),

  -- 時間戳與各階段期限快照（BR-012）
  created_at               timestamptz NOT NULL DEFAULT NOW(),
  updated_at               timestamptz NOT NULL DEFAULT NOW(),
  ship_deadline            timestamptz NOT NULL,
  confirm_deadline         timestamptz,
  review_deadline          timestamptz,

  CONSTRAINT chk_orders_no_self_purchase CHECK (buyer_id <> seller_id),
  CONSTRAINT chk_orders_delivery_fields CHECK (
    (
      delivery_type = 'HOME_DELIVERY'
      AND recipient_address IS NOT NULL AND char_length(btrim(recipient_address)) > 0
      AND store_chain IS NULL AND store_name IS NULL
    )
    OR
    (
      delivery_type = 'CONVENIENCE_STORE'
      AND store_chain IS NOT NULL AND char_length(btrim(store_chain)) > 0
      AND store_name IS NOT NULL AND char_length(btrim(store_name)) > 0
      AND recipient_address IS NULL
    )
  )
);

-- 部分索引（Partial Indexes）與查詢索引
-- (a) 資料庫層級防止同一刊登同時存在多筆未取消訂單（BR-002, NFR-003）；取消後若賣家手動重上架（BR-013）可再下新單
CREATE UNIQUE INDEX uq_orders_active_listing
  ON public.orders (listing_id)
  WHERE status <> 'CANCELLED';

-- (b) 支援 shared-infra pg_cron 每 30 秒掃描到期訂單（BR-003, BR-005）
CREATE INDEX idx_orders_pending_ship_deadline
  ON public.orders (ship_deadline)
  WHERE status = 'PENDING_SHIPMENT';

CREATE INDEX idx_orders_pending_confirm_deadline
  ON public.orders (confirm_deadline)
  WHERE status = 'PENDING_CONFIRMATION';

-- (c) 支援帳號刪除檢核是否有未結束訂單（FR-024）與雙方歷史查詢
CREATE INDEX idx_orders_open_buyer
  ON public.orders (buyer_id)
  WHERE status IN ('PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION', 'DISPUTED');

CREATE INDEX idx_orders_open_seller
  ON public.orders (seller_id)
  WHERE status IN ('PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION', 'DISPUTED');

CREATE INDEX idx_orders_buyer_created ON public.orders (buyer_id, created_at DESC);
CREATE INDEX idx_orders_seller_created ON public.orders (seller_id, created_at DESC);

-- 2. 模擬物流紀錄表（FR-013, FR-014）
CREATE TABLE public.shipments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  shipping_method text NOT NULL CHECK (char_length(btrim(shipping_method)) BETWEEN 1 AND 50),
  tracking_number text NOT NULL CHECK (
                    char_length(tracking_number) BETWEEN 1 AND 100
                    AND tracking_number ~ '^[A-Za-z0-9-]+$'
                  ),
  status          text NOT NULL DEFAULT 'SHIPPED' CHECK (status IN ('SHIPPED', 'DELIVERED')),
  shipped_at      timestamptz NOT NULL DEFAULT NOW(),
  picked_up_at    timestamptz,

  CONSTRAINT chk_shipments_delivered_timestamp CHECK (
    (status = 'SHIPPED' AND picked_up_at IS NULL)
    OR (status = 'DELIVERED' AND picked_up_at IS NOT NULL)
  )
);

-- 3. RLS 縱深防禦與收件個資欄層保護（對齊架構 v0.1.1）
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;

-- 禁止 anon / authenticated 直接 SELECT 收件個資欄位（防範繞過 Nitro 直連 PostgREST 竊取個資 BR-011 / NFR-009）
REVOKE ALL ON public.orders FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id, listing_id, buyer_id, seller_id, closing_price,
  snapshot_book_title, snapshot_book_author, snapshot_book_isbn,
  snapshot_book_publisher, snapshot_book_edition, snapshot_book_category,
  snapshot_book_cover_url, snapshot_condition, status, delivery_type,
  cancelled_by, cancel_reason, created_at, updated_at,
  ship_deadline, confirm_deadline, review_deadline
) ON public.orders TO authenticated;
GRANT ALL ON public.orders TO service_role;

REVOKE ALL ON public.shipments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.shipments TO authenticated;
GRANT ALL ON public.shipments TO service_role;

-- 僅允許買賣參與者與管理員 SELECT（不開任何 INSERT / UPDATE / DELETE Policy）
CREATE POLICY "orders_participant_or_admin_select"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_admin())
    OR (
      ((SELECT auth.uid()) = buyer_id OR (SELECT auth.uid()) = seller_id)
      AND EXISTS (
        SELECT 1 FROM public.users WHERE id = (SELECT auth.uid()) AND is_active AND deleted_at IS NULL
      )
    )
  );

CREATE POLICY "shipments_participant_or_admin_select"
  ON public.shipments
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = shipments.order_id)
  );
