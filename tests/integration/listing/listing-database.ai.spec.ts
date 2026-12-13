/**
 * [FR-005][FR-007][BR-010][INT-LST-01] ISBN deduplication and edition arbitration.
 * [FR-005][FR-008][NFR-005][INT-LST-02] Atomic photo writes and effective access.
 * [FR-005][FR-012][BR-002][INT-LST-03] Edit and checkout share one lock.
 * [FR-009][FR-011][NFR-005][INT-BRW-02] Public projection and private management rows.
 * [FR-020][FR-011][INT-BRW-04] Suspension hides inventory until manual relisting.
 */
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { browser, databaseBaseline, quote, service } from '../shared-infra/database-baseline.fixture'

const db = databaseBaseline()
const isbn = '9780804429573'
const photo = (owner: string) => `listing_photo/${owner}/${randomUUID()}.jpg`

function create(seller: string, title: string, normalizedIsbn: string | null, edition: string | null, photoPaths = [photo(seller)]) {
  const input = {
    book: { title, author: '合成作者', isbn: normalizedIsbn, edition, category: 'OTHER' },
    price: 100,
    conditionDescription: '合成書況',
    photoPaths,
    photoDeclaration: true,
  }
  return `SELECT public.listing_create('${seller}', ${quote(JSON.stringify(input))}::jsonb);`
}

describe('[FR-005][FR-007][BR-010][INT-LST-01] ISBN 與版次競爭', () => {
  it('[FR-005][FR-007][BR-010][INT-LST-01] 同 ISBN 並行只建一筆書目，版次由先提交者決定', async () => {
    const alice = db.member()
    const bob = db.member()
    const first = create(alice, '合成書目甲', isbn, null)
    const second = create(bob, '合成書目乙', isbn, null)
    const [a, b] = await db.contest(first, second)
    expect(a.code).toBe(0)
    expect(b.code).toBe(0)
    expect(db.sql(`SELECT count(DISTINCT b.id), count(l.id)
      FROM public.books b JOIN public.listings l ON l.book_id = b.id WHERE b.isbn = '${isbn}';`)).toBe('1|2')

    const [winner, contender] = await db.contest(
      create(bob, '同書', isbn, '二版'), create(alice, '同書', isbn, '初版'),
    )
    expect(winner.code).toBe(0)
    expect(contender.code).not.toBe(0)
    expect(contender.stderr).toContain('CONFLICT')
    expect(db.sql(`SELECT b.edition, count(l.id) FROM public.books b
      JOIN public.listings l ON l.book_id = b.id WHERE b.isbn = '${isbn}' GROUP BY b.edition;`))
      .toBe('二版|3')
  })

  it('[FR-007][BR-010][INT-LST-01] 無 ISBN 的相同書名保持獨立', () => {
    const seller = db.member()
    const title = '無 ISBN ' + randomUUID()
    const first = JSON.parse(db.sql(service(create(seller, title, null, null))))
    const second = JSON.parse(db.sql(service(create(seller, title, null, null))))
    expect(first).toMatchObject({ book: { title, isbn: null }, listing: { status: 'ACTIVE' }, photos: [expect.any(Object)] })
    expect(first.book.id).not.toBe(second.book.id)
    expect(db.sql(`SELECT count(*) FROM public.books WHERE title = ${quote(title)} AND isbn IS NULL;`)).toBe('2')
  })
})

describe('[FR-005][FR-008][NFR-005][INT-LST-02] 刊登交易回滾與權限', () => {
  it('[FR-005][FR-008][INT-LST-02] 第二筆相片寫入故障時書目、刊登與相片一起回滾', () => {
    const seller = db.member()
    const title = '相片回滾 ' + randomUUID()
    const paths = [photo(seller), photo(seller)]
    const statement = create(seller, title, null, null, paths)
    expect(db.sql(`BEGIN;
      CREATE FUNCTION pg_temp.reject_second_listing_photo() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.position = 2 THEN RAISE EXCEPTION 'TEST_SECOND_PHOTO_WRITE_FAILURE'; END IF;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER test_reject_second_listing_photo BEFORE INSERT ON public.listing_photos
        FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_second_listing_photo();
      DO $$
      BEGIN
        ${statement.replace(/^SELECT /, 'PERFORM ')}
        RAISE EXCEPTION 'TEST_EXPECTED_SECOND_PHOTO_WRITE_FAILURE';
      EXCEPTION WHEN raise_exception THEN
        IF SQLERRM <> 'TEST_SECOND_PHOTO_WRITE_FAILURE' THEN RAISE; END IF;
      END;
      $$;
      SELECT
        (SELECT count(*) FROM public.books WHERE title = ${quote(title)}),
        (SELECT count(*) FROM public.listings WHERE seller_id = '${seller}'),
        (SELECT count(*) FROM public.listing_photos WHERE storage_path IN (${paths.map(quote).join(',')}));
      ROLLBACK;`)).toBe('0|0|0')
    db.sql(service(statement))
    expect(db.sql(`SELECT p.storage_path FROM public.listing_photos p
      JOIN public.listings l ON l.id = p.listing_id WHERE l.seller_id = '${seller}' ORDER BY p.position;`))
      .toBe(paths.join('\n'))
  })

  it('[FR-005][FR-008][NFR-005][INT-LST-02] 禁止前端寫入，RPC 不採用別人的相片路徑', () => {
    const seller = db.member()
    const outsider = db.member()
    const { listingId } = db.listing(seller)
    const edit = `SELECT public.listing_edit('${seller}', '${listingId}', '{"price":200}'::jsonb);`
    expect(() => db.sql(browser(edit, seller))).toThrow(/42501/)
    expect(() => db.sql(browser(`UPDATE public.listings SET price=200 WHERE id = '${listingId}';`, seller))).toThrow(/42501/)
    expect(() => db.sql(service(create(seller, '不符合', null, null, [photo(outsider)])))).toThrow(/FORBIDDEN/)
    expect(db.sql(`SELECT price FROM public.listings WHERE id = '${listingId}';`)).toBe('100')
  })
})

