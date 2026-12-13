/**
 * [FR-012][BR-002][BR-012][NFR-003][NFR-005][NFR-008][INT-ORD-02][INT-ORD-03] Checkout route handler, guards, schema, conflict handling, and response headers.
 * [FR-013][FR-014][FR-015][FR-016][BR-003][BR-004][BR-011][BR-013][NFR-002][NFR-005][NFR-009][INT-ORD-01][INT-ORD-04][INT-ORD-05] Order query, dynamic PII masking, fulfillment, cancellation, deadline gates, and error sanitization.
 * Exercises real Nitro route handlers, auth guards, Zod schemas, OrderService, and sendHttpError with an injected test OrderRepository; live PostgreSQL concurrency, RLS, and RPC constraints are verified in the database integration specs.
 */
import type { AuthContext } from '#shared/types/auth'
import type {
  BookSnapshotDto,
  DeliveryType,
  FulfilledOrderDetail,
  OrderDetailDto,
  OrderStatus,
  OrderSummaryDto,
  RecipientPiiDto,
  ShipmentDto,
} from '#shared/types/order'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError, ERROR_CODES, ERROR_MESSAGES } from '#shared/constants/error-codes'
import { SystemDeadlineClock } from '~~/server/modules/shared-infra/deadline-clock'
import type { OrderRepository, OrderRow } from '~~/server/modules/order/order.ports'

const { getInfra, createOrderRepository } = vi.hoisted(() => ({
  getInfra: vi.fn(),
  createOrderRepository: vi.fn(),
}))

vi.mock('~~/server/modules/shared-infra/container', () => ({ getInfra }))
vi.mock('~~/server/modules/order/order.repository', () => ({ createOrderRepository }))

const BUYER_ID = '11111111-1111-4111-8111-111111111111'
const SELLER_ID = '22222222-2222-4222-8222-222222222222'
const OUTSIDER_ID = '33333333-3333-4333-8333-333333333333'
const LISTING_ID = '55555555-5555-4555-8555-555555555555'
const ORDER_ID = '66666666-6666-4666-8666-666666666666'
const SHIPMENT_ID = '88888888-8888-4888-8888-888888888888'
const REQUEST_ID = 'req_order_route_test'

const CREATED_AT = '2026-12-12T00:00:00.000Z'
const BEFORE_SHIP_DEADLINE = new Date('2026-12-14T23:59:59.000Z')
const AT_SHIP_DEADLINE = new Date('2026-12-15T00:00:00.000Z')
const SHIP_DEADLINE = '2026-12-15T00:00:00.000Z'
const SHIPPED_AT = '2026-12-13T10:00:00.000Z'
const PICKED_UP_AT = '2026-12-15T06:00:00.000Z'
const BEFORE_CONFIRM_DEADLINE = new Date('2026-12-18T05:59:59.000Z')
const AT_CONFIRM_DEADLINE = new Date('2026-12-18T06:00:00.000Z')
const CONFIRM_DEADLINE = '2026-12-18T06:00:00.000Z'
const REVIEW_DEADLINE = '2027-01-01T06:00:00.000Z'

const buyer: AuthContext = {
  userId: BUYER_ID,
  email: 'buyer@example.test',
  role: 'MEMBER',
  isEmailVerified: true,
  isActive: true,
}
const seller: AuthContext = { ...buyer, userId: SELLER_ID, email: 'seller@example.test' }
const outsider: AuthContext = { ...buyer, userId: OUTSIDER_ID, email: 'outsider@example.test' }
const unverifiedBuyer: AuthContext = { ...buyer, isEmailVerified: false }
const suspendedBuyer: AuthContext = { ...buyer, isActive: false }

const readBodyMock = vi.fn()
const getQueryMock = vi.fn()
const getRouterParamMock = vi.fn()
const setResponseStatusMock = vi.fn()
const setResponseHeaderMock = vi.fn()

let postOrder: typeof import('~~/server/api/orders/index.post').default
let getOrders: typeof import('~~/server/api/orders/index.get').default
let getOrderDetail: typeof import('~~/server/api/orders/[id]/index.get').default
let postShip: typeof import('~~/server/api/orders/[id]/ship.post').default
let postPickup: typeof import('~~/server/api/orders/[id]/pickup.post').default
let postConfirm: typeof import('~~/server/api/orders/[id]/confirm.post').default
let postCancel: typeof import('~~/server/api/orders/[id]/cancel.post').default

let repository: { [K in keyof OrderRepository]: ReturnType<typeof vi.fn<OrderRepository[K]>> }

function makeBookSnapshot(): BookSnapshotDto {
  return {
    title: '軟體工程測試書',
    author: '作者甲',
    isbn: '9780804429573',
    publisher: '測試出版社',
    edition: '初版',
    category: 'COMPUTER_IT',
    coverUrl: 'https://example.test/cover.jpg',
  }
}

