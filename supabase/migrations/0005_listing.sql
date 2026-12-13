-- Listing persistence and Browse's public projection (Listing SDS §6).
CREATE TYPE public.listing_status AS ENUM ('ACTIVE', 'LOCKED', 'SOLD', 'INACTIVE');
CREATE TYPE public.book_category AS ENUM (
  'LITERATURE', 'BUSINESS', 'SCIENCE', 'HUMANITIES', 'ART_DESIGN', 'COMPUTER_IT',
  'LANGUAGE', 'EXAM', 'COMIC_LIGHT_NOVEL', 'LIFESTYLE', 'CHILDREN', 'OTHER'
);

CREATE TABLE public.books (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  isbn text CHECK (isbn ~ '^97[89][0-9]{10}$'),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  author text NOT NULL CHECK (char_length(btrim(author)) BETWEEN 1 AND 200),
  publisher text CHECK (char_length(btrim(publisher)) BETWEEN 1 AND 200),
  edition text CHECK (char_length(btrim(edition)) BETWEEN 1 AND 200),
  category public.book_category NOT NULL,
  cover_url text
);
CREATE UNIQUE INDEX books_isbn_uq ON public.books (isbn) WHERE isbn IS NOT NULL;

CREATE TABLE public.listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  price integer NOT NULL CHECK (price BETWEEN 1 AND 100000),
  condition_description text NOT NULL CHECK (char_length(btrim(condition_description)) BETWEEN 1 AND 2000),
  photo_declaration boolean NOT NULL CHECK (photo_declaration),
  status public.listing_status NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_listings_seller_created ON public.listings (seller_id, created_at DESC, id DESC);
CREATE INDEX idx_listings_active_book_price ON public.listings (book_id, price) WHERE status = 'ACTIVE';
CREATE INDEX idx_listings_book ON public.listings (book_id);

CREATE TABLE public.listing_photos (
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 5),
  storage_path text NOT NULL CHECK (btrim(storage_path) <> ''),
  PRIMARY KEY (listing_id, position),
  UNIQUE (listing_id, storage_path)
);

ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.books, public.listings, public.listing_photos FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON public.books, public.listing_photos TO anon, authenticated;
GRANT SELECT (id, book_id, seller_id, price, condition_description, status)
  ON public.listings TO anon;
GRANT SELECT ON public.listings TO authenticated;
GRANT SELECT ON public.books, public.listings, public.listing_photos TO service_role;

CREATE POLICY listings_public_active ON public.listings
  FOR SELECT TO anon, authenticated USING (status = 'ACTIVE');
CREATE POLICY listings_owner_or_admin ON public.listings
  FOR SELECT TO authenticated USING (
    (SELECT public.is_admin()) OR (
      seller_id = (SELECT auth.uid())
      AND EXISTS (
        SELECT 1 FROM public.users WHERE id = (SELECT auth.uid()) AND is_active AND deleted_at IS NULL
      )
    )
  );
CREATE POLICY books_visible_listing ON public.books
  FOR SELECT TO anon, authenticated USING (
    EXISTS (SELECT 1 FROM public.listings WHERE listings.book_id = books.id)
  );
CREATE POLICY listing_photos_visible_listing ON public.listing_photos
  FOR SELECT TO anon, authenticated USING (
    EXISTS (SELECT 1 FROM public.listings WHERE listings.id = listing_photos.listing_id)
  );

CREATE VIEW public.browse_active_listings WITH (security_invoker = true) AS
SELECT l.id AS listing_id, l.book_id, l.seller_id, l.price, l.condition_description,
       ARRAY(
         SELECT p.storage_path FROM public.listing_photos AS p
         WHERE p.listing_id = l.id ORDER BY p.position
       ) AS photo_paths
FROM public.listings AS l
WHERE l.status = 'ACTIVE';

REVOKE ALL ON public.browse_active_listings FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.browse_active_listings TO anon, authenticated, service_role;

