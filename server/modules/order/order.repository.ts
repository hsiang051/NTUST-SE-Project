import type { H3Event } from 'h3'
import type { SupabaseClientProvider } from '#server/modules/shared-infra/supabase.client'
import type { AuthContext } from '#shared/types/auth'
import type { BookCategory } from '#shared/types/listing'
import type {
  AdminOrderSummary,
  CreateOrderInput,
  DeliveryType,
  FulfilledOrderDetail,
  ListOrdersQueryInput,
  MaskedOrderDetail,
  OrderAfterSalesContext,
  OrderDetailDto,
  OrderStatus,
  OrderSummaryDto,
  Page,
  PageQuery,
  RecipientPiiDto,
  ShipmentStatus,
} from '#shared/types/order'
import type { OrderListingSummary, OrderRepository, OrderRow } from './order.ports'

export interface OrderFulfillmentRpcRow {
  id: string
  listing_id: string
  buyer_id: string
  seller_id: string
  closing_price: number
  snapshot_book_title: string
  snapshot_book_author: string
  snapshot_book_isbn: string | null
  snapshot_book_publisher: string | null
  snapshot_book_edition: string | null
  snapshot_book_category: BookCategory
  snapshot_book_cover_url: string | null
  snapshot_condition: string
  status: OrderStatus
  delivery_type: DeliveryType
  cancelled_by: string | null
  cancel_reason: string | null
  created_at: string
  updated_at: string
  ship_deadline: string
  confirm_deadline: string | null
  review_deadline: string | null
  shipment_id: string | null
  shipment_order_id: string | null
  shipping_method: string | null
  tracking_number: string | null
  shipment_status: ShipmentStatus | null
  shipped_at: string | null
  picked_up_at: string | null
}

export class SupabaseOrderRepository implements OrderRepository {
  constructor(private readonly _clients: SupabaseClientProvider) {}

  async findListingForOrder(_listingId: string): Promise<OrderListingSummary | null> {
    throw new Error('Not implemented')
  }

  async createOrderAtomic(_params: { buyerId: string; input: CreateOrderInput }): Promise<OrderDetailDto> {
    throw new Error('Not implemented')
  }

  async findOrderById(_event: H3Event, _orderId: string): Promise<OrderRow | null> {
    throw new Error('Not implemented')
  }

  async findOrderForMutation(_orderId: string): Promise<OrderRow | null> {
    throw new Error('Not implemented')
  }

  async findOrdersByParticipant(
    _event: H3Event,
    _userId: string,
    _query: ListOrdersQueryInput,
  ): Promise<Page<OrderSummaryDto>> {
    throw new Error('Not implemented')
  }

  async shipOrderAtomic(
    _actor: AuthContext,
    _params: {
      orderId: string
      shippingMethod: string
      trackingNumber: string
      receivedAt: Date
    },
  ): Promise<FulfilledOrderDetail> {
    throw new Error('Not implemented')
  }

  async markPickedUpAtomic(_actor: AuthContext, _orderId: string): Promise<FulfilledOrderDetail> {
    throw new Error('Not implemented')
  }

  async confirmReceiptAtomic(_params: {
    orderId: string
    buyerId: string
    receivedAt: Date
  }): Promise<OrderDetailDto> {
    throw new Error('Not implemented')
  }

  async cancelOrderAtomic(_params: {
    orderId: string
    actorId: string
    receivedAt: Date
    reason?: string
  }): Promise<OrderDetailDto> {
    throw new Error('Not implemented')
  }

  async findOrdersForAdmin(_actor: AuthContext, _page: PageQuery): Promise<Page<AdminOrderSummary>> {
    throw new Error('Not implemented')
  }

  async findMaskedOrderForAdmin(_actor: AuthContext, _orderId: string): Promise<MaskedOrderDetail | null> {
    throw new Error('Not implemented')
  }

  async findRecipientPiiByOrderId(_actor: AuthContext, _orderId: string): Promise<RecipientPiiDto | null> {
    throw new Error('Not implemented')
  }

  async findRecipientPiiForAdmin(_actor: AuthContext, _orderId: string): Promise<RecipientPiiDto> {
    throw new Error('Not implemented')
  }

  async findOrderContextForAfterSales(_orderId: string): Promise<OrderAfterSalesContext | null> {
    throw new Error('Not implemented')
  }

  async hasOpenOrdersForUser(_userId: string, _openStatuses: readonly OrderStatus[]): Promise<boolean> {
    throw new Error('Not implemented')
  }
}

export function createOrderRepository(clients: SupabaseClientProvider): OrderRepository {
  return new SupabaseOrderRepository(clients)
}
