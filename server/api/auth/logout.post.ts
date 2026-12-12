import { AccountService } from '../../modules/account/account.service'
import { SupabaseAuthAdminAdapter } from '../../modules/account/auth-admin.adapter'
import { requireAuth } from '../../utils/guards'
import { sendHttpError } from '../../utils/http-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  try {
    await requireAuth(event)
    const auth = new SupabaseAuthAdminAdapter(event.context.authSource.clients, useRuntimeConfig(event).public.supabase)
    await new AccountService({ auth }).logout(event)
    setResponseStatus(event, 204)
  }
  catch (error) {
    return sendHttpError(event, error)
  }
})
