import type { BookCategory } from './listing'
import type { AdminOrderSummary, Page, PageQuery, RecipientPiiDto } from './admin'

export type { AdminOrderSummary, Page, PageQuery, RecipientPiiDto }

export const ORDER_STATUSES = [
  'PENDING_SHIPMENT',
  'SHIPPING',
  'PENDING_CONFIRMATION',
  'COMPLETED',
  'CANCELLED',
  'DISPUTED',
] as const

export type OrderStatus = (typeof ORDER_STATUSES)[number]

export const DELIVERY_TYPES = ['HOME_DELIVERY', 'CONVENIENCE_STORE'] as const
export type DeliveryType = (typeof DELIVERY_TYPES)[number]

export const SHIPMENT_STATUSES = ['SHIPPED', 'DELIVERED'] as const
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number]

export const ORDER_TRANSITION_EVENTS = [
  'SHIP',
  'PICKUP',
  'CONFIRM_RECEIPT',
  'CANCEL_MANUAL',
  'AUTO_CANCEL_EXPIRED',
  'AUTO_COMPLETE_EXPIRED',
  'RAISE_DISPUTE',
  'ADJUDICATE_BUYER_FAVORED',
  'ADJUDICATE_SELLER_FAVORED',
] as const

export type OrderTransitionEvent = (typeof ORDER_TRANSITION_EVENTS)[number]

export type OrderDeadlineStage = 'SHIP' | 'CONFIRM'
export type OrderViewerRole = 'BUYER' | 'SELLER' | 'OTHER'

export interface BookSnapshotDto {
  title: string
  author: string
  isbn: string | null
  publisher: string | null
  edition: string | null
  category: BookCategory
  coverUrl: string | null
}

export interface ShipmentDto {
  id: string
  orderId: string
  shippingMethod: string
  trackingNumber: string
  status: ShipmentStatus
  shippedAt: string
  pickedUpAt: string | null
}

export interface OrderSummaryDto {
  id: string
  listingId: string
  buyerId: string
  sellerId: string
  closingPrice: number
  bookSnapshot: BookSnapshotDto
  status: OrderStatus
  deliveryType: DeliveryType
  createdAt: string
  updatedAt: string
  shipDeadline: string
  confirmDeadline: string | null
  reviewDeadline: string | null
}

export interface OrderDetailDto {
  id: string
  listingId: string
  buyerId: string
  sellerId: string
  closingPrice: number
  bookSnapshot: BookSnapshotDto
  snapshotCondition: string
  status: OrderStatus
  deliveryType: DeliveryType
  recipientPii: RecipientPiiDto | null
  isRecipientPiiMasked: boolean
  shipment: ShipmentDto | null
  cancelledBy: string | null
  cancelReason: string | null
  createdAt: string
  updatedAt: string
  shipDeadline: string
  confirmDeadline: string | null
  reviewDeadline: string | null
}

export type FulfilledOrderDetail = OrderDetailDto & { shipment: ShipmentDto }

export type MaskedOrderDetail = Omit<OrderDetailDto, 'recipientPii' | 'isRecipientPiiMasked'> & {
  recipientPii: null
  isRecipientPiiMasked: true
}

export type VerifiedRecipientPiiContext =
  | { context: 'ORDER'; orderId: string }
  | { context: 'DISPUTE'; orderId: string; disputeId: string }

export interface OrderAfterSalesContext {
  orderId: string
  listingId: string
  buyerId: string
  sellerId: string
  status: OrderStatus
  confirmDeadline: string | null
  reviewDeadline: string | null
}

export interface OrderPiiAccessSubject {
  buyerId: string
  sellerId: string
  status: OrderStatus
}

export interface OrderPiiMaskSubject extends OrderPiiAccessSubject {
  recipientPii: RecipientPiiDto | null
}

export type OrderListRole = 'buyer' | 'seller' | 'all'

export interface OrderIdInput {
  id: string
}

export interface CreateHomeDeliveryOrderInput {
  listingId: string
  deliveryType: 'HOME_DELIVERY'
  recipientName: string
  recipientPhone: string
  recipientAddress: string
}

export interface CreateConvenienceStoreOrderInput {
  listingId: string
  deliveryType: 'CONVENIENCE_STORE'
  recipientName: string
  recipientPhone: string
  storeChain: string
  storeName: string
}

export type CreateOrderInput = CreateHomeDeliveryOrderInput | CreateConvenienceStoreOrderInput

export interface ShipOrderInput {
  shippingMethod: string
  trackingNumber: string
}

export interface CancelOrderInput {
  reason?: string
}

export interface ListOrdersQueryInput {
  role: OrderListRole
  status?: OrderStatus
  page: number
  pageSize: number
}
