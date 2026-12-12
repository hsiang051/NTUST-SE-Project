import type { H3Event } from 'h3'
import type { AdminDisputeSummary, Page, PageQuery, Ruling } from '#shared/types/admin'
import type { DisputeReason, DisputeRuling } from '#shared/types/after-sales'
import type { SystemRole } from '#shared/types/auth'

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
