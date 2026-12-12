import { AppError } from '#shared/constants/error-codes'
import { UploadPurposeSchema } from '#shared/schemas/upload.schema'
import { getInfra } from '../../modules/shared-infra/container'
import { requireAuth, requireVerifiedUser } from '../../utils/guards'
import { sendHttpError } from '../../utils/http-error'
import { readUploadForm } from '../../utils/upload-body'

export default defineEventHandler(async (event) => {
  try {
    const actor = await requireAuth(event)
    const parts = await readUploadForm(event)
    const file = parts?.find(part => part.name === 'file')
    const purposeField = parts?.find(part => part.name === 'purpose')
    if (parts?.length !== 2 || !file?.filename || !purposeField || purposeField.filename !== undefined) {
      throw new AppError('VALIDATION_ERROR', '請提供一張圖片與上傳用途')
    }
    const purpose = UploadPurposeSchema.parse(purposeField.data.toString('utf8'))
    if (purpose === 'listing_photo') await requireVerifiedUser(event)

    const { imageUpload } = await getInfra(event)
    const result = await imageUpload.uploadImage(actor.userId, purpose, {
      buffer: file.data,
      declaredMime: file.type,
    })
    setResponseStatus(event, 201)
    return result
  }
  catch (err) {
    return sendHttpError(event, err)
  }
})
