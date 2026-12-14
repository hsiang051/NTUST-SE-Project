/**
 * [FR-005][FR-007][FR-008][FR-012][FR-016][FR-018][BR-001][BR-002][BR-010][BR-013][NFR-003][NFR-005][INT-LST-01][INT-LST-02][INT-LST-03][INT-LST-04]
 * Completes PostgreSQL database integration coverage against immutable baseline 0005_listing.sql and cross-module order/after-sales RPCs:
 * edition backfill lock-order fairness, distinct-ISBN isolation, browser write/RPC revocations, non-ACTIVE RLS,
 * bidirectional delist/checkout lock contention, and relisting + concurrent re-purchase after all three cancellation paths.
 */
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { browser, databaseBaseline, quote, service } from '../shared-infra/database-baseline.fixture'

const db = databaseBaseline()

let isbnSequence = 0

function nextIsbn() {
  isbnSequence += 1
  return `9780804431${String(isbnSequence).padStart(3, '0')}`
}

function listingPhoto(ownerId: string) {
  return `listing_photo/${ownerId}/${randomUUID()}.jpg`
}

function disputePhoto(ownerId: string) {
  return `dispute_evidence/${ownerId}/${randomUUID()}.jpg`
}

function createListingSql(
  sellerId: string,
  options: {
    title?: string
    isbn?: string | null
    edition?: string | null
    price?: number
    conditionDescription?: string
    photoPaths?: string[]
  } = {},
) {
  const input = {
    book: {
      title: options.title ?? '合成書目',
      author: '合成作者',
      isbn: options.isbn === undefined ? null : options.isbn,
      edition: options.edition === undefined ? null : options.edition,
      category: 'COMPUTER_IT',
    },
    price: options.price ?? 100,
    conditionDescription: options.conditionDescription ?? '合成書況',
    photoPaths: options.photoPaths ?? [listingPhoto(sellerId)],
    photoDeclaration: true,
  }
  return `SELECT public.listing_create(p_actor_id => '${sellerId}', p_input => ${quote(JSON.stringify(input))}::jsonb);`
}

function checkoutSql(buyerId: string, listingId: string) {
  return `SELECT id FROM public.create_order_atomic(
    p_buyer_id => '${buyerId}',
    p_listing_id => '${listingId}',
    p_delivery_type => 'HOME_DELIVERY',
    p_recipient_name => '合成收件人',
    p_recipient_phone => '0123456789',
    p_recipient_address => '合成地址'
  );`
}

describe('[FR-007][BR-001][BR-010][INT-LST-01] 空版次鎖順序競爭與跨 ISBN 獨立書目', () => {
  it.each([
    ['初版', '二版'],
    ['二版', '初版'],
  ] as const)('[FR-007][BR-010][INT-LST-01] 交換空版次補填順序（先 %s、後 %s）時先提交者補填且後者 409 CONFLICT', async (firstEdition, secondEdition) => {
    const initialSeller = db.member()
    const sellerA = db.member()
    const sellerB = db.member()
    const sharedIsbn = nextIsbn()

    const initialPayload = JSON.parse(db.sql(service(createListingSql(initialSeller, {
      title: '未填版次共用書',
      isbn: sharedIsbn,
      edition: null,
    })))) as { book: { id: string; edition: string | null } }
    expect(initialPayload.book.edition).toBeNull()

    const [winner, contender] = await db.contest(
      createListingSql(sellerA, { title: '未填版次共用書', isbn: sharedIsbn, edition: firstEdition }),
      createListingSql(sellerB, { title: '未填版次共用書', isbn: sharedIsbn, edition: secondEdition }),
    )

    expect(winner.code).toBe(0)
    expect(contender.code).not.toBe(0)
    expect(contender.stderr).toContain('CONFLICT')

    expect(db.sql(`
      SELECT b.id, b.edition, count(DISTINCT l.id)
      FROM public.books b
      JOIN public.listings l ON l.book_id = b.id
      WHERE b.isbn = '${sharedIsbn}'
      GROUP BY b.id, b.edition;
    `)).toBe(`${initialPayload.book.id}|${firstEdition}|2`)
  })

  it('[FR-007][BR-010][INT-LST-01] 不同 ISBN 的不同版次各自建立獨立書目，互不合併', () => {
    const seller = db.member()
    const isbnFirst = nextIsbn()
    const isbnSecond = nextIsbn()

    const bookFirst = JSON.parse(db.sql(service(createListingSql(seller, {
      title: '同書名不同版次',
      isbn: isbnFirst,
      edition: '初版',
    })))) as { book: { id: string; isbn: string; edition: string } }
    const bookSecond = JSON.parse(db.sql(service(createListingSql(seller, {
      title: '同書名不同版次',
      isbn: isbnSecond,
      edition: '二版',
    })))) as { book: { id: string; isbn: string; edition: string } }

    expect(bookFirst.book.id).not.toBe(bookSecond.book.id)
    expect(db.sql(`
      SELECT count(DISTINCT id)
      FROM public.books
      WHERE isbn IN ('${isbnFirst}', '${isbnSecond}');
    `)).toBe('2')
  })
})

