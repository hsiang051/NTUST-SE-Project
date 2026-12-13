import type { H3Event } from 'h3'
import { AppError, ERROR_CODES } from '#shared/constants/error-codes'
import type { AuthContext } from '#shared/types/auth'
import {
  ORDER_STATUSES,
  type AdminOrderSummary,
  type CancelOrderInput,
  type CreateOrderInput,
  type FulfilledOrderDetail,
  type ListOrdersQueryInput,
  type MaskedOrderDetail,
  type OrderAfterSalesContext,
  type OrderDetailDto,
  type OrderStatus,
  type OrderSummaryDto,
  type Page,
  type PageQuery,
  type RecipientPiiDto,
  type ShipOrderInput,
  type VerifiedRecipientPiiContext,
} from '#shared/types/order'
import { OrderPolicy } from './order.policy'
import type { OrderRow, OrderServiceDependencies } from './order.ports'
import { OrderStateMachine, isTerminalStatus } from './order.state-machine'

const OPEN_ORDER_STATUSES: readonly OrderStatus[] = ORDER_STATUSES.filter(
  status => !isTerminalStatus(status),
)

export interface IOrderService {
  createOrder(actor: AuthContext, input: CreateOrderInput): Promise<OrderDetailDto>
  listMyOrders(
    actor: AuthContext,
    event: H3Event,
    query: ListOrdersQueryInput,
  ): Promise<Page<OrderSummaryDto>>
  getOrderDetail(actor: AuthContext, event: H3Event, orderId: string): Promise<OrderDetailDto>
  markShipped(
    actor: AuthContext,
    orderId: string,
    input: ShipOrderInput,
    receivedAt: Date,
  ): Promise<FulfilledOrderDetail>
  markPickedUp(actor: AuthContext, orderId: string): Promise<FulfilledOrderDetail>
  confirmReceipt(actor: AuthContext, orderId: string, receivedAt: Date): Promise<OrderDetailDto>
  cancelOrder(
    actor: AuthContext,
    orderId: string,
    input: CancelOrderInput,
    receivedAt: Date,
  ): Promise<OrderDetailDto>
  listOrdersForAdmin(actor: AuthContext, page: PageQuery): Promise<Page<AdminOrderSummary>>
  getOrderDetailForAdmin(adminActor: AuthContext, orderId: string): Promise<MaskedOrderDetail>
  getRecipientPiiForAdmin(
    adminActor: AuthContext,
    orderId: string,
    context: VerifiedRecipientPiiContext,
  ): Promise<RecipientPiiDto>
  getOrderContextForAfterSales(orderId: string): Promise<OrderAfterSalesContext | null>
  hasOpenOrdersForUser(userId: string): Promise<boolean>
}

export class OrderService implements IOrderService {
  constructor(private readonly deps: OrderServiceDependencies) {}