function makeRecipientPii(deliveryType: DeliveryType = 'HOME_DELIVERY'): RecipientPiiDto {
  if (deliveryType === 'HOME_DELIVERY') {
    return {
      deliveryType: 'HOME_DELIVERY',
      recipientName: '測試收件人',
      recipientPhone: '0000000',
      recipientAddress: '測試地址甲',
      storeChain: null,
      storeName: null,
    }
  }
  return {
    deliveryType: 'CONVENIENCE_STORE',
    recipientName: '測試收件人',
    recipientPhone: '0000000',
    recipientAddress: null,
    storeChain: '測試超商',
    storeName: '測試門市',
  }
}

function makeShipment(status: 'SHIPPED' | 'DELIVERED' = 'SHIPPED'): ShipmentDto {
  return {
    id: SHIPMENT_ID,
    orderId: ORDER_ID,
    shippingMethod: '宅配測試',
    trackingNumber: 'TW-2026-001',
    status,
    shippedAt: SHIPPED_AT,
    pickedUpAt: status === 'DELIVERED' ? PICKED_UP_AT : null,
  }
}

function makeOrderRow(overrides: Partial<OrderRow> = {}): OrderRow {
  const status = overrides.status ?? 'PENDING_SHIPMENT'
  return {
    id: ORDER_ID,
    listingId: LISTING_ID,
    buyerId: BUYER_ID,
    sellerId: SELLER_ID,
    closingPrice: 250,
    bookSnapshot: makeBookSnapshot(),
    snapshotCondition: '書況良好',
    status,
    deliveryType: overrides.deliveryType ?? 'HOME_DELIVERY',
    shipment: status === 'PENDING_SHIPMENT' || status === 'CANCELLED'
      ? null
      : makeShipment(status === 'SHIPPING' ? 'SHIPPED' : 'DELIVERED'),
    cancelledBy: status === 'CANCELLED' ? BUYER_ID : null,
    cancelReason: status === 'CANCELLED' ? '改變心意' : null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    shipDeadline: SHIP_DEADLINE,
    confirmDeadline: status === 'PENDING_CONFIRMATION' || status === 'COMPLETED' || status === 'DISPUTED'
      ? CONFIRM_DEADLINE
      : null,
    reviewDeadline: status === 'COMPLETED' ? REVIEW_DEADLINE : null,
    ...overrides,
  }
}

function makeOrderDetail(
  deliveryType: DeliveryType = 'HOME_DELIVERY',
  overrides: Partial<OrderDetailDto> = {},
): OrderDetailDto {
  const row = makeOrderRow({ deliveryType, ...overrides })
  return {
    ...row,
    recipientPii: overrides.recipientPii !== undefined ? overrides.recipientPii : makeRecipientPii(deliveryType),
    isRecipientPiiMasked: overrides.isRecipientPiiMasked ?? false,
  }
}

function makeOrderSummary(): OrderSummaryDto {
  return {
    id: ORDER_ID,
    listingId: LISTING_ID,
    buyerId: BUYER_ID,
    sellerId: SELLER_ID,
    closingPrice: 250,
    bookSnapshot: makeBookSnapshot(),
    status: 'SHIPPING',
    deliveryType: 'HOME_DELIVERY',
    createdAt: CREATED_AT,
    updatedAt: SHIPPED_AT,
    shipDeadline: SHIP_DEADLINE,
    confirmDeadline: null,
    reviewDeadline: null,
  }
}

function createMockRepository() {
  return {
    findListingForOrder: vi.fn<OrderRepository['findListingForOrder']>().mockResolvedValue({
      id: LISTING_ID,
      sellerId: SELLER_ID,
      status: 'ACTIVE',
    }),
    createOrderAtomic: vi.fn<OrderRepository['createOrderAtomic']>().mockResolvedValue(makeOrderDetail()),
    findOrderById: vi.fn<OrderRepository['findOrderById']>().mockResolvedValue(makeOrderRow()),
    findOrderForMutation: vi.fn<OrderRepository['findOrderForMutation']>().mockResolvedValue(makeOrderRow()),
    findOrdersByParticipant: vi.fn<OrderRepository['findOrdersByParticipant']>().mockResolvedValue({
      items: [makeOrderSummary()],
      total: 1,
    }),
    shipOrderAtomic: vi.fn<OrderRepository['shipOrderAtomic']>().mockResolvedValue({
      ...makeOrderDetail('HOME_DELIVERY', { status: 'SHIPPING' }),
      shipment: makeShipment('SHIPPED'),
    } as FulfilledOrderDetail),
    markPickedUpAtomic: vi.fn<OrderRepository['markPickedUpAtomic']>().mockResolvedValue({
      ...makeOrderDetail('HOME_DELIVERY', { status: 'PENDING_CONFIRMATION', confirmDeadline: CONFIRM_DEADLINE }),
      shipment: makeShipment('DELIVERED'),
    } as FulfilledOrderDetail),
    confirmReceiptAtomic: vi.fn<OrderRepository['confirmReceiptAtomic']>().mockResolvedValue(
      makeOrderDetail('HOME_DELIVERY', { status: 'COMPLETED', reviewDeadline: REVIEW_DEADLINE }),
    ),
    cancelOrderAtomic: vi.fn<OrderRepository['cancelOrderAtomic']>().mockResolvedValue(
      makeOrderDetail('HOME_DELIVERY', { status: 'CANCELLED', cancelledBy: BUYER_ID }),
    ),
    findOrdersForAdmin: vi.fn<OrderRepository['findOrdersForAdmin']>(),
    findMaskedOrderForAdmin: vi.fn<OrderRepository['findMaskedOrderForAdmin']>(),
    findRecipientPiiByOrderId: vi.fn<OrderRepository['findRecipientPiiByOrderId']>().mockResolvedValue(makeRecipientPii()),
    findRecipientPiiForAdmin: vi.fn<OrderRepository['findRecipientPiiForAdmin']>(),
    findOrderContextForAfterSales: vi.fn<OrderRepository['findOrderContextForAfterSales']>(),
    hasOpenOrdersForUser: vi.fn<OrderRepository['hasOpenOrdersForUser']>(),
  }
}

