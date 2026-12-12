import { z } from 'zod'
import type {
  BookInput,
  CreateListingInput,
  EditListingInput,
  IsbnLookupInput,
  ListingIdInput,
  RelistListingInput,
} from '../types/listing'

function unimplementedSchema<T>(): z.ZodType<T> {
  return z.any().transform((_val, ctx): T => {
    ctx.addIssue({ code: 'custom', message: 'NOT_IMPLEMENTED' })
    return z.NEVER
  })
}

export const ListingIdSchema = unimplementedSchema<ListingIdInput>()
export const IsbnLookupSchema = unimplementedSchema<IsbnLookupInput>()
export const BookInputSchema = unimplementedSchema<BookInput>()
export const CreateListingSchema = unimplementedSchema<CreateListingInput>()
export const EditListingSchema = unimplementedSchema<EditListingInput>()
export const RelistListingSchema = unimplementedSchema<RelistListingInput>()
