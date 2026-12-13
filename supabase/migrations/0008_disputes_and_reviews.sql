-- SDS After-sales §6.1. Apply after the Account, Shared Infra and Order migrations.
CREATE TABLE public.disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  initiator_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  reason text NOT NULL DEFAULT 'CONDITION_MISMATCH' CHECK (reason = 'CONDITION_MISMATCH'),
  buyer_description text NOT NULL CHECK (char_length(btrim(buyer_description)) BETWEEN 1 AND 2000),
  buyer_evidence_paths text[] NOT NULL CHECK (cardinality(buyer_evidence_paths) BETWEEN 1 AND 10),
  seller_response text CHECK (seller_response IS NULL OR char_length(btrim(seller_response)) BETWEEN 1 AND 2000),
  seller_evidence_paths text[] NOT NULL DEFAULT '{}'::text[] CHECK (cardinality(seller_evidence_paths) <= 10),
  ruling text NOT NULL DEFAULT 'PENDING' CHECK (ruling IN ('PENDING', 'BUYER_FAVORED', 'SELLER_FAVORED')),
  ruled_by_admin_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  ruled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT chk_disputes_adjudication_consistency CHECK (
    (ruling = 'PENDING' AND ruled_by_admin_id IS NULL AND ruled_at IS NULL)
    OR (
      ruling IN ('BUYER_FAVORED', 'SELLER_FAVORED')
      AND ruled_by_admin_id IS NOT NULL AND ruled_at IS NOT NULL
    )
  )
);

CREATE INDEX idx_disputes_pending_created ON public.disputes (created_at DESC) WHERE ruling = 'PENDING';
CREATE INDEX idx_disputes_initiator ON public.disputes (initiator_id);

CREATE TABLE public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  reviewer_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  reviewee_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text CHECK (comment IS NULL OR char_length(btrim(comment)) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_reviews_order_reviewer UNIQUE (order_id, reviewer_id),
  CONSTRAINT chk_reviews_distinct_parties CHECK (reviewer_id <> reviewee_id)
);

CREATE INDEX idx_reviews_reviewee_created ON public.reviews (reviewee_id, created_at DESC);
CREATE INDEX idx_reviews_order ON public.reviews (order_id);

CREATE FUNCTION public.prevent_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'reviews are immutable once submitted (FR-019)';
END;
$$;

CREATE TRIGGER trg_reviews_immutable
  BEFORE UPDATE OR DELETE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.prevent_review_mutation();

REVOKE EXECUTE ON FUNCTION public.prevent_review_mutation() FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.disputes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.disputes TO authenticated;
GRANT ALL ON public.disputes TO service_role;

REVOKE ALL ON public.reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.reviews TO authenticated;
GRANT SELECT, INSERT ON public.reviews TO service_role;

-- Authenticated participants rely on Order's restricted column grants and RLS.
CREATE POLICY disputes_participant_or_admin_select
  ON public.disputes FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR (
      EXISTS (
        SELECT 1
        FROM public.users AS actor
        WHERE actor.id = (SELECT auth.uid()) AND actor.is_active AND actor.deleted_at IS NULL
      )
      AND EXISTS (
        SELECT 1
        FROM public.orders AS orders
        WHERE orders.id = disputes.order_id
          AND (orders.buyer_id = (SELECT auth.uid()) OR orders.seller_id = (SELECT auth.uid()))
      )
    )
  );

CREATE POLICY reviews_participant_select
  ON public.reviews FOR SELECT TO authenticated
  USING (
    ((SELECT auth.uid()) = reviewer_id OR (SELECT auth.uid()) = reviewee_id)
    AND EXISTS (
      SELECT 1
      FROM public.users AS actor
      WHERE actor.id = (SELECT auth.uid()) AND actor.is_active AND actor.deleted_at IS NULL
    )
  );

-- The view exposes the current public nickname, including Account's anonymized profile.
CREATE VIEW public.public_reviews AS
SELECT reviews.id, reviews.reviewee_id, author.nickname AS reviewer_nickname,
       reviews.rating, reviews.comment, reviews.created_at
FROM public.reviews AS reviews
JOIN public.public_user_profiles AS author ON author.id = reviews.reviewer_id;

REVOKE ALL ON public.public_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_reviews TO anon, authenticated;
