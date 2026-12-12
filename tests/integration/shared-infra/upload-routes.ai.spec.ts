/**
 * [FR-008][FR-017][NFR-005][NFR-007][INT-INF-03] Upload handler and guards, with offline Storage.
 * [FR-018][NFR-005][NFR-007][INT-AFS-03] Signed URL delegation, with offline authorization and Storage.
 * These partial checks do not exercise real buckets, browser form retries or expiry of a live URL.
 */
import type { AuthContext } from '#shared/types/auth'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '#shared/constants/error-codes'
import { SupabaseStorageAdapter } from '~~/server/modules/shared-infra/storage.adapter'

const { getInfra } = vi.hoisted(() => ({ getInfra: vi.fn() }))
vi.mock('~~/server/modules/shared-infra/container', () => ({ getInfra }))

const userId = '00000000-0000-4000-8000-000000000011'
const actor: AuthContext = {
  userId, email: 'member@example.test', role: 'MEMBER', isEmailVerified: true, isActive: true,
}
const unverified = { ...actor, isEmailVerified: false }
const requestId = 'req_upload_test'
const disputeId = '00000000-0000-4000-8000-000000000012'
const path = `dispute_evidence/${userId}/00000000-0000-4000-8000-000000000013.jpg`
const file = { name: 'file', filename: 'photo.jpg', type: 'image/jpeg', data: Buffer.from('fixture bytes') }
const purpose = (value: string) => ({ name: 'purpose', data: Buffer.from(value) })
const multipart = vi.fn()
const query = vi.fn()
const status = vi.fn()
const uploadImage = vi.fn()
const getEvidenceSignedUrl = vi.fn()
let post: typeof import('~~/server/api/uploads/images.post').default
let sign: typeof import('~~/server/api/uploads/signed-url.get').default

// Supply the verified, request-local context. Authorization still runs through the production guards.
function event(auth: AuthContext | null) {
  return { context: { auth, requestId } } as Parameters<typeof post>[0]
}

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', <T>(handler: T) => handler)
  vi.stubGlobal('readMultipartFormData', multipart)
  vi.stubGlobal('getQuery', query)
  vi.stubGlobal('setResponseStatus', status)
  vi.stubGlobal('setResponseHeader', vi.fn())
  post = (await import('~~/server/api/uploads/images.post')).default
  sign = (await import('~~/server/api/uploads/signed-url.get')).default
})

beforeEach(() => {
  vi.resetAllMocks()
  multipart.mockResolvedValue([purpose('listing_photo'), file])
  query.mockReturnValue({ disputeId, path })
  getInfra.mockResolvedValue({ imageUpload: { uploadImage }, evidence: { getEvidenceSignedUrl } })
})

afterAll(() => vi.unstubAllGlobals())

describe('[FR-008][FR-017][NFR-005][NFR-007][INT-INF-03] POST /api/uploads/images (offline subset)', () => {
  it.each([
    { kind: 'anonymous', auth: null, http: 401, code: 'UNAUTHORIZED' },
    { kind: 'unverified seller', auth: unverified, http: 403, code: 'EMAIL_NOT_VERIFIED' },
    { kind: 'suspended', auth: { ...actor, isActive: false }, http: 403, code: 'ACCOUNT_SUSPENDED' },
  ])('[FR-008][NFR-005][INT-INF-03] blocks $kind before uploading a listing photo', async ({ auth, http, code }) => {
    const req = event(auth)
    expect(await post(req)).toMatchObject({ error: { code, requestId } })
    expect(status).toHaveBeenCalledWith(req, http)
    expect(uploadImage).not.toHaveBeenCalled()
  })

  it.each([
    { kind: 'listing_photo', auth: actor, bucket: 'listing-photos', publicUrl: 'https://storage.example.test/public/photo.jpg' },
    { kind: 'dispute_evidence', auth: unverified, bucket: 'dispute-evidence', publicUrl: null },
  ])('[FR-008][FR-017][NFR-005][INT-INF-03] uploads $kind using only the authenticated actor ID', async ({ auth, kind, bucket, publicUrl }) => {
    const req = event(auth)
    const dto = { bucket, path: path.replace('dispute_evidence', kind), publicUrl, mimeType: file.type, sizeBytes: file.data.length }
    multipart.mockResolvedValue([file, purpose(kind)])
    uploadImage.mockResolvedValue(dto)
    expect(await post(req)).toStrictEqual(dto)
    expect(status).toHaveBeenCalledWith(req, 201)
    expect(uploadImage).toHaveBeenCalledExactlyOnceWith(userId, kind, { buffer: file.data, declaredMime: file.type })
  })

  it.each([
    { kind: 'no multipart data', parts: undefined },
    { kind: 'missing file', parts: [purpose('listing_photo')] },
    { kind: 'multiple files', parts: [file, file, purpose('listing_photo')] },
    { kind: 'missing purpose', parts: [file] },
    { kind: 'duplicate purpose', parts: [file, purpose('listing_photo'), purpose('dispute_evidence')] },
    { kind: 'unknown purpose', parts: [file, purpose('avatar')] },
    { kind: 'spoofed actor', parts: [file, purpose('listing_photo'), { name: 'actorId', data: Buffer.from('other') }] },
  ])('[NFR-005][NFR-007][INT-INF-03] rejects $kind with 400', async ({ parts }) => {
    multipart.mockResolvedValue(parts)
    const req = event(actor)
    expect(await post(req)).toMatchObject({ error: { code: 'VALIDATION_ERROR', requestId } })
    expect(status).toHaveBeenCalledWith(req, 400)
    expect(uploadImage).not.toHaveBeenCalled()
  })

  it.each([
    { code: 'IMAGE_TOO_LARGE', http: 413 },
    { code: 'IMAGE_CORRUPTED', http: 422 },
    { code: 'IMAGE_UNSUPPORTED_FORMAT', http: 422 },
    { code: 'EXTERNAL_SERVICE_UNAVAILABLE', http: 503 },
  ] as const)('[NFR-007][INT-INF-03] reports $code with a request ID', async ({ code, http }) => {
    uploadImage.mockRejectedValue(new AppError(code))
    const req = event(actor)
    expect(await post(req)).toMatchObject({ error: { code, requestId } })
    expect(status).toHaveBeenCalledWith(req, http)
  })
})

