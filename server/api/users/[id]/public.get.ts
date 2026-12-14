import { z } from 'zod'
import { SupabaseAccountRepository } from '../../../modules/account/account.repository'
import { AccountService } from '../../../modules/account/account.service'
import { sendHttpError } from '../../../utils/http-error'

export default defineEventHandler(async (event) => {
  try {
    const id = z.uuid().parse(getRouterParam(event, 'id'))
    const repo = new SupabaseAccountRepository(event.context.authSource.clients)
    return await new AccountService({ repo }).getPublicProfile(event, id)
  }
  catch (error) {
    return sendHttpError(event, error)
  }
})
