/**
 * [FR-012][NFR-008][INT-ORD-03] Order input and PostgreSQL share the same phone contract.
 */
import { describe, expect, it } from 'vitest'
import { CreateOrderSchema } from '#shared/schemas/order.schema'
import { databaseBaseline, quote, service } from '../shared-infra/database-baseline.fixture'

const db = databaseBaseline()

function checkout() {
  const buyer = db.member()
  const seller = db.member()
  const { listingId } = db.listing(seller)
  const sql = (recipientPhone: string) => service(`SELECT recipient_phone FROM public.create_order_atomic(
    '${buyer}', '${listingId}', 'HOME_DELIVERY', '合成收件人', ${quote(recipientPhone)}, '合成地址'
  );`)
  return { listingId, sql }
}

describe('[FR-012][NFR-008][INT-ORD-03] 下單 Schema 與 PostgreSQL 電話約束', () => {
  it.each([
    ['0123456', '0123456'],
    ['01234567890123456789', '01234567890123456789'],
    ['  +886 (2) 1234-5678  ', '+886 (2) 1234-5678'],
  ])('[FR-012][NFR-008][INT-ORD-03] SQL 與 Schema 接受相同合法字元、端點並保留標點', (phone, expected) => {
    const { listingId, sql } = checkout()
    const form = { listingId, deliveryType: 'HOME_DELIVERY', recipientName: '合成收件人', recipientPhone: phone, recipientAddress: '合成地址' }
    expect(CreateOrderSchema.parse(form).recipientPhone).toBe(expected)
    expect(db.sql(sql(phone))).toBe(expected)
  })

  it.each([
    ['U+FEFF 置中', '0123\uFEFF4567'],
    ['U+FEFF 置首', '\uFEFF01234567'],
    ['U+FEFF 置尾', '01234567\uFEFF'],
    ['U+00A0', '0123\u00A04567'],
    ['U+2003', '0123\u20034567'],
    ['Tab 置中', '0123\t4567'],
    ['換行置尾', '01234567\n'],
    ['全形數字', '０1234567'],
    ['短於下限', '012345'],
    ['長於上限', '012345678901234567890'],
  ])('[FR-012][NFR-008][INT-ORD-03] %s 由 Schema 拒絕，直接呼叫 SQL 亦拒絕且不鎖刊登', (_label, phone) => {
    const { listingId, sql } = checkout()
    const form = { listingId, deliveryType: 'HOME_DELIVERY', recipientName: '合成收件人', recipientPhone: phone, recipientAddress: '合成地址' }
    expect.soft(CreateOrderSchema.safeParse(form).success).toBe(false)
    expect.soft(() => db.sql(sql(phone))).toThrow(/23514:.*orders_recipient_phone_check/)
    expect(db.sql(`SELECT l.status, count(o.id) FROM public.listings l
      LEFT JOIN public.orders o ON o.listing_id = l.id WHERE l.id = '${listingId}' GROUP BY l.status;`)).toBe('ACTIVE|0')
  })
})
