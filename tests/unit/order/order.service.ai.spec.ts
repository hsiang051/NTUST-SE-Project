/**
 * [FR-004][FR-012][UT-ORD-07] Self-purchase prohibition and buyer eligibility checks.
 * [FR-012][BR-002][NFR-003][UT-ORD-08] Concurrent checkout single-winner conflict handling.
 * [FR-013][BR-003][NFR-005][UT-ORD-10] Seller-only shipment before shipDeadline.
 * [FR-014][BR-004][NFR-005][UT-ORD-11] Buyer-only pickup transitioning to PENDING_CONFIRMATION.
 * [FR-015][BR-004][BR-005][BR-011][UT-ORD-12] Buyer receipt confirmation, deadline check, and seller PII masking.
 * [FR-016][BR-011][BR-013][UT-ORD-13] Unilateral cancellation while PENDING_SHIPMENT.
 * [FR-016][BR-013][NFR-002][UT-ORD-14] Reject manual cancellation after shipping starts.
 * [FR-012][BR-003][BR-012][UT-ORD-15] Snapshot immutability across catalog/setting updates.
 * [BR-011][NFR-005][NFR-009][UT-ORD-16] Reject third-party detail reads and mask completed seller PII.
 * [NFR-005][NFR-006][NFR-009][UT-ORD-17] Explicit admin recipient PII viewing delegates verified context to atomic audited RPC.
 * [FR-024][UT-ORD-18] Open-order detection for account deletion guard.
 * [FR-022][NFR-006][NFR-009][UT-ORD-20] Ordinary admin order detail stays masked without PII read or audit.
 */
import type { H3Event } from 'h3'
import { describe, expect, it, vi } from 'vitest'
import { AppError, ERROR_CODES } from '#shared/constants/error-codes'
import type { AuthContext } from '#shared/types/auth'
import type {
  BookSnapshotDto,
  CreateOrderInput,
  FulfilledOrderDetail,
  MaskedOrderDetail,
  OrderAfterSalesContext,
  OrderDetailDto,
  RecipientPiiDto,
  ShipmentDto,
} from '#shared/types/order'
import type { AuditLogService } from '#server/modules/shared-infra/audit-log.service'
import { SystemDeadlineClock } from '#server/modules/shared-infra/deadline-clock'
import type { OrderRepository, OrderRow } from '#server/modules/order/order.ports'
import { createOrderService } from '#server/modules/order/order.service'

const BUYER_ID = '11111111-1111-4111-8111-111111111111'
const SELLER_ID = '22222222-2222-4222-8222-222222222222'
const OTHER_USER_ID = '33333333-3333-4333-8333-333333333333'
const ADMIN_ID = '44444444-4444-4444-8444-444444444444'
const LISTING_ID = '55555555-5555-4555-8555-555555555555'
const ORDER_ID = '66666666-6666-4666-8666-666666666666'
const DISPUTE_ID = '77777777-7777-4777-8777-777777777777'
const SHIPMENT_ID = '88888888-8888-4888-8888-888888888888'

const CREATED_AT = '2026-12-12T00:00:00.000Z'
const SHIP_DEADLINE_D = '2026-12-15T00:00:00.000Z'
const PICKED_UP_AT = '2026-12-15T06:00:00.000Z'
const CONFIRM_DEADLINE_D = '2026-12-18T06:00:00.000Z'
const REVIEW_DEADLINE = '2027-01-01T06:00:00.000Z'

const MOCK_EVENT = {} as H3Event

function makeAuth(overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: BUYER_ID,
    email: 'buyer@example.test',
    role: 'MEMBER',
    isEmailVerified: true,
    isActive: true,
    ...overrides,
  }
}

function makeBookSnapshot(overrides: Partial<BookSnapshotDto> = {}): BookSnapshotDto {
  return {
    title: '軟體工程測試書',
    author: '作者甲',
    isbn: '9780804429573',
    publisher: '測試出版社',
    edition: '初版',
    category: 'COMPUTER_IT',
    coverUrl: 'https://example.test/cover.jpg',
    ...overrides,
  }
}

function makeHomePii(overrides: Partial<RecipientPiiDto> = {}): RecipientPiiDto {
  return {
    deliveryType: 'HOME_DELIVERY',
    recipientName: '測試收件人',
    recipientPhone: '0000000',
    recipientAddress: '測試地址甲',
    storeChain: null,
    storeName: null,
    ...overrides,
  }
}

function makeShipment(overrides: Partial<ShipmentDto> = {}): ShipmentDto {
  return {
    id: SHIPMENT_ID,
    orderId: ORDER_ID,
    shippingMethod: '宅配測試',
    trackingNumber: 'TW-2026-001',
    status: 'SHIPPED',
    shippedAt: '2026-12-13T10:00:00.000Z',
    pickedUpAt: null,
    ...overrides,
  }
}

