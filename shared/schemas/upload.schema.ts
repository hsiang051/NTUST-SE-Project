import { z } from 'zod'

export const UploadPurposeSchema = z.enum(['listing_photo', 'dispute_evidence'])

export const SignedUrlQuerySchema = z.strictObject({
  path: z.string().trim().min(1).max(300),
  disputeId: z.uuid(),
})
