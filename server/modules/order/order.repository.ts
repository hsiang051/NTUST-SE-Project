import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import { AppError, ERROR_CODES, isErrorCode } from '#shared/constants/error-codes'
import type { SupabaseClientProvider } from '#server/modules/shared-infra/supabase.client'
import type { AuthContext } from '#shared/types/auth'
import type { BookCategory, ListingStatus } from '#shared/types/listing'
import type {
  AdminOrderSummary,
  BookSnapshotDto,
  CreateOrderInput,
  DeliveryType,
  FulfilledOrderDetail,
  ListOrdersQueryInput,
  MaskedOrderDetail,
  OrderAfterSalesContext,
  OrderDetailDto,
  OrderStatus,
  OrderSummaryDto,
  OrderViewerRole,
  Page,
  PageQuery,
  RecipientPiiDto,
  ShipmentDto,
  ShipmentStatus,
  VerifiedRecipientPiiContext,
} from '#shared/types/order'
import { OrderPolicy } from './order.policy'
import type { OrderListingSummary, OrderRepository, OrderRow } from './order.ports'

const SAFE_ORDER_COLUMNS = [
  'id',
  'listing_id',
  'buyer_id',
  'seller_id',
  'closing_price',
  'snapshot_book_title',
  'snapshot_book_author',
  'snapshot_book_isbn',
  'snapshot_book_publisher',
  'snapshot_book_edition',
  'snapshot_book_category',
  'snapshot_book_cover_url',
  'snapshot_condition',
  'status',
  'delivery_type',
  'cancelled_by',
  'cancel_reason',
  'created_at',
  'updated_at',
  'ship_deadline',
  'confirm_deadline',
  'review_deadline',
].join(', ')

const SHIPMENT_COLUMNS = 'id, order_id, shipping_method, tracking_number, status, shipped_at, picked_up_at'
const SAFE_ORDER_WITH_SHIPMENT_SELECT = `${SAFE_ORDER_COLUMNS}, shipments ( ${SHIPMENT_COLUMNS} )`
const PII_ORDER_COLUMNS = 'buyer_id, seller_id, status, delivery_type, recipient_name, recipient_phone, recipient_address, store_chain, store_name'
const ADMIN_SUMMARY_COLUMNS = 'id, listing_id, buyer_id, seller_id, status, closing_price, created_at'
const AFTER_SALES_CONTEXT_COLUMNS = 'id, listing_id, buyer_id, seller_id, status, confirm_deadline, review_deadline'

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

interface DbShipmentRow {
  id: string
  order_id: string
  shipping_method: string
  tracking_number: string
  status: ShipmentStatus
  shipped_at: string
  picked_up_at: string | null
}

interface DbSafeOrderRow {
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
  shipments?: DbShipmentRow | DbShipmentRow[] | null
}

interface DbPiiOrderRow {
  buyer_id: string
  seller_id: string
  status: OrderStatus
  delivery_type: DeliveryType
  recipient_name: string
  recipient_phone: string
  recipient_address: string | null
  store_chain: string | null
  store_name: string | null
}

type DbFullOrderRow = DbSafeOrderRow & Omit<DbPiiOrderRow, 'buyer_id' | 'seller_id' | 'status' | 'delivery_type'>

interface DbListingRow {
  id: string
  seller_id: string
  status: ListingStatus
}

interface DbAdminSummaryRow {
  id: string
  listing_id: string
  buyer_id: string
  seller_id: string
  status: OrderStatus
  closing_price: number
  created_at: string
}

interface DbAfterSalesContextRow {
  id: string
  listing_id: string
  buyer_id: string
  seller_id: string
  status: OrderStatus
  confirm_deadline: string | null
  review_deadline: string | null
}

interface DbAdminRecipientPiiRow {
  delivery_type: unknown
  recipient_name: unknown
  recipient_phone: unknown
  recipient_address: unknown
  store_chain: unknown
  store_name: unknown
}

interface RpcErrorLike {
  message?: string | null
  code?: string | null
}

