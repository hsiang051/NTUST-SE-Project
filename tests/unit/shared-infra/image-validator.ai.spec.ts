/**
 * [NFR-007][UT-INF-01] Decode JPEG, PNG and WebP through the inclusive size limit.
 * [NFR-007][UT-INF-02] Reject one byte over the limit before decoding.
 * [NFR-007][UT-INF-03] Reject an empty file before decoding.
 * [NFR-007][UT-INF-04] Detect the actual format despite a JPEG declaration.
 * [NFR-007][UT-INF-05] Reject incomplete pixel data even with a readable JPEG header.
 */
import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'
import { SharpImageValidator } from '#server/modules/shared-infra/image-validator.adapter'

// Count calls to the actual decoder. Fixtures and validation both use native libvips.
vi.mock('sharp', async (importOriginal) => {
  const { default: actual } = await importOriginal<typeof import('sharp')>()
  return { default: vi.fn(actual) }
})

const validator = new SharpImageValidator()
const limit = 5_242_880
const formats = ['jpeg', 'png', 'webp'] as const

function sample() {
  const pixels = Buffer.alloc(256 * 256 * 3)
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 151 + i % 89) & 255
  return sharp(pixels, { raw: { width: 256, height: 256, channels: 3 } })
}

describe('[NFR-007][UT-INF-01] Supported real images', () => {
  it.each(formats)('[NFR-007][UT-INF-01] accepts a small %s with mismatched declared type', async (format) => {
    const buffer = await sample().toFormat(format).toBuffer()
    const result = await validator.validateAndDecode(buffer, 'application/octet-stream')
    expect(result).toMatchObject({
      format, mimeType: `image/${format}`, sizeBytes: buffer.length, width: 256, height: 256,
    })
    expect(result.buffer.equals(buffer)).toBe(true)
  })

  it.each(formats)('[NFR-007][UT-INF-01] decodes %s at exactly 5,242,880 bytes', async (format) => {
    const encoded = await sample().toFormat(format).toBuffer()
    const buffer = Buffer.alloc(limit)
    encoded.copy(buffer)
    // Validate the padded fixture independently before exercising the service.
    await sharp(buffer, { failOn: 'error' }).stats()
    const result = await validator.validateAndDecode(buffer)
    expect(result).toMatchObject({ format, mimeType: `image/${format}`, sizeBytes: limit })
    expect(result.buffer.equals(buffer)).toBe(true)
  })
})

describe('[NFR-007][UT-INF-02] Oversized upload', () => {
  it('[NFR-007][UT-INF-02] returns 413 before invoking sharp for 5,242,881 bytes', async () => {
    vi.mocked(sharp).mockClear()
    await expect(validator.validateAndDecode(Buffer.alloc(limit + 1))).rejects.toMatchObject({
      httpStatus: 413, code: 'IMAGE_TOO_LARGE',
    })
    expect(sharp).not.toHaveBeenCalled()
  })
})

describe('[NFR-007][UT-INF-03] Empty upload', () => {
  it('[NFR-007][UT-INF-03] returns 400 without invoking sharp for an empty buffer', async () => {
    vi.mocked(sharp).mockClear()
    await expect(validator.validateAndDecode(Buffer.alloc(0))).rejects.toMatchObject({
      httpStatus: 400, code: 'VALIDATION_ERROR',
    })
    expect(sharp).not.toHaveBeenCalled()
  })
})

describe('[NFR-007][UT-INF-04] Format detection', () => {
  it.each([
    { name: 'text', make: () => Buffer.from('This is not a JPEG') },
    { name: 'SVG', make: () => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>') },
    { name: 'GIF', make: () => sample().gif().toBuffer() },
  ])('[NFR-007][UT-INF-04] rejects $name declared as image/jpeg', async ({ make }) => {
    const buffer = await make()
    await expect(validator.validateAndDecode(buffer, 'image/jpeg')).rejects.toMatchObject({
      httpStatus: 422, code: 'IMAGE_UNSUPPORTED_FORMAT',
    })
  })
})

describe('[NFR-007][UT-INF-05] Full pixel decoding', () => {
  it('[NFR-007][UT-INF-05] rejects a JPEG truncated after its header', async () => {
    const jpeg = await sample().jpeg().toBuffer()
    const truncated = jpeg.subarray(0, Math.floor(jpeg.length / 2))
    expect((await sharp(truncated, { failOn: 'error' }).metadata()).format).toBe('jpeg')
    await expect(sharp(truncated, { failOn: 'error' }).stats()).rejects.toThrow()
    await expect(validator.validateAndDecode(truncated, 'image/jpeg')).rejects.toMatchObject({
      httpStatus: 422, code: 'IMAGE_CORRUPTED',
    })
  })
})
