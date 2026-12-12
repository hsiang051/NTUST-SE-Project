import type { z } from 'zod'
import type { UploadPurposeSchema } from '../schemas/upload.schema'

export type UploadPurpose = z.infer<typeof UploadPurposeSchema>
export type StorageBucket = 'listing-photos' | 'dispute-evidence'
export type ImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp'

export interface VerifiedImageRef {
  bucket: StorageBucket
  path: string
  publicUrl: string | null
}

export interface UploadedImageDto extends VerifiedImageRef {
  mimeType: ImageMimeType
  sizeBytes: number
}

export interface SignedUrlResult {
  signedUrl: string
  expiresAt: string
}