function makeOrderRow(overrides: Partial<OrderRow> = {}): OrderRow {
  return {
    id: ORDER_ID,
    listingId: LISTING_ID,
    buyerId: BUYER_ID,
    sellerId: SELLER_ID,
    closingPrice: 250,
    bookSnapshot: makeBookSnapshot(),
    snapshotCondition: '書況有畫線',
    status: 'PENDING_SHIPMENT',
    deliveryType: 'HOME_DELIVERY',
    shipment: null,
    cancelledBy: null,
    cancelReason: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    shipDeadline: SHIP_DEADLINE_D,
    confirmDeadline: null,
    reviewDeadline: null,
    ...overrides,
  }
}

function makeOrderDetail(overrides: Partial<OrderDetailDto> = {}): OrderDetailDto {
  return {
    ...makeOrderRow(),
    recipientPii: makeHomePii(),
    isRecipientPiiMasked: false,
    ...overrides,
  }
}

function makeMaskedOrder(overrides: Partial<MaskedOrderDetail> = {}): MaskedOrderDetail {
  return {
    ...makeOrderRow(),
    recipientPii: null,
    isRecipientPiiMasked: true,
    ...overrides,
  }
}

function makeCreateInput(): CreateOrderInput {
  return {
    listingId: LISTING_ID,
    deliveryType: 'HOME_DELIVERY',
    recipientName: '測試收件人',
    recipientPhone: '0000000',
    recipientAddress: '測試地址甲',
  }
}

function setupService() {
  const repository: { [K in keyof OrderRepository]: ReturnType<typeof vi.fn<OrderRepository[K]>> } = {
    findListingForOrder: vi.fn<OrderRepository['findListingForOrder']>().mockResolvedValue({
      id: LISTING_ID,
      sellerId: SELLER_ID,
      status: 'ACTIVE',
    }),
    createOrderAtomic: vi.fn<OrderRepository['createOrderAtomic']>().mockResolvedValue(makeOrderDetail()),
    findOrderById: vi.fn<OrderRepository['findOrderById']>().mockResolvedValue(null),
    findOrderForMutation: vi.fn<OrderRepository['findOrderForMutation']>().mockResolvedValue(null),
    findOrdersByParticipant: vi.fn<OrderRepository['findOrdersByParticipant']>().mockResolvedValue({
      items: [],
      total: 0,
    }),
    shipOrderAtomic: vi.fn<OrderRepository['shipOrderAtomic']>().mockResolvedValue({
      ...makeOrderDetail({ status: 'SHIPPING' }),
      shipment: makeShipment({ status: 'SHIPPED' }),
    }),
    markPickedUpAtomic: vi.fn<OrderRepository['markPickedUpAtomic']>().mockResolvedValue({
      ...makeOrderDetail({ status: 'PENDING_CONFIRMATION', confirmDeadline: CONFIRM_DEADLINE_D }),
      shipment: makeShipment({ status: 'DELIVERED', pickedUpAt: PICKED_UP_AT }),
    }),
    confirmReceiptAtomic: vi.fn<OrderRepository['confirmReceiptAtomic']>().mockResolvedValue(
      makeOrderDetail({ status: 'COMPLETED', reviewDeadline: REVIEW_DEADLINE }),
    ),
    cancelOrderAtomic: vi.fn<OrderRepository['cancelOrderAtomic']>().mockResolvedValue(
      makeOrderDetail({ status: 'CANCELLED', cancelledBy: BUYER_ID }),
    ),
    findOrdersForAdmin: vi.fn<OrderRepository['findOrdersForAdmin']>().mockResolvedValue({
      items: [],
      total: 0,
    }),
    findMaskedOrderForAdmin: vi.fn<OrderRepository['findMaskedOrderForAdmin']>().mockResolvedValue(null),
    findRecipientPiiByOrderId: vi.fn<OrderRepository['findRecipientPiiByOrderId']>().mockResolvedValue(null),
    findRecipientPiiForAdmin: vi.fn<OrderRepository['findRecipientPiiForAdmin']>().mockResolvedValue(makeHomePii()),
    findOrderContextForAfterSales: vi.fn<OrderRepository['findOrderContextForAfterSales']>().mockResolvedValue(null),
    hasOpenOrdersForUser: vi.fn<OrderRepository['hasOpenOrdersForUser']>().mockResolvedValue(false),
  }

  const auditLog: { [K in keyof AuditLogService]: ReturnType<typeof vi.fn<AuditLogService['record']>> } = {
    record: vi.fn<AuditLogService['record']>().mockResolvedValue(undefined),
  }

  const clock = new SystemDeadlineClock()
  const service = createOrderService({ repository, clock, auditLog })

  return { service, repository, auditLog }
}

