/**
 * [FR-017][FR-018][FR-019][BR-004][BR-006][BR-007][BR-008][BR-009][BR-011][NFR-002][NFR-005][NFR-009]
 * [UT-AFS-02][UT-AFS-10][UT-AFS-11][UT-AFS-12][INT-AFS-03][INT-ADM-05]
 * Page integration tests for /orders/:id integrating DisputeForm, EvidenceViewer, and ReviewForm.
 */
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UserProfileDto } from '#shared/types/account'
import type { DisputeDetailDto, ReviewDto } from '#shared/types/after-sales'
import type { OrderDetailDto } from '#shared/types/order'
import OrderDetailPage from '~/pages/orders/[id].vue'

const BUYER_ID = '11111111-1111-4111-8111-111111111111'
const SELLER_ID = '22222222-2222-4222-8222-222222222222'
const LISTING_ID = '55555555-5555-4555-8555-555555555555'
const ORDER_ID = '66666666-6666-4666-8666-666666666666'
const DISPUTE_ID = '77777777-7777-4777-8777-777777777777'
const SHIPMENT_ID = '88888888-8888-4888-8888-888888888888'
const REVIEW_ID = '99999999-9999-4999-8999-999999999999'

const BUYER_EVIDENCE = `dispute_evidence/${BUYER_ID}/10000000-0000-4000-8000-000000000001.png`
const SELLER_EVIDENCE = `dispute_evidence/${SELLER_ID}/10000000-0000-4000-8000-000000000002.png`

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
  if (event.web?.request) return await event.web.request.json()
  if (typeof event._requestBody === 'string') return JSON.parse(event._requestBody) as unknown
  if (event._requestBody !== undefined) return await new Response(event._requestBody as BodyInit).json()
  return undefined
}

function setEventStatus(event: EndpointTestEvent, statusCode: number): void {
  event.node.res.statusCode = statusCode
}

const handlers = {
  authMe: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getOrder: vi.fn<(event: EndpointTestEvent) => unknown>(),
  confirmOrder: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getDisputeByOrder: vi.fn<(event: EndpointTestEvent) => unknown>(),
  createDispute: vi.fn<(event: EndpointTestEvent) => unknown>(),
  respondDispute: vi.fn<(event: EndpointTestEvent) => unknown>(),
  listReviews: vi.fn<(event: EndpointTestEvent) => unknown>(),
  createReview: vi.fn<(event: EndpointTestEvent) => unknown>(),
  uploadImage: vi.fn<(event: EndpointTestEvent) => unknown>(),
  signedUrl: vi.fn<(event: EndpointTestEvent) => unknown>(),
}