describe('[FR-005][FR-008][NFR-005][INT-LST-02] 寫入權限撤銷與各狀態刊登 RLS 可見性', () => {
  it('[FR-005][FR-008][NFR-005][INT-LST-02] anon 與 authenticated 皆禁止對三表直寫及呼叫五支 Listing 寫入 RPC', () => {
    const seller = db.member()
    const outsider = db.member()
    const { bookId, listingId, path } = db.listing(seller, 'ACTIVE')
    const jsonPayload = quote(JSON.stringify({
      book: { title: '非法寫入', author: '作者', isbn: null, edition: null, category: 'OTHER' },
      price: 100,
      conditionDescription: '測試',
      photoPaths: [listingPhoto(seller)],
      photoDeclaration: true,
    }))
    const relistPayload = quote(JSON.stringify({
      inStockConfirmed: true,
      price: 150,
      conditionDescription: '重上架測試',
      photoPaths: [path],
      photoDeclaration: true,
    }))

    const forbiddenStatements = [
      `INSERT INTO public.books (title, author, category) VALUES ('非法', '作者', 'OTHER');`,
      `UPDATE public.books SET title = '竄改' WHERE id = '${bookId}';`,
      `DELETE FROM public.books WHERE id = '${bookId}';`,
      `INSERT INTO public.listings (book_id, seller_id, price, condition_description, photo_declaration, status)
        VALUES ('${bookId}', '${seller}', 100, '非法', true, 'ACTIVE');`,
      `UPDATE public.listings SET status = 'INACTIVE' WHERE id = '${listingId}';`,
      `DELETE FROM public.listings WHERE id = '${listingId}';`,
      `INSERT INTO public.listing_photos (listing_id, position, storage_path)
        VALUES ('${listingId}', 2, ${quote(listingPhoto(seller))});`,
      `UPDATE public.listing_photos SET storage_path = ${quote(listingPhoto(seller))} WHERE listing_id = '${listingId}';`,
      `DELETE FROM public.listing_photos WHERE listing_id = '${listingId}';`,
      `SELECT public.listing_create('${seller}', ${jsonPayload}::jsonb);`,
      `SELECT public.listing_edit('${seller}', '${listingId}', '{"price":200}'::jsonb);`,
      `SELECT public.listing_delist('${seller}', '${listingId}');`,
      `SELECT public.listing_relist('${seller}', '${listingId}', ${relistPayload}::jsonb);`,
      `SELECT public.listing_force_delist('${seller}', '${listingId}');`,
    ]

    for (const actor of [undefined, seller, outsider]) {
      for (const statement of forbiddenStatements) {
        expect(() => db.sql(browser(statement, actor))).toThrow(/42501/)
      }
    }
  })

  it('[FR-005][NFR-005][INT-LST-02] 非在售刊登（INACTIVE／LOCKED／SOLD）對匿名與第三人隱藏，本人與管理員可見', () => {
    const seller = db.member()
    const outsider = db.member()
    const admin = db.member({ role: 'ADMIN' })

    const active = db.listing(seller, 'ACTIVE')
    const inactive = db.listing(seller, 'INACTIVE')
    const locked = db.listing(seller, 'LOCKED')
    const sold = db.listing(seller, 'SOLD')
    const allListingIds = [active.listingId, inactive.listingId, locked.listingId, sold.listingId]
    const hiddenBookIds = [inactive.bookId, locked.bookId, sold.bookId]
    const hiddenListingIds = [inactive.listingId, locked.listingId, sold.listingId]

    const selectVisibleListings = `SELECT status || '|' || id FROM public.listings
      WHERE id IN (${allListingIds.map(quote).join(',')}) ORDER BY status::text;`
    const selectHiddenBooks = `SELECT id FROM public.books WHERE id IN (${hiddenBookIds.map(quote).join(',')});`
    const selectHiddenPhotos = `SELECT listing_id FROM public.listing_photos WHERE listing_id IN (${hiddenListingIds.map(quote).join(',')});`

    expect(db.sql(browser(selectVisibleListings))).toBe(`ACTIVE|${active.listingId}`)
    expect(db.sql(browser(selectVisibleListings, outsider))).toBe(`ACTIVE|${active.listingId}`)
    expect(db.sql(browser(selectHiddenBooks))).toBe('')
    expect(db.sql(browser(selectHiddenBooks, outsider))).toBe('')
    expect(db.sql(browser(selectHiddenPhotos))).toBe('')
    expect(db.sql(browser(selectHiddenPhotos, outsider))).toBe('')

    const expectedAll = [
      `ACTIVE|${active.listingId}`,
      `INACTIVE|${inactive.listingId}`,
      `LOCKED|${locked.listingId}`,
      `SOLD|${sold.listingId}`,
    ].join('\n')
    expect(db.sql(browser(selectVisibleListings, seller))).toBe(expectedAll)
    expect(db.sql(browser(selectVisibleListings, admin))).toBe(expectedAll)
    expect(db.sql(browser(`SELECT count(*) FROM public.books WHERE id IN (${hiddenBookIds.map(quote).join(',')});`, seller))).toBe('3')
    expect(db.sql(browser(`SELECT count(*) FROM public.listing_photos WHERE listing_id IN (${hiddenListingIds.map(quote).join(',')});`, admin))).toBe('3')
  })
})

