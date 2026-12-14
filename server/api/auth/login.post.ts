import type { SupabaseClientProvider } from '../../modules/shared-infra/supabase.client'
import { AppError } from '#shared/constants/error-codes'
import { SupabaseAccountRepository } from '../../modules/account/account.repository'
import { AccountService } from '../../modules/account/account.service'
import { SupabaseAuthAdminAdapter } from '../../modules/account/auth-admin.adapter'
import { createListingCountService } from '../../modules/listing/listing.repository'
import { sendHttpError } from '../../utils/http-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  try {
    const input = await readBody(event).catch(() => {
      throw new AppError('VALIDATION_ERROR', '請提供有效的請求內容')
    })
    const { clients } = event.context.authSource
    const login = (loginClients: SupabaseClientProvider) => {
      const auth = new SupabaseAuthAdminAdapter(loginClients, useRuntimeConfig(event).public.supabase)
      const repo = new SupabaseAccountRepository(loginClients)
      const listingService = createListingCountService(event, loginClients)
      return new AccountService({ auth, repo, listingService }).login(event, input)
    }
    return await (clients.withDeferredCookies?.(login) ?? login(clients))
  }
  catch (error) {
    return sendHttpError(event, error)
  }
})
