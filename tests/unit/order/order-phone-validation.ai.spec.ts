/**
 * [FR-012][NFR-008][UT-ORD-06] The checkout input rejects characters outside the phone alphabet.
 * [FR-012][NFR-008][UT-ORD-06] Unexpected checkout CHECK failures remain internal errors.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { CreateOrderSchema } from '#shared/schemas/order.schema'
import { createOrderRepository } from '#server/modules/order/order.repository'
import { toHttpError } from '#server/utils/http-error'

const homeDelivery = {
  listingId: '11111111-1111-4111-8111-111111111111',
  deliveryType: 'HOME_DELIVERY',
  recipientName: '測試收件人',
  recipientAddress: '測試地址',
} as const

const convenienceStore = {
  listingId: homeDelivery.listingId,
  deliveryType: 'CONVENIENCE_STORE',
  recipientName: homeDelivery.recipientName,
  storeChain: '測試超商',
  storeName: '測試門市',
} as const

describe('[FR-012][NFR-008][UT-ORD-06] 電話字元及 HTTP 驗證邊界', () => {
  it.each([
    ['U+FEFF 置中', '0123\uFEFF4567'],
    ['U+FEFF 在開頭', '\uFEFF01234567'],
    ['U+FEFF 在結尾', '01234567\uFEFF'],
    ['U+00A0 不換行空格', '0123\u00A04567'],
    ['U+2003 全寬空格', '0123\u20034567'],
    ['U+3000 表意空格', '\u300001234567'],
    ['Tab', '0123\t4567'],
    ['換行在結尾', '01234567\n'],
    ['全形數字', '０1234567'],
    ['ASCII 左斜線', '0123/4567'],
    ['少於 7 字', '012345'],
    ['多於 20 字', '012345678901234567890'],
  ])('[FR-012][NFR-008][UT-ORD-06] %s 的收件電話回 400 並指向電話欄位', (_label, recipientPhone) => {
    for (const fields of [homeDelivery, convenienceStore]) {
      const result = CreateOrderSchema.safeParse({ ...fields, recipientPhone })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(toHttpError(result.error, 'order-phone-test')).toMatchObject({
          statusCode: 400,
          body: { error: { code: 'VALIDATION_ERROR', details: { fields: ['recipientPhone'] } } },
        })
      }
    }
  })

  it.each([
    ['  0123456  ', '0123456'],
    ['01234567890123456789', '01234567890123456789'],
    [' +886 (2) 1234-5678 ', '+886 (2) 1234-5678'],
  ])('[FR-012][NFR-008][UT-ORD-06] 保留合法字元並修剪兩端的 ASCII 空格', (recipientPhone, expected) => {
    expect(CreateOrderSchema.parse({ ...homeDelivery, recipientPhone }).recipientPhone).toBe(expected)
  })

  it('[FR-012][NFR-008][UT-ORD-06] 與輸入驗證無關的 SQLSTATE 23514 仍回 500', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: '23514', message: 'new row violates check constraint "chk_orders_no_self_purchase"' },
    })
    const serviceClient = { rpc } as unknown as SupabaseClient
    const repository = createOrderRepository({
      getServiceRoleClient: () => serviceClient,
      getUserClient: async () => serviceClient,
    })
    const input = CreateOrderSchema.parse({ ...homeDelivery, recipientPhone: '01234567' })

    await expect(repository.createOrderAtomic({ buyerId: homeDelivery.listingId, input })).rejects.toMatchObject({
      httpStatus: 500,
      code: 'INTERNAL_ERROR',
    })
    expect(rpc).toHaveBeenCalledOnce()
  })
})
