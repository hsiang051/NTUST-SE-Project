import type { H3Event } from 'h3'
import type { AdminActor, AdminService } from './admin.contracts'

interface AdminRuntime {
  requireAdmin(event: H3Event): Promise<AdminActor>
  createService(event: H3Event): Promise<AdminService>
}

export function createAdminHandlers(_runtime: AdminRuntime) {
  const pending = async (_event: H3Event): Promise<never> => {
    throw new Error('Not implemented: Admin handler')
  }
  return {
    listUsers: pending,
    getUser: pending,
    suspendUser: pending,
    restoreUser: pending,
    grantAdmin: pending,
    listListings: pending,
    getListing: pending,
    forceDelistListing: pending,
    listOrders: pending,
    getOrder: pending,
    viewRecipientPii: pending,
    listDisputes: pending,
    getDispute: pending,
    adjudicateDispute: pending,
    getDeadlineSettings: pending,
    setDeadlineHours: pending,
    listAuditLogs: pending,
  }
}
