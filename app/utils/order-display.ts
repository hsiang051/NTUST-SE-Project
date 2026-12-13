import { BOOK_CATEGORY_LABELS } from '#shared/constants/listing'
import type { BookCategory } from '#shared/types/listing'
import type { DeliveryType, OrderStatus, ShipmentStatus } from '#shared/types/order'
import { formatTaipeiDateTime } from '#shared/utils/date'

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_SHIPMENT: '待出貨',
  SHIPPING: '運送中',
  PENDING_CONFIRMATION: '待確認收貨',
  DISPUTED: '爭議處理中',
  COMPLETED: '訂單完成',
  CANCELLED: '已取消',
}

export const ORDER_STATUS_COLORS: Record<OrderStatus, 'warning' | 'info' | 'primary' | 'error' | 'success' | 'neutral'> = {
  PENDING_SHIPMENT: 'warning',
  SHIPPING: 'info',
  PENDING_CONFIRMATION: 'primary',
  DISPUTED: 'error',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
}

export const DELIVERY_TYPE_LABELS: Record<DeliveryType, string> = {
  HOME_DELIVERY: '宅配',
  CONVENIENCE_STORE: '超商取貨',
}

export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  SHIPPED: '已出貨',
  DELIVERED: '已取貨',
}

export function orderStatusLabel(status: OrderStatus): string {
  return ORDER_STATUS_LABELS[status]
}

export function orderDeliveryLabel(type: DeliveryType): string {
  return DELIVERY_TYPE_LABELS[type]
}

export function orderShipmentStatusLabel(status: ShipmentStatus): string {
  return SHIPMENT_STATUS_LABELS[status]
}

export function orderCategoryLabel(category: BookCategory): string {
  return BOOK_CATEGORY_LABELS[category]
}

export function orderPrice(price: number): string {
  return `NT$${price.toLocaleString('en-US')}`
}

export function orderTimestamp(value: string | null): string {
  return value ? formatTaipeiDateTime(value) : '—'
}

export function extractOrderApiError(err: unknown, fallback = '操作失敗，請稍後再試'): string {
  if (typeof err === 'object' && err !== null) {
    const candidate = err as {
      data?: { error?: { message?: unknown } }
      response?: { _data?: { error?: { message?: unknown } } }
    }
    const rawMessage = candidate.data?.error?.message ?? candidate.response?._data?.error?.message
    if (typeof rawMessage === 'string' && rawMessage.trim().length > 0) {
      return rawMessage
    }
  }
  return fallback
}
