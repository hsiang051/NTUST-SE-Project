import { BrowseSearchQuerySchema } from '#shared/schemas/browse.schema'
import { SupabaseBrowseRepository } from '../../modules/browse/browse.repository'
import { BrowseService } from '../../modules/browse/browse.service'
import { sendHttpError } from '../../utils/http-error'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')

  try {
    const query = BrowseSearchQuerySchema.parse(getQuery(event))
    const userClient = await event.context.authSource.clients.getUserClient(event)
    const service = new BrowseService(new SupabaseBrowseRepository(userClient))
    return await service.searchBooks(query)
  }
  catch (error) {
    return sendHttpError(event, error)
  }
})
