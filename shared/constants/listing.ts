/**
 * Listing domain constants aligned with SDS_listing.md §3.4 & §4.3.
 */
export const BOOK_CATEGORIES = [
  'LITERATURE',
  'BUSINESS',
  'SCIENCE',
  'HUMANITIES',
  'ART_DESIGN',
  'COMPUTER_IT',
  'LANGUAGE',
  'EXAM',
  'COMIC_LIGHT_NOVEL',
  'LIFESTYLE',
  'CHILDREN',
  'OTHER',
] as const

export const BOOK_CATEGORY_LABELS: Record<(typeof BOOK_CATEGORIES)[number], string> = {
  LITERATURE: '文學小說',
  BUSINESS: '商業理財',
  SCIENCE: '自然科普',
  HUMANITIES: '人文社科',
  ART_DESIGN: '藝術設計',
  COMPUTER_IT: '電腦資訊',
  LANGUAGE: '語言學習',
  EXAM: '考試用書',
  COMIC_LIGHT_NOVEL: '漫畫輕小說',
  LIFESTYLE: '生活風格',
  CHILDREN: '童書',
  OTHER: '其他',
}

export const LISTING_STATUSES = [
  'ACTIVE',
  'LOCKED',
  'SOLD',
  'INACTIVE',
] as const

export const LISTING_ACTIONS = [
  'EDIT',
  'DELIST',
  'RELIST',
] as const

export const BOOK_TEXT_MAX_LENGTH = 200
export const CONDITION_DESCRIPTION_MAX_LENGTH = 2000
export const LISTING_PRICE_MIN = 1
export const LISTING_PRICE_MAX = 100_000
export const LISTING_PHOTOS_MIN = 1
export const LISTING_PHOTOS_MAX = 5
export const ISBN_NOT_FOUND_MESSAGE = '查無資料，請手動填寫'

/**
 * Shared upload object path shape (`<purpose>/<ownerUuid>/<fileUuid>.<ext>`).
 * Allows both upload purposes so malformed/traversal paths fail Zod validation with 400,
 * while cross-purpose paths (`dispute_evidence/...`) reach `verifyOwnedImages` for 403 FORBIDDEN.
 */
export const UPLOAD_IMAGE_PATH_PATTERN =
  /^(listing_photo|dispute_evidence)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/
