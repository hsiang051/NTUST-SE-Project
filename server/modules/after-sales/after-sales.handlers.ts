import type { H3Event } from 'h3'
import type { DisputeService } from './dispute.service'
import type { ReviewService } from './review.service'
import { AppError } from '#shared/constants/error-codes'

export interface AfterSalesHttpServices {
  disputes: Pick<DisputeService, 'raiseDispute' | 'submitSellerResponse' | 'getDisputeById' | 'getDisputeByOrderId'>
  reviews: Pick<ReviewService, 'submitReview' | 'listReviewsForOrder' | 'listReviewsForUser'>
}

export function createAfterSalesHandlers(_getServices: (event: H3Event) => Promise<AfterSalesHttpServices>) {
  const pending = async (_event: H3Event): Promise<unknown> => {
    throw new AppError('INTERNAL_ERROR')
  }
  return {
    createDispute: pending,
    respondToDispute: pending,
    getDispute: pending,
    getDisputeByOrder: pending,
    createReview: pending,
    listReviews: pending,
  }
}
