/**
 * [BR-003][BR-004][BR-005][UT-ORD-03] Server receipt timestamp must be strictly earlier than stage deadline.
 * [BR-011][NFR-009][UT-ORD-04] Seller recipient PII visibility and masking by order status.
 * [NFR-009][UT-ORD-05] Buyer full status access vs third-party exclusion across all statuses.
 */
import { describe, expect, it, vi } from 'vitest'
import { AppError, ERROR_CODES } from '#shared/constants/error-codes'
import { ORDER_STATUSES, type OrderStatus, type RecipientPiiDto } from '#shared/types/order'
import { SystemDeadlineClock } from '#server/modules/shared-infra/deadline-clock'
import {
  OrderPolicy,
  assertWithinDeadline,
  canViewRecipientPii,
  maskRecipientPii,
} from '#server/modules/order/order.policy'

const BUYER_ID = '11111111-1111-4111-8111-111111111111'
const SELLER_ID = '22222222-2222-4222-8222-222222222222'
const OTHER_USER_ID = '33333333-3333-4333-8333-333333333333'

const DEADLINE_D = new Date('2026-12-15T12:00:00.000Z')

const HOME_DELIVERY_PII: RecipientPiiDto = {
  deliveryType: 'HOME_DELIVERY',
  recipientName: '測試收件人',
  recipientPhone: '0000000',
  recipientAddress: '測試地址甲',
  storeChain: null,
  storeName: null,
}

const CONVENIENCE_STORE_PII: RecipientPiiDto = {
  deliveryType: 'CONVENIENCE_STORE',
  recipientName: '測試收件人',
  recipientPhone: '0000000',
  recipientAddress: null,
  storeChain: '測試超商',
  storeName: '測試門市',
}

const SELLER_VISIBLE_STATUSES: readonly OrderStatus[] = [
  'PENDING_SHIPMENT',
  'SHIPPING',
  'PENDING_CONFIRMATION',
]

const SELLER_MASKED_STATUSES: readonly OrderStatus[] = [
  'DISPUTED',
  'COMPLETED',
  'CANCELLED',
]

describe('[BR-003][BR-004][BR-005][UT-ORD-03] 伺服器收件時間必須早於截止期限 D', () => {
  const clock = new SystemDeadlineClock()

  it.each(['SHIP', 'CONFIRM'] as const)(
    '[BR-003][BR-004][BR-005][UT-ORD-03] %s 階段於 D − 1 ms 通過期限檢核並呼叫注入的時鐘',
    (stage) => {
      const oneMsBefore = new Date(DEADLINE_D.getTime() - 1)
      const spyClock = {
        isBeforeDeadline: vi.fn((now: Date, deadline: Date) => clock.isBeforeDeadline(now, deadline)),
      }

      expect(() => assertWithinDeadline(spyClock, oneMsBefore, DEADLINE_D, stage)).not.toThrow()
      expect(spyClock.isBeforeDeadline).toHaveBeenCalledExactlyOnceWith(oneMsBefore, DEADLINE_D)
      expect(() => OrderPolicy.assertWithinDeadline(clock, oneMsBefore, DEADLINE_D, stage)).not.toThrow()
    },
  )

  it.each([
    ['SHIP', 0],
    ['SHIP', 1],
    ['CONFIRM', 0],
    ['CONFIRM', 1],
  ] as const)(
    '[BR-003][BR-004][BR-005][UT-ORD-03] %s 階段於 D + %i ms 拋出 422 DEADLINE_EXPIRED',
    (stage, offsetMs) => {
      const receivedAt = new Date(DEADLINE_D.getTime() + offsetMs)

      let caught: unknown
      try {
        assertWithinDeadline(clock, receivedAt, DEADLINE_D, stage)
      }
      catch (err) {
        caught = err
      }

      expect(caught).toBeInstanceOf(AppError)
      expect(caught).toMatchObject({
        httpStatus: 422,
        code: ERROR_CODES.DEADLINE_EXPIRED,
        details: { stage },
      })
    },
  )
})