describe('[FR-004][FR-012][BR-002][BR-003][BR-012][NFR-003][UT-ORD-07][UT-ORD-08][UT-ORD-15] OrderService 建立訂單', () => {
  it('[FR-004][FR-012][UT-ORD-07] 同一帳號不可購買自己的在售刊登，回報 403 FORBIDDEN 且零建單呼叫', async () => {
    const { service, repository } = setupService()
    const sellerAsBuyer = makeAuth({ userId: SELLER_ID, email: 'seller@example.test' })

    repository.findListingForOrder.mockResolvedValueOnce({
      id: LISTING_ID,
      sellerId: SELLER_ID,
      status: 'ACTIVE',
    })

    await expect(service.createOrder(sellerAsBuyer, makeCreateInput())).rejects.toMatchObject({
      httpStatus: 403,
      code: ERROR_CODES.FORBIDDEN,
    })
    expect(repository.createOrderAtomic).not.toHaveBeenCalled()
  })

  it('[FR-012][UT-ORD-07] 停用或未驗證買家、不存在或非在售刊登一律拒絕並零建單呼叫', async () => {
    const { service, repository } = setupService()

    await expect(
      service.createOrder(makeAuth({ isActive: false }), makeCreateInput()),
    ).rejects.toMatchObject({ httpStatus: 403, code: ERROR_CODES.ACCOUNT_SUSPENDED })

    await expect(
      service.createOrder(makeAuth({ isEmailVerified: false }), makeCreateInput()),
    ).rejects.toMatchObject({ httpStatus: 403, code: ERROR_CODES.EMAIL_NOT_VERIFIED })

    repository.findListingForOrder.mockResolvedValueOnce(null)
    await expect(service.createOrder(makeAuth(), makeCreateInput())).rejects.toMatchObject({
      httpStatus: 404,
      code: ERROR_CODES.NOT_FOUND,
    })

    repository.findListingForOrder.mockResolvedValueOnce({
      id: LISTING_ID,
      sellerId: SELLER_ID,
      status: 'LOCKED',
    })
    await expect(service.createOrder(makeAuth(), makeCreateInput())).rejects.toMatchObject({
      httpStatus: 409,
      code: ERROR_CODES.LISTING_ALREADY_ORDERED,
      message: '此刊登已被下單，無法購買',
    })

    repository.findListingForOrder.mockResolvedValueOnce({
      id: LISTING_ID,
      sellerId: SELLER_ID,
      status: 'INACTIVE',
    })
    await expect(service.createOrder(makeAuth(), makeCreateInput())).rejects.toMatchObject({
      httpStatus: 409,
      code: ERROR_CODES.INVALID_STATE_TRANSITION,
    })

    expect(repository.createOrderAtomic).not.toHaveBeenCalled()
  })

  it('[FR-012][BR-002][NFR-003][UT-ORD-08] 並發搶購失敗回報 409 LISTING_ALREADY_ORDERED 與指定訊息且僅嘗試一次', async () => {
    const { service, repository } = setupService()

    repository.createOrderAtomic.mockRejectedValueOnce(
      new AppError(409, ERROR_CODES.LISTING_ALREADY_ORDERED, '此刊登已被下單，無法購買'),
    )

    await expect(service.createOrder(makeAuth(), makeCreateInput())).rejects.toMatchObject({
      httpStatus: 409,
      code: ERROR_CODES.LISTING_ALREADY_ORDERED,
      message: '此刊登已被下單，無法購買',
    })
    expect(repository.createOrderAtomic).toHaveBeenCalledTimes(1)
  })

  it('[FR-012][BR-003][BR-012][UT-ORD-15] 建單凍結七項書目快照、書況、成交價與出貨截止，之後異動即時資料不影響歷史訂單', async () => {
    const { service, repository } = setupService()
    const frozenSnapshot = makeBookSnapshot()
    const createdOrder = makeOrderDetail({
      closingPrice: 250,
      snapshotCondition: '書況有畫線',
      bookSnapshot: frozenSnapshot,
      createdAt: CREATED_AT,
      shipDeadline: SHIP_DEADLINE_D,
    })

    repository.createOrderAtomic.mockResolvedValueOnce(createdOrder)
    const created = await service.createOrder(makeAuth(), makeCreateInput())

    expect(created.closingPrice).toBe(250)
    expect(created.snapshotCondition).toBe('書況有畫線')
    expect(created.bookSnapshot).toStrictEqual(frozenSnapshot)
    expect(Date.parse(created.shipDeadline) - Date.parse(created.createdAt)).toBe(72 * 3_600_000)

    // Simulate subsequent changes to live catalog/listing/deadline settings
    repository.findListingForOrder.mockResolvedValue({
      id: LISTING_ID,
      sellerId: SELLER_ID,
      status: 'INACTIVE',
    })
    repository.findOrderById.mockResolvedValueOnce(
      makeOrderRow({
        closingPrice: 250,
        snapshotCondition: '書況有畫線',
        bookSnapshot: frozenSnapshot,
        createdAt: CREATED_AT,
        shipDeadline: SHIP_DEADLINE_D,
      }),
    )
    repository.findRecipientPiiByOrderId.mockResolvedValueOnce(makeHomePii())

    const historical = await service.getOrderDetail(makeAuth(), MOCK_EVENT, ORDER_ID)
    expect(historical.closingPrice).toBe(250)
    expect(historical.snapshotCondition).toBe('書況有畫線')
    expect(historical.bookSnapshot).toStrictEqual(frozenSnapshot)
    expect(historical.shipDeadline).toBe(SHIP_DEADLINE_D)
  })
})

