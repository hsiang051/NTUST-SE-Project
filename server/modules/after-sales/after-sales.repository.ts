import type { DisputeReason, DisputeRuling } from '#shared/types/after-sales'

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

export interface AfterSalesRepository {
  createDisputeAtomic(params: {
    buyerId: string
    orderId: string
    description: string
    evidencePaths: string[]
    receivedAt: Date
  }): Promise<DisputeRow>
}
