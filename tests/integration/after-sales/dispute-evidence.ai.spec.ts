/**
 * [FR-017][FR-018][BR-006][BR-007][BR-011][NFR-002][NFR-005][NFR-007][INT-AFS-03]
 * Exercises the real upload pipeline, case authorization, private Storage and signed expiry.
 */
import type { DisputeDetailDto } from '#shared/types/after-sales'
import type { SignedUrlResult, UploadedImageDto } from '#shared/types/upload'
import { setTimeout as delay } from 'node:timers/promises'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { missingMigrations } from './after-sales-db.fixture'
import { liveSupabaseFixture, liveSupabaseRequested, postJson } from './after-sales-live.fixture'

const missing = missingMigrations(9)

async function fixtureImage(name: string, color: string) {
  const bytes = await sharp({ create: { width: 12, height: 10, channels: 3, background: color } }).png().toBuffer()
  const form = new FormData()
  form.set('purpose', 'dispute_evidence')
  form.set('file', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), name)
  return form
}

function signedExpiry(signedUrl: string) {
  const token = new URL(signedUrl).searchParams.get('token')
  const payload = token?.split('.')[1]
  if (!payload) throw new Error('Storage returned no signed expiry payload')
  const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp?: number }
  if (typeof exp !== 'number') throw new TypeError('Storage returned no numeric expiry')
  return exp
}

async function canDownload(signedUrl: string) {
  try {
    const response = await fetch(signedUrl, { cache: 'no-store', redirect: 'error' })
    await response.arrayBuffer()
    return response.ok
  }
  catch {
    throw new Error('Could not contact the isolated signed image endpoint')
  }
}

describe.skipIf(!liveSupabaseRequested || missing.length > 0)('[FR-017][FR-018][BR-006][BR-007][BR-011][NFR-002][NFR-005][NFR-007][INT-AFS-03] private evidence on live Storage', () => {
  it('[FR-017][FR-018][BR-011][NFR-005][NFR-007][INT-AFS-03] opens evidence only for case participants and current admins within the URL lifetime', async () => {
    const app = liveSupabaseFixture()
    const [buyer, seller, outsider, admin, bookId] = await Promise.all([
      app.account('MEMBER', true), app.account('MEMBER', true), app.account('MEMBER', true),
      app.account('ADMIN', true), app.book(),
    ])
    const orderId = await app.order(bookId, buyer.id, seller.id, 'PENDING_CONFIRMATION')
    const upload = (form: FormData, cookie?: string) => app.json<UploadedImageDto>(
      '/api/uploads/images', 201, { method: 'POST', body: form }, cookie,
    )
    const photo = await upload(await fixtureImage('synthetic-photo.png', '#ebdfc3'), buyer.cookie)
    const screenshot = await upload(await fixtureImage('synthetic-chat.png', '#cfdce9'), seller.cookie)
    expect(photo).toMatchObject({ bucket: 'dispute-evidence', publicUrl: null })
    expect(screenshot).toMatchObject({ bucket: 'dispute-evidence', publicUrl: null })
    const created = await app.json<DisputeDetailDto>('/api/disputes', 201, postJson({
      orderId, reason: 'CONDITION_MISMATCH', description: '封面破損', evidencePhotoPaths: [photo.path],
    }), buyer.cookie)
    expect(created).toMatchObject({ orderId, ruling: 'PENDING', buyerEvidence: [{ path: photo.path }] })
    expect(await app.json<unknown>(`/api/orders/${orderId}`, 200, undefined, seller.cookie)).toMatchObject({
      status: 'DISPUTED',
      recipientPii: null,
      isRecipientPiiMasked: true,
    })

    await app.json<DisputeDetailDto>(`/api/disputes/${created.id}/respond`, 200, postJson({
      response: '出貨前的對話截圖', evidencePhotoPaths: [screenshot.path],
    }), seller.cookie)
    const evidence = { buyerEvidence: [{ path: photo.path }], sellerEvidence: [{ path: screenshot.path }] }
    for (const cookie of [buyer.cookie, seller.cookie]) {
      const detail = await app.json<DisputeDetailDto>(`/api/disputes/${created.id}`, 200, undefined, cookie)
      expect(detail).toMatchObject(evidence)
      expect(detail.buyerEvidence[0]).toEqual({ path: photo.path })
      expect(detail.sellerEvidence[0]).toEqual({ path: screenshot.path })
    }
    expect(await app.json<DisputeDetailDto>(`/api/admin/disputes/${created.id}`, 200, undefined, admin.cookie))
      .toMatchObject(evidence)
    expect((await app.request(`/api/disputes/${created.id}`, undefined, outsider.cookie)).status).toBe(403)
    const bucket = app.service.storage.from('dispute-evidence')
    const publicUrl = bucket.getPublicUrl(photo.path).data.publicUrl
    expect(await canDownload(publicUrl)).toBe(false)

    const signPath = `/api/uploads/signed-url?${new URLSearchParams({ disputeId: created.id, path: photo.path })}`
    expect((await app.request(signPath, undefined, outsider.cookie)).status).toBe(403)
    async function sign() {
      const started = Math.floor(Date.now() / 1000)
      const signed = await app.json<SignedUrlResult>(signPath, 200, undefined, buyer.cookie)
      const ended = Math.floor(Date.now() / 1000)
      for (const expiry of [Math.floor(Date.parse(signed.expiresAt) / 1000), signedExpiry(signed.signedUrl)]) {
        expect(expiry).toBeGreaterThanOrEqual(started + 300)
        expect(expiry).toBeLessThanOrEqual(ended + 300)
      }
      return signed.signedUrl
    }

    expect(await canDownload(await sign())).toBe(true)
    const { data: shortLink, error } = await bucket.createSignedUrl(photo.path, 2)
    if (error || !shortLink?.signedUrl) throw new Error('Short-lived evidence fixture could not be signed')
    expect(await canDownload(shortLink.signedUrl)).toBe(true)
    await delay(Math.max(1, (signedExpiry(shortLink.signedUrl) + 1) * 1000 - Date.now()))
    expect(await canDownload(shortLink.signedUrl)).toBe(false)
    expect(await canDownload(await sign())).toBe(true)
  }, 30_000)
})
