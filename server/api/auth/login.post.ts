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
    const auth = new SupabaseAuthAdminAdapter(clients, useRuntimeConfig(event).public.supabase)
    const repo = new SupabaseAccountRepository(clients)
    const listingService = createListingCountService(event, clients)
    return await new AccountService({ auth, repo, listingService }).login(event, input)
  }
  catch (error) {
    return sendHttpError(event, error)
  }
})
