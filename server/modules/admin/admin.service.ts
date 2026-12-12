import { assertActiveAdmin } from './admin.policy'
import { listingDetail, listingSummary, projectPage, userDetail, userSummary } from './admin.projections'
import type { AdminActor, AdminDependencies, AdminService } from './admin.contracts'

function adminOnly<Args extends unknown[], Result>(
  operation: (actor: AdminActor, ...args: Args) => Promise<Result>,
) {
  return async (actor: AdminActor, ...args: Args) => {
    assertActiveAdmin(actor)
    return operation(actor, ...args)
  }
}

export function createAdminService({ account, listing }: AdminDependencies): AdminService {
  const pending = async (): Promise<never> => {
    throw new Error('Not implemented: AdminService')
  }
  return {
    listUsers: adminOnly(async (actor, page) => projectPage(await account.listUsersForAdmin(actor, page), userSummary)),
    getUser: adminOnly(async (actor, id) => userDetail(await account.getUserForAdmin(actor, id))),
    setUserActiveStatus: adminOnly(async (actor, id, isActive) => {
      await account.setUserActiveStatus(actor.userId, id, isActive)
    }),
    grantAdmin: adminOnly((actor, id) => account.grantAdmin(actor, id)),

    listListings: adminOnly(async (actor, page) => projectPage(await listing.listListingsForAdmin(actor, page), listingSummary)),
    getListing: adminOnly(async (actor, id) => listingDetail(await listing.getListingForAdmin(actor, id))),
    forceDelistListing: adminOnly((actor, id) => listing.forceDelistForAdmin(actor, id)),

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
