import type { ImageMimeType } from '#shared/types/upload'

export type AllowedImageFormat = 'jpeg' | 'png' | 'webp'

export interface ValidatedImage {
  format: AllowedImageFormat
  mimeType: ImageMimeType
  sizeBytes: number
  width: number
  height: number
  buffer: Buffer
}

export interface ImageValidator {
  validateAndDecode(buffer: Buffer, declaredMime?: string): Promise<ValidatedImage>
}

export class SharpImageValidator implements ImageValidator {
  async validateAndDecode(_buffer: Buffer, _declaredMime?: string): Promise<ValidatedImage> {
    throw new Error('Not implemented: validateAndDecode')
  }
}
