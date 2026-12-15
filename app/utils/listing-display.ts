import type { BookCategory, ListingStatus } from '#shared/types/listing'
import { extractApiError } from './api-error'
import {
  bookCategoryLabel,
  formatOptionalTaipeiTimestamp,
  formatTwdPrice,
} from './display-format'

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
  return bookCategoryLabel(category)
}

/** Format TWD listing price consistently across seller views. */
export function listingPrice(price: number): string {
  return formatTwdPrice(price)
}

/** Format ISO timestamp in Asia/Taipei time or return placeholder when absent. */
export function listingTimestamp(value: string | null): string {
  return formatOptionalTaipeiTimestamp(value)
}

/** Extract standardized API error message from FetchError payloads. */
export function extractListingApiError(err: unknown, fallback = '操作失敗，請稍後再試'): string {
  return extractApiError(err, fallback)
}
