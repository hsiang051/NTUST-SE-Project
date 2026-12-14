import { AppError } from '#shared/constants/error-codes'
import { SupabaseAccountRepository } from '../../../modules/account/account.repository'
import { AccountService } from '../../../modules/account/account.service'
import { SupabaseAuthAdminAdapter } from '../../../modules/account/auth-admin.adapter'
import { requireAuth } from '../../../utils/guards'
import { sendHttpError } from '../../../utils/http-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  try {
    const actor = await requireAuth(event)
    const input = await readBody(event).catch(() => undefined)
    const prototype = input !== null && typeof input === 'object' ? Object.getPrototypeOf(input) : undefined
    if (prototype !== Object.prototype && prototype !== null) {
      throw new AppError('VALIDATION_ERROR', '請提供有效的請求內容')
    }
    const { clients } = event.context.authSource
    const repo = new SupabaseAccountRepository(clients)
    const auth = new SupabaseAuthAdminAdapter(clients, useRuntimeConfig(event).public.supabase)
    return await new AccountService({ repo, auth }).requestAccountDeletion(event, actor, input)
  }
  catch (error) {
    return sendHttpError(event, error)
  }
})
