import type { UserProfileDto } from './account'

export interface PageQuery {
  page: number
  pageSize: number
}

export interface Page<T> {
  items: T[]
  total: number
}

export type DeadlineKind = 'ship' | 'confirm' | 'review'
export interface DeadlineSettings {
  shipDeadlineHours: number
  confirmDeadlineHours: number
  reviewDeadlineHours: number
}

export interface AdminUserSummary extends Pick<UserProfileDto, 'id' | 'nickname' | 'role' | 'registeredAt'> {
  isActive: boolean
  deletedAt: string | null
}

export interface AdminUserDetail extends AdminUserSummary, Pick<UserProfileDto, 'averageRating' | 'listingCount' | 'isEmailVerified'> {
  email: string | null
}

interface BookFields {
  title: string
  author: string
  isbn: string | null
  publisher: string | null
  edition: string | null
  category: string
  coverUrl: string | null
}

export interface AdminListingSummary {
  id: string
  bookId: string
  title: string
  sellerId: string
  price: number
  status: 'ACTIVE' | 'LOCKED' | 'SOLD' | 'INACTIVE'
  createdAt: string
}

export interface AdminListingDetail extends AdminListingSummary {
  book: BookFields & { id: string }
  conditionDescription: string
  photoDeclaration: boolean
  photoUrls: string[]
  updatedAt: string
}

export interface AdminOrderSummary {
  id: string
  listingId: string
  buyerId: string
  sellerId: string
  status: 'PENDING_SHIPMENT' | 'SHIPPING' | 'PENDING_CONFIRMATION' | 'COMPLETED' | 'CANCELLED' | 'DISPUTED'
  closingPrice: number
  createdAt: string
}

export type RecipientPiiContext =
  | { context: 'ORDER' }
  | { context: 'DISPUTE', disputeId: string }

// Structural views of Order §4.3 and After-Sales §4.3 until their DTOs are available.
export interface RecipientPiiDto {
  deliveryType: 'HOME_DELIVERY' | 'CONVENIENCE_STORE'
  recipientName: string
  recipientPhone: string
  recipientAddress: string | null
  storeChain: string | null
  storeName: string | null
}

export interface MaskedOrderDetail extends AdminOrderSummary {
  bookSnapshot: BookFields
  snapshotCondition: string
  deliveryType: RecipientPiiDto['deliveryType']
  recipientPii: null
  isRecipientPiiMasked: true
  shipment: {
    id: string
    orderId: string
    shippingMethod: string
    trackingNumber: string
    status: 'SHIPPED' | 'DELIVERED'
    shippedAt: string
    pickedUpAt: string | null
  } | null
  cancelledBy: string | null
  cancelReason: string | null
  updatedAt: string
  shipDeadline: string
  confirmDeadline: string | null
  reviewDeadline: string | null
}

export type Ruling = 'BUYER_FAVORED' | 'SELLER_FAVORED'

export interface AdminDisputeSummary {
  id: string
  orderId: string
  ruling: 'PENDING' | Ruling
  createdAt: string
}

export interface AdminDisputeDetail extends AdminDisputeSummary {
  initiatorId: string
  reason: 'CONDITION_MISMATCH'
  buyerDescription: string
  buyerEvidence: { path: string }[]
  sellerResponse: string | null
  sellerEvidence: { path: string }[]
  ruledByAdminId: string | null
  ruledAt: string | null
  updatedAt: string
}

export interface AuditLogDto {
  id: string
  createdAt: string
  operatorId: string
  actionType: 'USER_SUSPEND' | 'USER_RESTORE' | 'USER_ADMIN_GRANT' | 'LISTING_FORCE_DELIST'
    | 'DISPUTE_ADJUDICATE' | 'DEADLINE_SETTING_UPDATE' | 'RECIPIENT_PII_VIEW'
  targetEntity: 'USER' | 'LISTING' | 'ORDER' | 'DISPUTE' | 'SYSTEM_SETTING'
  targetId: string
  previousState: Record<string, unknown> | null
  newState: Record<string, unknown> | null
  note: string | null
}