function unwrapSingleRow<T>(data: unknown): T | null {
  if (Array.isArray(data)) {
    return (data[0] as T | undefined) ?? null
  }
  return (data as T | null) ?? null
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function mapRpcError(error: RpcErrorLike): AppError {
  if (error.code === '23505') {
    return new AppError(409, ERROR_CODES.LISTING_ALREADY_ORDERED, '此刊登已被下單，無法購買')
  }

  const rawMessage = error.message ?? ''
  const colonIndex = rawMessage.indexOf(':')
  const prefix = (colonIndex >= 0 ? rawMessage.slice(0, colonIndex) : rawMessage).trim()
  const detail = colonIndex >= 0 ? rawMessage.slice(colonIndex + 1).trim() : ''

  if (!isErrorCode(prefix)) {
    return new AppError(500, ERROR_CODES.INTERNAL_ERROR)
  }

  switch (prefix) {
    case ERROR_CODES.UNAUTHORIZED:
      return new AppError(401, ERROR_CODES.UNAUTHORIZED, '請先登入後再操作')
    case ERROR_CODES.ACCOUNT_SUSPENDED:
      return new AppError(403, ERROR_CODES.ACCOUNT_SUSPENDED, '您的帳號已被停用，無法執行此操作')
    case ERROR_CODES.EMAIL_NOT_VERIFIED:
      return new AppError(403, ERROR_CODES.EMAIL_NOT_VERIFIED, '請先完成 Email 驗證後方可下單')
    case ERROR_CODES.FORBIDDEN:
      return new AppError(
        403,
        ERROR_CODES.FORBIDDEN,
        detail === 'SELF_PURCHASE_NOT_ALLOWED' ? '不可購買自己的刊登' : '您無權限對此訂單執行此操作',
      )
    case ERROR_CODES.VALIDATION_ERROR:
      return new AppError(400, ERROR_CODES.VALIDATION_ERROR)
    case ERROR_CODES.NOT_FOUND:
      return new AppError(404, ERROR_CODES.NOT_FOUND, '找不到指定的刊登或訂單')
    case ERROR_CODES.LISTING_ALREADY_ORDERED:
      return new AppError(409, ERROR_CODES.LISTING_ALREADY_ORDERED, '此刊登已被下單，無法購買')
    case ERROR_CODES.INVALID_STATE_TRANSITION:
      return new AppError(409, ERROR_CODES.INVALID_STATE_TRANSITION, '目前訂單或刊登狀態不允許執行此操作')
    case ERROR_CODES.DEADLINE_EXPIRED:
      return new AppError(422, ERROR_CODES.DEADLINE_EXPIRED, '已超過操作期限，無法執行此操作')
    case ERROR_CODES.CONFLICT:
      return new AppError(409, ERROR_CODES.CONFLICT)
    default:
      return new AppError(500, ERROR_CODES.INTERNAL_ERROR)
  }
}

function mapBookSnapshot(row: DbSafeOrderRow): BookSnapshotDto {
  return {
    title: row.snapshot_book_title,
    author: row.snapshot_book_author,
    isbn: row.snapshot_book_isbn,
    publisher: row.snapshot_book_publisher,
    edition: row.snapshot_book_edition,
    category: row.snapshot_book_category,
    coverUrl: row.snapshot_book_cover_url,
  }
}

function mapShipment(row: DbShipmentRow): ShipmentDto {
  return {
    id: row.id,
    orderId: row.order_id,
    shippingMethod: row.shipping_method,
    trackingNumber: row.tracking_number,
    status: row.status,
    shippedAt: row.shipped_at,
    pickedUpAt: row.picked_up_at,
  }
}

function extractSingleShipment(shipments: DbSafeOrderRow['shipments']): ShipmentDto | null {
  if (!shipments) {
    return null
  }
  if (Array.isArray(shipments)) {
    const first = shipments[0]
    return first ? mapShipment(first) : null
  }
  return mapShipment(shipments)
}

function mapOrderRow(row: DbSafeOrderRow, shipmentOverride?: ShipmentDto | null): OrderRow {
  return {
    id: row.id,
    listingId: row.listing_id,
    buyerId: row.buyer_id,
    sellerId: row.seller_id,
    closingPrice: row.closing_price,
    bookSnapshot: mapBookSnapshot(row),
    snapshotCondition: row.snapshot_condition,
    status: row.status,
    deliveryType: row.delivery_type,
    shipment: shipmentOverride !== undefined ? shipmentOverride : extractSingleShipment(row.shipments),
    cancelledBy: row.cancelled_by,
    cancelReason: row.cancel_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    shipDeadline: row.ship_deadline,
    confirmDeadline: row.confirm_deadline,
    reviewDeadline: row.review_deadline,
  }
}

function mapOrderSummary(row: DbSafeOrderRow): OrderSummaryDto {
  return {
    id: row.id,
    listingId: row.listing_id,
    buyerId: row.buyer_id,
    sellerId: row.seller_id,
    closingPrice: row.closing_price,
    bookSnapshot: mapBookSnapshot(row),
    status: row.status,
    deliveryType: row.delivery_type,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    shipDeadline: row.ship_deadline,
    confirmDeadline: row.confirm_deadline,
    reviewDeadline: row.review_deadline,
  }
}

function mapRecipientPiiRow(
  row: Pick<
    DbPiiOrderRow,
    'delivery_type' | 'recipient_name' | 'recipient_phone' | 'recipient_address' | 'store_chain' | 'store_name'
  >,
): RecipientPiiDto {
  return {
    deliveryType: row.delivery_type,
    recipientName: row.recipient_name,
    recipientPhone: row.recipient_phone,
    recipientAddress: row.delivery_type === 'HOME_DELIVERY' ? row.recipient_address : null,
    storeChain: row.delivery_type === 'CONVENIENCE_STORE' ? row.store_chain : null,
    storeName: row.delivery_type === 'CONVENIENCE_STORE' ? row.store_name : null,
  }
}

function mapAdminRecipientPiiRow(raw: unknown): RecipientPiiDto {
  const row = unwrapSingleRow<DbAdminRecipientPiiRow>(raw)
  if (!row || typeof row !== 'object') {
    throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
  }

  if (
    (row.delivery_type !== 'HOME_DELIVERY' && row.delivery_type !== 'CONVENIENCE_STORE')
    || !isNonEmptyString(row.recipient_name)
    || !isNonEmptyString(row.recipient_phone)
  ) {
    throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
  }

  if (row.delivery_type === 'HOME_DELIVERY') {
    if (!isNonEmptyString(row.recipient_address)) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }
    return {
      deliveryType: 'HOME_DELIVERY',
      recipientName: row.recipient_name,
      recipientPhone: row.recipient_phone,
      recipientAddress: row.recipient_address,
      storeChain: null,
      storeName: null,
    }
  }

  if (!isNonEmptyString(row.store_chain) || !isNonEmptyString(row.store_name)) {
    throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
  }

  return {
    deliveryType: 'CONVENIENCE_STORE',
    recipientName: row.recipient_name,
    recipientPhone: row.recipient_phone,
    recipientAddress: null,
    storeChain: row.store_chain,
    storeName: row.store_name,
  }
}

