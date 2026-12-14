/**
 * [FR-012][FR-013][FR-014][FR-015][FR-016][BR-002][BR-003][BR-004][BR-005][BR-011][BR-012][BR-013][NFR-002][NFR-003][NFR-005][NFR-008][NFR-009][INT-ORD-02][INT-ORD-03][INT-ORD-04][INT-ORD-05]
 * Completes the PostgreSQL integration checks against immutable baseline migrations 0006 and 0007:
 * convenience-store constraints, 7-field book snapshot immutability, sensitive column revocations,
 * shipment RLS, outsider fulfillment rejections, cancel/confirm deadline boundaries, non-finite guards,
 * and concurrent transition conflict protection.
 */
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { describe, expect, it } from 'vitest'
import { browser, databaseBaseline, service } from '../shared-infra/database-baseline.fixture'

const db = databaseBaseline()

let isbnSequence = 0

function nextIsbn() {
  isbnSequence += 1
  return `9780804429${String(isbnSequence).padStart(3, '0')}`
}

function richListing(sellerId: string, status: 'ACTIVE' | 'INACTIVE' | 'LOCKED' | 'SOLD' = 'ACTIVE') {
  const bookId = randomUUID()
  const listingId = randomUUID()
  const isbn = nextIsbn()
  const photoPath = `listing_photo/${sellerId}/${randomUUID()}.jpg`
  db.sql(`BEGIN;
    INSERT INTO public.books (id, isbn, title, author, publisher, edition, category, cover_url)
    VALUES ('${bookId}', '${isbn}', '原始書名', '原始作者', '原始出版社', '初版', 'COMPUTER_IT', 'https://example.invalid/cover-v1.jpg');
    INSERT INTO public.listings (id, book_id, seller_id, price, condition_description, photo_declaration, status)
    VALUES ('${listingId}', '${bookId}', '${sellerId}', 320, '原始書況', true, '${status}');
    INSERT INTO public.listing_photos (listing_id, position, storage_path)
    VALUES ('${listingId}', 1, '${photoPath}');
    COMMIT;`)
  return { bookId, listingId, isbn, photoPath }
}

function prepareOrder() {
  const seller = db.member()
  const buyer = db.member()
  const { listingId, bookId } = db.listing(seller)
  const orderId = db.checkoutId(buyer, listingId)
  return { seller, buyer, listingId, bookId, orderId }
}

function preparePendingConfirmation() {
  const { seller, buyer, listingId, orderId } = prepareOrder()
  db.sql(service(`SELECT public.ship_order_atomic('${orderId}', '${seller}', '宅配測試', 'TW-CONF-01', clock_timestamp());`))
  db.sql(service(`SELECT public.mark_order_picked_up_atomic('${orderId}', '${buyer}');`))
  return { seller, buyer, listingId, orderId }
}

