import { IsbnLookupSchema } from '#shared/schemas/listing.schema'
import { createListingServiceForEvent, setPrivateNoStore } from '../../modules/listing/listing.runtime'
import { requireVerifiedUser } from '../../utils/guards'
import { sendHttpError } from '../../utils/http-error'

export default defineEventHandler(async (event) => {
  setPrivateNoStore(event)
  try {
    const actor = await requireVerifiedUser(event)
    const { isbn } = IsbnLookupSchema.parse(getQuery(event))
    const service = await createListingServiceForEvent(event)
    const result = await service.lookupBookByIsbn(actor, isbn)
    setResponseStatus(event, 200)
    return result
  }
  catch (err) {
    return sendHttpError(event, err)
  }
})