function resolveViewerRole(userId: string, order: { buyer_id: string, seller_id: string }): OrderViewerRole {
  if (userId === order.buyer_id) {
    return 'BUYER'
  }
  if (userId === order.seller_id) {
    return 'SELLER'
  }
  return 'OTHER'
}

function mapFulfillmentRow(
  raw: unknown,
  expected: {
    orderId: string
    status: 'SHIPPING' | 'PENDING_CONFIRMATION'
    shipmentStatus: 'SHIPPED' | 'DELIVERED'
  },
): { order: OrderRow, shipment: ShipmentDto } {
  const row = unwrapSingleRow<OrderFulfillmentRpcRow>(raw)
  if (!row || typeof row !== 'object') {
    throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
  }

  const hasValidHeader = typeof row.id === 'string'
    && row.id === expected.orderId
    && row.status === expected.status
    && isNonEmptyString(row.listing_id)
    && isNonEmptyString(row.buyer_id)
    && isNonEmptyString(row.seller_id)
    && typeof row.closing_price === 'number'

  const hasValidShipment = isNonEmptyString(row.shipment_id)
    && typeof row.shipment_order_id === 'string'
    && row.shipment_order_id === row.id
    && isNonEmptyString(row.shipping_method)
    && isNonEmptyString(row.tracking_number)
    && row.shipment_status === expected.shipmentStatus
    && isNonEmptyString(row.shipped_at)
    && (expected.shipmentStatus === 'DELIVERED'
      ? isNonEmptyString(row.picked_up_at)
      : row.picked_up_at === null)

  if (!hasValidHeader || !hasValidShipment) {
    throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
  }

  const shipment: ShipmentDto = {
    id: row.shipment_id as string,
    orderId: row.shipment_order_id as string,
    shippingMethod: row.shipping_method as string,
    trackingNumber: row.tracking_number as string,
    status: row.shipment_status as ShipmentStatus,
    shippedAt: row.shipped_at as string,
    pickedUpAt: row.picked_up_at,
  }

  return {
    order: mapOrderRow(row, shipment),
    shipment,
  }
}