describe('[BR-011][NFR-009][UT-ORD-04] 賣家收件資訊依訂單狀態遮罩', () => {
  it.each(SELLER_VISIBLE_STATUSES)(
    '[BR-011][NFR-009][UT-ORD-04] 賣家於 %s 狀態可見完整宅配與超商適用收件欄位',
    (status) => {
      const homeSubject = { buyerId: BUYER_ID, sellerId: SELLER_ID, status, recipientPii: HOME_DELIVERY_PII }
      const storeSubject = { buyerId: BUYER_ID, sellerId: SELLER_ID, status, recipientPii: CONVENIENCE_STORE_PII }

      expect(canViewRecipientPii('SELLER', SELLER_ID, homeSubject)).toBe(true)
      expect(OrderPolicy.canViewRecipientPii('SELLER', SELLER_ID, storeSubject)).toBe(true)

      expect(maskRecipientPii('SELLER', SELLER_ID, homeSubject)).toStrictEqual(HOME_DELIVERY_PII)
      expect(OrderPolicy.maskRecipientPii('SELLER', SELLER_ID, storeSubject)).toStrictEqual(CONVENIENCE_STORE_PII)

      // Inapplicable delivery fields are coerced to null even if polluted in raw row
      const pollutedHome = maskRecipientPii('SELLER', SELLER_ID, {
        ...homeSubject,
        recipientPii: { ...HOME_DELIVERY_PII, storeChain: '測試超商', storeName: '測試門市' },
      })
      expect(pollutedHome).toStrictEqual(HOME_DELIVERY_PII)

      const pollutedStore = maskRecipientPii('SELLER', SELLER_ID, {
        ...storeSubject,
        recipientPii: { ...CONVENIENCE_STORE_PII, recipientAddress: '測試地址甲' },
      })
      expect(pollutedStore).toStrictEqual(CONVENIENCE_STORE_PII)
    },
  )

  it.each(SELLER_MASKED_STATUSES)(
    '[BR-011][NFR-009][UT-ORD-04] 賣家於 %s 狀態完全遮罩收件資訊（回傳 null）',
    (status) => {
      const subject = { buyerId: BUYER_ID, sellerId: SELLER_ID, status, recipientPii: HOME_DELIVERY_PII }

      expect(canViewRecipientPii('SELLER', SELLER_ID, subject)).toBe(false)
      expect(maskRecipientPii('SELLER', SELLER_ID, subject)).toBeNull()
    },
  )

  it('[BR-011][NFR-009][UT-ORD-04] 非該單賣家帳號或原始個資為 null 時回傳 null', () => {
    expect(
      canViewRecipientPii('SELLER', OTHER_USER_ID, {
        buyerId: BUYER_ID,
        sellerId: SELLER_ID,
        status: 'PENDING_SHIPMENT',
      }),
    ).toBe(false)
    expect(
      maskRecipientPii('SELLER', OTHER_USER_ID, {
        buyerId: BUYER_ID,
        sellerId: SELLER_ID,
        status: 'PENDING_SHIPMENT',
        recipientPii: HOME_DELIVERY_PII,
      }),
    ).toBeNull()
    expect(
      maskRecipientPii('SELLER', SELLER_ID, {
        buyerId: BUYER_ID,
        sellerId: SELLER_ID,
        status: 'PENDING_SHIPMENT',
        recipientPii: null,
      }),
    ).toBeNull()
  })
})

describe('[NFR-009][UT-ORD-05] 買家本人與無關會員之收件資訊查閱權', () => {
  it.each(ORDER_STATUSES)(
    '[NFR-009][UT-ORD-05] 買家本人於 %s 狀態皆可查閱適用收件資訊（六狀態全 true）',
    (status) => {
      const subject = { buyerId: BUYER_ID, sellerId: SELLER_ID, status, recipientPii: HOME_DELIVERY_PII }

      expect(canViewRecipientPii('BUYER', BUYER_ID, subject)).toBe(true)
      expect(maskRecipientPii('BUYER', BUYER_ID, subject)).toStrictEqual(HOME_DELIVERY_PII)
    },
  )

  it.each(ORDER_STATUSES)(
    '[NFR-009][UT-ORD-05] 第三人及非該單買家於 %s 狀態一律拒絕（六狀態全 false / null）',
    (status) => {
      const subject = { buyerId: BUYER_ID, sellerId: SELLER_ID, status, recipientPii: HOME_DELIVERY_PII }

      expect(canViewRecipientPii('OTHER', OTHER_USER_ID, subject)).toBe(false)
      expect(maskRecipientPii('OTHER', OTHER_USER_ID, subject)).toBeNull()

      expect(canViewRecipientPii('BUYER', OTHER_USER_ID, subject)).toBe(false)
      expect(maskRecipientPii('BUYER', OTHER_USER_ID, subject)).toBeNull()
    },
  )
})
