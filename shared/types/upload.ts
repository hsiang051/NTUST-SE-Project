export type UploadPurpose = 'listing_photo' | 'dispute_evidence'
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