// Supply the verified, request-local context. Authorization guards and Zod validation still run for real.
function makeEvent(auth: AuthContext | null, receivedAt = BEFORE_SHIP_DEADLINE) {
  return {
    context: {
      auth,
      requestId: REQUEST_ID,
      receivedAt,
    },
  } as Parameters<typeof postOrder>[0]
}

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', <T>(handler: T) => handler)
  vi.stubGlobal('readBody', readBodyMock)
  vi.stubGlobal('getQuery', getQueryMock)
  vi.stubGlobal('getRouterParam', getRouterParamMock)
  vi.stubGlobal('setResponseStatus', setResponseStatusMock)
  vi.stubGlobal('setResponseHeader', setResponseHeaderMock)

  postOrder = (await import('~~/server/api/orders/index.post')).default
  getOrders = (await import('~~/server/api/orders/index.get')).default
  getOrderDetail = (await import('~~/server/api/orders/[id]/index.get')).default
  postShip = (await import('~~/server/api/orders/[id]/ship.post')).default
  postPickup = (await import('~~/server/api/orders/[id]/pickup.post')).default
  postConfirm = (await import('~~/server/api/orders/[id]/confirm.post')).default
  postCancel = (await import('~~/server/api/orders/[id]/cancel.post')).default
})

beforeEach(() => {
  vi.resetAllMocks()
  repository = createMockRepository()
  getInfra.mockResolvedValue({
    clients: {},
    clock: new SystemDeadlineClock(),
  })
  createOrderRepository.mockReturnValue(repository)
  getRouterParamMock.mockReturnValue(ORDER_ID)
  getQueryMock.mockReturnValue({})
  readBodyMock.mockResolvedValue({})
})

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('[FR-012][BR-002][BR-012][NFR-003][NFR-005][NFR-008][INT-ORD-02][INT-ORD-03] POST /api/orders', () => {
  const validHomeBody = {
    listingId: LISTING_ID,
    deliveryType: 'HOME_DELIVERY',
    recipientName: '測試收件人',
    recipientPhone: '0000000',
    recipientAddress: '測試地址甲',
  }
  const validStoreBody = {
    listingId: LISTING_ID,
    deliveryType: 'CONVENIENCE_STORE',
    recipientName: '測試收件人',
    recipientPhone: '0000000',
    storeChain: '測試超商',
    storeName: '測試門市',
  }

  it.each([
    { label: '匿名訪客', auth: null, body: validHomeBody, http: 401, code: ERROR_CODES.UNAUTHORIZED },
    { label: '未驗證 Email', auth: unverifiedBuyer, body: validHomeBody, http: 403, code: ERROR_CODES.EMAIL_NOT_VERIFIED },
    { label: '停用帳號', auth: suspendedBuyer, body: validHomeBody, http: 403, code: ERROR_CODES.ACCOUNT_SUSPENDED },
    { label: '賣家自購', auth: seller, body: validHomeBody, http: 403, code: ERROR_CODES.FORBIDDEN },
  ])('[FR-012][NFR-005][INT-ORD-03] 拒絕$label下單並回傳 $http $code', async ({ auth, body, http, code }) => {
    readBodyMock.mockResolvedValueOnce(body)
    const event = makeEvent(auth)
    const response = await postOrder(event)

    expect(response).toMatchObject({ error: { code, requestId: REQUEST_ID } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(event, http)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(event, 'Cache-Control', 'private, no-store')
    expect(repository.createOrderAtomic).not.toHaveBeenCalled()
  })

  it.each([
    { label: '多餘敏感欄位 idNumber', body: { ...validHomeBody, idNumber: 'A123456789' } },
    { label: '宅配混入超商欄位', body: { ...validHomeBody, storeChain: '測試超商' } },
    { label: '超商缺少門市名稱', body: { ...validHomeBody, deliveryType: 'CONVENIENCE_STORE', storeChain: '測試超商', recipientAddress: undefined } },
  ])('[FR-012][NFR-008][INT-ORD-03] 拒絕跨類或額外個資欄位（$label）回 400', async ({ body }) => {
    readBodyMock.mockResolvedValueOnce(body)
    const event = makeEvent(buyer)
    const response = await postOrder(event)

    expect(response).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR, requestId: REQUEST_ID } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(event, 400)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(event, 'Cache-Control', 'private, no-store')
    expect(repository.createOrderAtomic).not.toHaveBeenCalled()
  })

  it('[FR-012][NFR-008][INT-ORD-03] 畸形 JSON Body 回傳 400 VALIDATION_ERROR', async () => {
    readBodyMock.mockRejectedValueOnce(new Error('Unexpected token in JSON'))
    const event = makeEvent(buyer)
    const response = await postOrder(event)

    expect(response).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR, requestId: REQUEST_ID } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(event, 400)
    expect(repository.createOrderAtomic).not.toHaveBeenCalled()
  })

  it.each([
    { deliveryType: 'HOME_DELIVERY' as const, body: validHomeBody },
    { deliveryType: 'CONVENIENCE_STORE' as const, body: validStoreBody },
  ])('[FR-012][BR-012][NFR-008][INT-ORD-03] 合法 $deliveryType 下單回傳 201 Created 與私密不快取標頭', async ({ deliveryType, body }) => {
    const expectedDto = makeOrderDetail(deliveryType)
    readBodyMock.mockResolvedValueOnce(body)
    repository.createOrderAtomic.mockResolvedValueOnce(expectedDto)

    const event = makeEvent(buyer)
    const response = await postOrder(event)

    expect(response).toStrictEqual(expectedDto)
    expect(setResponseStatusMock).toHaveBeenCalledWith(event, 201)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(event, 'Cache-Control', 'private, no-store')
    expect(repository.createOrderAtomic).toHaveBeenCalledExactlyOnceWith({
      buyerId: BUYER_ID,
      input: body,
    })
  })

  it('[FR-012][BR-002][NFR-003][INT-ORD-02] 並發競爭失敗與非 ACTIVE 刊登皆回 409', async () => {
    readBodyMock.mockResolvedValueOnce(validHomeBody)
    repository.createOrderAtomic.mockRejectedValueOnce(
      new AppError(409, ERROR_CODES.LISTING_ALREADY_ORDERED, '此刊登已被下單，無法購買'),
    )
    const raceEvent = makeEvent(buyer)
    const raceResponse = await postOrder(raceEvent)

    expect(raceResponse).toMatchObject({
      error: {
        code: ERROR_CODES.LISTING_ALREADY_ORDERED,
        message: '此刊登已被下單，無法購買',
        requestId: REQUEST_ID,
      },
    })
    expect(setResponseStatusMock).toHaveBeenCalledWith(raceEvent, 409)

    readBodyMock.mockResolvedValueOnce(validHomeBody)
    repository.findListingForOrder.mockResolvedValueOnce({
      id: LISTING_ID,
      sellerId: SELLER_ID,
      status: 'INACTIVE',
    })
    const inactiveEvent = makeEvent(buyer)
    const inactiveResponse = await postOrder(inactiveEvent)

    expect(inactiveResponse).toMatchObject({
      error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, requestId: REQUEST_ID },
    })
    expect(setResponseStatusMock).toHaveBeenCalledWith(inactiveEvent, 409)
  })
})

