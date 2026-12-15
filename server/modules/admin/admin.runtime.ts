import type { H3Event } from 'h3'
import type { AdminService } from './admin.contracts'

export async function createAdminServiceForEvent(_event: H3Event): Promise<AdminService> {
  throw new Error('Not implemented: createAdminServiceForEvent')
}

function unimplementedAdminHandler(name: string) {
  return async (_event: H3Event): Promise<unknown> => {
    throw new Error(`Not implemented: adminRouteHandlers.${name}`)
  }
}

export const adminRouteHandlers = {
  listUsers: unimplementedAdminHandler('listUsers'),
  getUser: unimplementedAdminHandler('getUser'),
  suspendUser: unimplementedAdminHandler('suspendUser'),
  restoreUser: unimplementedAdminHandler('restoreUser'),
  grantAdmin: unimplementedAdminHandler('grantAdmin'),
  listListings: unimplementedAdminHandler('listListings'),
  getListing: unimplementedAdminHandler('getListing'),
  forceDelistListing: unimplementedAdminHandler('forceDelistListing'),
  listOrders: unimplementedAdminHandler('listOrders'),
  getOrder: unimplementedAdminHandler('getOrder'),
  viewRecipientPii: unimplementedAdminHandler('viewRecipientPii'),
  listDisputes: unimplementedAdminHandler('listDisputes'),
  getDispute: unimplementedAdminHandler('getDispute'),
  adjudicateDispute: unimplementedAdminHandler('adjudicateDispute'),
  getDeadlineSettings: unimplementedAdminHandler('getDeadlineSettings'),
  setDeadlineHours: unimplementedAdminHandler('setDeadlineHours'),
  listAuditLogs: unimplementedAdminHandler('listAuditLogs'),
}
