import type { H3Event } from 'h3'
import type { DisputeService } from './dispute.service'
import type { ReviewService } from './review.service'
import { AppError } from '#shared/constants/error-codes'
import {
  AdjudicateDisputeSchema,
  CreateDisputeSchema,
  CreateReviewSchema,
  DisputeIdParamSchema,
  DisputeOrderIdParamSchema,
  ListReviewsQuerySchema,
  SellerDisputeResponseSchema,
} from '#shared/schemas/after-sales.schema'
import { PageQuerySchema } from '#shared/schemas/admin.schema'
import { requireAdmin, requireAuth } from '../../utils/guards'
import { sendHttpError } from '../../utils/http-error'

type DisputeMethods<Method extends keyof DisputeService> = {
  [Key in Method]: OmitThisParameter<DisputeService[Key]>
}

export interface AfterSalesHttpServices {
  disputes: DisputeMethods<'raiseDispute' | 'submitSellerResponse' | 'getDisputeById' | 'getDisputeByOrderId'>
  reviews: Pick<ReviewService, 'submitReview' | 'listReviewsForOrder' | 'listReviewsForUser'>
}

function handle<T>(run: (event: H3Event) => Promise<T>) {
  return async (event: H3Event) => {
    try {
      return await run(event)
    }
    catch (error) {
      return sendHttpError(event, error)
    }
  }
}

function disputeId(event: H3Event) {
  return DisputeIdParamSchema.parse({ id: getRouterParam(event, 'id') }).id
}

function privateResponse(event: H3Event) {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
}

export function createAfterSalesHandlers(getServices: (event: H3Event) => Promise<AfterSalesHttpServices>) {
  return {
    createDispute: handle(async (event) => {
      privateResponse(event)
      const actor = await requireAuth(event)
      const input = CreateDisputeSchema.parse(await readBody(event))
      const { disputes } = await getServices(event)
      const result = await disputes.raiseDispute(actor, input, event.context.receivedAt)
      setResponseStatus(event, 201)
      return result
    }),
    respondToDispute: handle(async (event) => {
      privateResponse(event)
      const actor = await requireAuth(event)
      const id = disputeId(event)
      const input = SellerDisputeResponseSchema.parse(await readBody(event))
      const { disputes } = await getServices(event)
      return disputes.submitSellerResponse(actor, id, input)
    }),
    getDispute: handle(async (event) => {
      privateResponse(event)
      const actor = await requireAuth(event)
      const id = disputeId(event)
      const { disputes } = await getServices(event)
      return disputes.getDisputeById(actor, event, id)
    }),
    getDisputeByOrder: handle(async (event) => {
      privateResponse(event)
      const actor = await requireAuth(event)
      const { orderId } = DisputeOrderIdParamSchema.parse({ orderId: getRouterParam(event, 'orderId') })
      const { disputes } = await getServices(event)
      return disputes.getDisputeByOrderId(actor, event, orderId)
    }),
    createReview: handle(async (event) => {
      privateResponse(event)
      const actor = await requireAuth(event)
      const input = CreateReviewSchema.parse(await readBody(event))
      const { reviews } = await getServices(event)
      const result = await reviews.submitReview(actor, input, event.context.receivedAt)
      setResponseStatus(event, 201)
      return result
    }),
    listReviews: handle(async (event) => {
      const { userId, orderId, page, pageSize } = ListReviewsQuerySchema.parse(getQuery(event))
      if (userId) {
        const { reviews } = await getServices(event)
        return reviews.listReviewsForUser(event, userId, page, pageSize)
      }

      if (!orderId) throw new AppError('VALIDATION_ERROR')
      privateResponse(event)
      const actor = await requireAuth(event)
      const { reviews } = await getServices(event)
      const items = await reviews.listReviewsForOrder(actor, event, orderId)
      return { items, averageRating: null, total: items.length }
    }),
  }
}

export function createAfterSalesAdminHandlers(
  getServices: (event: H3Event) => Promise<{
    disputes: DisputeMethods<'listDisputesForAdmin' | 'getDisputeForAdmin' | 'adjudicateDispute'>
  }>,
) {
  return {
    list: handle(async (event) => {
      privateResponse(event)
      const actor = await requireAdmin(event)
      const page = PageQuerySchema.parse(getQuery(event))
      const { disputes } = await getServices(event)
      return disputes.listDisputesForAdmin(actor, page)
    }),
    detail: handle(async (event) => {
      privateResponse(event)
      const actor = await requireAdmin(event)
      const id = disputeId(event)
      const { disputes } = await getServices(event)
      return disputes.getDisputeForAdmin(actor, id)
    }),
    adjudicate: handle(async (event) => {
      privateResponse(event)
      const actor = await requireAdmin(event)
      const id = disputeId(event)
      const input = AdjudicateDisputeSchema.parse(await readBody(event))
      const { disputes } = await getServices(event)
      await disputes.adjudicateDispute(actor, id, input)
      setResponseStatus(event, 204)
    }),
  }
}