describe('[FR-005][FR-012][BR-002][INT-LST-03] 刊登與下單交易的快照', () => {
  it.each(['edit', 'checkout'] as const)('[FR-005][FR-012][BR-002][INT-LST-03] %s 先取得刊登鎖時快照保持一致', async (first) => {
    const seller = db.member()
    const buyer = db.member()
    const { listingId } = db.listing(seller)
    const edit = `SELECT public.listing_edit('${seller}', '${listingId}', '{"price":200,"conditionDescription":"修改後"}');`
    const checkout = `SELECT id FROM ${db.checkout(buyer, listingId)};`
    const [winner, contender] = await db.contest(...(first === 'edit' ? [edit, checkout] as const : [checkout, edit] as const))
    expect(winner.code).toBe(0)
    if (first === 'edit') {
      expect(contender.code).toBe(0)
    }
    else {
      expect(contender.code).not.toBe(0)
      expect(contender.stderr).toContain('INVALID_STATE_TRANSITION')
    }
    expect(db.sql(`SELECT closing_price, snapshot_condition FROM public.orders WHERE listing_id = '${listingId}';`))
      .toBe(first === 'edit' ? '200|修改後' : '100|合成書況')
  })
})

describe('[FR-009][FR-011][NFR-005][INT-BRW-02] 在售公開投影', () => {
  it('[FR-011][NFR-005][INT-BRW-02] 在售與其他狀態的列權限及公開照片順序', () => {
    const seller = db.member()
    const admin = db.member({ role: 'ADMIN' })
    const outsider = db.member()
    const active = db.listing(seller)
    const hidden = db.listing(seller, 'INACTIVE')
    const second = photo(seller)
    db.sql(`INSERT INTO public.listing_photos (listing_id, position, storage_path)
      VALUES ('${active.listingId}', 2, ${quote(second)});`)
    const view = `SELECT listing_id, array_to_string(photo_paths, ',') FROM public.browse_active_listings
      WHERE listing_id IN ('${active.listingId}', '${hidden.listingId}');`
    for (const actor of [undefined, seller, outsider, admin]) {
      expect(db.sql(browser(view, actor))).toBe(`${active.listingId}|${active.path},${second}`)
    }
    const row = `SELECT id FROM public.listings WHERE id = '${hidden.listingId}';`
    const book = `SELECT id FROM public.books WHERE id = '${hidden.bookId}';`
    expect(db.sql(browser(row, seller))).toBe(hidden.listingId)
    expect(db.sql(browser(row, admin))).toBe(hidden.listingId)
    expect(db.sql(browser(row, outsider))).toBe('')
    expect(db.sql(browser(book))).toBe('')
  })

  it('[FR-020][FR-011][INT-BRW-04] 停用下架，恢復後仍須手動重新上架', () => {
    const seller = db.member()
    const admin = db.member({ role: 'ADMIN' })
    const { listingId, path } = db.listing(seller)
    const view = `SELECT listing_id FROM public.browse_active_listings WHERE listing_id = '${listingId}';`
    expect(db.sql(browser(view))).toBe(listingId)
    db.sql(service(`SELECT public.set_user_active_status('${admin}', '${seller}', false);`))
    expect(db.sql(browser(view))).toBe('')
    expect(db.sql(browser(`SELECT id FROM public.listings WHERE id = '${listingId}';`, seller))).toBe('')
    db.sql(service(`SELECT public.set_user_active_status('${admin}', '${seller}', true);`))
    expect(db.sql(browser(view))).toBe('')
    const input = quote(JSON.stringify({ inStockConfirmed: true, price: 100, conditionDescription: '合成書況', photoDeclaration: true, photoPaths: [path] }))
    db.sql(service(`SELECT public.listing_relist('${seller}', '${listingId}', ${input}::jsonb);`))
    expect(db.sql(browser(view))).toBe(listingId)
  })
})