describe('[FR-012][BR-002][BR-013][NFR-003][NFR-008][INT-ORD-02][INT-ORD-03] 下單超商約束、非在售刊登拒絕與七項書目快照凍結', () => {
  it('[FR-012][NFR-008][INT-ORD-03] 合法超商取貨建單儲存門市欄位、清空宅配地址並拒絕對立互斥組合', () => {
    const seller = db.member()
    const buyer = db.member()
    const { listingId, isbn } = richListing(seller)

    const storeOrderId = db.sql(service(`SELECT id FROM public.create_order_atomic(
      '${buyer}', '${listingId}', 'CONVENIENCE_STORE', '合成收件人', '0123456789', NULL, '測試超商', '測試門市'
    );`))
    expect(storeOrderId).toMatch(/^[0-9a-f-]{36}$/)

    expect(db.sql(`SELECT o.status, o.delivery_type, o.recipient_address IS NULL, o.store_chain, o.store_name,
      o.closing_price, o.snapshot_condition, o.snapshot_book_title, o.snapshot_book_author,
      o.snapshot_book_isbn, o.snapshot_book_publisher, o.snapshot_book_edition,
      o.snapshot_book_category, o.snapshot_book_cover_url, l.status
      FROM public.orders o JOIN public.listings l ON l.id = o.listing_id
      WHERE o.id = '${storeOrderId}';`))
      .toBe(`PENDING_SHIPMENT|CONVENIENCE_STORE|t|測試超商|測試門市|320|原始書況|原始書名|原始作者|${isbn}|原始出版社|初版|COMPUTER_IT|https://example.invalid/cover-v1.jpg|LOCKED`)

    const invalidListing = db.listing(seller).listingId
    const invalidCalls = [
      `SELECT id FROM public.create_order_atomic('${buyer}', '${invalidListing}', 'CONVENIENCE_STORE', '合成收件人', '0123456789', '多餘地址', '測試超商', '測試門市');`,
      `SELECT id FROM public.create_order_atomic('${buyer}', '${invalidListing}', 'CONVENIENCE_STORE', '合成收件人', '0123456789', NULL, NULL, '測試門市');`,
      `SELECT id FROM public.create_order_atomic('${buyer}', '${invalidListing}', 'CONVENIENCE_STORE', '合成收件人', '0123456789', NULL, '測試超商', NULL);`,
    ]
    for (const statement of invalidCalls) {
      expect(() => db.sql(service(statement))).toThrow(/23514/)
    }
    expect(db.sql(`SELECT status, (SELECT count(*) FROM public.orders WHERE listing_id = l.id)
      FROM public.listings l WHERE id = '${invalidListing}';`)).toBe('ACTIVE|0')
  })

  it.each([
    ['INACTIVE', /INVALID_STATE_TRANSITION/],
    ['LOCKED', /LISTING_ALREADY_ORDERED/],
    ['SOLD', /LISTING_ALREADY_ORDERED/],
  ] as const)('[FR-012][BR-002][NFR-005][INT-ORD-03] 合格買家對 %s 刊登下單遭拒且無新單', (status, pattern) => {
    const seller = db.member()
    const buyer = db.member()
    const { listingId } = richListing(seller, status)

    expect(() => db.sql(service(`SELECT id FROM ${db.checkout(buyer, listingId)};`))).toThrow(pattern)
    expect(db.sql(`SELECT status, (SELECT count(*) FROM public.orders WHERE listing_id = l.id)
      FROM public.listings l WHERE id = '${listingId}';`)).toBe(`${status}|0`)
  })

  it('[FR-012][BR-013][NFR-003][INT-ORD-02][INT-ORD-03] 取消並全面改動七項書目後重上架，舊單完整保留原始七項快照', () => {
    const seller = db.member()
    const buyer = db.member()
    const { bookId, listingId, isbn, photoPath } = richListing(seller)
    const oldOrderId = db.checkoutId(buyer, listingId)

    expect(db.sql(service(`SELECT status FROM public.cancel_order_atomic('${oldOrderId}', '${buyer}', clock_timestamp());`)))
      .toBe('CANCELLED')

    const nextBookIsbn = nextIsbn()
    db.sql(`UPDATE public.books
      SET title = '修訂書名',
          author = '修訂作者',
          isbn = '${nextBookIsbn}',
          publisher = '修訂出版社',
          edition = '二版',
          category = 'LITERATURE',
          cover_url = 'https://example.invalid/cover-v2.jpg'
      WHERE id = '${bookId}';`)

    const relistPayload = JSON.stringify({
      price: 480,
      conditionDescription: '修訂書況',
      photoPaths: [photoPath],
      photoDeclaration: true,
      inStockConfirmed: true,
    })
    db.sql(service(`SELECT public.listing_relist('${seller}', '${listingId}', '${relistPayload}'::jsonb);`))
    const newOrderId = db.checkoutId(buyer, listingId)
    expect(newOrderId).not.toBe(oldOrderId)

    const snapshots = db.sql(`SELECT id, status, closing_price, snapshot_condition,
      snapshot_book_title, snapshot_book_author, snapshot_book_isbn,
      snapshot_book_publisher, snapshot_book_edition, snapshot_book_category, snapshot_book_cover_url
      FROM public.orders WHERE listing_id = '${listingId}' ORDER BY created_at;`)

    expect(snapshots).toBe([
      `${oldOrderId}|CANCELLED|320|原始書況|原始書名|原始作者|${isbn}|原始出版社|初版|COMPUTER_IT|https://example.invalid/cover-v1.jpg`,
      `${newOrderId}|PENDING_SHIPMENT|480|修訂書況|修訂書名|修訂作者|${nextBookIsbn}|修訂出版社|二版|LITERATURE|https://example.invalid/cover-v2.jpg`,
    ].join('\n'))
  })
})

