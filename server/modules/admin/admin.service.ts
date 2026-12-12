import type { AdminDependencies, AdminService } from './admin.contracts'

export function createAdminService(_dependencies: AdminDependencies): AdminService {
  const pending = async (): Promise<never> => {
    throw new Error('Not implemented: AdminService')
  }
  return {
    listUsers: pending,
    getUser: pending,
    setUserActiveStatus: pending,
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
