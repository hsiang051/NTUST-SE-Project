/**
 * [FR-012][NFR-008][UT-ORD-06] Minimal recipient PII validation for home delivery and convenience store checkout.
 * [FR-013][UT-ORD-09] Shipping method and mock tracking number validation plus order query/cancel schemas.
 */
import { describe, expect, it } from 'vitest'
import {
  CANCEL_REASON_MAX_LENGTH,
  ORDER_PAGE_SIZE_MAX,
  RECIPIENT_ADDRESS_MAX_LENGTH,
  RECIPIENT_NAME_MAX_LENGTH,
  RECIPIENT_PHONE_MAX_LENGTH,
  RECIPIENT_PHONE_MIN_LENGTH,
  SHIPPING_METHOD_MAX_LENGTH,
  STORE_CHAIN_MAX_LENGTH,
  STORE_NAME_MAX_LENGTH,
  TRACKING_NUMBER_MAX_LENGTH,
} from '#shared/constants/order'
import { ORDER_STATUSES } from '#shared/types/order'
import {
  CancelOrderSchema,
  CreateOrderSchema,
  ListOrdersQuerySchema,
  OrderIdParamSchema,
  ShipOrderSchema,
} from '#shared/schemas/order.schema'

const VALID_LISTING_ID = '55555555-5555-4555-8555-555555555555'
const VALID_ORDER_ID = '66666666-6666-4666-8666-666666666666'

function withoutKey(obj: Record<string, unknown>, omittedKey: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([key]) => key !== omittedKey))
}

function validHomeDeliveryInput(overrides: Record<string, unknown> = {}) {
  return {
    listingId: VALID_LISTING_ID,
    deliveryType: 'HOME_DELIVERY' as const,
    recipientName: '測試收件人',
    recipientPhone: '0000000',
    recipientAddress: '測試地址甲',
    ...overrides,
  }
}

function validConvenienceStoreInput(overrides: Record<string, unknown> = {}) {
  return {
    listingId: VALID_LISTING_ID,
    deliveryType: 'CONVENIENCE_STORE' as const,
    recipientName: '測試收件人',
    recipientPhone: '0000000',
    storeChain: '測試超商',
    storeName: '測試門市',
    ...overrides,
  }
}

