import { AppError } from '#shared/constants/error-codes'
import { SupabaseAccountRepository } from '../../modules/account/account.repository'
import { AccountService } from '../../modules/account/account.service'
import { SupabaseAuthAdminAdapter } from '../../modules/account/auth-admin.adapter'
import { getInfra } from '../../modules/shared-infra/container'
import { sendHttpError } from '../../utils/http-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  try {
    const input = await readBody(event).catch(() => undefined)
    const prototype = input !== null && typeof input === 'object' ? Object.getPrototypeOf(input) : undefined
    if (prototype !== Object.prototype && prototype !== null) {
      throw new AppError('VALIDATION_ERROR', '請提供有效的請求內容')
    }
    const { clients, clock, emailGateway } = await getInfra(event)
    const config = useRuntimeConfig(event).public
    const repo = new SupabaseAccountRepository(clients)
    const auth = new SupabaseAuthAdminAdapter(clients, config.supabase)
    const service = new AccountService({ repo, auth, clock, emailGateway, appBaseUrl: config.appBaseUrl })
    const profile = await service.register(input)
    setResponseStatus(event, 201)
    return profile
  }
  catch (error) {
    return sendHttpError(event, error)
  }
})
