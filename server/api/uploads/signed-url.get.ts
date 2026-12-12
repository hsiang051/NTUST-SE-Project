import { AppError } from '#shared/constants/error-codes'
import { SignedUrlQuerySchema } from '#shared/schemas/upload.schema'
import { getInfra } from '../../modules/shared-infra/container'
import { requireAuth } from '../../utils/guards'
import { sendHttpError } from '../../utils/http-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  try {
    const actor = await requireAuth(event)
    const { disputeId, path } = SignedUrlQuerySchema.parse(getQuery(event))
    const { evidence } = await getInfra(event)
    if (!evidence) throw new AppError('EXTERNAL_SERVICE_UNAVAILABLE')
    return await evidence.getEvidenceSignedUrl(actor, disputeId, path)
  }
  catch (err) {
    return sendHttpError(event, err)
  }
})
