/**
 * [FR-013][FR-014][NFR-002][INT-ORD-01] Fulfillment result and failed pickup.
 * [FR-012][BR-002][NFR-003][INT-ORD-02] Concurrent checkout.
 * [FR-012][NFR-005][NFR-008][INT-ORD-03] Checkout authorization and snapshots.
 * [BR-011][NFR-009][INT-ORD-04] Row and column visibility.
 * [BR-003][BR-004][NFR-002][INT-ORD-05] Deadline and already-committed transition checks.
 */
import { setTimeout as delay } from 'node:timers/promises'
import { describe, expect, it } from 'vitest'
import { browser, databaseBaseline, service } from '../shared-infra/database-baseline.fixture'

const db = databaseBaseline()

function prepareOrder() {
  const seller = db.member()
  const buyer = db.member()
  const { listingId, bookId } = db.listing(seller)
  const orderId = db.checkoutId(buyer, listingId)
  return { seller, buyer, listingId, bookId, orderId }
}

describe('[FR-012][BR-002][NFR-003][INT-ORD-02] 下單競爭', () => {
  it.each([0, 1])('[FR-012][BR-002][NFR-003][INT-ORD-02] 買家 %i 先取得鎖後僅一單成立', async (first) => {
    const seller = db.member()
    const buyers = [db.member(), db.member()]
    const { listingId } = db.listing(seller)
    const create = (id: string) => `SELECT id FROM ${db.checkout(id, listingId)};`
    const [winner, contender] = await db.contest(create(buyers[first]!), create(buyers[1 - first]!))
    expect(winner.code).toBe(0)
    expect(contender.code).not.toBe(0)
    expect(contender.stderr).toContain('LISTING_ALREADY_ORDERED')
    expect(db.sql(`SELECT o.id, o.buyer_id, o.seller_id, o.status, l.status, o.closing_price, o.snapshot_condition
      FROM public.orders o JOIN public.listings l ON l.id = o.listing_id WHERE l.id = '${listingId}';`))
      .toBe(`${winner.stdout.split('\n')[0]}|${buyers[first]}|${seller}|PENDING_SHIPMENT|LOCKED|100|合成書況`)
  })
})

describe('[FR-012][NFR-005][NFR-008][INT-ORD-03] 資格、收件約束及歷史快照', () => {
  it('[FR-012][NFR-005][NFR-008][INT-ORD-03] 不合規請求不留下訂單也不鎖刊登', () => {
    const seller = db.member()
    const buyer = db.member()
    const unverified = db.member({ verified: false })
    const suspended = db.member({ active: false })
    const { listingId } = db.listing(seller)
    const shipTo = (name: string, phone: string, extra: string) => `SELECT id FROM public.create_order_atomic(
      '${buyer}', '${listingId}', 'HOME_DELIVERY', '${name}', '${phone}', '合成地址', ${extra});`

    expect(() => db.sql(browser(`SELECT id FROM ${db.checkout(buyer, listingId)};`))).toThrow(/42501/)
    expect(() => db.sql(service(`SELECT id FROM ${db.checkout(suspended, listingId)};`))).toThrow(/ACCOUNT_SUSPENDED/)
    expect(() => db.sql(service(`SELECT id FROM ${db.checkout(unverified, listingId)};`))).toThrow(/EMAIL_NOT_VERIFIED/)
    expect(() => db.sql(service(`SELECT id FROM ${db.checkout(seller, listingId)};`))).toThrow(/FORBIDDEN/)
    expect(() => db.sql(service(shipTo('合成收件人', 'abcdefgh', 'NULL')))).toThrow(/23514|VALIDATION_ERROR/)
    expect(() => db.sql(service(shipTo('合成收件人', '0123456789', "'合成超商'")))).toThrow(/23514|VALIDATION_ERROR/)
    expect(db.sql(`SELECT status, (SELECT count(*) FROM public.orders WHERE listing_id = l.id)
      FROM public.listings l WHERE id = '${listingId}';`)).toBe('ACTIVE|0')
  })

  it('[FR-012][BR-013][INT-ORD-03] 取消和重新上架保留舊快照，新單有獨立識別', () => {
    const { orderId, listingId, buyer, seller, bookId } = prepareOrder()
    const cancellation = `SELECT status FROM public.cancel_order_atomic('${orderId}', '${buyer}', clock_timestamp());`
    expect(db.sql(service(cancellation))).toBe('CANCELLED')
    expect(db.sql(`SELECT status FROM public.listings WHERE id = '${listingId}';`)).toBe('INACTIVE')
    db.sql(`UPDATE public.books SET title = '新題名' WHERE id = '${bookId}';`)
    const photo = db.sql(`SELECT storage_path FROM public.listing_photos WHERE listing_id = '${listingId}';`)
    const relist = JSON.stringify({ price: 200, conditionDescription: '新書況', photoPaths: [photo], photoDeclaration: true, inStockConfirmed: true })
    db.sql(service(`SELECT public.listing_relist('${seller}', '${listingId}', '${relist}'::jsonb);`))
    const newOrder = db.checkoutId(buyer, listingId)
    expect(newOrder).not.toBe(orderId)
    expect(db.sql(`SELECT status, closing_price, snapshot_book_title, snapshot_condition
      FROM public.orders WHERE listing_id = '${listingId}' ORDER BY created_at;`))
      .toBe('CANCELLED|100|合成書名|合成書況\nPENDING_SHIPMENT|200|新題名|新書況')
  })
})