  async createOrder(actor: AuthContext, input: CreateOrderInput): Promise<OrderDetailDto> {
    this.assertActiveActor(actor, { requireVerified: true })

    const listing = await this.deps.repository.findListingForOrder(input.listingId)
    if (!listing) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, '找不到指定的刊登或訂單')
    }
    if (listing.sellerId === actor.userId) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, '不可購買自己的刊登')
    }
    if (listing.status === 'LOCKED' || listing.status === 'SOLD') {
      throw new AppError(409, ERROR_CODES.LISTING_ALREADY_ORDERED, '此刊登已被下單，無法購買')
    }
    if (listing.status !== 'ACTIVE') {
      throw new AppError(409, ERROR_CODES.INVALID_STATE_TRANSITION, '目前訂單或刊登狀態不允許執行此操作')
    }

    return this.deps.repository.createOrderAtomic({
      buyerId: actor.userId,
      input,
    })
  }

  async listMyOrders(
    actor: AuthContext,
    event: H3Event,
    query: ListOrdersQueryInput,
  ): Promise<Page<OrderSummaryDto>> {
    this.assertActiveActor(actor, { requireVerified: false })
    return this.deps.repository.findOrdersByParticipant(event, actor.userId, query)
  }

  async getOrderDetail(actor: AuthContext, event: H3Event, orderId: string): Promise<OrderDetailDto> {
    this.assertActiveActor(actor, { requireVerified: false })

    const order = await this.deps.repository.findOrderById(event, orderId)
    if (!order) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, '找不到指定的刊登或訂單')
    }

    const viewerRole = this.resolveParticipantRole(actor.userId, order)
    if (!OrderPolicy.canViewRecipientPii(viewerRole, actor.userId, order)) {
      return {
        ...order,
        recipientPii: null,
        isRecipientPiiMasked: true,
      }
    }

    const recipientPii = await this.deps.repository.findRecipientPiiByOrderId(actor, orderId)
    return this.applyParticipantMask(viewerRole, actor.userId, {
      ...order,
      recipientPii,
      isRecipientPiiMasked: recipientPii === null,
    })
  }

  async markShipped(
    actor: AuthContext,
    orderId: string,
    input: ShipOrderInput,
    receivedAt: Date,
  ): Promise<FulfilledOrderDetail> {
    this.assertActiveActor(actor, { requireVerified: false })

    const order = await this.requireOrderForMutation(orderId)
    if (order.sellerId !== actor.userId) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, '您無權限對此訂單執行此操作')
    }

    OrderStateMachine.assertTransition(order.status, 'SHIP')
    OrderPolicy.assertWithinDeadline(
      this.deps.clock,
      receivedAt,
      new Date(order.shipDeadline),
      'SHIP',
    )

    return this.deps.repository.shipOrderAtomic(actor, {
      orderId,
      shippingMethod: input.shippingMethod,
      trackingNumber: input.trackingNumber,
      receivedAt,
    })
  }

  async markPickedUp(actor: AuthContext, orderId: string): Promise<FulfilledOrderDetail> {
    this.assertActiveActor(actor, { requireVerified: false })

    const order = await this.requireOrderForMutation(orderId)
    if (order.buyerId !== actor.userId) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, '您無權限對此訂單執行此操作')
    }

    OrderStateMachine.assertTransition(order.status, 'PICKUP')
    return this.deps.repository.markPickedUpAtomic(actor, orderId)
  }

  async confirmReceipt(actor: AuthContext, orderId: string, receivedAt: Date): Promise<OrderDetailDto> {
    this.assertActiveActor(actor, { requireVerified: false })

    const order = await this.requireOrderForMutation(orderId)
    if (order.buyerId !== actor.userId) {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, '您無權限對此訂單執行此操作')
    }

    OrderStateMachine.assertTransition(order.status, 'CONFIRM_RECEIPT')
    if (order.confirmDeadline === null) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }

    OrderPolicy.assertWithinDeadline(
      this.deps.clock,
      receivedAt,
      new Date(order.confirmDeadline),
      'CONFIRM',
    )

    const completed = await this.deps.repository.confirmReceiptAtomic({
      orderId,
      buyerId: actor.userId,
      receivedAt,
    })
    return this.applyParticipantMask('BUYER', actor.userId, completed)
  }

  async cancelOrder(
    actor: AuthContext,
    orderId: string,
    input: CancelOrderInput,
    receivedAt: Date,
  ): Promise<OrderDetailDto> {
    this.assertActiveActor(actor, { requireVerified: false })

    const order = await this.requireOrderForMutation(orderId)
    const viewerRole = this.resolveParticipantRole(actor.userId, order)

    OrderStateMachine.assertTransition(order.status, 'CANCEL_MANUAL')
    OrderPolicy.assertWithinDeadline(
      this.deps.clock,
      receivedAt,
      new Date(order.shipDeadline),
      'SHIP',
    )

    const cancelled = await this.deps.repository.cancelOrderAtomic({
      orderId,
      actorId: actor.userId,
      receivedAt,
      reason: input.reason,
    })
    return this.applyParticipantMask(viewerRole, actor.userId, cancelled)
  }

  async listOrdersForAdmin(actor: AuthContext, page: PageQuery): Promise<Page<AdminOrderSummary>> {
    this.assertActiveAdmin(actor)
    return this.deps.repository.findOrdersForAdmin(actor, page)
  }

  async getOrderDetailForAdmin(adminActor: AuthContext, orderId: string): Promise<MaskedOrderDetail> {
    this.assertActiveAdmin(adminActor)

    const detail = await this.deps.repository.findMaskedOrderForAdmin(adminActor, orderId)
    if (!detail) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, '找不到指定的刊登或訂單')
    }

    return {
      ...detail,
      recipientPii: null,
      isRecipientPiiMasked: true,
    }
  }

  async getRecipientPiiForAdmin(
    adminActor: AuthContext,
    orderId: string,
    context: VerifiedRecipientPiiContext,
  ): Promise<RecipientPiiDto> {
    this.assertActiveAdmin(adminActor)

    if (context.orderId !== orderId || (context.context === 'DISPUTE' && !context.disputeId.trim())) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, '找不到指定的刊登或訂單')
    }

    const rawPii = await this.deps.repository.findRecipientPiiForAdmin(adminActor, orderId)
    const note = context.context === 'DISPUTE' ? `DISPUTE:${context.disputeId}` : 'ORDER'

    try {
      await this.deps.auditLog.record({
        operatorId: adminActor.userId,
        actionType: 'RECIPIENT_PII_VIEW',
        targetEntity: 'ORDER',
        targetId: orderId,
        previousState: null,
        newState: null,
        note,
      })
    }
    catch {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }

    return this.normalizeRecipientPii(rawPii)
  }

  async getOrderContextForAfterSales(orderId: string): Promise<OrderAfterSalesContext | null> {
    return this.deps.repository.findOrderContextForAfterSales(orderId)
  }

  async hasOpenOrdersForUser(userId: string): Promise<boolean> {
    return this.deps.repository.hasOpenOrdersForUser(userId, OPEN_ORDER_STATUSES)
  }

  private assertActiveActor(actor: AuthContext, options: { requireVerified: boolean }): void {
    if (!actor.isActive) {
      throw new AppError(403, ERROR_CODES.ACCOUNT_SUSPENDED, '您的帳號已被停用，無法執行此操作')
    }
    if (options.requireVerified && !actor.isEmailVerified) {
      throw new AppError(403, ERROR_CODES.EMAIL_NOT_VERIFIED, '請先完成 Email 驗證後方可下單')
    }
  }

  private assertActiveAdmin(actor: AuthContext): void {
    if (!actor.isActive) {
      throw new AppError(403, ERROR_CODES.ACCOUNT_SUSPENDED, '您的帳號已被停用，無法執行此操作')
    }
    if (actor.role !== 'ADMIN') {
      throw new AppError(403, ERROR_CODES.FORBIDDEN, '您無權限對此訂單執行此操作')
    }
  }

  private async requireOrderForMutation(orderId: string): Promise<OrderRow> {
    const order = await this.deps.repository.findOrderForMutation(orderId)
    if (!order) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, '找不到指定的刊登或訂單')
    }
    return order
  }

  private resolveParticipantRole(userId: string, order: Pick<OrderRow, 'buyerId' | 'sellerId'>): 'BUYER' | 'SELLER' {
    if (userId === order.buyerId) {
      return 'BUYER'
    }
    if (userId === order.sellerId) {
      return 'SELLER'
    }
    throw new AppError(403, ERROR_CODES.FORBIDDEN, '您無權限對此訂單執行此操作')
  }

  private applyParticipantMask(
    viewerRole: 'BUYER' | 'SELLER',
    viewerId: string,
    detail: OrderDetailDto,
  ): OrderDetailDto {
    const masked = OrderPolicy.maskRecipientPii(viewerRole, viewerId, detail)
    return {
      ...detail,
      recipientPii: masked,
      isRecipientPiiMasked: masked === null,
    }
  }

  private normalizeRecipientPii(pii: RecipientPiiDto): RecipientPiiDto {
    return {
      deliveryType: pii.deliveryType,
      recipientName: pii.recipientName,
      recipientPhone: pii.recipientPhone,
      recipientAddress: pii.deliveryType === 'HOME_DELIVERY' ? pii.recipientAddress : null,
      storeChain: pii.deliveryType === 'CONVENIENCE_STORE' ? pii.storeChain : null,
      storeName: pii.deliveryType === 'CONVENIENCE_STORE' ? pii.storeName : null,
    }
  }
}

export function createOrderService(deps: OrderServiceDependencies): IOrderService {
  return new OrderService(deps)
}