-- Account locks precede listing locks so suspend/delete cannot race a seller write.
CREATE FUNCTION public.lock_listing_seller(p_actor_id uuid, p_require_verified boolean)
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_verified boolean;
BEGIN
  SELECT is_email_verified INTO v_verified FROM public.users
  WHERE id = p_actor_id AND is_active AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCOUNT_SUSPENDED';
  END IF;
  IF p_require_verified AND NOT v_verified THEN
    RAISE EXCEPTION 'EMAIL_NOT_VERIFIED';
  END IF;
END;
$$;

CREATE FUNCTION public.lock_owned_listing(p_actor_id uuid, p_listing_id uuid)
RETURNS public.listings
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_listing public.listings;
BEGIN
  SELECT * INTO v_listing FROM public.listings
  WHERE id = p_listing_id AND seller_id = p_actor_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:LISTING_NOT_FOUND';
  END IF;
  RETURN v_listing;
END;
$$;

CREATE FUNCTION public.listing_input_price(p_input jsonb)
RETURNS integer
LANGUAGE plpgsql IMMUTABLE SET search_path = ''
AS $$
DECLARE
  v_price numeric;
BEGIN
  IF jsonb_typeof(p_input -> 'price') IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_LISTING_PRICE';
  END IF;
  v_price := (p_input ->> 'price')::numeric;
  IF v_price NOT BETWEEN 1 AND 100000 OR trunc(v_price) <> v_price THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_LISTING_PRICE';
  END IF;
  RETURN v_price::integer;
END;
$$;

CREATE FUNCTION public.listing_condition_description(p_input jsonb)
RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = ''
AS $$
DECLARE
  v_condition text := regexp_replace(p_input ->> 'conditionDescription', '^[[:space:]]+|[[:space:]]+$', '', 'g');
BEGIN
  IF jsonb_typeof(p_input -> 'conditionDescription') IS DISTINCT FROM 'string'
    OR char_length(v_condition) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_LISTING_CONDITION';
  END IF;
  RETURN v_condition;
END;
$$;

CREATE FUNCTION public.listing_replace_photos(p_actor_id uuid, p_listing_id uuid, p_input jsonb)
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_uuid constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  v_paths text[];
BEGIN
  IF (p_input -> 'photoDeclaration') IS DISTINCT FROM 'true'::jsonb
    OR jsonb_typeof(p_input -> 'photoPaths') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:LISTING_PHOTOS_REQUIRED';
  END IF;

  SELECT array_agg(path ORDER BY position) INTO v_paths
  FROM jsonb_array_elements_text(p_input -> 'photoPaths') WITH ORDINALITY AS photo(path, position);
  IF COALESCE(cardinality(v_paths), 0) NOT BETWEEN 1 AND 5 OR EXISTS (
    SELECT 1 FROM unnest(v_paths) AS photo(path)
    WHERE path IS NULL OR path !~ ('^(listing_photo|dispute_evidence)/' || v_uuid || '/' || v_uuid || '[.](jpg|png|webp)$')
  ) OR cardinality(v_paths) <> (SELECT count(DISTINCT path) FROM unnest(v_paths) AS photo(path)) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_LISTING_PHOTOS';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(v_paths) AS photo(path)
    WHERE split_part(path, '/', 1) <> 'listing_photo' OR split_part(path, '/', 2) <> p_actor_id::text
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN:PHOTO_OWNER_MISMATCH';
  END IF;

  DELETE FROM public.listing_photos WHERE listing_id = p_listing_id;
  INSERT INTO public.listing_photos (listing_id, position, storage_path)
  SELECT p_listing_id, position, path FROM unnest(v_paths) WITH ORDINALITY AS photo(path, position);
END;
$$;

CREATE FUNCTION public.listing_write_result(p_listing_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'book', to_jsonb(b), 'listing', to_jsonb(l), 'photos',
    COALESCE((
      SELECT jsonb_agg(to_jsonb(p) ORDER BY p.position)
      FROM public.listing_photos AS p WHERE p.listing_id = l.id
    ), '[]'::jsonb)
  )
  FROM public.listings AS l JOIN public.books AS b ON b.id = l.book_id
  WHERE l.id = p_listing_id;
$$;

