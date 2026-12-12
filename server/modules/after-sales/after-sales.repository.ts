import type { H3Event } from 'h3'
import type { AdminDisputeSummary, Page, PageQuery, Ruling } from '#shared/types/admin'
import type { DisputeReason, DisputeRuling } from '#shared/types/after-sales'
import type { SystemRole } from '#shared/types/auth'
import type { SupabaseClientProvider } from '../shared-infra/supabase.client'
import { AppError } from '#shared/constants/error-codes'

export interface DisputeRow {
  id: string
  order_id: string
  initiator_id: string
  reason: DisputeReason
  buyer_description: string
  buyer_evidence_paths: string[]
  seller_response: string | null
  seller_evidence_paths: string[]
  ruling: DisputeRuling
  ruled_by_admin_id: string | null
  ruled_at: string | null
  created_at: string
  updated_at: string
}

export interface EvidenceAccessContext {
  activeActorRole: SystemRole | null
  dispute: {
    orderId: string
    ruling: DisputeRuling
    buyerEvidencePaths: string[]
    sellerEvidencePaths: string[]
  } | null
}

export interface AfterSalesRepository {
  createDisputeAtomic(params: {
    buyerId: string
    orderId: string
    description: string
    evidencePaths: string[]
    receivedAt: Date
  }): Promise<DisputeRow>
  respondDisputeAtomic(params: {
    sellerId: string
    disputeId: string
    response: string
    evidencePaths: string[]
  }): Promise<DisputeRow>
  adjudicateDisputeAtomic(params: {
    adminId: string
    disputeId: string
    ruling: Ruling
  }): Promise<DisputeRow>
  findDisputeById(event: H3Event, disputeId: string): Promise<DisputeRow | null>
  findDisputeByOrderId(event: H3Event, orderId: string): Promise<DisputeRow | null>
  listDisputesForAdmin(query: PageQuery): Promise<Page<AdminDisputeSummary>>
  findDisputeForAdmin(disputeId: string): Promise<DisputeRow | null>
  findDisputeForAuthCheck(actorId: string, disputeId: string): Promise<EvidenceAccessContext>
  hasOpenDisputesForUser(userId: string): Promise<boolean>
}

export interface PublicReviewRow {
  id: string
  reviewer_nickname: string
  rating: number
  comment: string | null
  created_at: string
}

export interface ReviewViewRow extends PublicReviewRow {
  order_id: string
  reviewer_id: string
  reviewee_id: string
}

export interface ReviewRepository {
  submitReviewAtomic(params: {
    orderId: string
    reviewerId: string
    rating: number
    receivedAt: Date
    comment?: string
  }): Promise<{ review: ReviewViewRow, averageRating: number }>
  findReviewsByOrderId(event: H3Event, orderId: string): Promise<ReviewViewRow[]>
  findReviewsByReviewee(event: H3Event, userId: string, query: PageQuery): Promise<{
    items: PublicReviewRow[]
    averageRating: number | null
    total: number
  }>
}

export class SupabaseAfterSalesRepository {
  constructor(
    private readonly clients: SupabaseClientProvider,
    private readonly event: H3Event,
  ) {}

  createDisputeAtomic(_params: Parameters<AfterSalesRepository['createDisputeAtomic']>[0]): Promise<DisputeRow> {
    return Promise.reject(new AppError('INTERNAL_ERROR'))
  }

  adjudicateDisputeAtomic(_params: Parameters<AfterSalesRepository['adjudicateDisputeAtomic']>[0]): Promise<DisputeRow> {
    return Promise.reject(new AppError('INTERNAL_ERROR'))
  }

  submitReviewAtomic(
    _params: Parameters<ReviewRepository['submitReviewAtomic']>[0],
  ): ReturnType<ReviewRepository['submitReviewAtomic']> {
    return Promise.reject(new AppError('INTERNAL_ERROR'))
  }

  findReviewsByReviewee(_event: H3Event, _userId: string, _page: PageQuery): ReturnType<ReviewRepository['findReviewsByReviewee']> {
    return Promise.reject(new AppError('INTERNAL_ERROR'))
  }
}
