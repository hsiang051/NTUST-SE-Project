/**
 * [FR-008][NFR-007][INT-INF-03] Bound the multipart request before buffering it in H3.
 * Exercise the upload handler, real multipart parsing and sharp with offline Storage.
 */
import { IncomingMessage, ServerResponse } from 'node:http'
import { createRequire } from 'node:module'
import { Socket } from 'node:net'
import { setImmediate } from 'node:timers/promises'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ImageUploadService } from '~~/server/modules/shared-infra/image-upload.service'
import { SharpImageValidator } from '~~/server/modules/shared-infra/image-validator.adapter'

const { getInfra } = vi.hoisted(() => ({ getInfra: vi.fn() }))
vi.mock('~~/server/modules/shared-infra/container', () => ({ getInfra }))

// Nuxt's browser environment resolves H3 v2, while the Nitro server uses H3 v1.
const nuxt = createRequire(createRequire(import.meta.url).resolve('nuxt/package.json'))
const nitro = createRequire(nuxt.resolve('nitropack/package.json'))
const h3: typeof import('h3') = nitro('h3')

const fileLimit = 5 * 1024 * 1024
const bodyLimit = fileLimit + 64 * 1024
const requestId = 'req_body_limit'
const tooLarge = { error: { code: 'IMAGE_TOO_LARGE', requestId } }
const uploadObject = vi.fn(async ({ path }: { path: string }) => ({ path, publicUrl: null }))
let post: typeof import('~~/server/api/uploads/images.post').default

beforeAll(async () => {
  // Use the same H3 helpers as Nitro on the server, including the real stream reader.
  vi.stubGlobal('defineEventHandler', h3.defineEventHandler)
  vi.stubGlobal('readMultipartFormData', h3.readMultipartFormData)
  vi.stubGlobal('setResponseStatus', h3.setResponseStatus)
  vi.stubGlobal('setResponseHeader', h3.setResponseHeader)
  post = (await import('~~/server/api/uploads/images.post')).default
})

beforeEach(() => {
  vi.clearAllMocks()
  const storage = { uploadObject, exists: vi.fn(), createSignedUrl: vi.fn(), deleteObject: vi.fn() }
  getInfra.mockResolvedValue({
    imageUpload: new ImageUploadService(new SharpImageValidator(), storage, 'https://example.test'),
  })
})

afterAll(() => vi.unstubAllGlobals())

function request(length?: number) {
  const req = new IncomingMessage(new Socket())
  req.method = 'POST'
  req.url = '/api/uploads/images'
  req.headers['content-type'] = 'multipart/form-data; boundary=photo-test'
  if (length === undefined) req.headers['transfer-encoding'] = 'chunked'
  else req.headers['content-length'] = String(length)
  const res = new ServerResponse(req)
  const event = h3.createEvent(req, res)
  event.context.requestId = requestId
  event.context.auth = {
    userId: '00000000-0000-4000-8000-000000000011', email: 'member@example.test',
    role: 'MEMBER', isEmailVerified: true, isActive: true,
  }
  return { req, res, event }
}

async function form(fileSize: number) {
  const image = Buffer.alloc(fileSize)
  const png = await sharp({ create: { width: 1, height: 1, channels: 3, background: 'white' } }).png().toBuffer()
  png.copy(image)
  return Buffer.concat([
    Buffer.from('--photo-test\r\nContent-Disposition: form-data; name="purpose"\r\n\r\nlisting_photo\r\n'),
    Buffer.from('--photo-test\r\nContent-Disposition: form-data; name="file"; filename="photo.png"\r\nContent-Type: image/png\r\n\r\n'),
    image,
    Buffer.from('\r\n--photo-test--\r\n'),
  ])
}

describe('[FR-008][NFR-007][INT-INF-03] Upload request size limit', () => {
  it.each(['content-length', 'chunked'])('[NFR-007][INT-INF-03] rejects oversized %s before end of stream', async (mode) => {
    const { req, res, event } = request(mode === 'content-length' ? bodyLimit + 1 : undefined)
    const pending = post(event)
    if (mode === 'chunked') {
      req.push(Buffer.alloc(bodyLimit))
      req.push(Buffer.alloc(1))
    }
    // Withhold EOF for a full event-loop turn. A reader waiting for the whole body cannot pass.
    const early = await Promise.race([pending, setImmediate('still waiting for EOF')])
    req.push(null)
    await pending
    expect(early).toMatchObject(tooLarge)
    expect(res.statusCode).toBe(413)
    expect(getInfra).not.toHaveBeenCalled()
    expect(uploadObject).not.toHaveBeenCalled()
  })

  it.each(['content-length', 'chunked'])('[FR-008][NFR-007][INT-INF-03] accepts a 5 MiB PNG plus %s form overhead', async (mode) => {
    const body = await form(fileLimit)
    const { req, res, event } = request(mode === 'content-length' ? body.length : undefined)
    req.push(body.subarray(0, fileLimit))
    req.push(body.subarray(fileLimit))
    req.push(null)
    expect(await post(event)).toMatchObject({ mimeType: 'image/png', sizeBytes: fileLimit })
    expect(res.statusCode).toBe(201)
    expect(uploadObject).toHaveBeenCalledOnce()
  })

  it('[NFR-007][INT-INF-03] keeps the file limit separate from the larger request limit', async () => {
    const body = await form(fileLimit + 1)
    expect(body.length).toBeLessThan(bodyLimit)
    const { req, res, event } = request(body.length)
    req.push(body)
    req.push(null)
    expect(await post(event)).toMatchObject(tooLarge)
    expect(res.statusCode).toBe(413)
    expect(uploadObject).not.toHaveBeenCalled()
  })
})