export class SupabaseOrderRepository implements OrderRepository {
  constructor(
    private readonly clients: SupabaseClientProvider,
    private readonly requestEvent?: H3Event,
  ) {}

  async findListingForOrder(listingId: string): Promise<OrderListingSummary | null> {
    const { data, error } = await this.clients
      .getServiceRoleClient()
      .from('listings')
      .select('id, seller_id, status')
      .eq('id', listingId)
      .maybeSingle()

    if (error) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }
    if (!data) {
      return null
    }

    const row = data as unknown as DbListingRow
    return {
      id: row.id,
      sellerId: row.seller_id,
      status: row.status,
    }
  }

  async createOrderAtomic(params: { buyerId: string, input: CreateOrderInput }): Promise<OrderDetailDto> {
    const { buyerId, input } = params
    const { data, error } = await this.clients.getServiceRoleClient().rpc('create_order_atomic', {
      p_buyer_id: buyerId,
      p_listing_id: input.listingId,
      p_delivery_type: input.deliveryType,
      p_recipient_name: input.recipientName,
      p_recipient_phone: input.recipientPhone,
      p_recipient_address: input.deliveryType === 'HOME_DELIVERY' ? input.recipientAddress : null,
      p_store_chain: input.deliveryType === 'CONVENIENCE_STORE' ? input.storeChain : null,
      p_store_name: input.deliveryType === 'CONVENIENCE_STORE' ? input.storeName : null,
    })

    if (error) {
      throw mapRpcError(error)
    }

    const row = unwrapSingleRow<DbFullOrderRow>(data)
    if (!row) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }

    return {
      ...mapOrderRow(row, null),
      recipientPii: mapRecipientPiiRow(row),
      isRecipientPiiMasked: false,
    }
  }

  async findOrderById(event: H3Event, orderId: string): Promise<OrderRow | null> {
    const client = await this.clients.getUserClient(event)
    const { data, error } = await client
      .from('orders')
      .select(SAFE_ORDER_WITH_SHIPMENT_SELECT)
      .eq('id', orderId)
      .maybeSingle()

    if (error) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }
    if (!data) {
      return null
    }

    return mapOrderRow(data as unknown as DbSafeOrderRow)
  }

  async findOrderForMutation(orderId: string): Promise<OrderRow | null> {
    const { data, error } = await this.clients
      .getServiceRoleClient()
      .from('orders')
      .select(SAFE_ORDER_WITH_SHIPMENT_SELECT)
      .eq('id', orderId)
      .maybeSingle()

    if (error) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }
    if (!data) {
      return null
    }

    return mapOrderRow(data as unknown as DbSafeOrderRow)
  }

  async findOrdersByParticipant(
    event: H3Event,
    userId: string,
    query: ListOrdersQueryInput,
  ): Promise<Page<OrderSummaryDto>> {
    const client = await this.clients.getUserClient(event)
    let request = client.from('orders').select(SAFE_ORDER_COLUMNS, { count: 'exact' })

    if (query.role === 'buyer') {
      request = request.eq('buyer_id', userId)
    }
    else if (query.role === 'seller') {
      request = request.eq('seller_id', userId)
    }
    else {
      request = request.or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
    }

    if (query.status) {
      request = request.eq('status', query.status)
    }

    const from = (query.page - 1) * query.pageSize
    const to = from + query.pageSize - 1
    const { data, error, count } = await request
      .order('created_at', { ascending: false })
      .range(from, to)

    if (error) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }

    const rows = (data ?? []) as unknown as DbSafeOrderRow[]
    const items = rows.map(mapOrderSummary)
    return {
      items,
      total: count ?? items.length,
    }
  }

  async shipOrderAtomic(
    actor: AuthContext,
    params: {
      orderId: string
      shippingMethod: string
      trackingNumber: string
      receivedAt: Date
    },
  ): Promise<FulfilledOrderDetail> {
    const { data, error } = await this.clients.getServiceRoleClient().rpc('ship_order_atomic', {
      p_order_id: params.orderId,
      p_seller_id: actor.userId,
      p_shipping_method: params.shippingMethod,
      p_tracking_number: params.trackingNumber,
      p_received_at: params.receivedAt.toISOString(),
    })

    if (error) {
      throw mapRpcError(error)
    }

    const { order, shipment } = mapFulfillmentRow(data, {
      orderId: params.orderId,
      status: 'SHIPPING',
      shipmentStatus: 'SHIPPED',
    })
    const recipientPii = await this.findRecipientPiiByOrderId(actor, order.id)

    return {
      ...order,
      shipment,
      recipientPii,
      isRecipientPiiMasked: recipientPii === null,
    }
  }

  async markPickedUpAtomic(actor: AuthContext, orderId: string): Promise<FulfilledOrderDetail> {
    const { data, error } = await this.clients.getServiceRoleClient().rpc('mark_order_picked_up_atomic', {
      p_order_id: orderId,
      p_buyer_id: actor.userId,
    })

    if (error) {
      throw mapRpcError(error)
    }

    const { order, shipment } = mapFulfillmentRow(data, {
      orderId,
      status: 'PENDING_CONFIRMATION',
      shipmentStatus: 'DELIVERED',
    })
    const recipientPii = await this.findRecipientPiiByOrderId(actor, order.id)

    return {
      ...order,
      shipment,
      recipientPii,
      isRecipientPiiMasked: recipientPii === null,
    }
  }

  async confirmReceiptAtomic(params: {
    orderId: string
    buyerId: string
    receivedAt: Date
  }): Promise<OrderDetailDto> {
    const service = this.clients.getServiceRoleClient()
    const { data, error } = await service.rpc('confirm_order_receipt_atomic', {
      p_order_id: params.orderId,
      p_buyer_id: params.buyerId,
      p_received_at: params.receivedAt.toISOString(),
    })

    if (error) {
      throw mapRpcError(error)
    }

    const row = unwrapSingleRow<DbFullOrderRow>(data)
    if (!row) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }

    const { data: shipmentData, error: shipmentError } = await service
      .from('shipments')
      .select(SHIPMENT_COLUMNS)
      .eq('order_id', row.id)
      .maybeSingle()

    if (shipmentError) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }

    const shipment = shipmentData ? mapShipment(shipmentData as unknown as DbShipmentRow) : null
    const recipientPii = OrderPolicy.maskRecipientPii('BUYER', params.buyerId, {
      buyerId: row.buyer_id,
      sellerId: row.seller_id,
      status: row.status,
      recipientPii: mapRecipientPiiRow(row),
    })

    return {
      ...mapOrderRow(row, shipment),
      recipientPii,
      isRecipientPiiMasked: recipientPii === null,
    }
  }

  async cancelOrderAtomic(params: {
    orderId: string
    actorId: string
    receivedAt: Date
    reason?: string
  }): Promise<OrderDetailDto> {
    const { data, error } = await this.clients.getServiceRoleClient().rpc('cancel_order_atomic', {
      p_order_id: params.orderId,
      p_actor_id: params.actorId,
      p_received_at: params.receivedAt.toISOString(),
      p_reason: params.reason ?? null,
    })

    if (error) {
      throw mapRpcError(error)
    }

    const row = unwrapSingleRow<DbFullOrderRow>(data)
    if (!row) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }

    const viewerRole = resolveViewerRole(params.actorId, row)
    const recipientPii = OrderPolicy.maskRecipientPii(viewerRole, params.actorId, {
      buyerId: row.buyer_id,
      sellerId: row.seller_id,
      status: row.status,
      recipientPii: mapRecipientPiiRow(row),
    })

    return {
      ...mapOrderRow(row, null),
      recipientPii,
      isRecipientPiiMasked: recipientPii === null,
    }
  }

  async findOrdersForAdmin(_actor: AuthContext, page: PageQuery): Promise<Page<AdminOrderSummary>> {
    const client = await this.getAdminReadClient()
    const from = (page.page - 1) * page.pageSize
    const to = from + page.pageSize - 1

    const { data, error, count } = await client
      .from('orders')
      .select(ADMIN_SUMMARY_COLUMNS, { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to)

    if (error) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }

    const rows = (data ?? []) as unknown as DbAdminSummaryRow[]
    const items: AdminOrderSummary[] = rows.map(row => ({
      id: row.id,
      listingId: row.listing_id,
      buyerId: row.buyer_id,
      sellerId: row.seller_id,
      status: row.status,
      closingPrice: row.closing_price,
      createdAt: row.created_at,
    }))

    return {
      items,
      total: count ?? items.length,
    }
  }

  async findMaskedOrderForAdmin(_actor: AuthContext, orderId: string): Promise<MaskedOrderDetail | null> {
    const client = await this.getAdminReadClient()
    const { data, error } = await client
      .from('orders')
      .select(SAFE_ORDER_WITH_SHIPMENT_SELECT)
      .eq('id', orderId)
      .maybeSingle()

    if (error) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }
    if (!data) {
      return null
    }

    return {
      ...mapOrderRow(data as unknown as DbSafeOrderRow),
      recipientPii: null,
      isRecipientPiiMasked: true,
    }
  }

  async findRecipientPiiByOrderId(actor: AuthContext, orderId: string): Promise<RecipientPiiDto | null> {
    const { data, error } = await this.clients
      .getServiceRoleClient()
      .from('orders')
      .select(PII_ORDER_COLUMNS)
      .eq('id', orderId)
      .maybeSingle()

    if (error) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }
    if (!data) {
      return null
    }

    const row = data as unknown as DbPiiOrderRow
    const viewerRole = resolveViewerRole(actor.userId, row)

    return OrderPolicy.maskRecipientPii(viewerRole, actor.userId, {
      buyerId: row.buyer_id,
      sellerId: row.seller_id,
      status: row.status,
      recipientPii: mapRecipientPiiRow(row),
    })
  }

  async findRecipientPiiForAdmin(
    actor: AuthContext,
    orderId: string,
    context: VerifiedRecipientPiiContext,
  ): Promise<RecipientPiiDto> {
    const rpcArgs = context.context === 'DISPUTE'
      ? {
          p_actor_id: actor.userId,
          p_order_id: orderId,
          p_context: 'DISPUTE',
          p_dispute_id: context.disputeId,
        }
      : {
          p_actor_id: actor.userId,
          p_order_id: orderId,
          p_context: 'ORDER',
        }

    const { data, error } = await this.clients
      .getServiceRoleClient()
      .rpc('read_order_recipient_pii_for_admin', rpcArgs)

    if (error) {
      throw mapRpcError(error)
    }

    return mapAdminRecipientPiiRow(data)
  }

  async findOrderContextForAfterSales(orderId: string): Promise<OrderAfterSalesContext | null> {
    const { data, error } = await this.clients
      .getServiceRoleClient()
      .from('orders')
      .select(AFTER_SALES_CONTEXT_COLUMNS)
      .eq('id', orderId)
      .maybeSingle()

    if (error) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }
    if (!data) {
      return null
    }

    const row = data as unknown as DbAfterSalesContextRow
    return {
      orderId: row.id,
      listingId: row.listing_id,
      buyerId: row.buyer_id,
      sellerId: row.seller_id,
      status: row.status,
      confirmDeadline: row.confirm_deadline,
      reviewDeadline: row.review_deadline,
    }
  }

  async hasOpenOrdersForUser(userId: string, openStatuses: readonly OrderStatus[]): Promise<boolean> {
    if (openStatuses.length === 0) {
      return false
    }

    const { count, error } = await this.clients
      .getServiceRoleClient()
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
      .in('status', [...openStatuses])

    if (error) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }

    return (count ?? 0) > 0
  }

  private async getAdminReadClient(): Promise<SupabaseClient> {
    if (!this.requestEvent) {
      throw new AppError(500, ERROR_CODES.INTERNAL_ERROR)
    }
    return this.clients.getUserClient(this.requestEvent)
  }
}

export function createOrderRepository(
  clients: SupabaseClientProvider,
  requestEvent?: H3Event,
): OrderRepository {
  return new SupabaseOrderRepository(clients, requestEvent)
}
