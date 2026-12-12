import type { StorageBucket, UploadedImageDto, UploadPurpose, VerifiedImageRef } from '#shared/types/upload'
import type { ImageValidator } from './image-validator.adapter'
import type { StorageGateway } from './storage.adapter'
import { randomUUID } from 'node:crypto'
import { AppError } from '#shared/constants/error-codes'

export type { UploadedImageDto, UploadPurpose, VerifiedImageRef } from '#shared/types/upload'

const buckets = {
  listing_photo: 'listing-photos',
  dispute_evidence: 'dispute-evidence',
} as const satisfies Record<UploadPurpose, StorageBucket>
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const objectPath = new RegExp(`^(listing_photo|dispute_evidence)/(${uuid})/${uuid}[.](?:jpg|png|webp)$`)

interface OwnedImages {
  actorId: string
  purpose: UploadPurpose
  paths: string[]
}

export class ImageUploadService {
  constructor(
    private readonly validator: ImageValidator,
    private readonly storage: StorageGateway,
    private readonly supabaseUrl: string,
  ) {}

  async uploadImage(
    actorId: string,
    purpose: UploadPurpose,
    file: { buffer: Buffer, declaredMime?: string },
  ): Promise<UploadedImageDto> {
    const { format, mimeType, sizeBytes, buffer } = await this.validator.validateAndDecode(file.buffer, file.declaredMime)
    const bucket = buckets[purpose]
    const extension = format === 'jpeg' ? 'jpg' : format
    const path = `${purpose}/${actorId}/${randomUUID()}.${extension}`
    const { publicUrl } = await this.storage.uploadObject({ bucket, path, buffer, contentType: mimeType })
    return { bucket, path, mimeType, sizeBytes, publicUrl: bucket === 'listing-photos' ? publicUrl : null }
  }

  async verifyOwnedImages({ actorId, purpose, paths }: OwnedImages): Promise<VerifiedImageRef[]> {
    if (!paths.length || new Set(paths).size !== paths.length) throw new AppError('VALIDATION_ERROR')

    // Validate the entire batch before using the privileged Storage client.
    const bucket = buckets[purpose]
    const refs = paths.map((path) => {
      const match = objectPath.exec(path)
      if (!match) throw new AppError('VALIDATION_ERROR')
      if (match[1] !== purpose || match[2] !== actorId) throw new AppError('FORBIDDEN')
      const publicUrl = bucket === 'listing-photos'
        ? `${this.supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/${bucket}/${path}`
        : null
      return { bucket, path, publicUrl }
    })
    const present = await Promise.all(refs.map(ref => this.storage.exists(bucket, ref.path)))
    if (present.includes(false)) throw new AppError('IMAGE_NOT_FOUND')
    return refs
  }
}
