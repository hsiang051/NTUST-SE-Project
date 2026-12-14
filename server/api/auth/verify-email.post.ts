import { AppError } from '#shared/constants/error-codes'
import { VerifyEmailSchema } from '#shared/schemas/account.schema'
import { SupabaseAccountRepository } from '../../modules/account/account.repository'
import { AccountService } from '../../modules/account/account.service'
import { sendHttpError } from '../../utils/http-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  try {
    const input = await readBody(event).catch(() => {
      throw new AppError('VALIDATION_ERROR', '請提供有效的請求內容')
    })
    const { token } = VerifyEmailSchema.parse(input)
    const repo = new SupabaseAccountRepository(event.context.authSource.clients)
    return await new AccountService({ repo }).verifyEmail(token)
  }
  catch (error) {
    return sendHttpError(event, error)
  }
})