describe('[FR-013][FR-014][FR-015][FR-016][BR-003][BR-004][BR-005][BR-011][BR-013][NFR-002][NFR-005][UT-ORD-10][UT-ORD-11][UT-ORD-12][UT-ORD-13][UT-ORD-14] 訂單履約與取消流程', () => {
  it('[FR-013][BR-003][NFR-005][UT-ORD-10] 僅賣家於 shipDeadline 前可出貨，滿期限與買家呼叫皆拒絕且零寫入', async () => {
    const { service, repository } = setupService()
    const seller = makeAuth({ userId: SELLER_ID, email: 'seller@example.test' })
    const buyer = makeAuth({ userId: BUYER_ID })
    const shipInput = { shippingMethod: '宅配測試', trackingNumber: 'TW-2026-001' }
    const deadlineMs = Date.parse(SHIP_DEADLINE_D)

    repository.findOrderForMutation.mockResolvedValue(makeOrderRow({ status: 'PENDING_SHIPMENT' }))

    await expect(
      service.markShipped(seller, ORDER_ID, shipInput, new Date(deadlineMs)),
    ).rejects.toMatchObject({ httpStatus: 422, code: ERROR_CODES.DEADLINE_EXPIRED })

    await expect(
      service.markShipped(seller, ORDER_ID, shipInput, new Date(deadlineMs + 1)),
    ).rejects.toMatchObject({ httpStatus: 422, code: ERROR_CODES.DEADLINE_EXPIRED })

    await expect(
      service.markShipped(buyer, ORDER_ID, shipInput, new Date(deadlineMs - 1)),
    ).rejects.toMatchObject({ httpStatus: 403, code: ERROR_CODES.FORBIDDEN })

    expect(repository.shipOrderAtomic).not.toHaveBeenCalled()

    const receivedAt = new Date(deadlineMs - 1)
    const shippedDetail: FulfilledOrderDetail = {
      ...makeOrderDetail({ status: 'SHIPPING' }),
      shipment: makeShipment({ status: 'SHIPPED' }),
    }
    repository.shipOrderAtomic.mockResolvedValueOnce(shippedDetail)

    const result = await service.markShipped(seller, ORDER_ID, shipInput, receivedAt)
    expect(result.status).toBe('SHIPPING')
    expect(result.shipment.status).toBe('SHIPPED')
    expect(repository.shipOrderAtomic).toHaveBeenCalledExactlyOnceWith(seller, {
      orderId: ORDER_ID,
      shippingMethod: shipInput.shippingMethod,
      trackingNumber: shipInput.trackingNumber,
      receivedAt,
    })
  })

  it('[FR-014][BR-004][NFR-005][UT-ORD-11] 僅買家可標記取貨並轉為 PENDING_CONFIRMATION，賣家呼叫回報 403', async () => {
    const { service, repository } = setupService()
    const buyer = makeAuth({ userId: BUYER_ID })
    const seller = makeAuth({ userId: SELLER_ID, email: 'seller@example.test' })

    repository.findOrderForMutation.mockResolvedValue(
      makeOrderRow({ status: 'SHIPPING', shipment: makeShipment({ status: 'SHIPPED' }) }),
    )

    const pickedUpDetail: FulfilledOrderDetail = {
      ...makeOrderDetail({ status: 'PENDING_CONFIRMATION', confirmDeadline: CONFIRM_DEADLINE_D }),
      shipment: makeShipment({ status: 'DELIVERED', pickedUpAt: PICKED_UP_AT }),
    }
    repository.markPickedUpAtomic.mockResolvedValueOnce(pickedUpDetail)

    const picked = await service.markPickedUp(buyer, ORDER_ID)
    expect(picked.status).toBe('PENDING_CONFIRMATION')
    expect(picked.shipment.status).toBe('DELIVERED')
    expect(Date.parse(picked.confirmDeadline!) - Date.parse(picked.shipment.pickedUpAt!)).toBe(72 * 3_600_000)

    await expect(service.markPickedUp(seller, ORDER_ID)).rejects.toMatchObject({
      httpStatus: 403,
      code: ERROR_CODES.FORBIDDEN,
    })
    expect(repository.markPickedUpAtomic).toHaveBeenCalledTimes(1)
  })

  it('[FR-015][BR-004][BR-005][BR-011][UT-ORD-12] 買家於 confirmDeadline 前確認收貨轉 COMPLETED 並遮罩賣家個資，滿期限拒絶', async () => {
    const { service, repository } = setupService()
    const buyer = makeAuth({ userId: BUYER_ID })
    const seller = makeAuth({ userId: SELLER_ID, email: 'seller@example.test' })
    const deadlineMs = Date.parse(CONFIRM_DEADLINE_D)

    repository.findOrderForMutation.mockResolvedValue(
      makeOrderRow({ status: 'PENDING_CONFIRMATION', confirmDeadline: CONFIRM_DEADLINE_D }),
    )

    await expect(
      service.confirmReceipt(buyer, ORDER_ID, new Date(deadlineMs)),
    ).rejects.toMatchObject({ httpStatus: 422, code: ERROR_CODES.DEADLINE_EXPIRED })
    expect(repository.confirmReceiptAtomic).not.toHaveBeenCalled()

    await expect(
      service.confirmReceipt(seller, ORDER_ID, new Date(deadlineMs - 1)),
    ).rejects.toMatchObject({ httpStatus: 403, code: ERROR_CODES.FORBIDDEN })
    expect(repository.confirmReceiptAtomic).not.toHaveBeenCalled()

    const completedAt = new Date(deadlineMs - 1)
    repository.confirmReceiptAtomic.mockResolvedValueOnce(
      makeOrderDetail({ status: 'COMPLETED', reviewDeadline: REVIEW_DEADLINE }),
    )
    const completed = await service.confirmReceipt(buyer, ORDER_ID, completedAt)
    expect(completed.status).toBe('COMPLETED')
    expect(repository.confirmReceiptAtomic).toHaveBeenCalledExactlyOnceWith({
      orderId: ORDER_ID,
      buyerId: BUYER_ID,
      receivedAt: completedAt,
    })

    // Seller reading the completed order sees masked recipientPii
    repository.findOrderById.mockResolvedValueOnce(
      makeOrderRow({ status: 'COMPLETED', reviewDeadline: REVIEW_DEADLINE }),
    )
    const sellerView = await service.getOrderDetail(seller, MOCK_EVENT, ORDER_ID)
    expect(sellerView.status).toBe('COMPLETED')
    expect(sellerView.isRecipientPiiMasked).toBe(true)
    expect(sellerView.recipientPii).toBeNull()
    expect(repository.findRecipientPiiByOrderId).not.toHaveBeenCalled()
  })

  it('[FR-016][BR-011][BR-013][UT-ORD-13] 待出貨且期限前買方或賣方皆可直接取消，保留快照且對賣家立即遮罩個資', async () => {
    const { service, repository } = setupService()
    const buyer = makeAuth({ userId: BUYER_ID })
    const seller = makeAuth({ userId: SELLER_ID, email: 'seller@example.test' })
    const beforeDeadline = new Date(Date.parse(SHIP_DEADLINE_D) - 1)

    repository.findOrderForMutation.mockResolvedValue(makeOrderRow({ status: 'PENDING_SHIPMENT' }))

    repository.cancelOrderAtomic.mockResolvedValueOnce(
      makeOrderDetail({
        status: 'CANCELLED',
        cancelledBy: BUYER_ID,
        cancelReason: '改買他書',
      }),
    )
    const buyerCancelled = await service.cancelOrder(buyer, ORDER_ID, { reason: '改買他書' }, beforeDeadline)
    expect(buyerCancelled.status).toBe('CANCELLED')
    expect(buyerCancelled.bookSnapshot).toStrictEqual(makeBookSnapshot())
    expect(buyerCancelled.recipientPii).toStrictEqual(makeHomePii())
    expect(buyerCancelled.isRecipientPiiMasked).toBe(false)

    repository.cancelOrderAtomic.mockResolvedValueOnce(
      makeOrderDetail({
        status: 'CANCELLED',
        cancelledBy: SELLER_ID,
      }),
    )
    const sellerCancelled = await service.cancelOrder(seller, ORDER_ID, {}, beforeDeadline)
    expect(sellerCancelled.status).toBe('CANCELLED')
    expect(sellerCancelled.bookSnapshot).toStrictEqual(makeBookSnapshot())
    expect(sellerCancelled.recipientPii).toBeNull()
    expect(sellerCancelled.isRecipientPiiMasked).toBe(true)
  })

  it('[FR-016][BR-013][NFR-002][UT-ORD-14] 進入 SHIPPING 或 PENDING_CONFIRMATION 後買賣雙方均禁止人工取消並回報 409', async () => {
    const { service, repository } = setupService()
    const buyer = makeAuth({ userId: BUYER_ID })
    const seller = makeAuth({ userId: SELLER_ID, email: 'seller@example.test' })
    const now = new Date('2026-12-13T12:00:00.000Z')

    for (const status of ['SHIPPING', 'PENDING_CONFIRMATION'] as const) {
      repository.findOrderForMutation.mockResolvedValueOnce(makeOrderRow({ status }))
      await expect(service.cancelOrder(buyer, ORDER_ID, {}, now)).rejects.toMatchObject({
        httpStatus: 409,
        code: ERROR_CODES.INVALID_STATE_TRANSITION,
      })

      repository.findOrderForMutation.mockResolvedValueOnce(makeOrderRow({ status }))
      await expect(service.cancelOrder(seller, ORDER_ID, {}, now)).rejects.toMatchObject({
        httpStatus: 409,
        code: ERROR_CODES.INVALID_STATE_TRANSITION,
      })
    }

    expect(repository.cancelOrderAtomic).not.toHaveBeenCalled()
  })
})

