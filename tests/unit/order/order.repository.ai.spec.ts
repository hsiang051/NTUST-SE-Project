/**
 * [FR-013][FR-014][NFR-009][UT-ORD-19] Shipment projection and recipient PII visibility in SupabaseOrderRepository.
 * [FR-022][NFR-005][NFR-009][UT-ORD-20] Ordinary admin reads enforce request-scoped User Client without Service Role fallback.
 * [FR-022][NFR-005][NFR-006][NFR-009][UT-ORD-17] Explicit admin recipient PII reads use atomic read_order_recipient_pii_for_admin RPC.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import { describe, expect, it, vi } from 'vitest'
import { AppError, ERROR_CODES } from '#shared/constants/error-codes'
import type { AuthContext } from '#shared/types/auth'
import type { SupabaseClientProvider } from '#server/modules/shared-infra/supabase.client'
import {
  type OrderFulfillmentRpcRow,
  createOrderRepository,
} from '#server/modules/order/order.repository'

const BUYER_ID = '11111111-1111-4111-8111-111111111111'
const SELLER_ID = '22222222-2222-4222-8222-222222222222'
const ADMIN_ID = '44444444-4444-4444-8444-444444444444'
const LISTING_ID = '55555555-5555-4555-8555-555555555555'
const ORDER_ID = '66666666-6666-4666-8666-666666666666'
const DISPUTE_ID = '77777777-7777-4777-8777-777777777777'
const SHIPMENT_ID = '88888888-8888-4888-8888-888888888888'

const CREATED_AT = '2026-12-12T00:00:00.000Z'
const SHIP_DEADLINE = '2026-12-15T00:00:00.000Z'
const SHIPPED_AT = '2026-12-13T10:00:00.000Z'
const PICKED_UP_AT = '2026-12-15T06:00:00.000Z'
const CONFIRM_DEADLINE = '2026-12-18T06:00:00.000Z'

function makeActor(userId: string, role: AuthContext['role'] = 'MEMBER'): AuthContext {
  return {
    userId,
    email: `${userId}@example.test`,
    role,
    isEmailVerified: true,
    isActive: true,
  }
}

function makeFulfillmentRow(overrides: Partial<OrderFulfillmentRpcRow> = {}): OrderFulfillmentRpcRow {
  return {
    id: ORDER_ID,
    listing_id: LISTING_ID,
    buyer_id: BUYER_ID,
    seller_id: SELLER_ID,
    closing_price: 250,
    snapshot_book_title: '測試書甲',
    snapshot_book_author: '作者甲',
    snapshot_book_isbn: '9780804429573',
    snapshot_book_publisher: '測試出版社',
    snapshot_book_edition: '初版',
    snapshot_book_category: 'COMPUTER_IT',
    snapshot_book_cover_url: 'https://example.test/cover.jpg',
    snapshot_condition: '無劃記',
    status: 'SHIPPING',
    delivery_type: 'HOME_DELIVERY',
    cancelled_by: null,
    cancel_reason: null,
    created_at: CREATED_AT,
    updated_at: SHIPPED_AT,
    ship_deadline: SHIP_DEADLINE,
    confirm_deadline: null,
    review_deadline: null,
    shipment_id: SHIPMENT_ID,
    shipment_order_id: ORDER_ID,
    shipping_method: '宅配測試',
    tracking_number: 'TW-2026-001',
    shipment_status: 'SHIPPED',
    shipped_at: SHIPPED_AT,
    picked_up_at: null,
    ...overrides,
  }
}

function makePiiDbRow(status: 'SHIPPING' | 'PENDING_CONFIRMATION') {
  return {
    buyer_id: BUYER_ID,
    seller_id: SELLER_ID,
    status,
    delivery_type: 'HOME_DELIVERY' as const,
    recipient_name: '測試收件人',
    recipient_phone: '0000000',
    recipient_address: '測試地址甲',
    store_chain: null,
    store_name: null,
  }
}

function setupRepository(options: { piiResult?: { data: unknown; error: unknown } } = {}) {
  const rpc = vi.fn()
  const maybeSingle = vi.fn().mockResolvedValue(options.piiResult ?? { data: null, error: null })
  const queryBuilder = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    maybeSingle,
  }
  const from = vi.fn().mockReturnValue(queryBuilder)
  const serviceClient = { rpc, from } as unknown as SupabaseClient
  const userClient = { rpc: vi.fn(), from: vi.fn() } as unknown as SupabaseClient

  const clients: SupabaseClientProvider = {
    getUserClient: vi.fn(async (_event: H3Event) => userClient),
    getServiceRoleClient: vi.fn(() => serviceClient),
  }

  const repository = createOrderRepository(clients)
  return { repository, rpc, from, maybeSingle, clients }
}

describe('[FR-013][FR-014][NFR-009][UT-ORD-19] SupabaseOrderRepository 出貨與取貨 RPC 物流投影', () => {
  it('[FR-013][NFR-009][UT-ORD-19] shipOrderAtomic 映射完整書目、SHIPPED 物流且保留賣家合法收件投影', async () => {
    const { repository, rpc } = setupRepository({
      piiResult: { data: makePiiDbRow('SHIPPING'), error: null },
    })
    const seller = makeActor(SELLER_ID)
    const receivedAt = new Date('2026-12-13T09:59:59.000Z')

    rpc.mockResolvedValueOnce({ data: makeFulfillmentRow(), error: null })

    const detail = await repository.shipOrderAtomic(seller, {
      orderId: ORDER_ID,
      shippingMethod: '宅配測試',
      trackingNumber: 'TW-2026-001',
      receivedAt,
    })

    expect(rpc).toHaveBeenCalledExactlyOnceWith('ship_order_atomic', {
      p_order_id: ORDER_ID,
      p_seller_id: SELLER_ID,
      p_shipping_method: '宅配測試',
      p_tracking_number: 'TW-2026-001',
      p_received_at: receivedAt.toISOString(),
    })
    expect(detail.status).toBe('SHIPPING')
    expect(detail.shipment).toStrictEqual({
      id: SHIPMENT_ID,
      orderId: ORDER_ID,
      shippingMethod: '宅配測試',
      trackingNumber: 'TW-2026-001',
      status: 'SHIPPED',
      shippedAt: SHIPPED_AT,
      pickedUpAt: null,
    })
    expect(detail.isRecipientPiiMasked).toBe(false)
    expect(detail.recipientPii).toStrictEqual({
      deliveryType: 'HOME_DELIVERY',
      recipientName: '測試收件人',
      recipientPhone: '0000000',
      recipientAddress: '測試地址甲',
      storeChain: null,
      storeName: null,
    })
  })

  it('[FR-014][NFR-009][UT-ORD-19] markPickedUpAtomic 映射 DELIVERED 物流、指定取貨時間與買家投影，無個資時明確遮罩', async () => {
    const { repository, rpc } = setupRepository({
      piiResult: { data: makePiiDbRow('PENDING_CONFIRMATION'), error: null },
    })
    const buyer = makeActor(BUYER_ID)

    rpc.mockResolvedValueOnce({
      data: makeFulfillmentRow({
        status: 'PENDING_CONFIRMATION',
        updated_at: PICKED_UP_AT,
        confirm_deadline: CONFIRM_DEADLINE,
        shipment_status: 'DELIVERED',
        picked_up_at: PICKED_UP_AT,
      }),
      error: null,
    })

    const detail = await repository.markPickedUpAtomic(buyer, ORDER_ID)

    expect(rpc).toHaveBeenCalledExactlyOnceWith('mark_order_picked_up_atomic', {
      p_order_id: ORDER_ID,
      p_buyer_id: BUYER_ID,
    })
    expect(detail.status).toBe('PENDING_CONFIRMATION')
    expect(detail.confirmDeadline).toBe(CONFIRM_DEADLINE)
    expect(detail.shipment).toStrictEqual({
      id: SHIPMENT_ID,
      orderId: ORDER_ID,
      shippingMethod: '宅配測試',
      trackingNumber: 'TW-2026-001',
      status: 'DELIVERED',
      shippedAt: SHIPPED_AT,
      pickedUpAt: PICKED_UP_AT,
    })
    expect(detail.isRecipientPiiMasked).toBe(false)
    expect(detail.recipientPii?.recipientAddress).toBe('測試地址甲')

    // When PII query yields null, repository enforces masked flag
    const maskedRepo = setupRepository({ piiResult: { data: null, error: null } })
    maskedRepo.rpc.mockResolvedValueOnce({
      data: makeFulfillmentRow({
        status: 'PENDING_CONFIRMATION',
        confirm_deadline: CONFIRM_DEADLINE,
        shipment_status: 'DELIVERED',
        picked_up_at: PICKED_UP_AT,
      }),
      error: null,
    })
    const maskedDetail = await maskedRepo.repository.markPickedUpAtomic(buyer, ORDER_ID)
    expect(maskedDetail.recipientPii).toBeNull()
    expect(maskedDetail.isRecipientPiiMasked).toBe(true)
  })

  it('[FR-013][FR-014][UT-ORD-19] RPC 回傳缺少物流欄位、單號不符或取貨缺 picked_up_at 一律拋出 500 INTERNAL_ERROR', async () => {
    const seller = makeActor(SELLER_ID)
    const buyer = makeActor(BUYER_ID)

    const invalidShipRows: ReadonlyArray<Partial<OrderFulfillmentRpcRow>> = [
      { shipment_id: null },
      { shipping_method: null },
      { tracking_number: null },
      { shipped_at: null },
      { shipment_order_id: LISTING_ID },
    ]

    for (const overrides of invalidShipRows) {
      const { repository, rpc } = setupRepository()
      rpc.mockResolvedValueOnce({ data: makeFulfillmentRow(overrides), error: null })
      await expect(
        repository.shipOrderAtomic(seller, {
          orderId: ORDER_ID,
          shippingMethod: '宅配測試',
          trackingNumber: 'TW-2026-001',
          receivedAt: new Date(SHIPPED_AT),
        }),
      ).rejects.toMatchObject({
        httpStatus: 500,
        code: ERROR_CODES.INTERNAL_ERROR,
      })
    }

    const invalidPickupRows: ReadonlyArray<Partial<OrderFulfillmentRpcRow>> = [
      { status: 'PENDING_CONFIRMATION', shipment_status: 'DELIVERED', picked_up_at: null },
      { status: 'PENDING_CONFIRMATION', shipment_status: 'SHIPPED', picked_up_at: PICKED_UP_AT },
    ]

    for (const overrides of invalidPickupRows) {
      const { repository, rpc } = setupRepository()
      rpc.mockResolvedValueOnce({ data: makeFulfillmentRow(overrides), error: null })
      await expect(repository.markPickedUpAtomic(buyer, ORDER_ID)).rejects.toMatchObject({
        httpStatus: 500,
        code: ERROR_CODES.INTERNAL_ERROR,
      })
    }
  })

  it('[FR-013][FR-014][UT-ORD-19] 將資料庫 RPC 錯誤前綴正確映射為 AppError', async () => {
    const seller = makeActor(SELLER_ID)
    const buyer = makeActor(BUYER_ID)

    const { repository: shipRepo, rpc: shipRpc } = setupRepository()
    shipRpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'DEADLINE_EXPIRED:SHIP_DEADLINE_PASSED' },
    })
    await expect(
      shipRepo.shipOrderAtomic(seller, {
        orderId: ORDER_ID,
        shippingMethod: '宅配測試',
        trackingNumber: 'TW-2026-001',
        receivedAt: new Date(SHIP_DEADLINE),
      }),
    ).rejects.toMatchObject({
      httpStatus: 422,
      code: ERROR_CODES.DEADLINE_EXPIRED,
    })

    const { repository: pickupRepo, rpc: pickupRpc } = setupRepository()
    pickupRpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'INTERNAL_ERROR:SHIPPED_SHIPMENT_MISSING' },
    })
    let caught: unknown
    try {
      await pickupRepo.markPickedUpAtomic(buyer, ORDER_ID)
    }
    catch (err) {
      caught = err
    }
    expect(caught).toBeInstanceOf(AppError)
    expect(caught).toMatchObject({
      httpStatus: 500,
      code: ERROR_CODES.INTERNAL_ERROR,
    })
  })
})

interface AdminReadSetupOptions {
  requestEvent?: H3Event
  listResult?: { data: unknown, error: unknown, count?: number | null }
  detailResult?: { data: unknown, error: unknown }
}

function setupAdminReadRepository(options: AdminReadSetupOptions = {}) {
  const range = vi.fn().mockResolvedValue(options.listResult ?? { data: [], error: null, count: 0 })
  const order = vi.fn().mockReturnValue({ range })
  const maybeSingle = vi.fn().mockResolvedValue(options.detailResult ?? { data: null, error: null })
  const eq = vi.fn().mockReturnValue({ maybeSingle })
  const select = vi.fn().mockImplementation((_columns: string, selectOptions?: { count?: string }) => {
    if (selectOptions?.count === 'exact') {
      return { order }
    }
    return { eq }
  })
  const userFrom = vi.fn().mockReturnValue({ select })
  const userClient = { from: userFrom, rpc: vi.fn() } as unknown as SupabaseClient
  const serviceFrom = vi.fn()
  const serviceClient = { from: serviceFrom, rpc: vi.fn() } as unknown as SupabaseClient

  const getUserClient = vi.fn(async (_event: H3Event) => userClient)
  const getServiceRoleClient = vi.fn(() => serviceClient)
  const clients: SupabaseClientProvider = { getUserClient, getServiceRoleClient }

  const repository = createOrderRepository(clients, options.requestEvent)
  return { repository, getUserClient, getServiceRoleClient, userFrom, select }
}

describe('[FR-022][NFR-005][NFR-009][UT-ORD-20] SupabaseOrderRepository 後台普通查詢強制使用 User Client 與 RLS', () => {
  it('[FR-022][NFR-005][NFR-009][UT-ORD-20] 未提供 requestEvent 時，findOrdersForAdmin 與 findMaskedOrderForAdmin 拒絕執行且不得退回 Service Role Client', async () => {
    const { repository, getUserClient, getServiceRoleClient } = setupAdminReadRepository()
    const admin = makeActor(ADMIN_ID, 'ADMIN')

    await expect(
      repository.findOrdersForAdmin(admin, { page: 1, pageSize: 20 }),
    ).rejects.toMatchObject({
      httpStatus: 500,
      code: ERROR_CODES.INTERNAL_ERROR,
    })

    await expect(
      repository.findMaskedOrderForAdmin(admin, ORDER_ID),
    ).rejects.toMatchObject({
      httpStatus: 500,
      code: ERROR_CODES.INTERNAL_ERROR,
    })

    expect(getServiceRoleClient).not.toHaveBeenCalled()
    expect(getUserClient).not.toHaveBeenCalled()
  })

  it('[FR-022][NFR-005][NFR-009][UT-ORD-20] 提供 requestEvent 時，findOrdersForAdmin 與 findMaskedOrderForAdmin 僅透過 User Client 讀取且固定遮罩', async () => {
    const requestEvent = {} as H3Event
    const admin = makeActor(ADMIN_ID, 'ADMIN')
    const {
      shipment_id: _sid,
      shipment_order_id: _soid,
      shipping_method: _sm,
      tracking_number: _tn,
      shipment_status: _ss,
      shipped_at: _sa,
      picked_up_at: _pa,
      ...safeOrderFields
    } = makeFulfillmentRow({
      status: 'COMPLETED',
      updated_at: PICKED_UP_AT,
      confirm_deadline: CONFIRM_DEADLINE,
    })

    const { repository, getUserClient, getServiceRoleClient } = setupAdminReadRepository({
      requestEvent,
      listResult: {
        data: [{
          id: ORDER_ID,
          listing_id: LISTING_ID,
          buyer_id: BUYER_ID,
          seller_id: SELLER_ID,
          status: 'COMPLETED',
          closing_price: 250,
          created_at: CREATED_AT,
        }],
        error: null,
        count: 1,
      },
      detailResult: {
        data: {
          ...safeOrderFields,
          shipments: null,
        },
        error: null,
      },
    })

    const listPage = await repository.findOrdersForAdmin(admin, { page: 1, pageSize: 20 })
    expect(listPage).toStrictEqual({
      items: [{
        id: ORDER_ID,
        listingId: LISTING_ID,
        buyerId: BUYER_ID,
        sellerId: SELLER_ID,
        status: 'COMPLETED',
        closingPrice: 250,
        createdAt: CREATED_AT,
      }],
      total: 1,
    })

    const maskedDetail = await repository.findMaskedOrderForAdmin(admin, ORDER_ID)
    expect(maskedDetail).toMatchObject({
      id: ORDER_ID,
      status: 'COMPLETED',
      recipientPii: null,
      isRecipientPiiMasked: true,
      shipment: null,
      bookSnapshot: { title: '測試書甲' },
    })

    expect(getUserClient).toHaveBeenCalledTimes(2)
    expect(getUserClient).toHaveBeenNthCalledWith(1, requestEvent)
    expect(getUserClient).toHaveBeenNthCalledWith(2, requestEvent)
    expect(getServiceRoleClient).not.toHaveBeenCalled()
  })
})

describe('[FR-022][NFR-005][NFR-006][NFR-009][UT-ORD-17] SupabaseOrderRepository 管理員顯式查閱個資原子 RPC', () => {
  it('[FR-022][NFR-006][NFR-009][UT-ORD-17] ORDER 情境呼叫 read_order_recipient_pii_for_admin（不含 p_dispute_id）並正確映射宅配欄位', async () => {
    const { repository, rpc, from } = setupRepository()
    const admin = makeActor(ADMIN_ID, 'ADMIN')

    rpc.mockResolvedValueOnce({
      data: [{
        delivery_type: 'HOME_DELIVERY',
        recipient_name: '測試收件人',
        recipient_phone: '0000000',
        recipient_address: '測試地址甲',
        store_chain: null,
        store_name: null,
      }],
      error: null,
    })

    const pii = await repository.findRecipientPiiForAdmin(admin, ORDER_ID, {
      context: 'ORDER',
      orderId: ORDER_ID,
    })

    expect(rpc).toHaveBeenCalledExactlyOnceWith('read_order_recipient_pii_for_admin', {
      p_actor_id: ADMIN_ID,
      p_order_id: ORDER_ID,
      p_context: 'ORDER',
    })
    expect(from).not.toHaveBeenCalled()
    expect(pii).toStrictEqual({
      deliveryType: 'HOME_DELIVERY',
      recipientName: '測試收件人',
      recipientPhone: '0000000',
      recipientAddress: '測試地址甲',
      storeChain: null,
      storeName: null,
    })
  })

  it('[FR-022][NFR-006][NFR-009][UT-ORD-17] DISPUTE 情境帶入 p_dispute_id 並正規化超商可空配送欄位', async () => {
    const { repository, rpc, from } = setupRepository()
    const admin = makeActor(ADMIN_ID, 'ADMIN')

    rpc.mockResolvedValueOnce({
      data: [{
        delivery_type: 'CONVENIENCE_STORE',
        recipient_name: '測試收件人',
        recipient_phone: '0000000',
        recipient_address: null,
        store_chain: '測試超商',
        store_name: '測試門市',
      }],
      error: null,
    })

    const pii = await repository.findRecipientPiiForAdmin(admin, ORDER_ID, {
      context: 'DISPUTE',
      orderId: ORDER_ID,
      disputeId: DISPUTE_ID,
    })

    expect(rpc).toHaveBeenCalledExactlyOnceWith('read_order_recipient_pii_for_admin', {
      p_actor_id: ADMIN_ID,
      p_order_id: ORDER_ID,
      p_context: 'DISPUTE',
      p_dispute_id: DISPUTE_ID,
    })
    expect(from).not.toHaveBeenCalled()
    expect(pii).toStrictEqual({
      deliveryType: 'CONVENIENCE_STORE',
      recipientName: '測試收件人',
      recipientPhone: '0000000',
      recipientAddress: null,
      storeChain: '測試超商',
      storeName: '測試門市',
    })
  })

  it.each([
    {
      label: '非管理員或停用管理員回 403',
      message: 'FORBIDDEN:ADMIN_REQUIRED',
      httpStatus: 403,
      code: ERROR_CODES.FORBIDDEN,
    },
    {
      label: '訂單不存在回 404',
      message: 'NOT_FOUND:ORDER_NOT_FOUND',
      httpStatus: 404,
      code: ERROR_CODES.NOT_FOUND,
    },
    {
      label: '爭議不存在或不屬於該訂單回 404',
      message: 'NOT_FOUND:DISPUTE_NOT_FOUND',
      httpStatus: 404,
      code: ERROR_CODES.NOT_FOUND,
    },
    {
      label: '情境參數不符契約回 400',
      message: 'VALIDATION_ERROR:INVALID_RECIPIENT_CONTEXT',
      httpStatus: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
    },
    {
      label: '稽核失敗回 500 且不洩漏內部訊息與電話',
      message: 'TEST_AUDIT_WRITE_FAILURE 0000000',
      httpStatus: 500,
      code: ERROR_CODES.INTERNAL_ERROR,
    },
  ])('[NFR-005][NFR-006][NFR-009][UT-ORD-17] RPC 錯誤映射：$label', async ({ message, httpStatus, code }) => {
    const { repository, rpc, from } = setupRepository()
    const admin = makeActor(ADMIN_ID, 'ADMIN')

    rpc.mockResolvedValueOnce({ data: null, error: { message } })

    let caught: unknown
    try {
      await repository.findRecipientPiiForAdmin(admin, ORDER_ID, {
        context: 'ORDER',
        orderId: ORDER_ID,
      })
    }
    catch (err) {
      caught = err
    }

    expect(rpc).toHaveBeenCalledExactlyOnceWith('read_order_recipient_pii_for_admin', {
      p_actor_id: ADMIN_ID,
      p_order_id: ORDER_ID,
      p_context: 'ORDER',
    })
    expect(from).not.toHaveBeenCalled()
    expect(caught).toBeInstanceOf(AppError)
    expect(caught).toMatchObject({ httpStatus, code })
    expect(JSON.stringify(caught)).not.toContain('0000000')
    expect(JSON.stringify(caught)).not.toContain('TEST_AUDIT_WRITE_FAILURE')
  })

  it.each([
    { label: '空陣列', data: [] },
    {
      label: '無效配送類型與空收件人姓名',
      data: [{
        delivery_type: 'INVALID',
        recipient_name: '',
        recipient_phone: '0000000',
        recipient_address: null,
        store_chain: null,
        store_name: null,
      }],
    },
  ])('[FR-022][NFR-009][UT-ORD-17] RPC 回傳異常列（$label）回 500 INTERNAL_ERROR', async ({ data }) => {
    const { repository, rpc, from } = setupRepository()
    const admin = makeActor(ADMIN_ID, 'ADMIN')

    rpc.mockResolvedValueOnce({ data, error: null })

    await expect(
      repository.findRecipientPiiForAdmin(admin, ORDER_ID, {
        context: 'ORDER',
        orderId: ORDER_ID,
      }),
    ).rejects.toMatchObject({
      httpStatus: 500,
      code: ERROR_CODES.INTERNAL_ERROR,
    })
    expect(rpc).toHaveBeenCalledExactlyOnceWith('read_order_recipient_pii_for_admin', {
      p_actor_id: ADMIN_ID,
      p_order_id: ORDER_ID,
      p_context: 'ORDER',
    })
    expect(from).not.toHaveBeenCalled()
  })
})
