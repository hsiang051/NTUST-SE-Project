import { SupabaseAccountRepository } from '../../modules/account/account.repository'
import { AccountService } from '../../modules/account/account.service'
import { createListingCountService } from '../../modules/listing/listing.repository'
import { requireAuth } from '../../utils/guards'
import { sendHttpError } from '../../utils/http-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  try {
    const actor = await requireAuth(event)
    const { clients } = event.context.authSource
    const repo = new SupabaseAccountRepository(clients)
    const listingService = createListingCountService(event, clients)
    return await new AccountService({ repo, listingService }).getMyProfile(event, actor)
  }
  catch (error) {
    return sendHttpError(event, error)
  }
})
