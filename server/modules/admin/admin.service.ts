import { assertActiveAdmin } from './admin.policy'
import type { AdminActor, AdminDependencies, AdminService } from './admin.contracts'

function adminOnly<Args extends unknown[], Result>(
  operation: (actor: AdminActor, ...args: Args) => Promise<Result>,
) {
  return async (actor: AdminActor, ...args: Args) => {
    assertActiveAdmin(actor)
    return operation(actor, ...args)
  }
}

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
    getDeadlineSettings: adminOnly(async () => pending()),
    setDeadlineHours: pending,
    listAuditLogs: pending,
  }
}
