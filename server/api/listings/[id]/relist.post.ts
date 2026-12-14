import { RelistListingSchema } from '#shared/schemas/listing.schema'
import {
  createListingServiceForEvent,
  readListingIdParam,
  readListingJsonBody,
  setPrivateNoStore,
} from '../../../modules/listing/listing.runtime'
import { requireVerifiedUser } from '../../../utils/guards'
import { sendHttpError } from '../../../utils/http-error'

export default defineEventHandler(async (event) => {
  setPrivateNoStore(event)
  try {
    const actor = await requireVerifiedUser(event)
    const listingId = readListingIdParam(event)
    const input = RelistListingSchema.parse(await readListingJsonBody(event))
    const service = await createListingServiceForEvent(event)
    const relisted = await service.relistListing(actor, listingId, input)
    setResponseStatus(event, 200)
    return relisted
  }
  catch (err) {
    return sendHttpError(event, err)
  }
})
