/**
 * [FR-012][FR-013][FR-014][FR-015][FR-016][BR-002][BR-003][BR-004][BR-011][BR-013][NFR-002][NFR-003][NFR-008][NFR-009]
 * Component and page UI checks for /orders, /orders/new, /orders/:id, and order components with registered HTTP test endpoints.
 * Live PostgreSQL concurrency, RLS, and RPC constraints are verified separately in the database integration specs.
 */
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UserProfileDto } from '#shared/types/account'
import type {
  BookSnapshotDto,
  DeliveryType,
  OrderDetailDto,
  OrderStatus,
  OrderSummaryDto,
  RecipientPiiDto,
  ShipmentDto,
} from '#shared/types/order'
import CancelOrderForm from '~/components/order/CancelOrderForm.vue'
import CheckoutForm from '~/components/order/CheckoutForm.vue'
import OrderStatusBadge from '~/components/order/OrderStatusBadge.vue'
import RecipientInfoCard from '~/components/order/RecipientInfoCard.vue'
import ShipOrderForm from '~/components/order/ShipOrderForm.vue'
import OrderDetailPage from '~/pages/orders/[id].vue'
import OrdersListPage from '~/pages/orders/index.vue'
import NewOrderPage from '~/pages/orders/new.vue'

const { navigateToMock } = vi.hoisted(() => ({
  navigateToMock: vi.fn(),
}))

mockNuxtImport('navigateTo', () => navigateToMock)

const BUYER_ID = '11111111-1111-4111-8111-111111111111'
const SELLER_ID = '22222222-2222-4222-8222-222222222222'
const LISTING_ID = '55555555-5555-4555-8555-555555555555'
const ORDER_ID = '66666666-6666-4666-8666-666666666666'
const SHIPMENT_ID = '88888888-8888-4888-8888-888888888888'

const CREATED_AT = '2026-12-12T00:00:00.000Z'
const SHIP_DEADLINE = '2026-12-15T00:00:00.000Z'
const SHIPPED_AT = '2026-12-13T10:00:00.000Z'
const PICKED_UP_AT = '2026-12-15T06:00:00.000Z'
const CONFIRM_DEADLINE = '2026-12-18T06:00:00.000Z'
const REVIEW_DEADLINE = '2027-01-01T06:00:00.000Z'

interface EndpointTestEvent {
  path: string
  web?: { request?: Request }
  _requestBody?: unknown
  node: { res: { statusCode: number } }
}

function readEventQuery(event: EndpointTestEvent): Record<string, string> {
  return Object.fromEntries(new URL(event.path, 'http://localhost').searchParams.entries())
}

async function readEventJsonBody(event: EndpointTestEvent): Promise<unknown> {
  if (event.web?.request) {
    return await event.web.request.json()
  }
  if (typeof event._requestBody === 'string') {
    return JSON.parse(event._requestBody) as unknown
  }
  if (event._requestBody !== undefined) {
    return await new Response(event._requestBody as BodyInit).json()
  }
  return undefined
}

function setEventStatus(event: EndpointTestEvent, statusCode: number): void {
  event.node.res.statusCode = statusCode
}

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const handlers = {
  authMe: vi.fn<(event: EndpointTestEvent) => unknown>(),
  listOrders: vi.fn<(event: EndpointTestEvent) => unknown>(),
  createOrder: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getOrder: vi.fn<(event: EndpointTestEvent) => unknown>(),
  shipOrder: vi.fn<(event: EndpointTestEvent) => unknown>(),
  pickupOrder: vi.fn<(event: EndpointTestEvent) => unknown>(),
  confirmOrder: vi.fn<(event: EndpointTestEvent) => unknown>(),
  cancelOrder: vi.fn<(event: EndpointTestEvent) => unknown>(),
}

