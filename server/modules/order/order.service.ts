import type { H3Event } from 'h3'
import type { AuthContext } from '#shared/types/auth'
import type {
  AdminOrderSummary,
  CancelOrderInput,
  CreateOrderInput,
  FulfilledOrderDetail,
  ListOrdersQueryInput,
  MaskedOrderDetail,
  OrderAfterSalesContext,
  OrderDetailDto,
  OrderSummaryDto,
  Page,
  PageQuery,
  RecipientPiiDto,
  ShipOrderInput,
  VerifiedRecipientPiiContext,
} from '#shared/types/order'
import type { OrderServiceDependencies } from './order.ports'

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
  constructor(private readonly _deps: OrderServiceDependencies) {}

  async createOrder(_actor: AuthContext, _input: CreateOrderInput): Promise<OrderDetailDto> {
    throw new Error('Not implemented')
  }

  async listMyOrders(
    _actor: AuthContext,
    _event: H3Event,
    _query: ListOrdersQueryInput,
  ): Promise<Page<OrderSummaryDto>> {
    throw new Error('Not implemented')
  }

  async getOrderDetail(_actor: AuthContext, _event: H3Event, _orderId: string): Promise<OrderDetailDto> {
    throw new Error('Not implemented')
  }

  async markShipped(
    _actor: AuthContext,
    _orderId: string,
    _input: ShipOrderInput,
    _receivedAt: Date,
  ): Promise<FulfilledOrderDetail> {
    throw new Error('Not implemented')
  }

  async markPickedUp(_actor: AuthContext, _orderId: string): Promise<FulfilledOrderDetail> {
    throw new Error('Not implemented')
  }

  async confirmReceipt(_actor: AuthContext, _orderId: string, _receivedAt: Date): Promise<OrderDetailDto> {
    throw new Error('Not implemented')
  }

  async cancelOrder(
    _actor: AuthContext,
    _orderId: string,
    _input: CancelOrderInput,
    _receivedAt: Date,
  ): Promise<OrderDetailDto> {
    throw new Error('Not implemented')
  }

  async listOrdersForAdmin(_actor: AuthContext, _page: PageQuery): Promise<Page<AdminOrderSummary>> {
    throw new Error('Not implemented')
  }

  async getOrderDetailForAdmin(_adminActor: AuthContext, _orderId: string): Promise<MaskedOrderDetail> {
    throw new Error('Not implemented')
  }

  async getRecipientPiiForAdmin(
    _adminActor: AuthContext,
    _orderId: string,
    _context: VerifiedRecipientPiiContext,
  ): Promise<RecipientPiiDto> {
    throw new Error('Not implemented')
  }

  async getOrderContextForAfterSales(_orderId: string): Promise<OrderAfterSalesContext | null> {
    throw new Error('Not implemented')
  }

  async hasOpenOrdersForUser(_userId: string): Promise<boolean> {
    throw new Error('Not implemented')
  }
}

export function createOrderService(deps: OrderServiceDependencies): IOrderService {
  return new OrderService(deps)
}
