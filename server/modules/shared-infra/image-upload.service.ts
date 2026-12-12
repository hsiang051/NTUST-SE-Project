import type { UploadedImageDto, UploadPurpose, VerifiedImageRef } from '#shared/types/upload'
import type { ImageValidator } from './image-validator.adapter'
import type { StorageGateway } from './storage.adapter'

export type { UploadedImageDto, UploadPurpose, VerifiedImageRef } from '#shared/types/upload'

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
    _actorId: string,
    _purpose: UploadPurpose,
    _file: { buffer: Buffer, declaredMime?: string },
  ): Promise<UploadedImageDto> {
    throw new Error('Not implemented: uploadImage')
  }

  async verifyOwnedImages(_params: OwnedImages): Promise<VerifiedImageRef[]> {
    throw new Error('Not implemented: verifyOwnedImages')
  }
}
