import type { AdminListingDetail, AdminListingSummary, AdminUserDetail, AdminUserSummary, Page } from '#shared/types/admin'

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

function bookFields(book: AdminListingDetail['book']) {
  return pick(book, 'title', 'author', 'isbn', 'publisher', 'edition', 'category', 'coverUrl')
}

export function listingDetail(row: AdminListingDetail): AdminListingDetail {
  return {
    ...listingSummary(row),
    ...pick(row, 'conditionDescription', 'photoDeclaration', 'photoUrls', 'updatedAt'),
    book: { id: row.book.id, ...bookFields(row.book) },
  }
}
