export type DisputeRuling = 'PENDING' | 'BUYER_FAVORED' | 'SELLER_FAVORED'
export type DisputeReason = 'CONDITION_MISMATCH'

export interface EvidenceAssetDto {
  path: string
}

export interface DisputeDetailDto {
  id: string
  orderId: string
  initiatorId: string
  reason: DisputeReason
  buyerDescription: string
  buyerEvidence: EvidenceAssetDto[]
  sellerResponse: string | null
  sellerEvidence: EvidenceAssetDto[]
  ruling: DisputeRuling
  ruledByAdminId: string | null
  ruledAt: string | null
  createdAt: string
  updatedAt: string
}
