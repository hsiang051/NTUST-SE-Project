import { BOOK_CATEGORY_LABELS } from '#shared/constants/listing'
import type { BookCategory } from '#shared/types/listing'
import { formatTaipeiDateTime } from '#shared/utils/date'

/** Map book category enum to Traditional Chinese label. */
export function bookCategoryLabel(category: BookCategory): string {
  return BOOK_CATEGORY_LABELS[category]
}

/** Format TWD integer price consistently across views. */
export function formatTwdPrice(price: number): string {
  return `NT$${price.toLocaleString('en-US')}`
}

/** Format ISO timestamp in Asia/Taipei time or return placeholder when absent. */
export function formatOptionalTaipeiTimestamp(value: string | null): string {
  return value ? formatTaipeiDateTime(value) : '—'
}
