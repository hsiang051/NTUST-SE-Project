/**
 * HTTP boundary subset with service doubles.
 * [FR-017][BR-004][UT-AFS-02] Forwards the middleware receipt timestamp.
 * [FR-017][NFR-005][UT-AFS-04] Rejects anonymous requests and untrusted identity fields.
 * [FR-018][BR-007][UT-AFS-05] Normalizes a seller response and routes it to its case.
 * [FR-018][NFR-005][UT-AFS-06] Reads dispute details without shared caching.
 * [FR-019][BR-009][UT-AFS-11] Forwards review submissions with the receipt timestamp.
 * [FR-019][NFR-005][UT-AFS-13] Rejects reviewer IDs from the body.
 * [FR-019][NFR-005][UT-AFS-14] Keeps public and order-scoped review reads distinct.
 */
import type { H3Event } from 'h3'
import type { AfterSalesHttpServices } from '#server/modules/after-sales/after-sales.handlers'
import type { AuthContext } from '#shared/types/auth'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAfterSalesHandlers } from '#server/modules/after-sales/after-sales.handlers'

const buyerId = '10000000-0000-4000-8000-000000000001'
const orderId = '10000000-0000-4000-8000-000000000002'
const disputeId = '10000000-0000-4000-8000-000000000003'
const receivedAt = new Date('2026-12-01T00:00:00.000Z')
const requestId = 'req_after_sales_test'
const actor: AuthContext = {
  userId: buyerId, email: 'buyer@example.invalid', role: 'MEMBER', isEmailVerified: false, isActive: true,
}
const disputeInput = {
  orderId,
  reason: 'CONDITION_MISMATCH',
  description: '封面破損',
  evidencePhotoPaths: [`dispute_evidence/${buyerId}/10000000-0000-4000-8000-000000000004.jpg`],
}
const reviewInput = { orderId, rating: 4 }
const dispute = { id: disputeId }
const review = { rating: 4 }
const publicReviews = { items: [], averageRating: 4.8, total: 4 }

function makeEvent(auth: AuthContext | null = actor): H3Event {
  return { context: { auth, requestId, receivedAt } } as H3Event
}

const readBody = vi.fn()
const getQuery = vi.fn()
const getRouterParam = vi.fn()
const setResponseStatus = vi.fn()
const setResponseHeader = vi.fn()

function setup() {
  const services = {
    disputes: {
      raiseDispute: vi.fn().mockResolvedValue(dispute),
      submitSellerResponse: vi.fn().mockResolvedValue(dispute),
      getDisputeById: vi.fn().mockResolvedValue(dispute),
      getDisputeByOrderId: vi.fn().mockResolvedValue(dispute),
    },
    reviews: {
      submitReview: vi.fn().mockResolvedValue(review),
      listReviewsForOrder: vi.fn().mockResolvedValue([review]),
      listReviewsForUser: vi.fn().mockResolvedValue(publicReviews),
    },
  }
  const getServices = vi.fn<() => Promise<AfterSalesHttpServices>>().mockResolvedValue(services)
  return { handlers: createAfterSalesHandlers(getServices), services, getServices }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('readBody', readBody)
  vi.stubGlobal('getQuery', getQuery)
  vi.stubGlobal('getRouterParam', getRouterParam)
  vi.stubGlobal('setResponseStatus', setResponseStatus)
  vi.stubGlobal('setResponseHeader', setResponseHeader)
})

afterEach(() => vi.unstubAllGlobals())

