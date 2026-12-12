import { ERROR_CODES } from '#shared/constants/error-codes'
import {
  CONDITION_DESCRIPTION_MAX_LENGTH,
  LISTING_PHOTOS_MAX,
  LISTING_PHOTOS_MIN,
  LISTING_PRICE_MAX,
  LISTING_PRICE_MIN,
  UPLOAD_IMAGE_PATH_PATTERN,
} from '#shared/constants/listing'
import type { ListingAction, ListingActor, ListingStatus } from '#shared/types/listing'
import { createListingError } from './listing.errors'

export interface PublishRequirementsInput {
  conditionDescription: string
  price: number
  photoPaths: string[]
  photoDeclaration: boolean
  inStockConfirmed?: boolean
}

const ALLOWED_SELLER_ACTIONS: Record<ListingStatus, ReadonlySet<ListingAction>> = {
  ACTIVE: new Set<ListingAction>(['EDIT', 'DELIST']),
  INACTIVE: new Set<ListingAction>(['EDIT', 'RELIST']),
  LOCKED: new Set<ListingAction>(),
  SOLD: new Set<ListingAction>(),
}

export const ListingPolicy = {
  canPerformAction(action: ListingAction, status: ListingStatus): boolean {
    return ALLOWED_SELLER_ACTIONS[status].has(action)
  },

  assertAllowedAction(action: ListingAction, status: ListingStatus): void {
    if (!ListingPolicy.canPerformAction(action, status)) {
      throw createListingError(
        409,
        ERROR_CODES.INVALID_STATE_TRANSITION,
        '刊登狀態已變更或無法執行此操作',
      )
    }
  },

  assertOwner(actorId: string, sellerId: string): void {
    if (actorId !== sellerId) {
      throw createListingError(404, ERROR_CODES.NOT_FOUND, '找不到刊登')
    }
  },

  assertActorAccess(actor: ListingActor, options: { requireVerified: boolean }): void {
    if (!actor.isActive) {
      throw createListingError(403, ERROR_CODES.ACCOUNT_SUSPENDED, '帳號已停用')
    }
    if (options.requireVerified && !actor.isEmailVerified) {
      throw createListingError(403, ERROR_CODES.EMAIL_NOT_VERIFIED, '請先完成 Email 驗證')
    }
  },

  assertPublishRequirements(input: PublishRequirementsInput): void {
    const conditionLength = Array.from(input.conditionDescription.trim()).length
    if (conditionLength < 1 || conditionLength > CONDITION_DESCRIPTION_MAX_LENGTH) {
      throw createListingError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        `書況說明長度須為 1～${CONDITION_DESCRIPTION_MAX_LENGTH} 字`,
      )
    }

    if (
      !Number.isInteger(input.price)
      || input.price < LISTING_PRICE_MIN
      || input.price > LISTING_PRICE_MAX
    ) {
      throw createListingError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        `價格須為 ${LISTING_PRICE_MIN}～${LISTING_PRICE_MAX} 元整數`,
      )
    }

    const trimmedPaths = input.photoPaths.map(path => path.trim())
    if (
      trimmedPaths.length < LISTING_PHOTOS_MIN
      || trimmedPaths.length > LISTING_PHOTOS_MAX
      || trimmedPaths.some(path => !UPLOAD_IMAGE_PATH_PATTERN.test(path))
      || new Set(trimmedPaths).size !== trimmedPaths.length
    ) {
      throw createListingError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        `實拍照片須為 ${LISTING_PHOTOS_MIN}～${LISTING_PHOTOS_MAX} 張互異的有效上傳路徑`,
      )
    }

    if (input.photoDeclaration !== true) {
      throw createListingError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        '須聲明照片為待售實體書實拍',
      )
    }

    if (input.inStockConfirmed !== undefined && input.inStockConfirmed !== true) {
      throw createListingError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        '須確認仍持有該實體書',
      )
    }
  },
}