describe('[FR-022][FR-024][BR-011][NFR-005][NFR-006][NFR-009][UT-ORD-16][UT-ORD-17][UT-ORD-18][UT-ORD-20] 查詢授權、後台顯式個資稽核與跨模組契約', () => {
  it('[BR-011][NFR-005][NFR-009][UT-ORD-16] 第三人受 RLS 阻擋回 404，非參與者列縱深防禦回 403，已完成訂單僅對買家顯示個資、對賣家遮罩', async () => {
    const { service, repository } = setupService()
    const thirdParty = makeAuth({ userId: OTHER_USER_ID, email: 'other@example.test' })
    const admin = makeAuth({ userId: ADMIN_ID, email: 'admin@example.test', role: 'ADMIN' })
    const seller = makeAuth({ userId: SELLER_ID, email: 'seller@example.test' })
    const buyer = makeAuth({ userId: BUYER_ID })

    // Third-party member filtered out by User Client RLS receives null -> 404 NOT_FOUND
    repository.findOrderById.mockResolvedValueOnce(null)
    await expect(service.getOrderDetail(thirdParty, MOCK_EVENT, ORDER_ID)).rejects.toMatchObject({
      httpStatus: 404,
      code: ERROR_CODES.NOT_FOUND,
    })
    expect(repository.findRecipientPiiByOrderId).not.toHaveBeenCalled()

    // Defense-in-depth: non-participant row returned (e.g., admin via member endpoint) -> 403 FORBIDDEN
    repository.findOrderById.mockResolvedValueOnce(makeOrderRow({ status: 'COMPLETED' }))
    await expect(service.getOrderDetail(admin, MOCK_EVENT, ORDER_ID)).rejects.toMatchObject({
      httpStatus: 403,
      code: ERROR_CODES.FORBIDDEN,
    })
    expect(repository.findRecipientPiiByOrderId).not.toHaveBeenCalled()

    repository.findOrderById.mockResolvedValueOnce(makeOrderRow({ status: 'COMPLETED' }))
    const sellerDetail = await service.getOrderDetail(seller, MOCK_EVENT, ORDER_ID)
    expect(sellerDetail.isRecipientPiiMasked).toBe(true)
    expect(sellerDetail.recipientPii).toBeNull()
    expect(repository.findRecipientPiiByOrderId).not.toHaveBeenCalled()

    repository.findOrderById.mockResolvedValueOnce(makeOrderRow({ status: 'COMPLETED' }))
    const buyerPii = makeHomePii()
    repository.findRecipientPiiByOrderId.mockResolvedValueOnce(buyerPii)
    const buyerDetail = await service.getOrderDetail(buyer, MOCK_EVENT, ORDER_ID)
    expect(buyerDetail.isRecipientPiiMasked).toBe(false)
    expect(buyerDetail.recipientPii).toStrictEqual(buyerPii)
    expect(repository.findRecipientPiiByOrderId).toHaveBeenCalledExactlyOnceWith(buyer, ORDER_ID)
  })

  it('[NFR-005][NFR-006][NFR-009][UT-ORD-17] 管理員顯式查閱收件資訊須核對身分與情境，委派原子稽核 RPC 並防範錯誤洩漏個資', async () => {
    const { service, repository, auditLog } = setupService()
    const admin = makeAuth({ userId: ADMIN_ID, email: 'admin@example.test', role: 'ADMIN' })
    const member = makeAuth({ userId: OTHER_USER_ID, role: 'MEMBER' })
    const suspendedAdmin = makeAuth({ userId: ADMIN_ID, role: 'ADMIN', isActive: false })

    // Invalid admin / mismatched context must not call repository or append audit
    await expect(
      service.getRecipientPiiForAdmin(member, ORDER_ID, { context: 'ORDER', orderId: ORDER_ID }),
    ).rejects.toMatchObject({ httpStatus: 403, code: ERROR_CODES.FORBIDDEN })

    await expect(
      service.getRecipientPiiForAdmin(suspendedAdmin, ORDER_ID, { context: 'ORDER', orderId: ORDER_ID }),
    ).rejects.toMatchObject({ httpStatus: 403, code: ERROR_CODES.ACCOUNT_SUSPENDED })

    await expect(
      service.getRecipientPiiForAdmin(admin, ORDER_ID, {
        context: 'DISPUTE',
        orderId: LISTING_ID,
        disputeId: DISPUTE_ID,
      }),
    ).rejects.toMatchObject({ httpStatus: 404, code: ERROR_CODES.NOT_FOUND })

    await expect(
      service.getRecipientPiiForAdmin(admin, ORDER_ID, {
        context: 'DISPUTE',
        orderId: ORDER_ID,
        disputeId: '   ',
      }),
    ).rejects.toMatchObject({ httpStatus: 404, code: ERROR_CODES.NOT_FOUND })

    expect(repository.findRecipientPiiForAdmin).not.toHaveBeenCalled()
    expect(auditLog.record).not.toHaveBeenCalled()

    // Order context delegates verified ORDER context without duplicate service-level audit
    const pii = makeHomePii()
    const orderContext = { context: 'ORDER', orderId: ORDER_ID } as const
    repository.findRecipientPiiForAdmin.mockResolvedValueOnce(pii)
    const orderResult = await service.getRecipientPiiForAdmin(admin, ORDER_ID, orderContext)
    expect(orderResult).toStrictEqual(pii)
    expect(repository.findRecipientPiiForAdmin).toHaveBeenCalledExactlyOnceWith(admin, ORDER_ID, orderContext)
    expect(auditLog.record).not.toHaveBeenCalled()

    // Dispute context delegates verified DISPUTE context without duplicate service-level audit
    const disputeContext = { context: 'DISPUTE', orderId: ORDER_ID, disputeId: DISPUTE_ID } as const
    repository.findRecipientPiiForAdmin.mockResolvedValueOnce(pii)
    const disputeResult = await service.getRecipientPiiForAdmin(admin, ORDER_ID, disputeContext)
    expect(disputeResult).toStrictEqual(pii)
    expect(repository.findRecipientPiiForAdmin).toHaveBeenLastCalledWith(admin, ORDER_ID, disputeContext)
    expect(auditLog.record).not.toHaveBeenCalled()

    // Audit / RPC AppError 500 failure propagates without leaking PII
    repository.findRecipientPiiForAdmin.mockRejectedValueOnce(new AppError(500, ERROR_CODES.INTERNAL_ERROR))
    let caughtAppError: unknown
    try {
      await service.getRecipientPiiForAdmin(admin, ORDER_ID, orderContext)
    }
    catch (err) {
      caughtAppError = err
    }
    expect(caughtAppError).toMatchObject({ httpStatus: 500, code: ERROR_CODES.INTERNAL_ERROR })
    expect(JSON.stringify(caughtAppError)).not.toContain(pii.recipientPhone)
    expect(JSON.stringify(caughtAppError)).not.toContain(pii.recipientName)

    // Unexpected Error is normalized to AppError 500 INTERNAL_ERROR without leaking PII or message
    repository.findRecipientPiiForAdmin.mockRejectedValueOnce(
      new Error(`audit failed for ${pii.recipientName} ${pii.recipientPhone}`),
    )
    let caughtUnexpected: unknown
    try {
      await service.getRecipientPiiForAdmin(admin, ORDER_ID, orderContext)
    }
    catch (err) {
      caughtUnexpected = err
    }
    expect(caughtUnexpected).toBeInstanceOf(AppError)
    expect(caughtUnexpected).toMatchObject({ httpStatus: 500, code: ERROR_CODES.INTERNAL_ERROR })
    expect(JSON.stringify(caughtUnexpected)).not.toContain(pii.recipientPhone)
    expect(JSON.stringify(caughtUnexpected)).not.toContain(pii.recipientName)

    // OrderService works cleanly when optional auditLog dependency is omitted
    const serviceWithoutAudit = createOrderService({
      repository,
      clock: new SystemDeadlineClock(),
    })
    repository.findRecipientPiiForAdmin.mockResolvedValueOnce(pii)
    expect(await serviceWithoutAudit.getRecipientPiiForAdmin(admin, ORDER_ID, orderContext)).toStrictEqual(pii)
    expect(repository.findRecipientPiiForAdmin).toHaveBeenLastCalledWith(admin, ORDER_ID, orderContext)
  })

  it('[FR-022][NFR-006][NFR-009][UT-ORD-20] 普通後台詳情僅查詢安全欄位、固定遮罩且零稽核呼叫', async () => {
    const { service, repository, auditLog } = setupService()
    const admin = makeAuth({ userId: ADMIN_ID, email: 'admin@example.test', role: 'ADMIN' })
    const member = makeAuth({ userId: OTHER_USER_ID, role: 'MEMBER' })

    await expect(service.getOrderDetailForAdmin(member, ORDER_ID)).rejects.toMatchObject({
      httpStatus: 403,
      code: ERROR_CODES.FORBIDDEN,
    })

    repository.findMaskedOrderForAdmin.mockResolvedValueOnce(null)
    await expect(service.getOrderDetailForAdmin(admin, ORDER_ID)).rejects.toMatchObject({
      httpStatus: 404,
      code: ERROR_CODES.NOT_FOUND,
    })

    repository.findMaskedOrderForAdmin.mockResolvedValueOnce(makeMaskedOrder())
    const masked = await service.getOrderDetailForAdmin(admin, ORDER_ID)
    expect(masked.isRecipientPiiMasked).toBe(true)
    expect(masked.recipientPii).toBeNull()
    expect(repository.findRecipientPiiForAdmin).not.toHaveBeenCalled()
    expect(repository.findRecipientPiiByOrderId).not.toHaveBeenCalled()
    expect(auditLog.record).not.toHaveBeenCalled()
  })

  it('[FR-024][UT-ORD-18] 刪帳前判定未結訂單：四種非終態含 DISPUTED 回 true，僅終態或無單回 false', async () => {
    const { service, repository } = setupService()

    repository.hasOpenOrdersForUser.mockResolvedValueOnce(true)
    expect(await service.hasOpenOrdersForUser(BUYER_ID)).toBe(true)
    expect(repository.hasOpenOrdersForUser).toHaveBeenCalledWith(BUYER_ID, [
      'PENDING_SHIPMENT',
      'SHIPPING',
      'PENDING_CONFIRMATION',
      'DISPUTED',
    ])

    repository.hasOpenOrdersForUser.mockResolvedValueOnce(false)
    expect(await service.hasOpenOrdersForUser(SELLER_ID)).toBe(false)
  })

  it('[FR-012][FR-017][FR-022] listMyOrders、listOrdersForAdmin 與 getOrderContextForAfterSales 守衛與委派契約', async () => {
    const { service, repository } = setupService()
    const member = makeAuth({ userId: BUYER_ID, role: 'MEMBER' })
    const admin = makeAuth({ userId: ADMIN_ID, email: 'admin@example.test', role: 'ADMIN' })

    await service.listMyOrders(member, MOCK_EVENT, { role: 'all', page: 1, pageSize: 20 })
    expect(repository.findOrdersByParticipant).toHaveBeenCalledExactlyOnceWith(MOCK_EVENT, BUYER_ID, {
      role: 'all',
      page: 1,
      pageSize: 20,
    })

    await expect(service.listOrdersForAdmin(member, { page: 1, pageSize: 20 })).rejects.toMatchObject({
      httpStatus: 403,
      code: ERROR_CODES.FORBIDDEN,
    })
    await service.listOrdersForAdmin(admin, { page: 1, pageSize: 20 })
    expect(repository.findOrdersForAdmin).toHaveBeenCalledExactlyOnceWith(admin, { page: 1, pageSize: 20 })

    const afterSalesCtx: OrderAfterSalesContext = {
      orderId: ORDER_ID,
      listingId: LISTING_ID,
      buyerId: BUYER_ID,
      sellerId: SELLER_ID,
      status: 'PENDING_CONFIRMATION',
      confirmDeadline: CONFIRM_DEADLINE_D,
      reviewDeadline: null,
    }
    repository.findOrderContextForAfterSales.mockResolvedValueOnce(afterSalesCtx)
    expect(await service.getOrderContextForAfterSales(ORDER_ID)).toStrictEqual(afterSalesCtx)
  })
})