describe('[FR-018][NFR-005][NFR-007][INT-AFS-03] GET /api/uploads/signed-url (offline subset)', () => {
  it('[FR-018][NFR-005][INT-AFS-03] rejects an anonymous caller before looking up evidence', async () => {
    const req = event(null)
    expect(await sign(req)).toMatchObject({ error: { code: 'UNAUTHORIZED', requestId } })
    expect(status).toHaveBeenCalledWith(req, 401)
    expect(getEvidenceSignedUrl).not.toHaveBeenCalled()
  })

  it.each([
    { kind: 'missing dispute ID', params: { path } },
    { kind: 'invalid dispute ID', params: { path, disputeId: 'not-a-uuid' } },
    { kind: 'blank path', params: { path: '  ', disputeId } },
    { kind: 'oversized path', params: { path: 'x'.repeat(301), disputeId } },
    { kind: 'repeated path', params: { path: [path, path], disputeId } },
    { kind: 'caller-specified lifetime', params: { path, disputeId, expiresInSec: '600' } },
  ])('[FR-018][NFR-005][INT-AFS-03] rejects $kind before delegation', async ({ params }) => {
    query.mockReturnValue(params)
    const req = event(actor)
    expect(await sign(req)).toMatchObject({ error: { code: 'VALIDATION_ERROR', requestId } })
    expect(status).toHaveBeenCalledWith(req, 400)
    expect(getEvidenceSignedUrl).not.toHaveBeenCalled()
  })

  it('[FR-018][NFR-005][INT-AFS-03] fails closed while the After-Sales resolver is unavailable', async () => {
    getInfra.mockResolvedValue({ imageUpload: { uploadImage } })
    const req = event(actor)
    expect(await sign(req)).toMatchObject({ error: { code: 'EXTERNAL_SERVICE_UNAVAILABLE', requestId } })
    expect(status).toHaveBeenCalledWith(req, 503)
  })

  it.each([
    { code: 'FORBIDDEN', http: 403 },
    { code: 'NOT_FOUND', http: 404 },
  ] as const)('[FR-018][NFR-005][INT-AFS-03] preserves After-Sales rejection $code', async ({ code, http }) => {
    getEvidenceSignedUrl.mockRejectedValue(new AppError(code))
    const req = event(actor)
    expect(await sign(req)).toMatchObject({ error: { code, requestId } })
    expect(status).toHaveBeenCalledWith(req, http)
  })

  it('[FR-018][NFR-005][NFR-007][INT-AFS-03] delegates the trimmed path and returns the authorized 300-second signature', async () => {
    const signedUrl = 'https://storage.example.test/signed/fixture'
    const createSignedUrl = vi.fn().mockResolvedValue({ data: { signedUrl }, error: null })
    const from = vi.fn(() => ({ createSignedUrl }))
    const clients = { getServiceRoleClient: vi.fn().mockReturnValue({ storage: { from } }) }
    const clock = { nowUtc: () => new Date('2026-12-07T15:58:00Z') }
    const storage = new SupabaseStorageAdapter(clients, clock)
    getEvidenceSignedUrl.mockImplementation((_actor, _id, objectPath) =>
      storage.createSignedUrl('dispute-evidence', objectPath, 300),
    )
    query.mockReturnValue({ disputeId, path: ` ${path} ` })
    expect(await sign(event(actor))).toStrictEqual({ signedUrl, expiresAt: '2026-12-07T16:03:00.000Z' })
    expect(getEvidenceSignedUrl).toHaveBeenCalledExactlyOnceWith(actor, disputeId, path)
    expect(from).toHaveBeenCalledWith('dispute-evidence')
    expect(createSignedUrl).toHaveBeenCalledExactlyOnceWith(path, 300)
  })
})
