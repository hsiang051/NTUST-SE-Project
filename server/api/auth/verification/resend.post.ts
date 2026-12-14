import { ACCOUNT_VERIFICATION_MESSAGES } from '#shared/constants/account'
import { SupabaseAccountRepository } from '../../../modules/account/account.repository'
import { AccountService } from '../../../modules/account/account.service'
import { getInfra } from '../../../modules/shared-infra/container'
import { requireAuth } from '../../../utils/guards'
import { sendHttpError } from '../../../utils/http-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  try {
    const actor = await requireAuth(event)
    const { clients, emailGateway } = await getInfra(event)
    const { appBaseUrl } = useRuntimeConfig(event).public
    const repo = new SupabaseAccountRepository(clients)
    return await new AccountService({ repo, emailGateway, appBaseUrl }).resendVerification(actor)
  }
  catch (error) {
    const response = sendHttpError(event, error)
    if (response.error.code === 'EXTERNAL_SERVICE_UNAVAILABLE') {
      response.error.message = ACCOUNT_VERIFICATION_MESSAGES.deliveryUnavailable
    }
    return response
  }
})
