import type { H3Event } from 'h3'
import type { AuditLogService } from '#server/modules/shared-infra/audit-log.service'
import type { DeadlineClock } from '#server/modules/shared-infra/deadline-clock'
import type { AuthContext } from '#shared/types/auth'
import type { ListingStatus } from '#shared/types/listing'
import type {
  AdminOrderSummary,
  CreateOrderInput,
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
  VerifiedRecipientPiiContext,
} from '#shared/types/order'

export interface OrderListingSummary {
  id: string
  sellerId: string
  status: ListingStatus
}

export type OrderRow = Omit<OrderDetailDto, 'recipientPii' | 'isRecipientPiiMasked'>

export interface OrderRepository {
  findListingForOrder(listingId: string): Promise<OrderListingSummary | null>
  createOrderAtomic(params: { buyerId: string; input: CreateOrderInput }): Promise<OrderDetailDto>
  findOrderById(event: H3Event, orderId: string): Promise<OrderRow | null>
  findOrderForMutation(orderId: string): Promise<OrderRow | null>
  findOrdersByParticipant(
    event: H3Event,
    userId: string,
    query: ListOrdersQueryInput,
  ): Promise<Page<OrderSummaryDto>>
  shipOrderAtomic(
    actor: AuthContext,
    params: {
      orderId: string
      shippingMethod: string
      trackingNumber: string
      receivedAt: Date
    },
  ): Promise<FulfilledOrderDetail>
  markPickedUpAtomic(actor: AuthContext, orderId: string): Promise<FulfilledOrderDetail>
  confirmReceiptAtomic(params: {
    orderId: string
    buyerId: string
    receivedAt: Date
  }): Promise<OrderDetailDto>
  cancelOrderAtomic(params: {
    orderId: string
    actorId: string
    receivedAt: Date
    reason?: string
  }): Promise<OrderDetailDto>
  findOrdersForAdmin(actor: AuthContext, page: PageQuery): Promise<Page<AdminOrderSummary>>
  findMaskedOrderForAdmin(actor: AuthContext, orderId: string): Promise<MaskedOrderDetail | null>
  findRecipientPiiByOrderId(actor: AuthContext, orderId: string): Promise<RecipientPiiDto | null>
  findRecipientPiiForAdmin(
    actor: AuthContext,
    orderId: string,
    context: VerifiedRecipientPiiContext,
  ): Promise<RecipientPiiDto>
  findOrderContextForAfterSales(orderId: string): Promise<OrderAfterSalesContext | null>
  hasOpenOrdersForUser(userId: string, openStatuses: readonly OrderStatus[]): Promise<boolean>
}

export interface OrderServiceDependencies {
  repository: OrderRepository
  clock: Pick<DeadlineClock, 'isBeforeDeadline'>
  auditLog?: AuditLogService
}
