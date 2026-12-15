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

export interface ReviewDto {
  id: string
  orderId: string
  reviewerId: string
  revieweeId: string
  reviewerNickname: string
  rating: number
  comment: string | null
  createdAt: string
}

export type PublicReviewDto = Pick<ReviewDto, 'id' | 'reviewerNickname' | 'rating' | 'comment' | 'createdAt'>

export interface PublicReviewListDto {
  items: PublicReviewDto[]
  averageRating: number | null
  total: number
}
