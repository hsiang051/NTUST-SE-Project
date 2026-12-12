import type { ImageMimeType } from '#shared/types/upload'
import sharp from 'sharp'
import { AppError } from '#shared/constants/error-codes'
import { MAX_IMAGE_BYTES } from '#shared/constants/upload'

const decodeOptions = { failOn: 'error', limitInputPixels: 268_402_689 } as const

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
  async validateAndDecode(buffer: Buffer, _declaredMime?: string): Promise<ValidatedImage> {
    const sizeBytes = buffer.byteLength
    if (!sizeBytes) throw new AppError('VALIDATION_ERROR', '圖片內容不可為空')
    if (sizeBytes > MAX_IMAGE_BYTES) throw new AppError('IMAGE_TOO_LARGE')

    const { format, width, height } = await sharp(buffer, decodeOptions).metadata().catch(() => {
      throw new AppError('IMAGE_UNSUPPORTED_FORMAT')
    })
    if (format !== 'jpeg' && format !== 'png' && format !== 'webp') {
      throw new AppError('IMAGE_UNSUPPORTED_FORMAT')
    }

    // Metadata can survive truncation. Decode all pixels, including every frame of a WebP.
    try {
      await sharp(buffer, { ...decodeOptions, animated: true }).stats()
    }
    catch {
      throw new AppError('IMAGE_CORRUPTED')
    }
    return { format, mimeType: `image/${format}`, width, height, sizeBytes, buffer }
  }
}
