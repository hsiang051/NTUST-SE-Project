/**
 * [FR-008][FR-017][FR-018][NFR-007][UT-INF-06] Select the bucket, generate a path and preserve private access.
 * [FR-008][NFR-005][NFR-007][UT-INF-15] Validate complete path sets and return authoritative references in order.
 * [FR-008][FR-017][NFR-005][NFR-007][UT-INF-16] Reject wrong owners, purposes and missing objects.
 */
import type { StorageGateway } from '#server/modules/shared-infra/storage.adapter'
import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'
import { ImageUploadService } from '#server/modules/shared-infra/image-upload.service'
import { SharpImageValidator } from '#server/modules/shared-infra/image-validator.adapter'
import { SupabaseStorageAdapter } from '#server/modules/shared-infra/storage.adapter'

const actorId = '00000000-0000-4000-8000-000000000001'
const otherId = '00000000-0000-4000-8000-000000000002'
const baseUrl = 'https://storage.example.test'
const publicBase = `${baseUrl}/storage/v1/object/public/listing-photos/`
const paths = ['jpg', 'png', 'webp', 'png', 'jpg'].map((ext, i) =>
  `listing_photo/${actorId}/12345678-abcd-4567-8abc-00000000000${i}.${ext}`,
)
const photo = paths[0]!
const evidence = photo.replace('listing_photo', 'dispute_evidence')
const uuidJpg = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.jpg$/

function uploadFixture() {
  const storage = {
    uploadObject: vi.fn<StorageGateway['uploadObject']>(async ({ bucket, path }) => ({
      path, publicUrl: bucket === 'listing-photos' ? publicBase + path : null,
    })),
    exists: vi.fn<StorageGateway['exists']>().mockResolvedValue(true),
    createSignedUrl: vi.fn(),
    deleteObject: vi.fn(),
  }
  return { service: new ImageUploadService(new SharpImageValidator(), storage, baseUrl), storage }
}

describe('[FR-008][FR-017][FR-018][NFR-007][UT-INF-06] Upload routing', () => {
  it('[FR-008][FR-017][FR-018][NFR-007][UT-INF-06] replaces identical filenames with fresh UUIDs and uses decoded MIME', async () => {
    const { service, storage } = uploadFixture()
    const buffer = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'white' } }).jpeg().toBuffer()
    const file = { buffer, filename: '../photo.png', declaredMime: 'image/png' }
    const listing = await service.uploadImage(actorId, 'listing_photo', file)
    const dispute = await service.uploadImage(actorId, 'dispute_evidence', file)
    expect(listing.path.split('/')).toEqual(['listing_photo', actorId, expect.stringMatching(uuidJpg)])
    expect(dispute.path.split('/')).toEqual(['dispute_evidence', actorId, expect.stringMatching(uuidJpg)])
    expect(listing.path.split('/')[2]).not.toBe(dispute.path.split('/')[2])
    expect(listing).toStrictEqual({
      bucket: 'listing-photos', path: listing.path, publicUrl: publicBase + listing.path,
      mimeType: 'image/jpeg', sizeBytes: buffer.length,
    })
    expect(dispute).toStrictEqual({
      bucket: 'dispute-evidence', path: dispute.path, publicUrl: null,
      mimeType: 'image/jpeg', sizeBytes: buffer.length,
    })
    expect(storage.uploadObject).toHaveBeenCalledTimes(2)
    for (const { bucket, path } of [listing, dispute]) {
      expect(storage.uploadObject).toHaveBeenCalledWith({ bucket, path, buffer, contentType: 'image/jpeg' })
    }
  })

  it('[FR-008][NFR-007][UT-INF-06] does not write a rejected image', async () => {
    const { service, storage } = uploadFixture()
    await expect(service.uploadImage(actorId, 'listing_photo', { buffer: Buffer.alloc(0) }))
      .rejects.toMatchObject({ httpStatus: 400, code: 'VALIDATION_ERROR' })
    expect(storage.uploadObject).not.toHaveBeenCalled()
  })
})

describe('[FR-008][NFR-005][NFR-007][UT-INF-15] Owned image references', () => {
  it.each([1, 2, 3, 4, 5])('[FR-008][NFR-007][UT-INF-15] preserves the submitted order for %i photos', async (count) => {
    const { service, storage } = uploadFixture()
    const selected = paths.slice(0, count).reverse()
    const refs = await service.verifyOwnedImages({ actorId, purpose: 'listing_photo', paths: selected })
    expect(refs).toStrictEqual(selected.map(path => ({ bucket: 'listing-photos', path, publicUrl: publicBase + path })))
    expect(storage.exists).toHaveBeenCalledTimes(count)
    for (const path of selected) expect(storage.exists).toHaveBeenCalledWith('listing-photos', path)
  })

  it.each([
    { kind: 'empty set', invalid: [] },
    { kind: 'duplicate', invalid: [photo, photo] },
    { kind: 'traversal', invalid: [photo, photo.replace('/1234', '/../1234')] },
    { kind: 'leading slash', invalid: ['/' + photo] },
    { kind: 'query string', invalid: [photo + '?download=1'] },
    { kind: 'malformed UUID', invalid: [photo.replace(actorId, '-'.repeat(36))] },
    { kind: 'malformed filename', invalid: [photo.replace('12345678-', '123456789')] },
    { kind: 'unsupported extension', invalid: [photo.replace('.jpg', '.gif')] },
  ])('[NFR-005][NFR-007][UT-INF-15] rejects $kind before touching Storage', async ({ invalid }) => {
    const { service, storage } = uploadFixture()
    await expect(service.verifyOwnedImages({ actorId, purpose: 'listing_photo', paths: invalid }))
      .rejects.toMatchObject({ httpStatus: 400, code: 'VALIDATION_ERROR' })
    expect(storage.exists).not.toHaveBeenCalled()
  })
})

