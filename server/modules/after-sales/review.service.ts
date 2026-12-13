import type { H3Event } from 'h3'
import type { z } from 'zod'
import type { PublicReviewDto, PublicReviewListDto, ReviewDto } from '#shared/types/after-sales'
import type { AuthContext } from '#shared/types/auth'
import type { OrderAfterSalesContext } from '#shared/types/order'
import type { IOrderService } from '../order/order.service'
import type { DeadlineClock } from '../shared-infra/deadline-clock'
import type { PublicReviewRow, ReviewRepository, ReviewViewRow } from './after-sales.repository'
import { AppError } from '#shared/constants/error-codes'
import { CreateReviewSchema } from '#shared/schemas/after-sales.schema'
import { AfterSalesPolicy } from './after-sales.policy'

interface ReviewServiceDependencies {
  repo: ReviewRepository
  orderService: Pick<IOrderService, 'getOrderContextForAfterSales'>
  clock: DeadlineClock
}

function toPublicReview(row: PublicReviewRow): PublicReviewDto {
  return {
    id: row.id,
    reviewerNickname: row.reviewer_nickname,
    rating: row.rating,
    comment: row.comment,
    createdAt: row.created_at,
  }
}

function toReview(row: ReviewViewRow): ReviewDto {
  return {
    ...toPublicReview(row),
    orderId: row.order_id,
    reviewerId: row.reviewer_id,
    revieweeId: row.reviewee_id,
  }
}

export class ReviewService {
  constructor(private readonly deps: ReviewServiceDependencies) {}

  async submitReview(
    actor: AuthContext,
    input: z.infer<typeof CreateReviewSchema>,
    receivedAt: Date,
  ): Promise<ReviewDto> {
    AfterSalesPolicy.assertActiveActor(actor)
    const reviewInput = CreateReviewSchema.parse(input)
    const order = await this.getOrderContext(reviewInput.orderId)
    AfterSalesPolicy.assertCanSubmitReview(actor.userId, order, receivedAt, this.deps.clock)

    const { review } = await this.deps.repo.submitReviewAtomic({
      ...reviewInput,
      reviewerId: actor.userId,
      receivedAt,
    })
    return toReview(review)
  }

  async listReviewsForOrder(actor: AuthContext, event: H3Event, orderId: string): Promise<ReviewDto[]> {
    AfterSalesPolicy.assertActiveActor(actor)
    const order = await this.getOrderContext(orderId)
    AfterSalesPolicy.assertOrderParticipant(actor.userId, order)
    const rows = await this.deps.repo.findReviewsByOrderId(event, orderId)
    return rows.map(toReview)
  }

  async listReviewsForUser(
    event: H3Event,
    userId: string,
    page: number,
    pageSize: number,
  ): Promise<PublicReviewListDto> {
    const result = await this.deps.repo.findReviewsByReviewee(event, userId, { page, pageSize })
    return { ...result, items: result.items.map(toPublicReview) }
  }

  private async getOrderContext(orderId: string): Promise<OrderAfterSalesContext> {
    const order = await this.deps.orderService.getOrderContextForAfterSales(orderId)
    if (!order) throw new AppError('NOT_FOUND')
    return order
  }
}