describe('[FR-013][FR-014][NFR-002][INT-ORD-01] 出貨與取貨資料型別及一致性', () => {
  it('[FR-013][FR-014][BR-004][INT-ORD-01] RPC 回傳正式具名型別、正確物流且不含收件人個資', () => {
    const { seller, buyer, orderId } = prepareOrder()
    const ship = `public.ship_order_atomic('${orderId}', '${seller}', '宅配測試', 'TW-2026-001', clock_timestamp())`
    const shipped = JSON.parse(db.sql(service(`SELECT row_to_json(result) FROM ${ship} AS result;`)))
    expect(shipped).toMatchObject({
      id: orderId, status: 'SHIPPING', shipment_status: 'SHIPPED', shipment_order_id: orderId,
      shipping_method: '宅配測試', tracking_number: 'TW-2026-001', picked_up_at: null, confirm_deadline: null,
    })
    for (const column of ['recipient_name', 'recipient_phone', 'recipient_address', 'store_chain', 'store_name'])
      expect(shipped).not.toHaveProperty(column)

    const pickUp = `public.mark_order_picked_up_atomic('${orderId}', '${buyer}')`
    const pickedUp = JSON.parse(db.sql(service(`SELECT row_to_json(result) FROM ${pickUp} AS result;`)))
    expect(pickedUp).toMatchObject({
      status: 'PENDING_CONFIRMATION', shipment_status: 'DELIVERED', shipment_id: shipped.shipment_id,
      shipped_at: shipped.shipped_at, picked_up_at: expect.any(String), confirm_deadline: expect.any(String),
    })
    expect(db.sql(`SELECT extract(epoch FROM o.confirm_deadline - s.picked_up_at) = 72 * 3600, s.status, o.status
      FROM public.orders o JOIN public.shipments s ON s.order_id = o.id WHERE o.id = '${orderId}';`))
      .toBe('t|DELIVERED|PENDING_CONFIRMATION')
    expect(db.sql(`SELECT prorettype::regtype::text FROM pg_proc
      WHERE oid = 'public.mark_order_picked_up_atomic(uuid,uuid)'::regprocedure;`))
      .toBe('order_fulfillment_result')
  })

  it('[FR-014][NFR-002][INT-ORD-01] 缺物流列時原訂單狀態、期限和時間戳維持原值', () => {
    const { buyer, orderId } = prepareOrder()
    db.sql(`UPDATE public.orders SET status = 'SHIPPING' WHERE id = '${orderId}';`)
    const read = `SELECT status, confirm_deadline, updated_at FROM public.orders WHERE id = '${orderId}';`
    const before = db.sql(read)
    expect(() => db.sql(service(`SELECT public.mark_order_picked_up_atomic('${orderId}', '${buyer}');`)))
      .toThrow(/INTERNAL_ERROR:SHIPPED_SHIPMENT_MISSING/)
    expect(db.sql(read)).toBe(before)
  })
})

