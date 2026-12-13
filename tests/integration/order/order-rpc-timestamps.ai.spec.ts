/**
 * [FR-013][NFR-002][INT-ORD-01] ship_order_atomic records post-lock wall-clock timestamps.
 * [FR-016][BR-013][NFR-002][INT-ORD-03] cancel_order_atomic records post-lock wall-clock timestamps.
 */
import { describe, expect, it } from 'vitest'
import { databaseBaseline, quote } from '../shared-infra/database-baseline.fixture'

const db = databaseBaseline()

function prepareOrder() {
  const seller = db.member()
  const buyer = db.member()
  const { listingId } = db.listing(seller)
  const orderId = db.checkoutId(buyer, listingId)
  return { seller, buyer, listingId, orderId }
}

describe('[FR-013][FR-016][BR-013][NFR-002][INT-ORD-01][INT-ORD-03] 出貨與取消 RPC 取鎖後時間戳', () => {
  it('[FR-013][NFR-002][INT-ORD-01] ship_order_atomic 等待鎖後寫入的 shipped_at 與 orders.updated_at 不可早於等待期間已提交時間', async () => {
    const { seller, orderId } = prepareOrder()
    let earlierOrderUpdatedAt = ''

    const [holder, shipping] = await db.contest(
      `SELECT id FROM public.users WHERE id = '${seller}' FOR UPDATE;`,
      `SELECT status FROM public.ship_order_atomic('${orderId}', '${seller}', '宅配測試', 'TW-LOCK-SHIP', clock_timestamp());`,
      async () => {
        // The shipping transaction is already open and blocked on its seller row while this timestamp commits.
        earlierOrderUpdatedAt = db.sql(
          `UPDATE public.orders SET updated_at = clock_timestamp() WHERE id = '${orderId}' RETURNING updated_at;`,
        )
      },
    )

    expect(holder.code).toBe(0)
    expect(shipping.code).toBe(0)
    expect(shipping.stdout.trim()).toBe('SHIPPING')
    expect.soft(db.sql(`SELECT s.shipped_at > ${quote(earlierOrderUpdatedAt)}::timestamptz
      FROM public.shipments s WHERE s.order_id = '${orderId}';`)).toBe('t')
    expect.soft(db.sql(`SELECT o.updated_at > ${quote(earlierOrderUpdatedAt)}::timestamptz
      FROM public.orders o WHERE o.id = '${orderId}';`)).toBe('t')
    expect.soft(db.sql(`SELECT s.shipped_at = o.updated_at
      FROM public.orders o JOIN public.shipments s ON s.order_id = o.id WHERE o.id = '${orderId}';`)).toBe('t')
  })

  it('[FR-016][BR-013][NFR-002][INT-ORD-03] cancel_order_atomic 等待鎖後寫入的 orders.updated_at 與 listings.updated_at 不可早於等待期間已提交時間', async () => {
    const { buyer, listingId, orderId } = prepareOrder()
    let earlierOrderUpdatedAt = ''
    let earlierListingUpdatedAt = ''

    const [holder, cancellation] = await db.contest(
      `SELECT id FROM public.users WHERE id = '${buyer}' FOR UPDATE;`,
      `SELECT status FROM public.cancel_order_atomic('${orderId}', '${buyer}', clock_timestamp(), '等鎖取消');`,
      async () => {
        // The cancellation transaction is already open and blocked on its actor row while these timestamps commit.
        earlierOrderUpdatedAt = db.sql(
          `UPDATE public.orders SET updated_at = clock_timestamp() WHERE id = '${orderId}' RETURNING updated_at;`,
        )
        earlierListingUpdatedAt = db.sql(
          `UPDATE public.listings SET updated_at = clock_timestamp() WHERE id = '${listingId}' RETURNING updated_at;`,
        )
      },
    )

    expect(holder.code).toBe(0)
    expect(cancellation.code).toBe(0)
    expect(cancellation.stdout.trim()).toBe('CANCELLED')
    expect.soft(db.sql(`SELECT o.updated_at > ${quote(earlierOrderUpdatedAt)}::timestamptz
      FROM public.orders o WHERE o.id = '${orderId}';`)).toBe('t')
    expect.soft(db.sql(`SELECT l.updated_at > ${quote(earlierListingUpdatedAt)}::timestamptz
      FROM public.listings l WHERE l.id = '${listingId}';`)).toBe('t')
    expect.soft(db.sql(`SELECT o.updated_at = l.updated_at
      FROM public.orders o JOIN public.listings l ON l.id = o.listing_id WHERE o.id = '${orderId}';`)).toBe('t')
  })
})