describe('[FR-012][NFR-008][UT-ORD-06] 宅配及超商收件資料最小集合驗證', () => {
  it('[FR-012][NFR-008][UT-ORD-06] 宅配與超商取貨合法欄位及最小／最大端點皆修剪通過', () => {
    const minHome = CreateOrderSchema.safeParse(validHomeDeliveryInput({
      recipientName: ' 甲 ',
      recipientPhone: ` ${'0'.repeat(RECIPIENT_PHONE_MIN_LENGTH)} `,
      recipientAddress: ' 址 ',
    }))
    expect(minHome.success).toBe(true)
    if (minHome.success) {
      expect(minHome.data).toStrictEqual({
        listingId: VALID_LISTING_ID,
        deliveryType: 'HOME_DELIVERY',
        recipientName: '甲',
        recipientPhone: '0'.repeat(RECIPIENT_PHONE_MIN_LENGTH),
        recipientAddress: '址',
      })
    }

    const maxHome = CreateOrderSchema.safeParse(validHomeDeliveryInput({
      recipientName: '📘'.repeat(RECIPIENT_NAME_MAX_LENGTH),
      recipientPhone: '0'.repeat(RECIPIENT_PHONE_MAX_LENGTH),
      recipientAddress: '址'.repeat(RECIPIENT_ADDRESS_MAX_LENGTH),
    }))
    expect(maxHome.success).toBe(true)

    const minStore = CreateOrderSchema.safeParse(validConvenienceStoreInput({
      recipientName: ' 甲 ',
      recipientPhone: '+886-0000',
      storeChain: ' 超 ',
      storeName: ' 店 ',
    }))
    expect(minStore.success).toBe(true)
    if (minStore.success) {
      expect(minStore.data).toStrictEqual({
        listingId: VALID_LISTING_ID,
        deliveryType: 'CONVENIENCE_STORE',
        recipientName: '甲',
        recipientPhone: '+886-0000',
        storeChain: '超',
        storeName: '店',
      })
    }

    const maxStore = CreateOrderSchema.safeParse(validConvenienceStoreInput({
      recipientName: '名'.repeat(RECIPIENT_NAME_MAX_LENGTH),
      recipientPhone: `(${'0'.repeat(RECIPIENT_PHONE_MAX_LENGTH - 2)})`,
      storeChain: '📘'.repeat(STORE_CHAIN_MAX_LENGTH),
      storeName: '📘'.repeat(STORE_NAME_MAX_LENGTH),
    }))
    expect(maxStore.success).toBe(true)
  })

  it('[NFR-008][UT-ORD-06] 宅配與超商缺欄、全空白、超上限或電話格式錯誤一律拒絕並指向對應欄位', () => {
    const homeFailures: ReadonlyArray<[string, Record<string, unknown>]> = [
      ['listingId', validHomeDeliveryInput({ listingId: 'not-a-uuid' })],
      ['recipientName', withoutKey(validHomeDeliveryInput(), 'recipientName')],
      ['recipientName', validHomeDeliveryInput({ recipientName: '   ' })],
      ['recipientName', validHomeDeliveryInput({ recipientName: '名'.repeat(RECIPIENT_NAME_MAX_LENGTH + 1) })],
      ['recipientPhone', withoutKey(validHomeDeliveryInput(), 'recipientPhone')],
      ['recipientPhone', validHomeDeliveryInput({ recipientPhone: '0'.repeat(RECIPIENT_PHONE_MIN_LENGTH - 1) })],
      ['recipientPhone', validHomeDeliveryInput({ recipientPhone: '0'.repeat(RECIPIENT_PHONE_MAX_LENGTH + 1) })],
      ['recipientPhone', validHomeDeliveryInput({ recipientPhone: '0912abc678' })],
      ['recipientAddress', withoutKey(validHomeDeliveryInput(), 'recipientAddress')],
      ['recipientAddress', validHomeDeliveryInput({ recipientAddress: '   ' })],
      ['recipientAddress', validHomeDeliveryInput({ recipientAddress: '址'.repeat(RECIPIENT_ADDRESS_MAX_LENGTH + 1) })],
    ]

    for (const [field, payload] of homeFailures) {
      const parsed = CreateOrderSchema.safeParse(payload)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues.some(issue => issue.path[0] === field)).toBe(true)
      }
    }

    const storeFailures: ReadonlyArray<[string, Record<string, unknown>]> = [
      ['storeChain', withoutKey(validConvenienceStoreInput(), 'storeChain')],
      ['storeChain', validConvenienceStoreInput({ storeChain: '   ' })],
      ['storeChain', validConvenienceStoreInput({ storeChain: '超'.repeat(STORE_CHAIN_MAX_LENGTH + 1) })],
      ['storeName', withoutKey(validConvenienceStoreInput(), 'storeName')],
      ['storeName', validConvenienceStoreInput({ storeName: '   ' })],
      ['storeName', validConvenienceStoreInput({ storeName: '店'.repeat(STORE_NAME_MAX_LENGTH + 1) })],
    ]

    for (const [field, payload] of storeFailures) {
      const parsed = CreateOrderSchema.safeParse(payload)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues.some(issue => issue.path[0] === field)).toBe(true)
      }
    }
  })

  it('[NFR-008][UT-ORD-06] 混入另一配送方式欄位、身分證字號、生日或操作者欄位一律拒絕', () => {
    const disallowedPayloads: ReadonlyArray<Record<string, unknown>> = [
      validHomeDeliveryInput({ storeName: '測試門市' }),
      validHomeDeliveryInput({ storeChain: '測試超商', storeName: '測試門市' }),
      validConvenienceStoreInput({ recipientAddress: '測試地址甲' }),
      validHomeDeliveryInput({ idNumber: 'A123456789' }),
      validHomeDeliveryInput({ birthday: '2000-01-01' }),
      validConvenienceStoreInput({ idNumber: 'A123456789' }),
      validConvenienceStoreInput({ buyerId: VALID_LISTING_ID }),
      validHomeDeliveryInput({ deliveryType: 'PICKUP_AT_DOOR' }),
    ]

    for (const payload of disallowedPayloads) {
      expect(CreateOrderSchema.safeParse(payload).success).toBe(false)
    }
  })
})

