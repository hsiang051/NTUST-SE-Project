import { afterEach, vi } from 'vitest'
import type { AdminActor, AdminDependencies } from '#server/modules/admin/admin.contracts'
import type { AdminDisputeDetail, AdminListingDetail, AdminUserDetail, MaskedOrderDetail, RecipientPiiDto } from '#shared/types/admin'
import { createAdminHandlers } from '#server/modules/admin/admin.handlers'
import { createAdminService } from '#server/modules/admin/admin.service'

export const actor: AdminActor = {
  userId: '10000000-0000-4000-8000-000000000001',
  role: 'ADMIN', email: 'admin@example.test', isActive: true, isEmailVerified: true,
}
export const id = '20000000-0000-4000-8000-000000000002'
export const otherId = '30000000-0000-4000-8000-000000000003'
export const disputeId = '40000000-0000-4000-8000-000000000004'
export const defaults = { shipDeadlineHours: 72, confirmDeadlineHours: 72, reviewDeadlineHours: 336 }
const createdAt = '2026-12-01T00:00:00.000Z'
export const user: AdminUserDetail = {
  id, nickname: '已刪除使用者', role: 'MEMBER', isActive: false, registeredAt: createdAt,
  deletedAt: '2026-12-02T00:00:00.000Z', email: null, isEmailVerified: false, averageRating: null, listingCount: 0,
}
const book = {
  title: '測試用書', author: '測試作者', isbn: null, publisher: null, edition: null, category: 'OTHER', coverUrl: null,
}
export const listing: AdminListingDetail = {
  id, bookId: otherId, title: book.title, sellerId: actor.userId, status: 'ACTIVE', price: 150,
  book: { ...book, id: otherId }, conditionDescription: '無劃記', photoDeclaration: true,
  photoUrls: ['https://example.test/2.jpg', 'https://example.test/1.jpg'], createdAt, updatedAt: createdAt,
}
export const order: MaskedOrderDetail = {
  id, listingId: otherId, buyerId: disputeId, sellerId: actor.userId, status: 'DISPUTED', closingPrice: 150,
  createdAt, updatedAt: createdAt, bookSnapshot: book, snapshotCondition: '無劃記', deliveryType: 'HOME_DELIVERY',
  recipientPii: null, isRecipientPiiMasked: true, shipment: null, cancelledBy: null, cancelReason: null,
  shipDeadline: '2026-12-04T00:00:00.000Z', confirmDeadline: null, reviewDeadline: null,
}
export const recipient: RecipientPiiDto = {
  deliveryType: 'HOME_DELIVERY', recipientName: '合成收件人', recipientPhone: 'TEST-PHONE',
  recipientAddress: 'TEST-ADDRESS', storeChain: null, storeName: null,
}
export const dispute: AdminDisputeDetail = {
  id: disputeId, orderId: id, initiatorId: order.buyerId, reason: 'CONDITION_MISMATCH',
  buyerDescription: '有缺頁', buyerEvidence: [{ path: 'case/buyer.jpg' }],
  sellerResponse: null, sellerEvidence: [], ruling: 'PENDING', ruledByAdminId: null, ruledAt: null,
  createdAt, updatedAt: createdAt,
}

export function failure(code: string) {
  return Object.assign(new Error(code), { code })
}

afterEach(() => vi.unstubAllGlobals())

export function setup(input: { id?: string, kind?: string, query?: unknown, body?: unknown } = {}) {
  const deps = {
    account: {
      listUsersForAdmin: vi.fn(), getUserForAdmin: vi.fn(),
      setUserActiveStatus: vi.fn(), grantAdmin: vi.fn(),
    },
    listing: { listListingsForAdmin: vi.fn(), getListingForAdmin: vi.fn(), forceDelistForAdmin: vi.fn() },
    order: { listOrdersForAdmin: vi.fn(), getOrderDetailForAdmin: vi.fn(), getRecipientPiiForAdmin: vi.fn() },
    disputes: { listDisputesForAdmin: vi.fn(), getDisputeForAdmin: vi.fn(), adjudicateDispute: vi.fn() },
    repository: { readDeadlineSettings: vi.fn(), updateDeadlineHours: vi.fn(), listAuditLogs: vi.fn() },
  } satisfies AdminDependencies
  const service = createAdminService(deps)
  const requireAdmin = vi.fn().mockResolvedValue(actor)
  const createService = vi.fn().mockResolvedValue(service)
  const handlers = createAdminHandlers({ requireAdmin, createService })
  const event = {} as Parameters<typeof handlers.listUsers>[0]
  const param = vi.fn((_event, name) => name === 'kind' ? input.kind : input.id ?? id)
  const query = vi.fn(() => input.query ?? {})
  const body = vi.fn(async () => input.body)
  const status = vi.fn()
  const header = vi.fn()
  vi.stubGlobal('getRouterParam', param)
  vi.stubGlobal('getQuery', query)
  vi.stubGlobal('readBody', body)
  vi.stubGlobal('setResponseStatus', status)
  vi.stubGlobal('setResponseHeader', header)
  return { ...deps, service, handlers, event, requireAdmin, createService, param, query, body, status, header }
}
