import type { H3Event } from 'h3'
import type { AdminService } from './admin.contracts'
import { AppError } from '#shared/constants/error-codes'
import { requireAdmin } from '../../utils/guards'
import { sendHttpError } from '../../utils/http-error'
import { createAccountAdminServiceForEvent } from '../account/account.service'
import { getAfterSales } from '../after-sales/after-sales.runtime'
import { createListingRepository } from '../listing/listing.repository'
import { buildListingPublicPhotoUrl } from '../listing/listing.runtime'
import { createListingService } from '../listing/listing.service'
import { createOrderServiceForEvent } from '../order/order.runtime'
import { getInfra } from '../shared-infra/container'
import { createAdminHandlers } from './admin.handlers'
import { createAdminRepository } from './admin.repository'
import { createAdminService } from './admin.service'

function resolveSupabasePublicUrl(event: H3Event): string {
  if (typeof useRuntimeConfig === 'function') {
    const url = useRuntimeConfig(event).public?.supabase?.url
    if (typeof url === 'string' && url.trim().length > 0) return url
  }
  return process.env.NUXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321'
}

export async function createAdminServiceForEvent(event: H3Event): Promise<AdminService> {
  const [infra, account, orderRuntime, afterSales] = await Promise.all([
    getInfra(event),
    createAccountAdminServiceForEvent(event),
    createOrderServiceForEvent(event),
    getAfterSales(event),
  ])
  const supabaseUrl = resolveSupabasePublicUrl(event)
  const listing = createListingService({
    repository: createListingRepository(event, infra.clients),
    externalBookClient: infra.bookClient,
    imageUploadService: infra.imageUpload,
    buildPublicPhotoUrl: storagePath => buildListingPublicPhotoUrl(supabaseUrl, storagePath),
  })
  const repository = createAdminRepository(event, infra.clients)
  return createAdminService({
    account,
    listing,
    order: orderRuntime.service,
    disputes: afterSales.disputes,
    repository,
  })
}

const rawAdminHandlers = createAdminHandlers({
  requireAdmin: event => requireAdmin(event),
  createService: createAdminServiceForEvent,
})

function wrapAdminRoute<T>(fn: (event: H3Event) => Promise<T>) {
  return async (event: H3Event) => {
    setResponseHeader(event, 'Cache-Control', 'private, no-store')
    try {
      return await fn(event)
    }
    catch (err) {
      if (err instanceof Error && 'statusCode' in err && err.statusCode === 400 && !('code' in err)) {
        return sendHttpError(event, new AppError('VALIDATION_ERROR'))
      }
      return sendHttpError(event, err)
    }
  }
}

export const adminRouteHandlers = {
  listUsers: wrapAdminRoute(rawAdminHandlers.listUsers),
  getUser: wrapAdminRoute(rawAdminHandlers.getUser),
  suspendUser: wrapAdminRoute(rawAdminHandlers.suspendUser),
  restoreUser: wrapAdminRoute(rawAdminHandlers.restoreUser),
  grantAdmin: wrapAdminRoute(rawAdminHandlers.grantAdmin),
  listListings: wrapAdminRoute(rawAdminHandlers.listListings),
  getListing: wrapAdminRoute(rawAdminHandlers.getListing),
  forceDelistListing: wrapAdminRoute(rawAdminHandlers.forceDelistListing),
  listOrders: wrapAdminRoute(rawAdminHandlers.listOrders),
  getOrder: wrapAdminRoute(rawAdminHandlers.getOrder),
  viewRecipientPii: wrapAdminRoute(rawAdminHandlers.viewRecipientPii),
  listDisputes: wrapAdminRoute(rawAdminHandlers.listDisputes),
  getDispute: wrapAdminRoute(rawAdminHandlers.getDispute),
  adjudicateDispute: wrapAdminRoute(rawAdminHandlers.adjudicateDispute),
  getDeadlineSettings: wrapAdminRoute(rawAdminHandlers.getDeadlineSettings),
  setDeadlineHours: wrapAdminRoute(rawAdminHandlers.setDeadlineHours),
  listAuditLogs: wrapAdminRoute(rawAdminHandlers.listAuditLogs),
}
