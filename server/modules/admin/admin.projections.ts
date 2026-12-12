import type {
  AdminDisputeDetail, AdminDisputeSummary, AdminListingDetail, AdminListingSummary,
  AdminOrderSummary, AdminUserDetail, AdminUserSummary, AuditLogDto, DeadlineSettings, MaskedOrderDetail, Page, RecipientPiiDto,
} from '#shared/types/admin'

// Compile-time DTOs do not remove extra columns from an object at runtime.
function pick<T, K extends keyof T>(row: T, ...keys: K[]): Pick<T, K> {
  return Object.fromEntries(keys.map(key => [key, row[key]])) as Pick<T, K>
}

// Providers order before pagination. Preserve their order, including ties and empty pages.
export function projectPage<T>(page: Page<T>, project: (row: T) => T): Page<T> {
  return { items: page.items.map(project), total: page.total }
}

export function userSummary(row: AdminUserSummary): AdminUserSummary {
  return pick(row, 'id', 'nickname', 'role', 'isActive', 'registeredAt', 'deletedAt')
}

export function userDetail(row: AdminUserDetail): AdminUserDetail {
  return {
    ...userSummary(row),
    ...pick(row, 'isEmailVerified', 'averageRating', 'listingCount'),
    email: row.deletedAt === null ? row.email : null,
  }
}

export function listingSummary(row: AdminListingSummary): AdminListingSummary {
  return pick(row, 'id', 'bookId', 'title', 'sellerId', 'price', 'status', 'createdAt')
}

function bookFields(book: MaskedOrderDetail['bookSnapshot']) {
  return pick(book, 'title', 'author', 'isbn', 'publisher', 'edition', 'category', 'coverUrl')
}

export function listingDetail(row: AdminListingDetail): AdminListingDetail {
  return {
    ...listingSummary(row),
    ...pick(row, 'conditionDescription', 'photoDeclaration', 'photoUrls', 'updatedAt'),
    book: { id: row.book.id, ...bookFields(row.book) },
  }
}

export function orderSummary(row: AdminOrderSummary): AdminOrderSummary {
  return pick(row, 'id', 'listingId', 'buyerId', 'sellerId', 'status', 'closingPrice', 'createdAt')
}

export function maskedOrder(row: MaskedOrderDetail): MaskedOrderDetail {
  return {
    ...orderSummary(row),
    ...pick(row, 'snapshotCondition', 'deliveryType', 'cancelledBy', 'cancelReason', 'updatedAt',
      'shipDeadline', 'confirmDeadline', 'reviewDeadline'),
    bookSnapshot: bookFields(row.bookSnapshot),
    shipment: row.shipment && pick(row.shipment, 'id', 'orderId', 'shippingMethod', 'trackingNumber',
      'status', 'shippedAt', 'pickedUpAt'),
    recipientPii: null,
    isRecipientPiiMasked: true,
  }
}

export function recipientFields(row: RecipientPiiDto): RecipientPiiDto {
  return {
    ...pick(row, 'deliveryType', 'recipientName', 'recipientPhone'),
    recipientAddress: row.deliveryType === 'HOME_DELIVERY' ? row.recipientAddress : null,
    storeChain: row.deliveryType === 'CONVENIENCE_STORE' ? row.storeChain : null,
    storeName: row.deliveryType === 'CONVENIENCE_STORE' ? row.storeName : null,
  }
}

export function disputeSummary(row: AdminDisputeSummary): AdminDisputeSummary {
  return pick(row, 'id', 'orderId', 'ruling', 'createdAt')
}

export function disputeDetail(row: AdminDisputeDetail): AdminDisputeDetail {
  return {
    ...disputeSummary(row),
    ...pick(row, 'initiatorId', 'reason', 'buyerDescription', 'sellerResponse', 'ruledByAdminId', 'ruledAt', 'updatedAt'),
    buyerEvidence: row.buyerEvidence.map(({ path }) => ({ path })),
    sellerEvidence: row.sellerEvidence.map(({ path }) => ({ path })),
  }
}

export function deadlineSettings(row: DeadlineSettings): DeadlineSettings {
  return pick(row, 'shipDeadlineHours', 'confirmDeadlineHours', 'reviewDeadlineHours')
}

export function auditEntry(row: AuditLogDto): AuditLogDto {
  return pick(row, 'id', 'createdAt', 'operatorId', 'actionType', 'targetEntity', 'targetId',
    'previousState', 'newState', 'note')
}