beforeAll(() => {
  registerEndpoint('/api/auth/me', { method: 'GET', handler: event => handlers.authMe(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/orders', { method: 'GET', handler: event => handlers.listOrders(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/orders', { method: 'POST', handler: event => handlers.createOrder(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/orders/${ORDER_ID}`, { method: 'GET', handler: event => handlers.getOrder(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/orders/${ORDER_ID}/ship`, { method: 'POST', handler: event => handlers.shipOrder(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/orders/${ORDER_ID}/pickup`, { method: 'POST', handler: event => handlers.pickupOrder(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/orders/${ORDER_ID}/confirm`, { method: 'POST', handler: event => handlers.confirmOrder(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/orders/${ORDER_ID}/cancel`, { method: 'POST', handler: event => handlers.cancelOrder(event as unknown as EndpointTestEvent) })
})

beforeEach(() => {
  navigateToMock.mockReset()
  for (const fn of Object.values(handlers)) {
    fn.mockReset()
  }
  handlers.authMe.mockImplementation(() => makeProfile(BUYER_ID))
})

function button(wrapper: VueWrapper, label: string) {
  const found = wrapper.findAll('button').find(el => el.text().trim() === label)
  if (!found) {
    throw new Error(`Missing button "${label}"`)
  }
  return found
}

function makeProfile(id: string): UserProfileDto {
  return {
    id,
    nickname: id === SELLER_ID ? '測試賣家' : '測試買家',
    averageRating: 4.8,
    email: `${id}@example.test`,
    role: 'MEMBER',
    isEmailVerified: true,
    listingCount: 1,
    registeredAt: CREATED_AT,
  }
}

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

function makePii(deliveryType: DeliveryType = 'HOME_DELIVERY'): RecipientPiiDto {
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

function makeSummary(overrides: Partial<OrderSummaryDto> = {}): OrderSummaryDto {
  return {
    id: ORDER_ID,
    listingId: LISTING_ID,
    buyerId: BUYER_ID,
    sellerId: SELLER_ID,
    closingPrice: 250,
    bookSnapshot: makeBookSnapshot(),
    status: 'PENDING_SHIPMENT',
    deliveryType: 'HOME_DELIVERY',
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    shipDeadline: SHIP_DEADLINE,
    confirmDeadline: null,
    reviewDeadline: null,
    ...overrides,
  }
}

function makeDetail(overrides: Partial<OrderDetailDto> = {}): OrderDetailDto {
  const status = overrides.status ?? 'PENDING_SHIPMENT'
  const deliveryType = overrides.deliveryType ?? 'HOME_DELIVERY'
  return {
    id: ORDER_ID,
    listingId: LISTING_ID,
    buyerId: BUYER_ID,
    sellerId: SELLER_ID,
    closingPrice: 250,
    bookSnapshot: makeBookSnapshot(),
    snapshotCondition: '九成新無劃記',
    status,
    deliveryType,
    recipientPii: overrides.isRecipientPiiMasked ? null : makePii(deliveryType),
    isRecipientPiiMasked: overrides.isRecipientPiiMasked ?? false,
    shipment: status === 'PENDING_SHIPMENT' || status === 'CANCELLED'
      ? null
      : makeShipment(status === 'SHIPPING' ? 'SHIPPED' : 'DELIVERED'),
    cancelledBy: status === 'CANCELLED' ? SELLER_ID : null,
    cancelReason: status === 'CANCELLED' ? '買賣協調取消' : null,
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

describe('[FR-012][FR-013][FR-014][FR-015][FR-016][NFR-002] OrderStatusBadge 與 RecipientInfoCard 元件', () => {
  it.each([
    ['PENDING_SHIPMENT', '待出貨'],
    ['SHIPPING', '運送中'],
    ['PENDING_CONFIRMATION', '待確認收貨'],
    ['DISPUTED', '爭議處理中'],
    ['COMPLETED', '訂單完成'],
    ['CANCELLED', '已取消'],
  ] as const satisfies readonly [OrderStatus, string][])('[NFR-002] 顯示訂單狀態 %s 中文標籤「%s」', async (status, label) => {
    const wrapper = await mountSuspended(OrderStatusBadge, { props: { status } })
    expect(wrapper.text()).toContain(label)
  })

  it('[BR-011][NFR-008][NFR-009] RecipientInfoCard 遮罩時絕不洩漏個資，可見時嚴格區分宅配與超商欄位', async () => {
    const maskedWrapper = await mountSuspended(RecipientInfoCard, {
      props: { deliveryType: 'HOME_DELIVERY', recipientPii: null, isMasked: true },
    })
    expect(maskedWrapper.text()).toContain('收件資訊已遮罩')
    expect(maskedWrapper.html()).not.toContain('0000000')
    expect(maskedWrapper.html()).not.toContain('測試地址甲')
    expect(maskedWrapper.html()).not.toContain('測試門市')

    const homeWrapper = await mountSuspended(RecipientInfoCard, {
      props: { deliveryType: 'HOME_DELIVERY', recipientPii: makePii('HOME_DELIVERY'), isMasked: false },
    })
    expect(homeWrapper.text()).toContain('宅配')
    expect(homeWrapper.text()).toContain('測試收件人')
    expect(homeWrapper.text()).toContain('0000000')
    expect(homeWrapper.text()).toContain('測試地址甲')
    expect(homeWrapper.text()).not.toContain('超商名稱')
    expect(homeWrapper.text()).not.toContain('門市名稱')

    const storeWrapper = await mountSuspended(RecipientInfoCard, {
      props: { deliveryType: 'CONVENIENCE_STORE', recipientPii: makePii('CONVENIENCE_STORE'), isMasked: false },
    })
    expect(storeWrapper.text()).toContain('超商取貨')
    expect(storeWrapper.text()).toContain('測試收件人')
    expect(storeWrapper.text()).toContain('0000000')
    expect(storeWrapper.text()).toContain('測試超商')
    expect(storeWrapper.text()).toContain('測試門市')
    expect(storeWrapper.text()).not.toContain('宅配地址')
  })
})

describe('[FR-012][FR-013][FR-016][NFR-008] 結帳、出貨與取消表單元件驗證', () => {
  it('[FR-012][NFR-008] CheckoutForm 阻擋缺漏欄位、支援宅配與超商切換且僅送出嚴格最小化欄位', async () => {
    const wrapper = await mountSuspended(CheckoutForm, {
      props: { listingId: LISTING_ID, pending: false, errorMessage: null },
    })

    await wrapper.get('form').trigger('submit')
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.emitted('submit')).toBeUndefined()

    await wrapper.get('input[name="recipientName"]').setValue('  測試收件人  ')
    await wrapper.get('input[name="recipientPhone"]').setValue('0000000')
    await wrapper.get('input[name="recipientAddress"]').setValue('  測試地址甲  ')
    await wrapper.get('form').trigger('submit')

    const firstEmit = wrapper.emitted('submit')?.[0]?.[0] as Record<string, unknown>
    expect(firstEmit).toStrictEqual({
      listingId: LISTING_ID,
      deliveryType: 'HOME_DELIVERY',
      recipientName: '測試收件人',
      recipientPhone: '0000000',
      recipientAddress: '測試地址甲',
    })
    expect('storeChain' in firstEmit).toBe(false)
    expect('storeName' in firstEmit).toBe(false)

    await wrapper.get('input[name="deliveryType"][value="CONVENIENCE_STORE"]').setValue(true)
    expect(wrapper.find('input[name="recipientAddress"]').exists()).toBe(false)
    await wrapper.get('input[name="storeChain"]').setValue('  測試超商  ')
    await wrapper.get('input[name="storeName"]').setValue('  測試門市  ')
    await wrapper.get('form').trigger('submit')

    const secondEmit = wrapper.emitted('submit')?.[1]?.[0] as Record<string, unknown>
    expect(secondEmit).toStrictEqual({
      listingId: LISTING_ID,
      deliveryType: 'CONVENIENCE_STORE',
      recipientName: '測試收件人',
      recipientPhone: '0000000',
      storeChain: '測試超商',
      storeName: '測試門市',
    })
    expect('recipientAddress' in secondEmit).toBe(false)

    await wrapper.setProps({ pending: true, errorMessage: '此刊登已被下單，無法購買' })
    expect(wrapper.get('[role="alert"]').text()).toContain('此刊登已被下單，無法購買')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('submit')).toHaveLength(2)
  })

  it('[FR-013] ShipOrderForm 驗證空白物流與單號格式，通過後去空白送出並防重複提交', async () => {
    const wrapper = await mountSuspended(ShipOrderForm, {
      props: { pending: false, errorMessage: null },
    })

    await wrapper.get('input[name="shippingMethod"]').setValue('   ')
    await wrapper.get('input[name="trackingNumber"]').setValue('中文@123')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.emitted('submit')).toBeUndefined()

    await wrapper.get('input[name="shippingMethod"]').setValue('  宅配測試  ')
    await wrapper.get('input[name="trackingNumber"]').setValue('  TW-2026-001  ')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('submit')).toEqual([[{
      shippingMethod: '宅配測試',
      trackingNumber: 'TW-2026-001',
    }]])

    await wrapper.setProps({ pending: true })
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('submit')).toHaveLength(1)
  })

  it('[FR-016] CancelOrderForm 採二段確認，支援空原因與 trimmed 原因並拒絕超過 300 字', async () => {
    const wrapper = await mountSuspended(CancelOrderForm, {
      props: { pending: false, errorMessage: null },
    })

    await button(wrapper, '取消訂單').trigger('click')
    expect(wrapper.emitted('confirm')).toBeUndefined()
    await button(wrapper, '返回').trigger('click')
    expect(wrapper.find('textarea[name="reason"]').exists()).toBe(false)

    await button(wrapper, '取消訂單').trigger('click')
    await wrapper.get('textarea[name="reason"]').setValue('x'.repeat(301))
    await button(wrapper, '確認取消訂單').trigger('click')
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.emitted('confirm')).toBeUndefined()

    await wrapper.get('textarea[name="reason"]').setValue('')
    await button(wrapper, '確認取消訂單').trigger('click')
    expect(wrapper.emitted('confirm')?.[0]).toEqual([{}])

    await button(wrapper, '取消訂單').trigger('click')
    await wrapper.get('textarea[name="reason"]').setValue('  買錯版本  ')
    await button(wrapper, '確認取消訂單').trigger('click')
    expect(wrapper.emitted('confirm')?.[1]).toEqual([{ reason: '買錯版本' }])
  })
})

describe('[FR-012][FR-013][FR-014][FR-015][FR-016][BR-002][BR-011][NFR-003][NFR-009] /orders、/orders/new 與 /orders/:id 頁面', () => {
  it('[NFR-009] /orders 顯示摘要、台北時間與詳情連結且零收件個資，切換篩選重查 API', async () => {
    const queries: Record<string, unknown>[] = []
    handlers.listOrders.mockImplementation((event) => {
      const q = readEventQuery(event)
      queries.push(q)
      if (q.status === 'SHIPPING') {
        return { items: [makeSummary({ status: 'SHIPPING' })], total: 1 }
      }
      return { items: [makeSummary()], total: 1 }
    })

    const wrapper = await mountSuspended(OrdersListPage, { route: '/orders' })
    await flushPromises()

    expect(wrapper.text()).toContain('軟體工程測試書')
    expect(wrapper.text()).toContain('NT$250')
    expect(wrapper.text()).toContain('待出貨')
    expect(wrapper.text()).toContain('2026/12/12 08:00:00')
    expect(wrapper.get(`a[href="/orders/${ORDER_ID}"]`).exists()).toBe(true)
    expect(wrapper.html()).not.toContain('0000000')
    expect(wrapper.html()).not.toContain('測試地址甲')

    await wrapper.get('select[name="role"]').setValue('seller')
    await wrapper.get('select[name="status"]').setValue('SHIPPING')
    await flushPromises()

    expect(queries.at(-1)).toMatchObject({ role: 'seller', status: 'SHIPPING' })
    expect(wrapper.text()).toContain('運送中')
  })

  it('[NFR-009] /orders 於第 2 頁切換篩選條件時重設頁碼且僅發送一次 page=1 請求', async () => {
    const queries: Record<string, string>[] = []
    handlers.listOrders.mockImplementation((event) => {
      const q = readEventQuery(event)
      queries.push(q)
      return {
        items: [makeSummary({
          id: q.page === '2' ? '66666666-6666-4666-8666-666666666667' : ORDER_ID,
          bookSnapshot: {
            ...makeBookSnapshot(),
            title: q.role === 'seller' ? '賣家第一頁書目' : `第${q.page}頁書目`,
          },
        })],
        total: 25,
      }
    })

    const wrapper = await mountSuspended(OrdersListPage, { route: '/orders' })
    await flushPromises()
    expect(queries).toHaveLength(1)
    expect(wrapper.text()).toContain('第 1 / 2 頁')

    await button(wrapper, '下一頁').trigger('click')
    await vi.waitFor(() => {
      expect(queries).toHaveLength(2)
      expect(wrapper.text()).toContain('第 2 / 2 頁')
    })

    queries.length = 0
    await wrapper.get('select[name="role"]').setValue('seller')
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('賣家第一頁書目')
    })
    await flushPromises()

    expect(queries).toHaveLength(1)
    expect(queries[0]).toMatchObject({ role: 'seller', page: '1' })
    expect(wrapper.text()).toContain('第 1 / 2 頁')
  })

  it('[NFR-009] /orders 快速切換篩選時過期回應（成功或失敗）不得覆蓋最新列表、錯誤或提前結束 loading', async () => {
    interface MockListResponse {
      statusCode?: number
      body: unknown
    }

    let initialLoaded = false
    const pending: Deferred<MockListResponse>[] = []

    handlers.listOrders.mockImplementation(async (event) => {
      if (!initialLoaded) {
        initialLoaded = true
        return { items: [], total: 0 }
      }
      const deferred = createDeferred<MockListResponse>()
      pending.push(deferred)
      const response = await deferred.promise
      if (response.statusCode) {
        setEventStatus(event, response.statusCode)
      }
      return response.body
    })

    const wrapper = await mountSuspended(OrdersListPage, { route: '/orders' })
    await flushPromises()
    expect(wrapper.text()).toContain('目前沒有符合條件的訂單。')

    // 1) Stale request #1 finishes BEFORE newer request #2: must not clear loading or overwrite items/total
    await wrapper.get('select[name="role"]').setValue('buyer')
    await vi.waitFor(() => expect(pending).toHaveLength(1))
    expect(wrapper.text()).toContain('正在載入訂單列表…')

    await wrapper.get('select[name="role"]').setValue('seller')
    await vi.waitFor(() => expect(pending).toHaveLength(2))

    pending[0]!.resolve({
      body: {
        items: [makeSummary({ bookSnapshot: { ...makeBookSnapshot(), title: '過期買家書目' } })],
        total: 45,
      },
    })
    await new Promise(resolve => setTimeout(resolve, 20))
    await flushPromises()

    expect(wrapper.text()).toContain('正在載入訂單列表…')
    expect(wrapper.text()).not.toContain('過期買家書目')
    expect(wrapper.text()).not.toContain('第 1 / 3 頁')

    // 2) Latest request #3 resolves FIRST, then stale request #2 resolves LATE with success: must not overwrite items/total
    await wrapper.get('select[name="status"]').setValue('SHIPPING')
    await vi.waitFor(() => expect(pending).toHaveLength(3))

    pending[2]!.resolve({
      body: {
        items: [makeSummary({
          status: 'SHIPPING',
          bookSnapshot: { ...makeBookSnapshot(), title: '最新運送中書目' },
        })],
        total: 1,
      },
    })
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('最新運送中書目')
      expect(wrapper.text()).not.toContain('正在載入訂單列表…')
    })

    pending[1]!.resolve({
      body: {
        items: [makeSummary({ bookSnapshot: { ...makeBookSnapshot(), title: '遲到賣家書目' } })],
        total: 45,
      },
    })
    await new Promise(resolve => setTimeout(resolve, 20))
    await flushPromises()

    expect(wrapper.text()).toContain('最新運送中書目')
    expect(wrapper.text()).not.toContain('遲到賣家書目')
    expect(wrapper.text()).not.toContain('第 1 / 3 頁')

    // 3) Latest request #5 succeeds FIRST, then stale request #4 rejects LATE with HTTP 500: must not set errorMessage
    await wrapper.get('select[name="status"]').setValue('COMPLETED')
    await vi.waitFor(() => expect(pending).toHaveLength(4))

    await wrapper.get('select[name="status"]').setValue('CANCELLED')
    await vi.waitFor(() => expect(pending).toHaveLength(5))

    pending[4]!.resolve({
      body: {
        items: [makeSummary({
          status: 'CANCELLED',
          bookSnapshot: { ...makeBookSnapshot(), title: '最新取消書目' },
        })],
        total: 1,
      },
    })
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('最新取消書目')
    })

    pending[3]!.resolve({
      statusCode: 500,
      body: {
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: '過期錯誤不應顯示',
          details: null,
          requestId: 'req_stale_error',
        },
      },
    })
    await new Promise(resolve => setTimeout(resolve, 20))
    await flushPromises()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('過期錯誤不應顯示')
    expect(wrapper.text()).toContain('最新取消書目')
  })

  it('[FR-012][BR-002][NFR-003] /orders/new 阻擋無效 listingId、顯示 409 競購衝突提示並在 201 後跳轉詳情頁', async () => {
    const missingWrapper = await mountSuspended(NewOrderPage, { route: '/orders/new' })
    await flushPromises()
    expect(missingWrapper.find('[role="alert"]').exists()).toBe(true)
    expect(missingWrapper.find('input[name="recipientName"]').exists()).toBe(false)

    handlers.createOrder.mockImplementationOnce((event) => {
      setEventStatus(event, 409)
      return {
        error: {
          code: 'LISTING_ALREADY_ORDERED',
          message: '此刊登已被下單，無法購買',
          details: null,
          requestId: 'req_test_conflict',
        },
      }
    })

    const wrapper = await mountSuspended(NewOrderPage, { route: `/orders/new?listingId=${LISTING_ID}` })
    await flushPromises()

    await wrapper.get('input[name="recipientName"]').setValue('測試收件人')
    await wrapper.get('input[name="recipientPhone"]').setValue('0000000')
    await wrapper.get('input[name="recipientAddress"]').setValue('測試地址甲')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('此刊登已被下單，無法購買')
    expect(navigateToMock).not.toHaveBeenCalled()

    handlers.createOrder.mockImplementationOnce((event) => {
      setEventStatus(event, 201)
      return makeDetail()
    })

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(navigateToMock).toHaveBeenCalledWith(`/orders/${ORDER_ID}`)
  })

  it('[FR-013][FR-016][BR-011][BR-013] /orders/:id 賣家可於待出貨出貨並即時更新物流資訊，或主動取消後立即遮罩個資', async () => {
    let shipBody: unknown
    let cancelBody: unknown
    handlers.authMe.mockImplementation(() => makeProfile(SELLER_ID))
    handlers.getOrder.mockImplementation(() => makeDetail({ status: 'PENDING_SHIPMENT' }))
    handlers.shipOrder.mockImplementation(async (event) => {
      shipBody = await readEventJsonBody(event)
      return makeDetail({ status: 'SHIPPING' })
    })

    const shipWrapper = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    await flushPromises()

    for (const expected of ['軟體工程測試書', '作者甲', '9780804429573', '測試出版社', '初版', '電腦資訊', '九成新無劃記', '0000000']) {
      expect(shipWrapper.text()).toContain(expected)
    }

    await shipWrapper.get('input[name="shippingMethod"]').setValue('宅配測試')
    await shipWrapper.get('input[name="trackingNumber"]').setValue('TW-2026-001')
    await shipWrapper.get('form').trigger('submit')

    await vi.waitFor(() => {
      expect(handlers.shipOrder).toHaveBeenCalledTimes(1)
      expect(shipWrapper.text()).toContain('運送中')
      expect(shipWrapper.text()).toContain('TW-2026-001')
    })
    expect(shipBody).toStrictEqual({ shippingMethod: '宅配測試', trackingNumber: 'TW-2026-001' })

    handlers.getOrder.mockImplementation(() => makeDetail({ status: 'PENDING_SHIPMENT' }))
    handlers.cancelOrder.mockImplementation(async (event) => {
      cancelBody = await readEventJsonBody(event)
      return makeDetail({
        status: 'CANCELLED',
        recipientPii: null,
        isRecipientPiiMasked: true,
        cancelReason: '缺貨取消',
      })
    })

    const cancelWrapper = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    await flushPromises()

    await button(cancelWrapper, '取消訂單').trigger('click')
    await cancelWrapper.get('textarea[name="reason"]').setValue('缺貨取消')
    await button(cancelWrapper, '確認取消訂單').trigger('click')

    await vi.waitFor(() => {
      expect(handlers.cancelOrder).toHaveBeenCalledTimes(1)
      expect(cancelWrapper.text()).toContain('已取消')
      expect(cancelWrapper.text()).toContain('收件資訊已遮罩')
    })
    expect(cancelBody).toStrictEqual({ reason: '缺貨取消' })
    expect(cancelWrapper.html()).not.toContain('0000000')
    expect(cancelWrapper.find('input[name="shippingMethod"]').exists()).toBe(false)
  })

  it('[FR-014][FR-015][BR-011][NFR-009] /orders/:id 買家完成取貨與確認收貨流程；賣家於終態與爭議狀態僅見遮罩且無操作鈕', async () => {
    handlers.authMe.mockImplementation(() => makeProfile(BUYER_ID))
    handlers.getOrder.mockImplementation(() => makeDetail({ status: 'SHIPPING' }))
    handlers.pickupOrder.mockImplementation(() => makeDetail({ status: 'PENDING_CONFIRMATION' }))
    handlers.confirmOrder.mockImplementation(() => makeDetail({ status: 'COMPLETED' }))

    const buyerWrapper = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    await flushPromises()

    await button(buyerWrapper, '我已取貨').trigger('click')
    await button(buyerWrapper, '確認已取貨').trigger('click')
    await flushPromises()

    expect(handlers.pickupOrder).toHaveBeenCalledTimes(1)
    expect(buyerWrapper.text()).toContain('待確認收貨')

    await button(buyerWrapper, '確認收貨').trigger('click')
    await button(buyerWrapper, '確認完成收貨').trigger('click')
    await flushPromises()

    expect(handlers.confirmOrder).toHaveBeenCalledTimes(1)
    expect(buyerWrapper.text()).toContain('訂單完成')

    handlers.authMe.mockImplementation(() => makeProfile(SELLER_ID))
    for (const maskedStatus of ['COMPLETED', 'DISPUTED'] as const) {
      handlers.getOrder.mockImplementation(() =>
        makeDetail({ status: maskedStatus, recipientPii: null, isRecipientPiiMasked: true }),
      )
      const sellerWrapper = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
      await flushPromises()

      expect(sellerWrapper.text()).toContain('收件資訊已遮罩')
      expect(sellerWrapper.html()).not.toContain('0000000')
      expect(sellerWrapper.findAll('button')).toHaveLength(0)
    }
  })
})