describe('[FR-008][FR-017][NFR-005][NFR-007][UT-INF-16] Ownership, isolation and existence', () => {
  it.each([
    { kind: 'another owner', path: photo.replace(actorId, otherId) },
    { kind: 'wrong purpose', path: evidence },
  ])('[NFR-005][NFR-007][UT-INF-16] rejects $kind before checking even a valid first path', async ({ path }) => {
    const { service, storage } = uploadFixture()
    await expect(service.verifyOwnedImages({ actorId, purpose: 'listing_photo', paths: [photo, path] }))
      .rejects.toMatchObject({ httpStatus: 403, code: 'FORBIDDEN' })
    expect(storage.exists).not.toHaveBeenCalled()
  })

  it('[FR-008][FR-017][NFR-007][UT-INF-16] rejects the entire set when one object is missing', async () => {
    const { service, storage } = uploadFixture()
    storage.exists.mockImplementation(async (_, path) => path !== paths[2])
    await expect(service.verifyOwnedImages({ actorId, purpose: 'listing_photo', paths }))
      .rejects.toMatchObject({ httpStatus: 422, code: 'IMAGE_NOT_FOUND' })
    expect(storage.exists).toHaveBeenCalledTimes(paths.length)
  })

  it('[FR-017][NFR-005][NFR-007][UT-INF-16] returns no URL for private evidence and rejects removed evidence', async () => {
    const { service, storage } = uploadFixture()
    const input = { actorId, purpose: 'dispute_evidence' as const, paths: [evidence] }
    expect(await service.verifyOwnedImages(input)).toStrictEqual([
      { bucket: 'dispute-evidence', path: evidence, publicUrl: null },
    ])
    expect(storage.exists).toHaveBeenCalledWith('dispute-evidence', evidence)
    expect(storage.createSignedUrl).not.toHaveBeenCalled()
    storage.exists.mockResolvedValue(false)
    await expect(service.verifyOwnedImages(input)).rejects.toMatchObject({ httpStatus: 422, code: 'IMAGE_NOT_FOUND' })
  })
})

function adapterFixture() {
  const bucket = {
    exists: vi.fn(), upload: vi.fn(), remove: vi.fn(), getPublicUrl: vi.fn(),
  }
  const from = vi.fn(() => bucket)
  const clients = { getServiceRoleClient: vi.fn().mockReturnValue({ storage: { from } }) }
  const clock = { nowUtc: () => new Date('2026-12-07T15:58:00Z') }
  return { adapter: new SupabaseStorageAdapter(clients, clock), bucket, from }
}

describe('[FR-017][NFR-007][UT-INF-06] Storage adapter writes', () => {
  it('[FR-017][NFR-007][UT-INF-06] never publishes evidence or overwrites a prior upload', async () => {
    const { adapter, bucket, from } = adapterFixture()
    const buffer = Buffer.from('validated')
    bucket.upload.mockResolvedValue({ data: { path: evidence }, error: null })
    const result = await adapter.uploadObject({ bucket: 'dispute-evidence', path: evidence, buffer, contentType: 'image/jpeg' })
    expect(from).toHaveBeenCalledWith('dispute-evidence')
    expect(bucket.upload).toHaveBeenCalledWith(evidence, buffer, expect.objectContaining({ contentType: 'image/jpeg', upsert: false }))
    expect(bucket.getPublicUrl).not.toHaveBeenCalled()
    expect(result).toEqual({ path: evidence, publicUrl: null })
  })

  it('[FR-017][NFR-007][UT-INF-06] masks provider failures on upload and deletion', async () => {
    const { adapter, bucket } = adapterFixture()
    const unavailable = { httpStatus: 503, code: 'EXTERNAL_SERVICE_UNAVAILABLE', message: expect.not.stringContaining('PRIVATE_MARKER') }
    bucket.upload.mockResolvedValue({ data: null, error: { message: 'PRIVATE_MARKER' } })
    await expect(adapter.uploadObject({
      bucket: 'dispute-evidence', path: evidence, buffer: Buffer.from('validated'), contentType: 'image/jpeg',
    })).rejects.toMatchObject(unavailable)
    bucket.remove.mockRejectedValue(new Error('PRIVATE_MARKER'))
    await expect(adapter.deleteObject('dispute-evidence', evidence)).rejects.toMatchObject(unavailable)
    expect(bucket.remove).toHaveBeenCalledWith([evidence])
  })
})

describe('[NFR-005][NFR-007][UT-INF-16] Storage metadata checks', () => {
  it('[NFR-005][NFR-007][UT-INF-16] distinguishes a missing key from a provider outage', async () => {
    const { adapter, bucket } = adapterFixture()
    bucket.exists.mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: false, error: { code: 'NoSuchKey', status: 404 } })
      .mockRejectedValueOnce(new Error('Storage offline'))
    await expect(adapter.exists('listing-photos', photo)).resolves.toBe(true)
    await expect(adapter.exists('listing-photos', photo)).resolves.toBe(false)
    await expect(adapter.exists('listing-photos', photo)).rejects.toMatchObject({
      httpStatus: 503, code: 'EXTERNAL_SERVICE_UNAVAILABLE',
    })
  })
})
