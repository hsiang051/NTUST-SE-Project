import { BOOK_CATEGORY_LABELS } from '#shared/constants/listing'
import type { BookCategory, ListingStatus } from '#shared/types/listing'
import { formatTaipeiDateTime } from '#shared/utils/date'

export const LISTING_STATUS_LABELS: Record<ListingStatus, string> = {
  ACTIVE: '上架中',
  LOCKED: '交易進行中',
  SOLD: '已售出',
  INACTIVE: '已下架',
}

export const LISTING_STATUS_COLORS: Record<ListingStatus, 'success' | 'warning' | 'neutral'> = {
  ACTIVE: 'success',
  LOCKED: 'warning',
  SOLD: 'neutral',
  INACTIVE: 'neutral',
}

export const ALLOWED_LISTING_PHOTO_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const

/** Map listing lifecycle status to Traditional Chinese badge text. */
export function listingStatusLabel(status: ListingStatus): string {
  return LISTING_STATUS_LABELS[status]
}

/** Map book category enum to Traditional Chinese label. */
export function listingCategoryLabel(category: BookCategory): string {
  return BOOK_CATEGORY_LABELS[category]
}

/** Format TWD listing price consistently across seller views. */
export function listingPrice(price: number): string {
  return `NT$${price.toLocaleString('en-US')}`
}

/** Format ISO timestamp in Asia/Taipei time or return placeholder when absent. */
export function listingTimestamp(value: string | null): string {
  return value ? formatTaipeiDateTime(value) : '—'
}

/** Extract standardized API error message from FetchError payloads. */
export function extractListingApiError(err: unknown, fallback = '操作失敗，請稍後再試'): string {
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
