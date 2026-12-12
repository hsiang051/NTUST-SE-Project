import { z } from 'zod'

// Executable RED skeleton. Validation rules are added after the test baseline is approved.
export const BrowseSearchQuerySchema = z.looseObject({})

export const BookIdParamSchema = z.object({
  id: z.string(),
})