describe('[FR-005][FR-012][BR-002][INT-LST-03] 賣家下架與買家下單雙向鎖順序競爭', () => {
  it.each(['delist', 'checkout'] as const)(
    '[FR-005][FR-012][BR-002][INT-LST-03] %s 先取得刊登鎖時唯一生效且後到請求失敗',
    async (first) => {
      const seller = db.member()
      const buyer = db.member()
      const { listingId } = db.listing(seller, 'ACTIVE')

      const delist = `SELECT public.listing_delist(p_actor_id => '${seller}', p_listing_id => '${listingId}');`
      const checkout = checkoutSql(buyer, listingId)

      const [winner, contender] = await db.contest(
        ...(first === 'delist' ? [delist, checkout] as const : [checkout, delist] as const),
      )

      expect(winner.code).toBe(0)
      expect(contender.code).not.toBe(0)
      expect(contender.stderr).toContain('INVALID_STATE_TRANSITION')

      if (first === 'delist') {
        expect(db.sql(`SELECT l.status, (SELECT count(*) FROM public.orders WHERE listing_id = l.id)
          FROM public.listings l WHERE l.id = '${listingId}';`)).toBe('INACTIVE|0')
      }
      else {
        expect(db.sql(`SELECT l.status, (SELECT count(*) FROM public.orders WHERE listing_id = l.id)
          FROM public.listings l WHERE l.id = '${listingId}';`)).toBe('LOCKED|1')
      }
    },
  )
})