describe('[FR-012][FR-013][FR-014][FR-015][FR-016][NFR-005][NFR-009][INT-ORD-04] GET /api/orders', () => {
  it.each([
    { label: '匿名訪客', auth: null, http: 401, code: ERROR_CODES.UNAUTHORIZED },
    { label: '停用帳號', auth: suspendedBuyer, http: 403, code: ERROR_CODES.ACCOUNT_SUSPENDED },
  ])('[NFR-005][INT-ORD-04] 拒絕$label讀取列表', async ({ auth, http, code }) => {
    const event = makeEvent(auth)
    const response = await getOrders(event)

    expect(response).toMatchObject({ error: { code, requestId: REQUEST_ID } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(event, http)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(event, 'Cache-Control', 'private, no-store')
    expect(repository.findOrdersByParticipant).not.toHaveBeenCalled()
  })

  it.each([
    { role: 'admin' },
    { status: 'UNKNOWN' },
    { role: ['buyer', 'seller'] },
    { unexpected: '1' },
  ])('[NFR-005][INT-ORD-04] 拒絕非法查詢參數 %j 回 400', async (query) => {
    getQueryMock.mockReturnValueOnce(query)
    const event = makeEvent(buyer)
    const response = await getOrders(event)

    expect(response).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR, requestId: REQUEST_ID } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(event, 400)
    expect(repository.findOrdersByParticipant).not.toHaveBeenCalled()
  })

  it('[NFR-009][INT-ORD-04] 預設與篩選查詢僅回傳無個資之列表摘要並設定 no-store', async () => {
    const defaultEvent = makeEvent(buyer)
    const defaultPage = await getOrders(defaultEvent)

    expect(repository.findOrdersByParticipant).toHaveBeenCalledWith(defaultEvent, BUYER_ID, {
      role: 'all',
      page: 1,
      pageSize: 20,
    })
    expect(setResponseStatusMock).toHaveBeenCalledWith(defaultEvent, 200)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(defaultEvent, 'Cache-Control', 'private, no-store')
    expect(defaultPage).toStrictEqual({ items: [makeOrderSummary()], total: 1 })

    const serialized = JSON.stringify(defaultPage)
    for (const piiKey of ['recipientPii', 'recipientName', 'recipientPhone', 'recipientAddress', 'storeChain', 'storeName']) {
      expect(serialized).not.toContain(piiKey)
    }

    getQueryMock.mockReturnValueOnce({ role: 'seller', status: 'SHIPPING', page: '2', pageSize: '10' })
    const filteredEvent = makeEvent(seller)
    await getOrders(filteredEvent)
    expect(repository.findOrdersByParticipant).toHaveBeenLastCalledWith(filteredEvent, SELLER_ID, {
      role: 'seller',
      status: 'SHIPPING',
      page: 2,
      pageSize: 10,
    })
  })
})

describe('[BR-011][NFR-005][NFR-009][INT-ORD-04] GET /api/orders/:id', () => {
  it('[NFR-005][INT-ORD-04] 拒絕未登入、停用、無效 UUID、第三人查無列（404）與非參與者（403）', async () => {
    const anonEvent = makeEvent(null)
    expect(await getOrderDetail(anonEvent)).toMatchObject({ error: { code: ERROR_CODES.UNAUTHORIZED } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(anonEvent, 401)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(anonEvent, 'Cache-Control', 'private, no-store')

    const suspendedEvent = makeEvent(suspendedBuyer)
    expect(await getOrderDetail(suspendedEvent)).toMatchObject({ error: { code: ERROR_CODES.ACCOUNT_SUSPENDED } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(suspendedEvent, 403)

    getRouterParamMock.mockReturnValueOnce('not-a-uuid')
    const invalidIdEvent = makeEvent(buyer)
    expect(await getOrderDetail(invalidIdEvent)).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(invalidIdEvent, 400)

    repository.findOrderById.mockResolvedValueOnce(null)
    const outsiderEvent = makeEvent(outsider)
    expect(await getOrderDetail(outsiderEvent)).toMatchObject({ error: { code: ERROR_CODES.NOT_FOUND } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(outsiderEvent, 404)

    repository.findOrderById.mockResolvedValueOnce(makeOrderRow())
    const defenseEvent = makeEvent(outsider)
    expect(await getOrderDetail(defenseEvent)).toMatchObject({ error: { code: ERROR_CODES.FORBIDDEN } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(defenseEvent, 403)
    expect(repository.findRecipientPiiByOrderId).not.toHaveBeenCalled()
  })

  const matrixCases = (['PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION', 'DISPUTED', 'COMPLETED', 'CANCELLED'] as const satisfies readonly OrderStatus[])
    .flatMap(status =>
      (['HOME_DELIVERY', 'CONVENIENCE_STORE'] as const satisfies readonly DeliveryType[])
        .map(deliveryType => ({
          status,
          deliveryType,
          sellerVisible: status === 'PENDING_SHIPMENT' || status === 'SHIPPING' || status === 'PENDING_CONFIRMATION',
        })),
    )

  it.each(matrixCases)(
    '[BR-011][NFR-009][INT-ORD-04] 動態遮罩矩陣 $status × $deliveryType（買家全可見、賣家依狀態遮罩）',
    async ({ status, deliveryType, sellerVisible }) => {
      const pii = makeRecipientPii(deliveryType)
      const orderRow = makeOrderRow({ status, deliveryType })

      repository.findOrderById.mockResolvedValueOnce(orderRow)
      repository.findRecipientPiiByOrderId.mockResolvedValueOnce(pii)
      const buyerEvent = makeEvent(buyer)
      const buyerResult = await getOrderDetail(buyerEvent)
      expect(buyerResult).toMatchObject({
        id: ORDER_ID,
        status,
        deliveryType,
        recipientPii: pii,
        isRecipientPiiMasked: false,
      })
      expect(setResponseStatusMock).toHaveBeenCalledWith(buyerEvent, 200)
      expect(setResponseHeaderMock).toHaveBeenCalledWith(buyerEvent, 'Cache-Control', 'private, no-store')
      expect(repository.findRecipientPiiByOrderId).toHaveBeenCalledExactlyOnceWith(buyer, ORDER_ID)

      repository.findRecipientPiiByOrderId.mockClear()
      repository.findOrderById.mockResolvedValueOnce(orderRow)
      if (sellerVisible) {
        repository.findRecipientPiiByOrderId.mockResolvedValueOnce(pii)
      }
      const sellerEvent = makeEvent(seller)
      const sellerResult = await getOrderDetail(sellerEvent)
      expect(sellerResult).toMatchObject({
        id: ORDER_ID,
        status,
        deliveryType,
        recipientPii: sellerVisible ? pii : null,
        isRecipientPiiMasked: !sellerVisible,
      })
      if (sellerVisible) {
        expect(repository.findRecipientPiiByOrderId).toHaveBeenCalledExactlyOnceWith(seller, ORDER_ID)
      }
      else {
        expect(repository.findRecipientPiiByOrderId).not.toHaveBeenCalled()
      }
    },
  )
})

describe('[FR-013][BR-003][NFR-002][NFR-005][INT-ORD-01][INT-ORD-04][INT-ORD-05] POST /api/orders/:id/ship', () => {
  const validShipBody = { shippingMethod: '宅配測試', trackingNumber: 'TW-2026-001' }

  it('[FR-013][NFR-005][INT-ORD-04] 驗證未登入、停用、非法 UUID、非法 Body、買家與第三人拒絕（403）', async () => {
    expect(await postShip(makeEvent(null))).toMatchObject({ error: { code: ERROR_CODES.UNAUTHORIZED } })
    expect(await postShip(makeEvent(suspendedBuyer))).toMatchObject({ error: { code: ERROR_CODES.ACCOUNT_SUSPENDED } })

    getRouterParamMock.mockReturnValueOnce('bad-uuid')
    readBodyMock.mockResolvedValueOnce(validShipBody)
    expect(await postShip(makeEvent(seller))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    readBodyMock.mockResolvedValueOnce({ shippingMethod: '   ', trackingNumber: 'TW-2026-001' })
    expect(await postShip(makeEvent(seller))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    readBodyMock.mockResolvedValueOnce({ shippingMethod: '宅配測試', trackingNumber: '中文@單號' })
    expect(await postShip(makeEvent(seller))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    readBodyMock.mockRejectedValueOnce(new Error('Invalid JSON'))
    expect(await postShip(makeEvent(seller))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    readBodyMock.mockResolvedValueOnce(validShipBody)
    expect(await postShip(makeEvent(buyer))).toMatchObject({ error: { code: ERROR_CODES.FORBIDDEN } })

    readBodyMock.mockResolvedValueOnce(validShipBody)
    expect(await postShip(makeEvent(outsider))).toMatchObject({ error: { code: ERROR_CODES.FORBIDDEN } })
    expect(repository.shipOrderAtomic).not.toHaveBeenCalled()
  })

  it('[FR-013][BR-003][NFR-002][INT-ORD-01][INT-ORD-05] 賣家於期限前出貨成功（傳遞 receivedAt）；滿期限 422、已出貨 409', async () => {
    readBodyMock.mockResolvedValueOnce(validShipBody)
    const okEvent = makeEvent(seller, BEFORE_SHIP_DEADLINE)
    const shipped = await postShip(okEvent)

    expect(shipped).toMatchObject({
      id: ORDER_ID,
      status: 'SHIPPING',
      shipment: { status: 'SHIPPED', shippingMethod: '宅配測試', trackingNumber: 'TW-2026-001' },
    })
    expect(setResponseStatusMock).toHaveBeenCalledWith(okEvent, 200)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(okEvent, 'Cache-Control', 'private, no-store')
    expect(repository.shipOrderAtomic).toHaveBeenCalledExactlyOnceWith(seller, {
      orderId: ORDER_ID,
      shippingMethod: '宅配測試',
      trackingNumber: 'TW-2026-001',
      receivedAt: BEFORE_SHIP_DEADLINE,
    })

    readBodyMock.mockResolvedValueOnce(validShipBody)
    const expiredEvent = makeEvent(seller, AT_SHIP_DEADLINE)
    expect(await postShip(expiredEvent)).toMatchObject({ error: { code: ERROR_CODES.DEADLINE_EXPIRED } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(expiredEvent, 422)

    repository.findOrderForMutation.mockResolvedValueOnce(makeOrderRow({ status: 'SHIPPING' }))
    readBodyMock.mockResolvedValueOnce(validShipBody)
    const conflictEvent = makeEvent(seller, BEFORE_SHIP_DEADLINE)
    expect(await postShip(conflictEvent)).toMatchObject({ error: { code: ERROR_CODES.INVALID_STATE_TRANSITION } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(conflictEvent, 409)
  })
})

describe('[FR-014][BR-004][NFR-002][NFR-005][INT-ORD-01][INT-ORD-04] POST /api/orders/:id/pickup', () => {
  it('[FR-014][NFR-005][INT-ORD-04] 僅買家於 SHIPPING 可取貨；匿名、停用、無效 ID、賣家與第三人皆拒，缺物流 500 脫敏', async () => {
    expect(await postPickup(makeEvent(null))).toMatchObject({ error: { code: ERROR_CODES.UNAUTHORIZED } })
    expect(await postPickup(makeEvent(suspendedBuyer))).toMatchObject({ error: { code: ERROR_CODES.ACCOUNT_SUSPENDED } })

    getRouterParamMock.mockReturnValueOnce('bad-uuid')
    expect(await postPickup(makeEvent(buyer))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    repository.findOrderForMutation.mockResolvedValue(makeOrderRow({ status: 'SHIPPING' }))
    expect(await postPickup(makeEvent(seller))).toMatchObject({ error: { code: ERROR_CODES.FORBIDDEN } })
    expect(await postPickup(makeEvent(outsider))).toMatchObject({ error: { code: ERROR_CODES.FORBIDDEN } })
    expect(repository.markPickedUpAtomic).not.toHaveBeenCalled()

    const okEvent = makeEvent(buyer)
    const pickedUp = await postPickup(okEvent)
    expect(pickedUp).toMatchObject({
      id: ORDER_ID,
      status: 'PENDING_CONFIRMATION',
      confirmDeadline: CONFIRM_DEADLINE,
      shipment: { status: 'DELIVERED', pickedUpAt: PICKED_UP_AT },
    })
    expect(setResponseStatusMock).toHaveBeenCalledWith(okEvent, 200)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(okEvent, 'Cache-Control', 'private, no-store')
    expect(repository.markPickedUpAtomic).toHaveBeenCalledExactlyOnceWith(buyer, ORDER_ID)

    repository.markPickedUpAtomic.mockRejectedValueOnce(new Error('SHIPPED_SHIPMENT_MISSING secret_db_token'))
    const errEvent = makeEvent(buyer)
    const errBody = await postPickup(errEvent)
    expect(errBody).toStrictEqual({
      error: {
        code: ERROR_CODES.INTERNAL_ERROR,
        message: ERROR_MESSAGES.INTERNAL_ERROR,
        details: null,
        requestId: REQUEST_ID,
      },
    })
    expect(setResponseStatusMock).toHaveBeenCalledWith(errEvent, 500)
    expect(JSON.stringify(errBody)).not.toContain('secret_db_token')
  })
})

describe('[FR-015][BR-004][BR-011][NFR-002][NFR-005][INT-ORD-04][INT-ORD-05] POST /api/orders/:id/confirm', () => {
  it('[FR-015][BR-004][NFR-005][INT-ORD-04][INT-ORD-05] 僅買家於確認期限前可確認收貨並傳遞 receivedAt；滿期限 422', async () => {
    expect(await postConfirm(makeEvent(null))).toMatchObject({ error: { code: ERROR_CODES.UNAUTHORIZED } })
    expect(await postConfirm(makeEvent(suspendedBuyer))).toMatchObject({ error: { code: ERROR_CODES.ACCOUNT_SUSPENDED } })

    getRouterParamMock.mockReturnValueOnce('bad-uuid')
    expect(await postConfirm(makeEvent(buyer))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    repository.findOrderForMutation.mockResolvedValue(
      makeOrderRow({ status: 'PENDING_CONFIRMATION', confirmDeadline: CONFIRM_DEADLINE }),
    )
    expect(await postConfirm(makeEvent(seller, BEFORE_CONFIRM_DEADLINE))).toMatchObject({
      error: { code: ERROR_CODES.FORBIDDEN },
    })
    expect(await postConfirm(makeEvent(outsider, BEFORE_CONFIRM_DEADLINE))).toMatchObject({
      error: { code: ERROR_CODES.FORBIDDEN },
    })
    expect(repository.confirmReceiptAtomic).not.toHaveBeenCalled()

    const okEvent = makeEvent(buyer, BEFORE_CONFIRM_DEADLINE)
    const confirmed = await postConfirm(okEvent)
    expect(confirmed).toMatchObject({
      id: ORDER_ID,
      status: 'COMPLETED',
      reviewDeadline: REVIEW_DEADLINE,
    })
    expect(setResponseStatusMock).toHaveBeenCalledWith(okEvent, 200)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(okEvent, 'Cache-Control', 'private, no-store')
    expect(repository.confirmReceiptAtomic).toHaveBeenCalledExactlyOnceWith({
      orderId: ORDER_ID,
      buyerId: BUYER_ID,
      receivedAt: BEFORE_CONFIRM_DEADLINE,
    })

    const expiredEvent = makeEvent(buyer, AT_CONFIRM_DEADLINE)
    expect(await postConfirm(expiredEvent)).toMatchObject({ error: { code: ERROR_CODES.DEADLINE_EXPIRED } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(expiredEvent, 422)
  })
})

describe('[FR-016][BR-003][BR-011][BR-013][NFR-002][NFR-005][INT-ORD-04][INT-ORD-05] POST /api/orders/:id/cancel', () => {
  it('[FR-016][NFR-005][INT-ORD-04] 驗證未登入、停用、非法 ID、第三人 403 與異常 Body 400', async () => {
    expect(await postCancel(makeEvent(null))).toMatchObject({ error: { code: ERROR_CODES.UNAUTHORIZED } })
    expect(await postCancel(makeEvent(suspendedBuyer))).toMatchObject({ error: { code: ERROR_CODES.ACCOUNT_SUSPENDED } })

    getRouterParamMock.mockReturnValueOnce('bad-uuid')
    expect(await postCancel(makeEvent(buyer))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    readBodyMock.mockRejectedValueOnce(new Error('Malformed JSON'))
    expect(await postCancel(makeEvent(buyer))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    readBodyMock.mockResolvedValueOnce({ reason: 'ok', extra: true })
    expect(await postCancel(makeEvent(buyer))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    readBodyMock.mockResolvedValueOnce({})
    expect(await postCancel(makeEvent(outsider))).toMatchObject({ error: { code: ERROR_CODES.FORBIDDEN } })
    expect(repository.cancelOrderAtomic).not.toHaveBeenCalled()
  })

  it('[FR-016][BR-011][BR-013][INT-ORD-04] 接受空 Body、{} 與帶原因取消；賣家取消後立即遮罩收件個資', async () => {
    readBodyMock.mockResolvedValueOnce(undefined)
    const emptyBodyEvent = makeEvent(buyer, BEFORE_SHIP_DEADLINE)
    const emptyRes = await postCancel(emptyBodyEvent)
    expect(emptyRes).toMatchObject({ id: ORDER_ID, status: 'CANCELLED', recipientPii: makeRecipientPii(), isRecipientPiiMasked: false })
    expect(setResponseStatusMock).toHaveBeenCalledWith(emptyBodyEvent, 200)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(emptyBodyEvent, 'Cache-Control', 'private, no-store')
    expect(repository.cancelOrderAtomic).toHaveBeenLastCalledWith({
      orderId: ORDER_ID,
      actorId: BUYER_ID,
      receivedAt: BEFORE_SHIP_DEADLINE,
      reason: undefined,
    })

    readBodyMock.mockResolvedValueOnce({})
    await postCancel(makeEvent(buyer, BEFORE_SHIP_DEADLINE))
    expect(repository.cancelOrderAtomic).toHaveBeenLastCalledWith({
      orderId: ORDER_ID,
      actorId: BUYER_ID,
      receivedAt: BEFORE_SHIP_DEADLINE,
      reason: undefined,
    })

    readBodyMock.mockResolvedValueOnce({ reason: '  改變心意  ' })
    const sellerEvent = makeEvent(seller, BEFORE_SHIP_DEADLINE)
    const sellerCancelled = await postCancel(sellerEvent)
    expect(sellerCancelled).toMatchObject({
      id: ORDER_ID,
      status: 'CANCELLED',
      recipientPii: null,
      isRecipientPiiMasked: true,
    })
    expect(repository.cancelOrderAtomic).toHaveBeenLastCalledWith({
      orderId: ORDER_ID,
      actorId: SELLER_ID,
      receivedAt: BEFORE_SHIP_DEADLINE,
      reason: '改變心意',
    })
  })

  it('[FR-016][BR-003][NFR-002][INT-ORD-05] SHIPPING 後拒絕取消回 409；滿出貨期限回 422', async () => {
    repository.findOrderForMutation.mockResolvedValueOnce(makeOrderRow({ status: 'SHIPPING' }))
    readBodyMock.mockResolvedValueOnce({})
    const shippedEvent = makeEvent(buyer, BEFORE_SHIP_DEADLINE)
    expect(await postCancel(shippedEvent)).toMatchObject({ error: { code: ERROR_CODES.INVALID_STATE_TRANSITION } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(shippedEvent, 409)

    readBodyMock.mockResolvedValueOnce({})
    const expiredEvent = makeEvent(buyer, AT_SHIP_DEADLINE)
    expect(await postCancel(expiredEvent)).toMatchObject({ error: { code: ERROR_CODES.DEADLINE_EXPIRED } })
    expect(setResponseStatusMock).toHaveBeenCalledWith(expiredEvent, 422)
    expect(repository.cancelOrderAtomic).not.toHaveBeenCalled()
  })
})