describe('[FR-017][NFR-005][UT-AFS-04] dispute HTTP boundary', () => {
  it('[FR-017][NFR-005][UT-AFS-04] rejects anonymous requests before reading the body', async () => {
    const { handlers, getServices } = setup()
    const event = makeEvent(null)
    await expect(handlers.createDispute(event)).resolves.toMatchObject({ error: { code: 'UNAUTHORIZED', requestId } })
    expect(setResponseStatus).toHaveBeenCalledWith(event, 401)
    expect(readBody).not.toHaveBeenCalled()
    expect(getServices).not.toHaveBeenCalled()
  })

  it('[FR-017][NFR-005][UT-AFS-04] rejects a buyer body with an actorId', async () => {
    const { handlers, getServices } = setup()
    const event = makeEvent()
    readBody.mockResolvedValue({ ...disputeInput, actorId: buyerId })
    await expect(handlers.createDispute(event)).resolves.toMatchObject({ error: { code: 'VALIDATION_ERROR', requestId } })
    expect(setResponseStatus).toHaveBeenCalledWith(event, 400)
    expect(getServices).not.toHaveBeenCalled()
  })

  it('[FR-017][BR-004][UT-AFS-02] returns 201 and forwards the server receipt timestamp', async () => {
    const { handlers, services } = setup()
    const event = makeEvent()
    readBody.mockResolvedValue(disputeInput)
    await expect(handlers.createDispute(event)).resolves.toEqual(dispute)
    expect(services.disputes.raiseDispute).toHaveBeenCalledExactlyOnceWith(actor, disputeInput, receivedAt)
    expect(setResponseStatus).toHaveBeenCalledWith(event, 201)
  })

  it('[FR-018][BR-007][UT-AFS-05] submits a seller response with omitted attachments normalized', async () => {
    const { handlers, services } = setup()
    getRouterParam.mockReturnValue(disputeId)
    readBody.mockResolvedValue({ response: ' 書況回覆 ' })
    await expect(handlers.respondToDispute(makeEvent())).resolves.toEqual(dispute)
    expect(services.disputes.submitSellerResponse).toHaveBeenCalledExactlyOnceWith(actor, disputeId, {
      response: '書況回覆',
      evidencePhotoPaths: [],
    })
  })

  it('[FR-018][NFR-005][UT-AFS-06] scopes both dispute detail routes and sets no-store', async () => {
    const { handlers, services } = setup()
    const event = makeEvent()
    getRouterParam.mockImplementation((_event, name) => name === 'id' ? disputeId : orderId)
    await expect(handlers.getDispute(event)).resolves.toEqual(dispute)
    await expect(handlers.getDisputeByOrder(event)).resolves.toEqual(dispute)
    expect(services.disputes.getDisputeById).toHaveBeenCalledExactlyOnceWith(actor, event, disputeId)
    expect(services.disputes.getDisputeByOrderId).toHaveBeenCalledExactlyOnceWith(actor, event, orderId)
    expect(setResponseHeader).toHaveBeenCalledTimes(2)
    expect(setResponseHeader).toHaveBeenCalledWith(event, 'Cache-Control', 'private, no-store')
  })
})

describe('[FR-019][NFR-005][UT-AFS-13] review HTTP boundary', () => {
  it('[FR-019][NFR-005][UT-AFS-13] rejects a supplied reviewer ID before delegation', async () => {
    const { handlers, getServices } = setup()
    const event = makeEvent()
    readBody.mockResolvedValue({ ...reviewInput, reviewerId: buyerId })
    await expect(handlers.createReview(event)).resolves.toMatchObject({ error: { code: 'VALIDATION_ERROR', requestId } })
    expect(setResponseStatus).toHaveBeenCalledWith(event, 400)
    expect(getServices).not.toHaveBeenCalled()
  })

  it('[FR-019][BR-009][UT-AFS-11] returns 201 and forwards the server receipt timestamp', async () => {
    const { handlers, services } = setup()
    const event = makeEvent()
    readBody.mockResolvedValue(reviewInput)
    await expect(handlers.createReview(event)).resolves.toEqual(review)
    expect(services.reviews.submitReview).toHaveBeenCalledExactlyOnceWith(actor, reviewInput, receivedAt)
    expect(setResponseStatus).toHaveBeenCalledWith(event, 201)
  })

  it('[FR-019][NFR-005][UT-AFS-14] allows anonymous user reviews and requires a session for order reviews', async () => {
    const { handlers, services } = setup()
    const event = makeEvent(null)
    getQuery.mockReturnValueOnce({ userId: buyerId, pageSize: '1' }).mockReturnValueOnce({ orderId })
    await expect(handlers.listReviews(event)).resolves.toEqual(publicReviews)
    expect(services.reviews.listReviewsForUser).toHaveBeenCalledExactlyOnceWith(event, buyerId, 1, 1)
    await expect(handlers.listReviews(event)).resolves.toMatchObject({ error: { code: 'UNAUTHORIZED', requestId } })
    expect(setResponseStatus).toHaveBeenCalledWith(event, 401)
    expect(services.reviews.listReviewsForOrder).not.toHaveBeenCalled()
  })

  it('[FR-019][NFR-005][UT-AFS-14] returns an order-scoped list with a null average', async () => {
    const { handlers, services } = setup()
    const event = makeEvent()
    getQuery.mockReturnValue({ orderId })
    await expect(handlers.listReviews(event)).resolves.toEqual({ items: [review], averageRating: null, total: 1 })
    expect(services.reviews.listReviewsForOrder).toHaveBeenCalledExactlyOnceWith(actor, event, orderId)
    expect(setResponseHeader).toHaveBeenCalledWith(event, 'Cache-Control', 'private, no-store')
  })
})
