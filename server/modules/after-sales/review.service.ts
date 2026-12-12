import type { H3Event } from 'h3'
import type { z } from 'zod'
import type { CreateReviewSchema } from '#shared/schemas/after-sales.schema'
import type { PublicReviewListDto, ReviewDto } from '#shared/types/after-sales'
import type { AuthContext } from '#shared/types/auth'
import type { DeadlineClock } from '../shared-infra/deadline-clock'
import type { ReviewRepository } from './after-sales.repository'
import type { OrderAfterSalesContext } from './dispute.service'
import { AppError } from '#shared/constants/error-codes'

interface ReviewServiceDependencies {
  repo: ReviewRepository
  orderService: {
    getOrderContextForAfterSales(orderId: string): Promise<OrderAfterSalesContext | null>
  }
  clock: DeadlineClock
}

export class ReviewService {
  constructor(private readonly deps: ReviewServiceDependencies) {}

  submitReview(
    _actor: AuthContext,
    _input: z.infer<typeof CreateReviewSchema>,
    _receivedAt: Date,
  ): Promise<ReviewDto> {
    return Promise.reject(new AppError('INTERNAL_ERROR'))
  }

  listReviewsForOrder(_actor: AuthContext, _event: H3Event, _orderId: string): Promise<ReviewDto[]> {
    return Promise.reject(new AppError('INTERNAL_ERROR'))
  }

  listReviewsForUser(
    _event: H3Event,
    _userId: string,
    _page: number,
    _pageSize: number,
  ): Promise<PublicReviewListDto> {
    return Promise.reject(new AppError('INTERNAL_ERROR'))
  }
}