describe('[FR-013][FR-014][FR-015][FR-016][BR-011][NFR-002][NFR-005][NFR-009][INT-ORD-04] 訂單敏感欄位撤權、物流 RLS 與第三人履約 RPC 拒絕', () => {
  it('[BR-011][NFR-009][INT-ORD-04] orders 所有敏感收件欄位對瀏覽器角色全數撤權，shipments RLS 隔離第三人、匿名與停用帳號', () => {
    const { seller, buyer, orderId } = prepareOrder()
    const admin = db.member({ role: 'ADMIN' })
    const outsider = db.member()

    for (const column of ['recipient_name', 'recipient_phone', 'recipient_address', 'store_chain', 'store_name']) {
      const statement = `SELECT ${column} FROM public.orders WHERE id = '${orderId}';`
      for (const actor of [buyer, seller, admin, undefined]) {
        expect(() => db.sql(browser(statement, actor))).toThrow(/42501/)
      }
    }

    db.sql(service(`SELECT public.ship_order_atomic('${orderId}', '${seller}', '宅配測試', 'TW-RLS-01', clock_timestamp());`))
    const shipmentQuery = `SELECT order_id FROM public.shipments WHERE order_id = '${orderId}';`
    for (const actor of [buyer, seller, admin]) {
      expect(db.sql(browser(shipmentQuery, actor))).toBe(orderId)
    }
    expect(db.sql(browser(shipmentQuery, outsider))).toBe('')
    expect(() => db.sql(browser(shipmentQuery))).toThrow(/42501/)

    db.sql(`UPDATE public.users SET is_active = false WHERE id = '${seller}';`)
    expect(db.sql(browser(shipmentQuery, seller))).toBe('')
  })

  it('[FR-013][FR-014][FR-015][FR-016][NFR-002][NFR-005][INT-ORD-04] 第三人呼叫四支履約 RPC 一律回 FORBIDDEN 且不變更任何狀態', () => {
    const { seller, buyer, listingId, orderId } = prepareOrder()
    const outsider = db.member()

    expect(() => db.sql(service(`SELECT public.ship_order_atomic('${orderId}', '${outsider}', '宅配', 'TW-OUT-01', clock_timestamp());`)))
      .toThrow(/FORBIDDEN/)
    expect(() => db.sql(service(`SELECT public.cancel_order_atomic('${orderId}', '${outsider}', clock_timestamp(), '惡意取消');`)))
      .toThrow(/FORBIDDEN/)
    expect(db.sql(`SELECT o.status, l.status, (SELECT count(*) FROM public.shipments s WHERE s.order_id = o.id)
      FROM public.orders o JOIN public.listings l ON l.id = o.listing_id WHERE o.id = '${orderId}';`))
      .toBe('PENDING_SHIPMENT|LOCKED|0')

    db.sql(service(`SELECT public.ship_order_atomic('${orderId}', '${seller}', '宅配', 'TW-OUT-02', clock_timestamp());`))
    expect(() => db.sql(service(`SELECT public.mark_order_picked_up_atomic('${orderId}', '${outsider}');`)))
      .toThrow(/FORBIDDEN/)
    expect(db.sql(`SELECT o.status, s.status
      FROM public.orders o JOIN public.shipments s ON s.order_id = o.id WHERE o.id = '${orderId}';`))
      .toBe('SHIPPING|SHIPPED')

    db.sql(service(`SELECT public.mark_order_picked_up_atomic('${orderId}', '${buyer}');`))
    expect(() => db.sql(service(`SELECT public.confirm_order_receipt_atomic('${orderId}', '${outsider}', clock_timestamp());`)))
      .toThrow(/FORBIDDEN/)
    expect(db.sql(`SELECT o.status, l.status
      FROM public.orders o JOIN public.listings l ON l.id = o.listing_id WHERE l.id = '${listingId}' AND o.id = '${orderId}';`))
      .toBe('PENDING_CONFIRMATION|LOCKED')
  })
})