describe('[FR-013][UT-ORD-09] 物流方式與模擬託運單號驗證，及訂單其他請求 Schema', () => {
  it('[FR-013][UT-ORD-09] 物流方式 1～50 字與單號 1～100 英數連字號修剪後通過', () => {
    const shortShip = ShipOrderSchema.safeParse({
      shippingMethod: ' 宅 ',
      trackingNumber: ' A ',
    })
    expect(shortShip.success).toBe(true)
    if (shortShip.success) {
      expect(shortShip.data).toStrictEqual({
        shippingMethod: '宅',
        trackingNumber: 'A',
      })
    }

    const standardShip = ShipOrderSchema.safeParse({
      shippingMethod: ` ${'配'.repeat(SHIPPING_METHOD_MAX_LENGTH)} `,
      trackingNumber: ' TW-2026-001 ',
    })
    expect(standardShip.success).toBe(true)
    if (standardShip.success) {
      expect(standardShip.data.trackingNumber).toBe('TW-2026-001')
    }

    const maxShip = ShipOrderSchema.safeParse({
      shippingMethod: '📘'.repeat(SHIPPING_METHOD_MAX_LENGTH),
      trackingNumber: 'A'.repeat(TRACKING_NUMBER_MAX_LENGTH),
    })
    expect(maxShip.success).toBe(true)
  })

  it('[FR-013][UT-ORD-09] 物流與單號缺漏、全空白、超長或含中文與特殊符號皆拒絕並標示對應欄位', () => {
    const fieldFailures: ReadonlyArray<[string, Record<string, unknown>]> = [
      ['shippingMethod', { trackingNumber: 'TW-2026-001' }],
      ['shippingMethod', { shippingMethod: '   ', trackingNumber: 'TW-2026-001' }],
      ['shippingMethod', { shippingMethod: '配'.repeat(SHIPPING_METHOD_MAX_LENGTH + 1), trackingNumber: 'TW-2026-001' }],
      ['trackingNumber', { shippingMethod: '宅配測試' }],
      ['trackingNumber', { shippingMethod: '宅配測試', trackingNumber: '   ' }],
      ['trackingNumber', { shippingMethod: '宅配測試', trackingNumber: 'A'.repeat(TRACKING_NUMBER_MAX_LENGTH + 1) }],
      ['trackingNumber', { shippingMethod: '宅配測試', trackingNumber: '中文單號123' }],
      ['trackingNumber', { shippingMethod: '宅配測試', trackingNumber: 'TW@2026' }],
      ['trackingNumber', { shippingMethod: '宅配測試', trackingNumber: 'TW 2026' }],
    ]

    for (const [field, payload] of fieldFailures) {
      const parsed = ShipOrderSchema.safeParse(payload)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues.some(issue => issue.path[0] === field)).toBe(true)
      }
    }

    expect(
      ShipOrderSchema.safeParse({
        shippingMethod: '宅配測試',
        trackingNumber: 'TW-2026-001',
        extra: true,
      }).success,
    ).toBe(false)
  })

  it('[FR-012][FR-016] OrderIdParamSchema、CancelOrderSchema 與 ListOrdersQuerySchema 邊界驗證', () => {
    expect(OrderIdParamSchema.safeParse({ id: VALID_ORDER_ID }).success).toBe(true)
    expect(OrderIdParamSchema.safeParse({ id: 'bad-id' }).success).toBe(false)

    expect(CancelOrderSchema.safeParse({}).success).toBe(true)
    const cancelWithReason = CancelOrderSchema.safeParse({ reason: ' 改買其他版本 ' })
    expect(cancelWithReason.success).toBe(true)
    if (cancelWithReason.success) {
      expect(cancelWithReason.data).toStrictEqual({ reason: '改買其他版本' })
    }
    expect(CancelOrderSchema.safeParse({ reason: '註'.repeat(CANCEL_REASON_MAX_LENGTH + 1) }).success).toBe(false)
    expect(CancelOrderSchema.safeParse({ actorId: VALID_ORDER_ID }).success).toBe(false)

    const defaultQuery = ListOrdersQuerySchema.safeParse({})
    expect(defaultQuery.success).toBe(true)
    if (defaultQuery.success) {
      expect(defaultQuery.data).toStrictEqual({ role: 'all', page: 1, pageSize: 20 })
    }

    for (const status of ORDER_STATUSES) {
      expect(
        ListOrdersQuerySchema.safeParse({ role: 'buyer', status, page: '2', pageSize: String(ORDER_PAGE_SIZE_MAX) }).success,
      ).toBe(true)
    }

    expect(ListOrdersQuerySchema.safeParse({ role: 'admin' }).success).toBe(false)
    expect(ListOrdersQuerySchema.safeParse({ page: 0 }).success).toBe(false)
    expect(ListOrdersQuerySchema.safeParse({ pageSize: ORDER_PAGE_SIZE_MAX + 1 }).success).toBe(false)
    expect(ListOrdersQuerySchema.safeParse({ buyerId: VALID_ORDER_ID }).success).toBe(false)
  })
})
