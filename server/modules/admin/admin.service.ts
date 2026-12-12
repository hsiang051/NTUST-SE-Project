import { assertActiveAdmin, assertDisputeOrder } from './admin.policy'
import {
  auditEntry, deadlineSettings, disputeDetail, disputeSummary, listingDetail, listingSummary, maskedOrder,
  orderSummary, projectPage, recipientFields, userDetail, userSummary,
} from './admin.projections'
import type { AdminActor, AdminDependencies, AdminService } from './admin.contracts'

function adminOnly<Args extends unknown[], Result>(
  operation: (actor: AdminActor, ...args: Args) => Promise<Result>,
) {
  return async (actor: AdminActor, ...args: Args) => {
    assertActiveAdmin(actor)
    return operation(actor, ...args)
  }
}

export function createAdminService({ account, listing, order, disputes, repository }: AdminDependencies): AdminService {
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

    listOrders: adminOnly(async (actor, page) => projectPage(await order.listOrdersForAdmin(actor, page), orderSummary)),
    getOrder: adminOnly(async (actor, id) => maskedOrder(await order.getOrderDetailForAdmin(actor, id))),
    viewRecipientPii: adminOnly(async (actor, orderId, context) => {
      if (context.context === 'DISPUTE') {
        const dispute = await disputes.getDisputeForAdmin(actor, context.disputeId)
        assertDisputeOrder(dispute.orderId, orderId)
        return recipientFields(await order.getRecipientPiiForAdmin(actor, orderId, {
          context: 'DISPUTE', orderId: dispute.orderId, disputeId: dispute.id,
        }))
      }
      return recipientFields(await order.getRecipientPiiForAdmin(actor, orderId, { context: 'ORDER', orderId }))
    }),

    listDisputes: adminOnly(async (actor, page) => projectPage(await disputes.listDisputesForAdmin(actor, page), disputeSummary)),
    getDispute: adminOnly(async (actor, id) => disputeDetail(await disputes.getDisputeForAdmin(actor, id))),
    adjudicateDispute: adminOnly(async (actor, id, ruling) => {
      await disputes.adjudicateDispute(actor, id, { ruling })
    }),

    getDeadlineSettings: adminOnly(async () => deadlineSettings(await repository.readDeadlineSettings())),
    setDeadlineHours: adminOnly(async (actor, kind, hours) => {
      return deadlineSettings(await repository.updateDeadlineHours(actor.userId, kind, hours))
    }),
    listAuditLogs: adminOnly(async (actor, page) => projectPage(await repository.listAuditLogs(actor.userId, page), auditEntry)),
  }
}