beforeAll(() => {
  registerEndpoint('/api/auth/me', { method: 'GET', handler: event => handlers.authMe(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/orders/${ORDER_ID}`, { method: 'GET', handler: event => handlers.getOrder(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/orders/${ORDER_ID}/confirm`, { method: 'POST', handler: event => handlers.confirmOrder(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/disputes/by-order/${ORDER_ID}`, { method: 'GET', handler: event => handlers.getDisputeByOrder(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/disputes', { method: 'POST', handler: event => handlers.createDispute(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/disputes/${DISPUTE_ID}/respond`, { method: 'POST', handler: event => handlers.respondDispute(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/reviews', { method: 'GET', handler: event => handlers.listReviews(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/reviews', { method: 'POST', handler: event => handlers.createReview(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/uploads/images', { method: 'POST', handler: event => handlers.uploadImage(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/uploads/signed-url', { method: 'GET', handler: event => handlers.signedUrl(event as unknown as EndpointTestEvent) })
})

beforeEach(() => {
  for (const fn of Object.values(handlers)) fn.mockReset()
  handlers.authMe.mockImplementation(() => makeProfile(BUYER_ID))
  handlers.getDisputeByOrder.mockImplementation((event) => {
    setEventStatus(event, 404)
    return { error: { code: 'NOT_FOUND', message: '找不到指定的訂單或爭議案件', details: null, requestId: 'req_404' } }
  })
  handlers.listReviews.mockImplementation(() => ({ items: [], averageRating: null, total: 0 }))
  handlers.signedUrl.mockImplementation(event => ({
    signedUrl: `https://storage.local.invalid/${encodeURIComponent(readEventQuery(event).path ?? '')}`,
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
  }))
})

function button(wrapper: VueWrapper, label: string) {
  const found = wrapper.findAll('button').find(el => el.text().trim() === label)
  if (!found) throw new Error(`Missing button "${label}"`)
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
    registeredAt: new Date(Date.now() - 86_400_000).toISOString(),
  }
}

function makeOrder(overrides: Partial<OrderDetailDto> = {}): OrderDetailDto {
  const now = Date.now()
  const status = overrides.status ?? 'PENDING_CONFIRMATION'
  return {
    id: ORDER_ID,
    listingId: LISTING_ID,
    buyerId: BUYER_ID,
    sellerId: SELLER_ID,
    closingPrice: 250,
    bookSnapshot: {
      title: '軟體工程測試書',
      author: '作者甲',
      isbn: '9780804429573',
      publisher: '測試出版社',
      edition: '初版',
      category: 'COMPUTER_IT',
      coverUrl: null,
    },
    snapshotCondition: '九成新無劃記',
    status,
    deliveryType: 'HOME_DELIVERY',
    recipientPii: overrides.isRecipientPiiMasked
      ? null
      : {
          deliveryType: 'HOME_DELIVERY',
          recipientName: '測試收件人',
          recipientPhone: '0000000',
          recipientAddress: '測試地址甲',
          storeChain: null,
          storeName: null,
        },
    isRecipientPiiMasked: overrides.isRecipientPiiMasked ?? false,
    shipment: status === 'CANCELLED'
      ? null
      : {
          id: SHIPMENT_ID,
          orderId: ORDER_ID,
          shippingMethod: '宅配測試',
          trackingNumber: 'TW-2026-001',
          status: 'DELIVERED',
          shippedAt: new Date(now - 10_000_000).toISOString(),
          pickedUpAt: new Date(now - 5_000_000).toISOString(),
        },
    cancelledBy: status === 'CANCELLED' ? SELLER_ID : null,
    cancelReason: status === 'CANCELLED' ? '買家有理裁決取消' : null,
    createdAt: new Date(now - 20_000_000).toISOString(),
    updatedAt: new Date(now - 1_000_000).toISOString(),
    shipDeadline: new Date(now - 8_000_000).toISOString(),
    confirmDeadline: status === 'PENDING_CONFIRMATION' || status === 'DISPUTED' || status === 'COMPLETED'
      ? new Date(now + 3_600_000).toISOString()
      : null,
    reviewDeadline: status === 'COMPLETED' ? new Date(now + 3_600_000).toISOString() : null,
    ...overrides,
  }
}

function makeDispute(overrides: Partial<DisputeDetailDto> = {}): DisputeDetailDto {
  const now = new Date().toISOString()
  return {
    id: DISPUTE_ID,
    orderId: ORDER_ID,
    initiatorId: BUYER_ID,
    reason: 'CONDITION_MISMATCH',
    buyerDescription: '封面破損未揭露',
    buyerEvidence: [{ path: BUYER_EVIDENCE }],
    sellerResponse: null,
    sellerEvidence: [],
    ruling: 'PENDING',
    ruledByAdminId: null,
    ruledAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function makeReview(overrides: Partial<ReviewDto> = {}): ReviewDto {
  return {
    id: REVIEW_ID,
    orderId: ORDER_ID,
    reviewerId: BUYER_ID,
    revieweeId: SELLER_ID,
    reviewerNickname: '測試買家',
    rating: 5,
    comment: '書況相符',
    createdAt: new Date().toISOString(),
    ...overrides,
  }
}

describe('[FR-017][FR-018][FR-019][INT-AFS-03][INT-ADM-05] /orders/:id after-sales UI workflows', () => {
  it('[FR-017][BR-004][BR-006][NFR-002][INT-AFS-03] buyer raises dispute, reloads order to DISPUTED, and views signed evidence', async () => {
    const dispute = makeDispute()
    let currentOrder = makeOrder({ status: 'PENDING_CONFIRMATION' })
    let disputeCreatedBody: unknown

    handlers.getOrder.mockImplementation(() => currentOrder)
    handlers.uploadImage.mockImplementation((event) => {
      setEventStatus(event, 201)
      return { bucket: 'dispute-evidence', path: BUYER_EVIDENCE, mimeType: 'image/png', sizeBytes: 64, publicUrl: null }
    })
    handlers.createDispute.mockImplementation(async (event) => {
      disputeCreatedBody = await readEventJsonBody(event)
      currentOrder = makeOrder({ status: 'DISPUTED' })
      setEventStatus(event, 201)
      return dispute
    })

    const wrapper = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    try {
      await flushPromises()
      expect(button(wrapper, '提出爭議')).toBeTruthy()
      expect(button(wrapper, '確認收貨')).toBeTruthy()

      await wrapper.get('textarea').setValue('封面破損未揭露')
      const fileInput = wrapper.get('input[type="file"]')
      Object.defineProperty(fileInput.element, 'files', {
        value: [new File(['png'], 'damage.png', { type: 'image/png' })],
      })
      await fileInput.trigger('change')
      await wrapper.get('form').trigger('submit.prevent')

      await vi.waitFor(() => {
        expect(handlers.createDispute).toHaveBeenCalledTimes(1)
        expect(wrapper.text()).toContain('爭議處理中')
      })
      await flushPromises()

      expect(disputeCreatedBody).toEqual({
        orderId: ORDER_ID,
        reason: 'CONDITION_MISMATCH',
        description: '封面破損未揭露',
        evidencePhotoPaths: [BUYER_EVIDENCE],
      })
      expect(wrapper.findAll('button').some(el => el.text().trim() === '提出爭議')).toBe(false)
      expect(wrapper.findAll('button').some(el => el.text().trim() === '確認收貨')).toBe(false)
      expect(wrapper.text()).toContain('封面破損未揭露')

      await button(wrapper, '證據 1').trigger('click')
      await vi.waitFor(() => {
        expect(handlers.signedUrl).toHaveBeenCalledTimes(1)
        expect(wrapper.get('img').attributes('src')).toContain(encodeURIComponent(BUYER_EVIDENCE))
      })
    }
    finally {
      wrapper.unmount()
    }
  })

  it('[FR-017][BR-004][BR-006][NFR-005][UT-AFS-02] hides raise form when confirmDeadline has passed or viewer is seller', async () => {
    handlers.getOrder.mockImplementation(() => makeOrder({
      status: 'PENDING_CONFIRMATION',
      confirmDeadline: new Date(Date.now() - 10_000).toISOString(),
    }))

    const expiredBuyerWrapper = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    try {
      await flushPromises()
      expect(expiredBuyerWrapper.findAll('button').some(el => el.text().trim() === '提出爭議')).toBe(false)
      expect(expiredBuyerWrapper.text()).toContain('已超過確認收貨期限')
    }
    finally {
      expiredBuyerWrapper.unmount()
    }

    handlers.authMe.mockImplementation(() => makeProfile(SELLER_ID))
    handlers.getOrder.mockImplementation(() => makeOrder({ status: 'PENDING_CONFIRMATION' }))
    const sellerWrapper = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    try {
      await flushPromises()
      expect(sellerWrapper.findAll('button').some(el => el.text().trim() === '提出爭議')).toBe(false)
      expect(sellerWrapper.text()).toContain('0000000')
    }
    finally {
      sellerWrapper.unmount()
    }
  })

  it('[FR-017][FR-018][BR-007][BR-011][NFR-009][INT-AFS-03] hides seller recipient PII after dispute and lets seller respond with evidence', async () => {
    handlers.authMe.mockImplementation(() => makeProfile(SELLER_ID))
    handlers.getOrder.mockImplementation(() => makeOrder({ status: 'PENDING_CONFIRMATION' }))

    const preDisputeSeller = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    try {
      await flushPromises()
      expect(preDisputeSeller.text()).toContain('0000000')
      expect(preDisputeSeller.text()).toContain('測試地址甲')
    }
    finally {
      preDisputeSeller.unmount()
    }

    const pendingDispute = makeDispute()
    const respondedDispute = makeDispute({
      sellerResponse: '出貨前實拍與對話紀錄',
      sellerEvidence: [{ path: SELLER_EVIDENCE }],
    })
    handlers.getOrder.mockImplementation(() => makeOrder({
      status: 'DISPUTED',
      recipientPii: null,
      isRecipientPiiMasked: true,
    }))
    handlers.getDisputeByOrder.mockImplementation(() => pendingDispute)
    handlers.uploadImage.mockImplementation((event) => {
      setEventStatus(event, 201)
      return { bucket: 'dispute-evidence', path: SELLER_EVIDENCE, mimeType: 'image/png', sizeBytes: 64, publicUrl: null }
    })
    handlers.respondDispute.mockImplementation(() => respondedDispute)

    const disputedSeller = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    try {
      await flushPromises()
      expect(disputedSeller.text()).toContain('收件資訊已遮罩')
      expect(disputedSeller.html()).not.toContain('0000000')
      expect(disputedSeller.html()).not.toContain('測試地址甲')
      expect(button(disputedSeller, '證據 1')).toBeTruthy()
      expect(button(disputedSeller, '送出回應')).toBeTruthy()

      await disputedSeller.get('textarea').setValue('出貨前實拍與對話紀錄')
      const fileInput = disputedSeller.get('input[type="file"]')
      Object.defineProperty(fileInput.element, 'files', {
        value: [new File(['png'], 'chat.png', { type: 'image/png' })],
      })
      await fileInput.trigger('change')
      await disputedSeller.get('form').trigger('submit.prevent')

      await vi.waitFor(() => {
        expect(handlers.respondDispute).toHaveBeenCalledTimes(1)
        expect(disputedSeller.text()).toContain('出貨前實拍與對話紀錄')
      })
    }
    finally {
      disputedSeller.unmount()
    }
  })

  it('[FR-018][FR-019][BR-008][BR-009][INT-ADM-05] hides respond form after ruling and keeps cancelled orders unreviewable', async () => {
    handlers.authMe.mockImplementation(() => makeProfile(SELLER_ID))
    handlers.getOrder.mockImplementation(() => makeOrder({
      status: 'CANCELLED',
      recipientPii: null,
      isRecipientPiiMasked: true,
    }))
    handlers.getDisputeByOrder.mockImplementation(() => makeDispute({
      ruling: 'BUYER_FAVORED',
      sellerResponse: '賣家說明',
      sellerEvidence: [{ path: SELLER_EVIDENCE }],
      ruledAt: new Date().toISOString(),
    }))

    const buyerFavoredWrapper = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    try {
      await flushPromises()
      expect(buyerFavoredWrapper.text()).toContain('買家有理')
      expect(buyerFavoredWrapper.findAll('button').some(el => el.text().trim() === '送出回應')).toBe(false)
      expect(buyerFavoredWrapper.findAll('button').some(el => el.text().trim() === '送出評價')).toBe(false)
      expect(handlers.listReviews).not.toHaveBeenCalled()
    }
    finally {
      buyerFavoredWrapper.unmount()
    }

    handlers.getOrder.mockImplementation(() => makeOrder({
      status: 'COMPLETED',
      recipientPii: null,
      isRecipientPiiMasked: true,
    }))
    handlers.getDisputeByOrder.mockImplementation(() => makeDispute({
      ruling: 'SELLER_FAVORED',
      sellerResponse: '賣家說明',
      sellerEvidence: [{ path: SELLER_EVIDENCE }],
      ruledAt: new Date().toISOString(),
    }))

    const sellerFavoredWrapper = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    try {
      await flushPromises()
      expect(sellerFavoredWrapper.text()).toContain('賣家有理')
      expect(sellerFavoredWrapper.findAll('button').some(el => el.text().trim() === '送出回應')).toBe(false)
      expect(button(sellerFavoredWrapper, '送出評價')).toBeTruthy()
    }
    finally {
      sellerFavoredWrapper.unmount()
    }
  })

  it('[FR-019][BR-009][UT-AFS-10][UT-AFS-11][UT-AFS-12] shows ReviewForm on confirm, hides after review or expiry, and enforces one review per party', async () => {
    const buyerReview = makeReview()
    let currentOrder = makeOrder({ status: 'PENDING_CONFIRMATION' })
    handlers.getOrder.mockImplementation(() => currentOrder)
    handlers.confirmOrder.mockImplementation(() => {
      currentOrder = makeOrder({ status: 'COMPLETED' })
      return currentOrder
    })
    handlers.createReview.mockImplementation((event) => {
      setEventStatus(event, 201)
      return buyerReview
    })

    const confirmAndReviewWrapper = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    try {
      await flushPromises()
      await button(confirmAndReviewWrapper, '確認收貨').trigger('click')
      await button(confirmAndReviewWrapper, '確認完成收貨').trigger('click')

      await vi.waitFor(() => {
        expect(handlers.confirmOrder).toHaveBeenCalledTimes(1)
        expect(handlers.listReviews).toHaveBeenCalledTimes(1)
        expect(button(confirmAndReviewWrapper, '送出評價')).toBeTruthy()
      })

      await confirmAndReviewWrapper.get('input[type="radio"][value="5"]').setValue(true)
      await confirmAndReviewWrapper.get('textarea').setValue('書況相符')
      await confirmAndReviewWrapper.get('form').trigger('submit.prevent')

      await vi.waitFor(() => {
        expect(handlers.createReview).toHaveBeenCalledTimes(1)
        expect(confirmAndReviewWrapper.text()).toContain('書況相符')
      })
      expect(confirmAndReviewWrapper.findAll('button').some(el => el.text().trim() === '送出評價')).toBe(false)
    }
    finally {
      confirmAndReviewWrapper.unmount()
    }

    // Existing buyer review blocks duplicate ReviewForm for buyer, but seller can still review within deadline.
    handlers.getOrder.mockImplementation(() => makeOrder({ status: 'COMPLETED' }))
    handlers.listReviews.mockImplementation(() => ({ items: [buyerReview], averageRating: null, total: 1 }))

    const reviewedBuyerWrapper = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    try {
      await flushPromises()
      expect(reviewedBuyerWrapper.text()).toContain('書況相符')
      expect(reviewedBuyerWrapper.findAll('button').some(el => el.text().trim() === '送出評價')).toBe(false)
    }
    finally {
      reviewedBuyerWrapper.unmount()
    }

    handlers.authMe.mockImplementation(() => makeProfile(SELLER_ID))
    handlers.getOrder.mockImplementation(() => makeOrder({
      status: 'COMPLETED',
      recipientPii: null,
      isRecipientPiiMasked: true,
    }))
    const unreviewedSellerWrapper = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    try {
      await flushPromises()
      expect(button(unreviewedSellerWrapper, '送出評價')).toBeTruthy()
    }
    finally {
      unreviewedSellerWrapper.unmount()
    }

    // Expired reviewDeadline hides ReviewForm even if seller has not reviewed yet.
    handlers.getOrder.mockImplementation(() => makeOrder({
      status: 'COMPLETED',
      recipientPii: null,
      isRecipientPiiMasked: true,
      reviewDeadline: new Date(Date.now() - 10_000).toISOString(),
    }))
    const expiredSellerWrapper = await mountSuspended(OrderDetailPage, { route: `/orders/${ORDER_ID}` })
    try {
      await flushPromises()
      expect(expiredSellerWrapper.findAll('button').some(el => el.text().trim() === '送出評價')).toBe(false)
      expect(expiredSellerWrapper.text()).toContain('已超過評價期限')
      expect(expiredSellerWrapper.text()).toContain('書況相符')
    }
    finally {
      expiredSellerWrapper.unmount()
    }
  })
})