describe('[FR-013][FR-015][FR-016][BR-003][BR-004][BR-005][BR-013][NFR-002][INT-ORD-05] 取消與確認收貨期限邊界、鎖等待跨界、無限時間防護與已提交轉移保護', () => {
  it('[FR-013][FR-015][FR-016][BR-003][BR-004][INT-ORD-05] 三支帶期限參數之 RPC 皆拒絕 infinity 與 -infinity', () => {
    const pendingShip = prepareOrder()
    const pendingConfirm = preparePendingConfirmation()

    for (const boundary of ["'infinity'::timestamptz", "'-infinity'::timestamptz"]) {
      expect(() => db.sql(service(`SELECT public.ship_order_atomic('${pendingShip.orderId}', '${pendingShip.seller}', '宅配', 'TW-INF', ${boundary});`)))
        .toThrow(/DEADLINE_EXPIRED/)
      expect(() => db.sql(service(`SELECT public.cancel_order_atomic('${pendingShip.orderId}', '${pendingShip.buyer}', ${boundary});`)))
        .toThrow(/DEADLINE_EXPIRED/)
      expect(() => db.sql(service(`SELECT public.confirm_order_receipt_atomic('${pendingConfirm.orderId}', '${pendingConfirm.buyer}', ${boundary});`)))
        .toThrow(/DEADLINE_EXPIRED/)
    }

    expect(db.sql(`SELECT status FROM public.orders WHERE id = '${pendingShip.orderId}';`)).toBe('PENDING_SHIPMENT')
    expect(db.sql(`SELECT status FROM public.orders WHERE id = '${pendingConfirm.orderId}';`)).toBe('PENDING_CONFIRMATION')
  })

  it('[FR-016][BR-003][BR-013][INT-ORD-05] 取消期限於 D 及 D+1ms 拒絕；期內請求等待鎖跨界後仍依 receivedAt 取消並轉 INACTIVE', async () => {
    const { buyer, listingId, orderId } = prepareOrder()
    const deadlineExpr = `(SELECT ship_deadline FROM public.orders WHERE id = '${orderId}')`

    expect(() => db.sql(service(`SELECT public.cancel_order_atomic('${orderId}', '${buyer}', ${deadlineExpr});`)))
      .toThrow(/DEADLINE_EXPIRED/)
    expect(() => db.sql(service(`SELECT public.cancel_order_atomic('${orderId}', '${buyer}', ${deadlineExpr} + interval '1 millisecond');`)))
      .toThrow(/DEADLINE_EXPIRED/)
    expect(db.sql(`SELECT o.status, l.status FROM public.orders o JOIN public.listings l ON l.id = o.listing_id WHERE o.id = '${orderId}';`))
      .toBe('PENDING_SHIPMENT|LOCKED')

    const receivedAt = db.sql(`UPDATE public.orders SET ship_deadline = clock_timestamp() + interval '2 seconds'
      WHERE id = '${orderId}' RETURNING ship_deadline - interval '1 millisecond';`)

    const [holder, cancellation] = await db.contest(
      `SELECT id FROM public.orders WHERE id = '${orderId}' FOR UPDATE;`,
      `SELECT status FROM public.cancel_order_atomic('${orderId}', '${buyer}', '${receivedAt}', '跨界前送出');`,
      () => delay(2200),
    )

    expect(holder.code).toBe(0)
    expect(cancellation.code).toBe(0)
    expect(cancellation.stdout.trim()).toBe('CANCELLED')
    expect(db.sql(`SELECT clock_timestamp() >= o.ship_deadline, o.status, l.status
      FROM public.orders o JOIN public.listings l ON l.id = o.listing_id WHERE o.id = '${orderId}' AND l.id = '${listingId}';`))
      .toBe('t|CANCELLED|INACTIVE')
  })

  it('[FR-015][BR-004][BR-005][INT-ORD-05] 確認收貨期限於 D 及 D+1ms 拒絕；期內請求等待鎖跨界後仍依 receivedAt 完成訂單', async () => {
    const { buyer, listingId, orderId } = preparePendingConfirmation()
    const deadlineExpr = `(SELECT confirm_deadline FROM public.orders WHERE id = '${orderId}')`

    expect(() => db.sql(service(`SELECT public.confirm_order_receipt_atomic('${orderId}', '${buyer}', ${deadlineExpr});`)))
      .toThrow(/DEADLINE_EXPIRED/)
    expect(() => db.sql(service(`SELECT public.confirm_order_receipt_atomic('${orderId}', '${buyer}', ${deadlineExpr} + interval '1 millisecond');`)))
      .toThrow(/DEADLINE_EXPIRED/)
    expect(db.sql(`SELECT o.status, l.status FROM public.orders o JOIN public.listings l ON l.id = o.listing_id WHERE o.id = '${orderId}';`))
      .toBe('PENDING_CONFIRMATION|LOCKED')

    const receivedAt = db.sql(`UPDATE public.orders SET confirm_deadline = clock_timestamp() + interval '2 seconds'
      WHERE id = '${orderId}' RETURNING confirm_deadline - interval '1 millisecond';`)

    const [holder, confirmation] = await db.contest(
      `SELECT id FROM public.orders WHERE id = '${orderId}' FOR UPDATE;`,
      `SELECT status FROM public.confirm_order_receipt_atomic('${orderId}', '${buyer}', '${receivedAt}');`,
      () => delay(2200),
    )

    expect(holder.code).toBe(0)
    expect(confirmation.code).toBe(0)
    expect(confirmation.stdout.trim()).toBe('COMPLETED')
    expect(db.sql(`SELECT clock_timestamp() >= o.confirm_deadline, o.status, l.status, o.review_deadline IS NOT NULL
      FROM public.orders o JOIN public.listings l ON l.id = o.listing_id WHERE o.id = '${orderId}' AND l.id = '${listingId}';`))
      .toBe('t|COMPLETED|SOLD|t')
  })

  it('[NFR-002][INT-ORD-05] 雙向並發轉移競爭時僅先取鎖交易成功，後到請求回 INVALID_STATE_TRANSITION 且不覆寫結果', async () => {
    const shipFirst = prepareOrder()
    const [shipWinner, lateCancel] = await db.contest(
      `SELECT status FROM public.ship_order_atomic('${shipFirst.orderId}', '${shipFirst.seller}', '宅配測試', 'TW-RACE-01', clock_timestamp());`,
      `SELECT status FROM public.cancel_order_atomic('${shipFirst.orderId}', '${shipFirst.buyer}', clock_timestamp(), '競爭取消');`,
    )
    expect(shipWinner.code).toBe(0)
    expect(lateCancel.code).not.toBe(0)
    expect(lateCancel.stderr).toContain('INVALID_STATE_TRANSITION')
    expect(db.sql(`SELECT o.status, s.tracking_number FROM public.orders o JOIN public.shipments s ON s.order_id = o.id WHERE o.id = '${shipFirst.orderId}';`))
      .toBe('SHIPPING|TW-RACE-01')

    const cancelFirst = prepareOrder()
    const [cancelWinner, lateShip] = await db.contest(
      `SELECT status FROM public.cancel_order_atomic('${cancelFirst.orderId}', '${cancelFirst.buyer}', clock_timestamp(), '先取消');`,
      `SELECT status FROM public.ship_order_atomic('${cancelFirst.orderId}', '${cancelFirst.seller}', '宅配測試', 'TW-RACE-02', clock_timestamp());`,
    )
    expect(cancelWinner.code).toBe(0)
    expect(lateShip.code).not.toBe(0)
    expect(lateShip.stderr).toContain('INVALID_STATE_TRANSITION')
    expect(db.sql(`SELECT o.status, l.status, (SELECT count(*) FROM public.shipments s WHERE s.order_id = o.id)
      FROM public.orders o JOIN public.listings l ON l.id = o.listing_id WHERE o.id = '${cancelFirst.orderId}';`))
      .toBe('CANCELLED|INACTIVE|0')

    const confirmRace = preparePendingConfirmation()
    const [firstConfirm, secondConfirm] = await db.contest(
      `SELECT status FROM public.confirm_order_receipt_atomic('${confirmRace.orderId}', '${confirmRace.buyer}', clock_timestamp());`,
      `SELECT status FROM public.confirm_order_receipt_atomic('${confirmRace.orderId}', '${confirmRace.buyer}', clock_timestamp());`,
    )
    expect(firstConfirm.code).toBe(0)
    expect(secondConfirm.code).not.toBe(0)
    expect(secondConfirm.stderr).toContain('INVALID_STATE_TRANSITION')
    expect(db.sql(`SELECT o.status, l.status FROM public.orders o JOIN public.listings l ON l.id = o.listing_id WHERE o.id = '${confirmRace.orderId}';`))
      .toBe('COMPLETED|SOLD')
  })
})