describe('[BR-011][NFR-009][INT-ORD-04] 訂單 RLS 與個資欄位', () => {
  it('[BR-011][NFR-009][INT-ORD-04] 買賣方與有效管理員可見安全欄位，舊 Session 不再可見私密訂單', () => {
    const { buyer, seller, orderId } = prepareOrder()
    const admin = db.member({ role: 'ADMIN' })
    const outsider = db.member()
    const safe = `SELECT id FROM public.orders WHERE id = '${orderId}';`
    const sensitive = `SELECT recipient_phone FROM public.orders WHERE id = '${orderId}';`
    for (const actor of [buyer, seller, admin]) {
      expect(db.sql(browser(safe, actor))).toBe(orderId)
      expect(() => db.sql(browser(sensitive, actor))).toThrow(/42501/)
    }
    expect(db.sql(browser(safe, outsider))).toBe('')
    expect(() => db.sql(browser(safe))).toThrow(/42501/)
    db.sql(`UPDATE public.users SET is_active = false WHERE id = '${seller}';
      UPDATE public.users SET is_active = false, deleted_at = clock_timestamp(), email = NULL WHERE id = '${buyer}';`)
    expect(db.sql(browser(safe, seller))).toBe('')
    expect(db.sql(browser(safe, buyer))).toBe('')
  })
})

describe('[BR-003][BR-004][NFR-002][INT-ORD-05] 截止及狀態重驗', () => {
  it('[BR-003][INT-ORD-05] 期內出貨在鎖等待跨界後仍以伺服器收件時間判定', async () => {
    const { seller, orderId } = prepareOrder()
    const receivedAt = db.sql(`UPDATE public.orders SET ship_deadline = clock_timestamp() + interval '2 seconds'
      WHERE id = '${orderId}' RETURNING ship_deadline - interval '1 millisecond';`)
    const [holder, shipment] = await db.contest(
      `SELECT id FROM public.orders WHERE id = '${orderId}' FOR UPDATE;`,
      `SELECT status FROM public.ship_order_atomic('${orderId}', '${seller}', '宅配', 'TW-WAIT', '${receivedAt}');`,
      () => delay(2200),
    )
    expect(holder.code).toBe(0)
    expect(shipment.code).toBe(0)
    expect(shipment.stdout.trim()).toBe('SHIPPING')
    expect(db.sql(`SELECT clock_timestamp() >= ship_deadline FROM public.orders WHERE id = '${orderId}';`)).toBe('t')
  })

  it('[BR-003][NFR-002][INT-ORD-05] 截止時拒絕，截止前受理但不能覆蓋已提交狀態', () => {
    const { seller, buyer, orderId } = prepareOrder()
    const deadline = `(SELECT ship_deadline FROM public.orders WHERE id = '${orderId}')`
    const ship = (receivedAt: string) =>
      `SELECT status FROM public.ship_order_atomic('${orderId}', '${seller}', '宅配', 'TW-01', ${receivedAt});`
    expect(() => db.sql(service(ship(deadline)))).toThrow(/DEADLINE_EXPIRED/)
    expect(() => db.sql(service(ship(deadline + " + interval '1 millisecond'")))).toThrow(/DEADLINE_EXPIRED/)
    expect(db.sql(service(ship(deadline + " - interval '1 millisecond'")))).toBe('SHIPPING')
    expect(() => db.sql(service(`SELECT public.cancel_order_atomic('${orderId}', '${buyer}', clock_timestamp());`)))
      .toThrow(/INVALID_STATE_TRANSITION/)
  })
})