CREATE FUNCTION public.listing_create(p_actor_id uuid, p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_book_input jsonb := p_input -> 'book';
  v_isbn text := NULLIF(btrim(v_book_input ->> 'isbn'), '');
  v_edition text := NULLIF(btrim(v_book_input ->> 'edition'), '');
  v_book public.books;
  v_listing_id uuid;
BEGIN
  PERFORM public.lock_listing_seller(p_actor_id, true);
  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object'
    OR p_input - ARRAY['book', 'price', 'conditionDescription', 'photoPaths', 'photoDeclaration'] <> '{}'::jsonb
    OR jsonb_typeof(v_book_input) IS DISTINCT FROM 'object'
    OR v_book_input - ARRAY['isbn', 'title', 'author', 'publisher', 'edition', 'category', 'coverUrl'] <> '{}'::jsonb
    OR jsonb_typeof(v_book_input -> 'title') IS DISTINCT FROM 'string'
    OR jsonb_typeof(v_book_input -> 'author') IS DISTINCT FROM 'string'
    OR jsonb_typeof(v_book_input -> 'category') IS DISTINCT FROM 'string'
    OR EXISTS (
      SELECT 1 FROM jsonb_each(v_book_input) AS field(key, value)
      WHERE key IN ('isbn', 'publisher', 'edition', 'coverUrl') AND jsonb_typeof(value) NOT IN ('null', 'string')
    ) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_LISTING_BOOK';
  END IF;

  -- The partial unique index arbitrates concurrent inserts. At READ COMMITTED, the
  -- following statement can lock and read the winning row after an insert conflict.
  INSERT INTO public.books (isbn, title, author, publisher, edition, category, cover_url)
  VALUES (
    v_isbn, btrim(v_book_input ->> 'title'), btrim(v_book_input ->> 'author'),
    NULLIF(btrim(v_book_input ->> 'publisher'), ''), v_edition,
    (v_book_input ->> 'category')::public.book_category, NULLIF(btrim(v_book_input ->> 'coverUrl'), '')
  )
  ON CONFLICT (isbn) WHERE isbn IS NOT NULL DO NOTHING
  RETURNING * INTO v_book;

  IF NOT FOUND THEN
    SELECT * INTO STRICT v_book FROM public.books WHERE isbn = v_isbn FOR UPDATE;
    IF v_edition IS NOT NULL THEN
      IF v_book.edition IS NULL THEN
        UPDATE public.books SET edition = v_edition WHERE id = v_book.id RETURNING * INTO v_book;
      ELSIF v_book.edition <> v_edition THEN
        RAISE EXCEPTION 'CONFLICT:ISBN_EDITION_CONFLICT';
      END IF;
    END IF;
  END IF;

  INSERT INTO public.listings (book_id, seller_id, price, condition_description, photo_declaration, status)
  VALUES (v_book.id, p_actor_id, public.listing_input_price(p_input),
    public.listing_condition_description(p_input), true, 'ACTIVE')
  RETURNING id INTO v_listing_id;

  PERFORM public.listing_replace_photos(p_actor_id, v_listing_id, p_input);
  RETURN public.listing_write_result(v_listing_id);
END;
$$;

CREATE FUNCTION public.listing_edit(p_actor_id uuid, p_listing_id uuid, p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_listing public.listings;
BEGIN
  PERFORM public.lock_listing_seller(p_actor_id, false);
  v_listing := public.lock_owned_listing(p_actor_id, p_listing_id);
  IF v_listing.status NOT IN ('ACTIVE', 'INACTIVE') THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:LISTING_NOT_EDITABLE';
  END IF;
  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object'
    OR p_input - ARRAY['price', 'conditionDescription', 'photoPaths', 'photoDeclaration'] <> '{}'::jsonb
    OR NOT (p_input ?| ARRAY['price', 'conditionDescription', 'photoPaths'])
    OR (p_input ? 'photoDeclaration' AND NOT (p_input ? 'photoPaths')) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:INVALID_LISTING_EDIT';
  END IF;

  UPDATE public.listings
  SET price = CASE WHEN p_input ? 'price' THEN public.listing_input_price(p_input) ELSE v_listing.price END,
      condition_description = CASE WHEN p_input ? 'conditionDescription'
        THEN public.listing_condition_description(p_input) ELSE v_listing.condition_description END,
      updated_at = clock_timestamp()
  WHERE id = v_listing.id;

  IF p_input ? 'photoPaths' THEN
    PERFORM public.listing_replace_photos(p_actor_id, v_listing.id, p_input);
  END IF;
  RETURN public.listing_write_result(v_listing.id);
END;
$$;

CREATE FUNCTION public.listing_delist(p_actor_id uuid, p_listing_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_listing public.listings;
BEGIN
  PERFORM public.lock_listing_seller(p_actor_id, false);
  v_listing := public.lock_owned_listing(p_actor_id, p_listing_id);
  IF v_listing.status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:LISTING_NOT_ACTIVE';
  END IF;

  UPDATE public.listings SET status = 'INACTIVE', updated_at = clock_timestamp() WHERE id = v_listing.id;
  RETURN public.listing_write_result(v_listing.id);
END;
$$;

CREATE FUNCTION public.listing_relist(p_actor_id uuid, p_listing_id uuid, p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_listing public.listings;
BEGIN
  PERFORM public.lock_listing_seller(p_actor_id, true);
  v_listing := public.lock_owned_listing(p_actor_id, p_listing_id);
  IF v_listing.status <> 'INACTIVE' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:LISTING_NOT_INACTIVE';
  END IF;
  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object'
    OR p_input - ARRAY['price', 'conditionDescription', 'photoPaths', 'photoDeclaration', 'inStockConfirmed'] <> '{}'::jsonb
    OR (p_input -> 'inStockConfirmed') IS DISTINCT FROM 'true'::jsonb THEN
    RAISE EXCEPTION 'VALIDATION_ERROR:STOCK_CONFIRMATION_REQUIRED';
  END IF;

  PERFORM public.listing_replace_photos(p_actor_id, v_listing.id, p_input);
  UPDATE public.listings
  SET price = public.listing_input_price(p_input),
      condition_description = public.listing_condition_description(p_input),
      status = 'ACTIVE', updated_at = clock_timestamp()
  WHERE id = v_listing.id;
  RETURN public.listing_write_result(v_listing.id);
END;
$$;

CREATE FUNCTION public.listing_force_delist(p_actor_id uuid, p_listing_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_status public.listing_status;
BEGIN
  PERFORM 1 FROM public.users
  WHERE id = p_actor_id AND role = 'ADMIN' AND is_active AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN:ADMIN_REQUIRED';
  END IF;

  SELECT status INTO v_status FROM public.listings WHERE id = p_listing_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND:LISTING_NOT_FOUND';
  END IF;
  IF v_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'INVALID_STATE_TRANSITION:LISTING_NOT_ACTIVE';
  END IF;

  UPDATE public.listings SET status = 'INACTIVE', updated_at = clock_timestamp() WHERE id = p_listing_id;
  PERFORM public.append_audit_log(
    p_actor_id, 'LISTING_FORCE_DELIST', 'LISTING', p_listing_id,
    jsonb_build_object('status', v_status), jsonb_build_object('status', 'INACTIVE'), NULL
  );
  RETURN public.listing_write_result(p_listing_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.lock_listing_seller(uuid, boolean),
  public.lock_owned_listing(uuid, uuid), public.listing_input_price(jsonb),
  public.listing_condition_description(jsonb), public.listing_replace_photos(uuid, uuid, jsonb),
  public.listing_write_result(uuid) FROM PUBLIC, anon, authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.listing_create(uuid, jsonb),
  public.listing_edit(uuid, uuid, jsonb), public.listing_delist(uuid, uuid),
  public.listing_relist(uuid, uuid, jsonb), public.listing_force_delist(uuid, uuid)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.listing_create(uuid, jsonb),
  public.listing_edit(uuid, uuid, jsonb), public.listing_delist(uuid, uuid),
  public.listing_relist(uuid, uuid, jsonb), public.listing_force_delist(uuid, uuid)
  TO service_role;