describe('[FR-005][FR-008][FR-012][FR-016][FR-018][BR-002][BR-013][NFR-003][INT-LST-04] 三種取消後手動重上架與並行搶購', () => {
  it.each(['manual_cancel', 'auto_expire', 'dispute_buyer_favored'] as const)(
    '[FR-005][FR-012][FR-016][FR-018][BR-002][BR-013][NFR-003][INT-LST-04] 經 %s 取消後轉 INACTIVE、重上架保留舊快照並於雙買家搶購僅成一新單',
    async (cancelPath) => {
      const seller = db.member()
      const buyerOld = db.member()
      const buyerNew1 = db.member()
      const buyerNew2 = db.member()
      const admin = db.member({ role: 'ADMIN' })

      const created = JSON.parse(db.sql(service(createListingSql(seller, {
        title: '重上架測試書目',
        isbn: nextIsbn(),
        edition: '初版',
        price: 100,
        conditionDescription: '初版原始書況',
      })))) as { listing: { id: string }; photos: Array<{ storage_path: string }> }
      const listingId = created.listing.id
      const photoPath = created.photos[0]!.storage_path

      const oldOrderId = db.checkoutId(buyerOld, listingId)

      if (cancelPath === 'manual_cancel') {
        db.sql(service(`SELECT public.cancel_order_atomic(
          p_actor_id => '${buyerOld}',
          p_order_id => '${oldOrderId}',
          p_received_at => clock_timestamp(),
          p_reason => '人工取消路徑'
        );`))
      }
      else if (cancelPath === 'auto_expire') {
        db.sql(`UPDATE public.orders SET ship_deadline = clock_timestamp() - interval '1 minute' WHERE id = '${oldOrderId}';`)
        db.sql(service('SELECT * FROM public.process_expired_orders();'))
      }
      else {
        db.sql(service(`SELECT public.ship_order_atomic(
          p_order_id => '${oldOrderId}',
          p_seller_id => '${seller}',
          p_shipping_method => '宅配測試',
          p_tracking_number => 'TW-LST-DISPUTE',
          p_received_at => clock_timestamp()
        );`))
        db.sql(service(`SELECT public.mark_order_picked_up_atomic(
          p_order_id => '${oldOrderId}',
          p_buyer_id => '${buyerOld}'
        );`))
        const disputeId = db.sql(service(`SELECT id FROM public.create_dispute_atomic(
          p_buyer_id => '${buyerOld}',
          p_order_id => '${oldOrderId}',
          p_description => '書況不符申請爭議',
          p_evidence_paths => ARRAY[${quote(disputePhoto(buyerOld))}]::text[],
          p_received_at => clock_timestamp()
        );`))
        db.sql(service(`SELECT public.adjudicate_dispute_atomic(
          p_admin_id => '${admin}',
          p_dispute_id => '${disputeId}',
          p_ruling => 'BUYER_FAVORED'
        );`))
      }

      // 步驟 1：舊單轉為 CANCELLED、刊登轉為 INACTIVE 且無法直接下單
      expect(db.sql(`SELECT o.status, l.status FROM public.orders o
        JOIN public.listings l ON l.id = o.listing_id
        WHERE o.id = '${oldOrderId}';`)).toBe('CANCELLED|INACTIVE')
      expect(() => db.sql(service(checkoutSql(buyerNew1, listingId)))).toThrow(/INVALID_STATE_TRANSITION/)

      // 步驟 2：賣家確認在庫、更新書況價格並重驗照片後重新上架
      const relistInput = quote(JSON.stringify({
        inStockConfirmed: true,
        price: 180,
        conditionDescription: '重上架更新書況',
        photoPaths: [photoPath],
        photoDeclaration: true,
      }))
      const relisted = JSON.parse(db.sql(service(`SELECT public.listing_relist(
        p_actor_id => '${seller}',
        p_listing_id => '${listingId}',
        p_input => ${relistInput}::jsonb
      );`))) as { listing: { id: string; status: string } }

      expect(relisted.listing.id).toBe(listingId)
      expect(relisted.listing.status).toBe('ACTIVE')
      expect(db.sql(`SELECT status, closing_price, snapshot_condition, snapshot_book_title
        FROM public.orders WHERE id = '${oldOrderId}';`))
        .toBe('CANCELLED|100|初版原始書況|重上架測試書目')

      // 步驟 3：兩名新買家並行搶購僅成一新單，舊單與快照保持不變
      const [winner, contender] = await db.contest(
        checkoutSql(buyerNew1, listingId),
        checkoutSql(buyerNew2, listingId),
      )
      expect(winner.code).toBe(0)
      expect(contender.code).not.toBe(0)
      expect(contender.stderr).toContain('LISTING_ALREADY_ORDERED')

      const summary = db.sql(`
        SELECT l.status,
          (SELECT count(*) FROM public.orders WHERE listing_id = '${listingId}'),
          (SELECT count(*) FROM public.orders WHERE listing_id = '${listingId}' AND id <> '${oldOrderId}' AND status = 'PENDING_SHIPMENT' AND closing_price = 180 AND snapshot_condition = '重上架更新書況'),
          (SELECT status FROM public.orders WHERE id = '${oldOrderId}')
        FROM public.listings l
        WHERE l.id = '${listingId}';
      `)
      expect(summary).toBe('LOCKED|2|1|CANCELLED')
    },
  )
})
