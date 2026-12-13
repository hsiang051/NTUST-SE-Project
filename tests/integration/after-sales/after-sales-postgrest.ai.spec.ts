/**
 * Real PostgreSQL 17 + PostgREST v16.7 integration tests using official migrations 0000-0011,
 * official OrderService (#64), official BrowseService (#62), and After-Sales services/repositories.
 * [FR-011][FR-019][BR-009][INT-AFS-01] Persisted rating average across After-Sales and Browse #62.
 * [FR-017][FR-018][BR-006][BR-007][BR-011][NFR-002][NFR-005][INT-AFS-03] Dispute workflow, RLS, PII mask, and evidence authorization.
 * [FR-018][FR-023][BR-008][BR-012][BR-013][NFR-002][NFR-006][INT-ADM-05] Admin dispute reads, binary adjudication, and audit trail.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { ImageUploadService } from '#server/modules/shared-infra/image-upload.service'
import type { StorageGateway } from '#server/modules/shared-infra/storage.adapter'
import type { SupabaseClientProvider } from '#server/modules/shared-infra/supabase.client'
import type { AuthContext } from '#shared/types/auth'
import { execFileSync } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import http from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { getAfterSales } from '#server/modules/after-sales/after-sales.runtime'
import { BrowseService } from '#server/modules/browse/browse.service'
import { SupabaseBrowseRepository } from '#server/modules/browse/browse.repository'
import { createOrderRepository } from '#server/modules/order/order.repository'
import { createOrderService } from '#server/modules/order/order.service'
import { SupabaseAuditLogService } from '#server/modules/shared-infra/audit-log.service'
import { SystemDeadlineClock } from '#server/modules/shared-infra/deadline-clock'
import { AppError } from '#shared/constants/error-codes'

const MIGRATIONS_DIR = 'supabase/migrations'
const POSTGRES_IMAGE = 'public.ecr.aws/supabase/postgres:17.12.0.006'
const POSTGREST_IMAGE = 'public.ecr.aws/supabase/postgrest:v16.7'
const SUPABASE_TEST_ORIGIN = 'http://after-sales-official.local'
const TEST_JWT_SECRET = 'after-sales-postgrest-test-secret-32b'
const TEST_AUTHENTICATOR_PASSWORD = 'after_sales_test_authenticator_pw'

function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

function migrationSequence(last: number): string[] {
  const files = readdirSync(MIGRATIONS_DIR)
  return Array.from({ length: last + 1 }, (_, index) => {
    const prefix = String(index).padStart(4, '0')
    const matches = files.filter(file => file.startsWith(`${prefix}_`) && file.endsWith('.sql'))
    if (matches.length !== 1) {
      throw new Error(`Expected one official migration for ${prefix}; found ${matches.length}`)
    }
    return `${MIGRATIONS_DIR}/${matches[0]}`
  })
}

function mintJwt(role: 'anon' | 'authenticated' | 'service_role', actorId?: string): string {
  const now = Math.floor(Date.now() / 1000)
  const payload = role === 'authenticated'
    ? { role: 'authenticated', sub: actorId, aud: 'authenticated', iss: 'supabase-test', iat: now, exp: now + 3600 }
    : { role, iss: 'supabase-test', iat: now, exp: now + 3600 }
  const encode = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString('base64url')
  const signingInput = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}`
  const sig = createHmac('sha256', TEST_JWT_SECRET).update(signingInput).digest('base64url')
  return `${signingInput}.${sig}`
}

function nodeHttpRequest(
  port: number,
  pathAndQuery: string,
  method: string,
  headers: Record<string, string | string[]>,
  body?: Buffer,
): Promise<{ status: number, headers: http.IncomingHttpHeaders, body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: pathAndQuery, method, headers }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
      res.on('end', () => {
        resolve({ status: res.statusCode ?? 500, headers: res.headers, body: Buffer.concat(chunks) })
      })
    })
    req.on('error', reject)
    if (body && body.length > 0) req.write(body)
    req.end()
  })
}

let networkName: string | undefined
let pgContainer: string | undefined
let pgrstContainer: string | undefined
let pgrstPort: number | undefined

function sql(statement: string): string {
  if (!pgContainer) throw new Error('Isolated After-Sales Postgres container is not running')
  return execFileSync(
    'docker',
    ['exec', '-i', pgContainer, 'psql', '-XqAt', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
    { input: statement, encoding: 'utf8', stdio: 'pipe', timeout: 15_000 },
  ).trim()
}

function makePostgrestFetch(port: number): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const method = (input instanceof Request ? input.method : init?.method) ?? 'GET'
    const rawHeaders = new Headers(input instanceof Request ? input.headers : init?.headers)
    const headers: Record<string, string> = {}
    rawHeaders.forEach((value, key) => {
      if (key.toLowerCase() !== 'host' && key.toLowerCase() !== 'content-length') {
        headers[key] = value
      }
    })
    let body: Buffer | undefined
    if (input instanceof Request && method !== 'GET' && method !== 'HEAD') {
      body = Buffer.from(await input.arrayBuffer())
    }
    else if (init?.body !== undefined && init.body !== null && method !== 'GET' && method !== 'HEAD') {
      body = typeof init.body === 'string' ? Buffer.from(init.body) : Buffer.from(init.body as Uint8Array)
    }
    const targetPath = (url.pathname.startsWith('/rest/v1')
      ? url.pathname.slice('/rest/v1'.length) || '/'
      : url.pathname) + url.search
    const res = await nodeHttpRequest(port, targetPath, method, headers, body)
    const responseHeaders = new Headers()
    for (const [key, value] of Object.entries(res.headers)) {
      if (value === undefined) continue
      if (Array.isArray(value)) {
        for (const item of value) responseHeaders.append(key, item)
      }
      else {
        responseHeaders.set(key, value)
      }
    }
    return new Response(new Uint8Array(res.body), { status: res.status, headers: responseHeaders })
  }
}

function createScopedClient(role: 'anon' | 'authenticated' | 'service_role', actorId?: string): SupabaseClient {
  if (pgrstPort === undefined) throw new Error('PostgREST container is not running')
  const token = mintJwt(role, actorId)
  return createClient(SUPABASE_TEST_ORIGIN, token, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: {
      headers: { Authorization: `Bearer ${token}` },
      fetch: makePostgrestFetch(pgrstPort),
    },
  })
}

async function waitForPostgrest(port: number): Promise<void> {
  const serviceToken = mintJwt('service_role')
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const res = await nodeHttpRequest(port, '/', 'GET', {
        accept: 'application/openapi+json',
        authorization: `Bearer ${serviceToken}`,
      })
      if (res.status === 200) {
        const spec = res.body.toString('utf8')
        if (spec.includes('public_reviews') && spec.includes('disputes') && spec.includes('browse_active_listings')) {
          return
        }
      }
    }
    catch {
      // PostgREST is booting.
    }
    await delay(100)
  }
  throw new Error('PostgREST did not expose After-Sales and Browse relations in time')
}

async function startStack(): Promise<void> {
  const suffix = randomUUID().slice(0, 8)
  networkName = `afs_pgrst_${suffix}`
  const pgName = `afs_pg_${suffix}`
  const pgrstName = `afs_rest_${suffix}`
  try {
    const migrations = migrationSequence(11)
    execFileSync('docker', ['network', 'create', '--driver', 'bridge', networkName], { stdio: 'pipe', timeout: 15_000 })
    pgContainer = execFileSync(
      'docker',
      [
        'run', '--rm', '-d', '--name', pgName, '--network', networkName,
        '-e', 'POSTGRES_HOST_AUTH_METHOD=trust',
        POSTGRES_IMAGE, '-c', 'listen_addresses=*', '-c', 'shared_preload_libraries=pg_cron', '-c', 'cron.database_name=postgres',
      ],
      { encoding: 'utf8', stdio: 'pipe', timeout: 180_000 },
    ).trim()
    execFileSync('docker', ['exec', pgContainer, 'sh', '-ec', 'until pg_isready -q -h 127.0.0.1 -U postgres; do sleep 0.2; done'], { timeout: 30_000 })
    execFileSync('docker', [
      'exec', pgContainer, 'psql', '-Xq', '-U', 'supabase_admin', '-d', 'postgres',
      '-v', 'ON_ERROR_STOP=1', '-c', 'CREATE EXTENSION IF NOT EXISTS pg_cron;',
    ], { stdio: 'pipe', timeout: 15_000 })
    for (const file of migrations) sql(readFileSync(file, 'utf8'))
    execFileSync('docker', [
      'exec', pgContainer, 'psql', '-Xq', '-U', 'supabase_admin', '-d', 'postgres',
      '-v', 'ON_ERROR_STOP=1', '-c',
      `ALTER ROLE authenticator WITH LOGIN PASSWORD ${quote(TEST_AUTHENTICATOR_PASSWORD)};
       CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
         SELECT coalesce(
           nullif(current_setting('request.jwt.claim.sub', true), ''),
           (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
         )::uuid;
       $$;`,
    ], { stdio: 'pipe', timeout: 15_000 })
    pgrstContainer = execFileSync(
      'docker',
      [
        'run', '--rm', '-d', '--name', pgrstName, '--network', networkName, '-p', '127.0.0.1::3000',
        '-e', `PGRST_DB_URI=postgres://authenticator:${TEST_AUTHENTICATOR_PASSWORD}@${pgName}:5432/postgres`,
        '-e', 'PGRST_DB_SCHEMAS=public',
        '-e', 'PGRST_DB_ANON_ROLE=anon',
        '-e', `PGRST_JWT_SECRET=${TEST_JWT_SECRET}`,
        POSTGREST_IMAGE,
      ],
      { encoding: 'utf8', stdio: 'pipe', timeout: 60_000 },
    ).trim()
    const portLine = execFileSync('docker', ['port', pgrstContainer, '3000/tcp'], { encoding: 'utf8', stdio: 'pipe', timeout: 10_000 }).trim()
    const match = portLine.match(/:(\d+)$/m)
    if (!match?.[1]) throw new Error(`Missing PostgREST mapped port: ${portLine}`)
    pgrstPort = Number(match[1])
    await waitForPostgrest(pgrstPort)
  }
  catch (err) {
    stopStack()
    throw err
  }
}

function stopStack(): void {
  for (const id of [pgrstContainer, pgContainer]) {
    if (!id) continue
    try {
      execFileSync('docker', ['rm', '-f', id], { stdio: 'pipe', timeout: 10_000 })
    }
    catch {
      // Best effort cleanup.
    }
  }
  if (networkName) {
    try {
      execFileSync('docker', ['network', 'rm', networkName], { stdio: 'pipe', timeout: 10_000 })
    }
    catch {
      // Best effort cleanup.
    }
  }
  pgrstContainer = undefined
  pgContainer = undefined
  networkName = undefined
  pgrstPort = undefined
}

function seedMember({ role = 'MEMBER', active = true, nickname = '合成會員' }: { role?: 'MEMBER' | 'ADMIN', active?: boolean, nickname?: string } = {}): AuthContext {
  const userId = randomUUID()
  const email = `${userId}@example.invalid`
  sql(`INSERT INTO public.users (id, email, nickname, role, is_active, is_email_verified)
    VALUES ('${userId}', ${quote(email)}, ${quote(nickname)}, '${role}', ${active}, true);`)
  return { userId, email, role, isEmailVerified: true, isActive: active }
}

function seedListingViaRpc(sellerId: string, isbn: string | null = null): { bookId: string, listingId: string } {
  const path = `listing_photo/${sellerId}/${randomUUID()}.png`
  const payload = JSON.stringify({
    book: { isbn, title: '資料庫整合測試書籍', author: '測試作者', publisher: '測試出版社', edition: null, category: 'COMPUTER_IT', coverUrl: null },
    price: 300,
    conditionDescription: '九成新',
    photoPaths: [path],
    photoDeclaration: true,
  })
  const raw = sql(`SET ROLE service_role; SELECT public.listing_create('${sellerId}', ${quote(payload)}::jsonb);`)
  const created = JSON.parse(raw) as { book: { id: string }, listing: { id: string } }
  return { bookId: created.book.id, listingId: created.listing.id }
}

function seedOrderStage(buyerId: string, sellerId: string, stage: 'PENDING_CONFIRMATION' | 'COMPLETED') {
  const { bookId, listingId } = seedListingViaRpc(sellerId)
  const orderId = sql(`SET ROLE service_role; SELECT id FROM public.create_order_atomic(
    '${buyerId}', '${listingId}', 'HOME_DELIVERY', '王小明', '0912345678', '台北市大安區測試路1號'
  );`)
  sql(`SET ROLE service_role; SELECT id FROM public.ship_order_atomic(
    '${orderId}', '${sellerId}', '宅配', 'TW-001', clock_timestamp()
  );`)
  sql(`SET ROLE service_role; SELECT id FROM public.mark_order_picked_up_atomic('${orderId}', '${buyerId}');`)
  if (stage === 'COMPLETED') {
    sql(`SET ROLE service_role; SELECT id FROM public.confirm_order_receipt_atomic('${orderId}', '${buyerId}', clock_timestamp());`)
  }
  return { bookId, listingId, orderId }
}

function makeRuntimeContext(actorId?: string) {
  const clients: SupabaseClientProvider = {
    getUserClient: async () => actorId ? createScopedClient('authenticated', actorId) : createScopedClient('anon'),
    getServiceRoleClient: () => createScopedClient('service_role'),
  }
  const clock = new SystemDeadlineClock()
  const verifyOwnedImages = vi.fn(async ({ actorId: ownerId, purpose, paths }: Parameters<ImageUploadService['verifyOwnedImages']>[0]) =>
    paths.map((path) => {
      if (!path.startsWith(`${purpose}/${ownerId}/`)) throw new AppError('FORBIDDEN')
      return { bucket: 'dispute-evidence' as const, path, publicUrl: null }
    }),
  )
  const createSignedUrl = vi.fn(async (_bucket: string, path: string, expiresInSec: number) => ({
    signedUrl: `https://storage.local.invalid/dispute-evidence/${path}?exp=${expiresInSec}`,
    expiresAt: new Date(Date.now() + expiresInSec * 1000).toISOString(),
  }))
  const event = {
    context: {
      infra: {
        clients,
        clock,
        auditLog: new SupabaseAuditLogService(clients, clock),
        emailGateway: {},
        bookClient: {},
        imageValidator: {},
        imageUpload: { uploadImage: vi.fn(), verifyOwnedImages } as unknown as Pick<ImageUploadService, 'uploadImage' | 'verifyOwnedImages'>,
        storage: { createSignedUrl } as unknown as StorageGateway,
      },
    },
  } as unknown as H3Event
  return { event, clients, clock, verifyOwnedImages, createSignedUrl }
}

describe('[FR-011][FR-017][FR-018][FR-019][FR-023][INT-AFS-01][INT-AFS-03][INT-ADM-05] After-Sales official PostgREST & Browse/Order integration', () => {
  beforeAll(startStack, 220_000)
  afterAll(stopStack, 30_000)

  it('[FR-011][FR-019][BR-009][INT-AFS-01] keeps persisted 4.8 average consistent across After-Sales public reads and Browse #62', async () => {
    const buyer = seedMember({ nickname: '評分買家' })
    const secondBuyer = seedMember({ nickname: '將刪帳買家' })
    const seller = seedMember({ nickname: '四單賣家' })
    const unratedSeller = seedMember({ nickname: '無評價賣家' })

    const sharedIsbn = '9789861234567'
    const sellerBook = seedListingViaRpc(seller.userId, sharedIsbn)
    const unratedBook = seedListingViaRpc(unratedSeller.userId, sharedIsbn)
    expect(unratedBook.bookId).toBe(sellerBook.bookId)

    const { event: buyerEvent } = makeRuntimeContext(buyer.userId)
    const { event: secondBuyerEvent } = makeRuntimeContext(secondBuyer.userId)
    const { event: anonEvent } = makeRuntimeContext()
    const { reviews: buyerReviews } = await getAfterSales(buyerEvent)
    const { reviews: secondBuyerReviews } = await getAfterSales(secondBuyerEvent)
    const { reviews: anonReviews } = await getAfterSales(anonEvent)

    const ratings = [4, 5, 5, 5] as const
    for (const [index, rating] of ratings.entries()) {
      const { orderId } = seedOrderStage(index === 1 ? secondBuyer.userId : buyer.userId, seller.userId, 'COMPLETED')
      const service = index === 1 ? secondBuyerReviews : buyerReviews
      const actor = index === 1 ? secondBuyer : buyer
      const created = await service.submitReview(actor, {
        orderId,
        rating,
        comment: index === 0 ? undefined : `評語 ${index}`,
      }, new Date())
      if (index === 0) expect(created.comment).toBeNull()
    }

    // Anonymize secondBuyer (FR-024) and confirm public review retains rating/comment under '已刪除使用者'.
    sql(`UPDATE public.users SET email = NULL, nickname = '已刪除使用者', is_active = false, deleted_at = clock_timestamp() WHERE id = '${secondBuyer.userId}';`)

    expect(sql(`SELECT average_rating FROM public.users WHERE id = '${seller.userId}';`)).toBe('4.8')
    expect(sql(`SELECT average_rating IS NULL FROM public.users WHERE id = '${unratedSeller.userId}';`)).toBe('t')

    // After-Sales public review list with pageSize=1 must preserve 4.8 (not recompute 5.0).
    const firstPage = await anonReviews.listReviewsForUser(anonEvent, seller.userId, 1, 1)
    expect(firstPage.averageRating).toBe(4.8)
    expect(firstPage.total).toBe(4)
    expect(firstPage.items).toHaveLength(1)
    expect(firstPage.items[0]!.rating).toBe(5)

    const allReviews = await anonReviews.listReviewsForUser(anonEvent, seller.userId, 1, 10)
    expect(allReviews.items.some(item => item.comment === null && item.rating === 4)).toBe(true)
    expect(allReviews.items.some(item => item.reviewerNickname === '已刪除使用者' && item.comment === '評語 1')).toBe(true)
    await expect(anonReviews.listReviewsForUser(anonEvent, unratedSeller.userId, 1, 10)).resolves.toEqual({
      items: [],
      averageRating: null,
      total: 0,
    })

    // Browse #62 official service + repository via anon PostgREST must show the exact same 4.8 and null.
    const browseService = new BrowseService(new SupabaseBrowseRepository(createScopedClient('anon')))
    const detail = await browseService.getBookDetail(sellerBook.bookId)
    expect(detail.listings.find(item => item.id === sellerBook.listingId)?.seller.averageRating).toBe(4.8)
    expect(detail.listings.find(item => item.id === unratedBook.listingId)?.seller.averageRating).toBeNull()
  })

  it('[FR-017][FR-018][FR-023][BR-006][BR-007][BR-008][BR-011][NFR-002][NFR-005][NFR-006][INT-AFS-03][INT-ADM-05] enforces official OrderService masking, RLS, evidence authorization, adjudication, and audit logs', async () => {
    const buyer = seedMember({ nickname: '爭議買家' })
    const seller = seedMember({ nickname: '爭議賣家' })
    const outsider = seedMember({ nickname: '無關第三人' })
    const suspended = seedMember({ active: false, nickname: '停用帳號' })
    const admin = seedMember({ role: 'ADMIN', nickname: '裁決管理員' })

    const caseOneOrder = seedOrderStage(buyer.userId, seller.userId, 'PENDING_CONFIRMATION')
    const caseTwoOrder = seedOrderStage(buyer.userId, seller.userId, 'PENDING_CONFIRMATION')

    const buyerCtx = makeRuntimeContext(buyer.userId)
    const sellerCtx = makeRuntimeContext(seller.userId)
    const outsiderCtx = makeRuntimeContext(outsider.userId)
    const adminCtx = makeRuntimeContext(admin.userId)

    const buyerAfs = await getAfterSales(buyerCtx.event)
    const sellerAfs = await getAfterSales(sellerCtx.event)
    const outsiderAfs = await getAfterSales(outsiderCtx.event)
    const adminAfs = await getAfterSales(adminCtx.event)

    const buyerPhoto = `dispute_evidence/${buyer.userId}/${randomUUID()}.png`
    const sellerPhoto = `dispute_evidence/${seller.userId}/${randomUUID()}.png`

    const disputeOne = await buyerAfs.disputes.raiseDispute(buyer, {
      orderId: caseOneOrder.orderId,
      reason: 'CONDITION_MISMATCH',
      description: '書背破損',
      evidencePhotoPaths: [buyerPhoto],
    }, new Date())
    expect(disputeOne.ruling).toBe('PENDING')

    // Official OrderService must hide recipient PII from seller once status transitions to DISPUTED (BR-011).
    const sellerOrderService = createOrderService({
      repository: createOrderRepository(sellerCtx.clients, sellerCtx.event),
      clock: sellerCtx.clock,
      auditLog: new SupabaseAuditLogService(sellerCtx.clients, sellerCtx.clock),
    })
    const sellerOrderView = await sellerOrderService.getOrderDetail(seller, sellerCtx.event, caseOneOrder.orderId)
    expect(sellerOrderView.status).toBe('DISPUTED')
    expect(sellerOrderView.recipientPii).toBeNull()
    expect(sellerOrderView.isRecipientPiiMasked).toBe(true)

    // hasOpenDisputesForUser via live PostgREST (orders!inner()) must be true for both buyer and seller.
    await expect(buyerAfs.disputes.hasOpenDisputesForUser(buyer.userId)).resolves.toBe(true)
    await expect(sellerAfs.disputes.hasOpenDisputesForUser(seller.userId)).resolves.toBe(true)
    await expect(outsiderAfs.disputes.hasOpenDisputesForUser(outsider.userId)).resolves.toBe(false)

    // Seller responds with screenshot evidence.
    const responded = await sellerAfs.disputes.submitSellerResponse(seller, disputeOne.id, {
      response: '出貨前完整',
      evidencePhotoPaths: [sellerPhoto],
    })
    expect(responded.sellerEvidence).toEqual([{ path: sellerPhoto }])

    // Participant reads succeed via User Client RLS; outsider gets 403 and raw PostgREST returns [].
    await expect(buyerAfs.disputes.getDisputeById(buyer, buyerCtx.event, disputeOne.id)).resolves.toMatchObject({ id: disputeOne.id })
    await expect(sellerAfs.disputes.getDisputeByOrderId(seller, sellerCtx.event, caseOneOrder.orderId)).resolves.toMatchObject({ id: disputeOne.id })
    await expect(outsiderAfs.disputes.getDisputeById(outsider, outsiderCtx.event, disputeOne.id))
      .rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 })
    const rawOutsiderRead = await createScopedClient('authenticated', outsider.userId)
      .from('disputes').select('id').eq('id', disputeOne.id)
    expect(rawOutsiderRead.error).toBeNull()
    expect(rawOutsiderRead.data).toEqual([])

    // Exact per-case evidence signing: buyer, seller, active admin get 300s URL; others rejected with zero signer calls.
    for (const [svc, actor] of [
      [buyerAfs.disputes, buyer],
      [sellerAfs.disputes, seller],
      [adminAfs.disputes, admin],
    ] as const) {
      const res = await svc.getEvidenceSignedUrl(actor, disputeOne.id, buyerPhoto)
      expect(res.signedUrl).toContain(buyerPhoto)
    }
    expect(buyerCtx.createSignedUrl).toHaveBeenCalledExactlyOnceWith('dispute-evidence', buyerPhoto, 300)
    expect(sellerCtx.createSignedUrl).toHaveBeenCalledExactlyOnceWith('dispute-evidence', buyerPhoto, 300)
    expect(adminCtx.createSignedUrl).toHaveBeenCalledExactlyOnceWith('dispute-evidence', buyerPhoto, 300)

    await expect(outsiderAfs.disputes.getEvidenceSignedUrl(outsider, disputeOne.id, buyerPhoto))
      .rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 })
    await expect(buyerAfs.disputes.getEvidenceSignedUrl(buyer, disputeOne.id, `${buyerPhoto}.extra`))
      .rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 })
    await expect(buyerAfs.disputes.getEvidenceSignedUrl(buyer, randomUUID(), buyerPhoto))
      .rejects.toMatchObject({ code: 'NOT_FOUND', httpStatus: 404 })
    const suspendedCtx = makeRuntimeContext(suspended.userId)
    const suspendedAfs = await getAfterSales(suspendedCtx.event)
    await expect(suspendedAfs.disputes.getEvidenceSignedUrl({ ...suspended, isActive: true }, disputeOne.id, buyerPhoto))
      .rejects.toMatchObject({ code: 'ACCOUNT_SUSPENDED', httpStatus: 403 })
    expect(outsiderCtx.createSignedUrl).not.toHaveBeenCalled()
    expect(suspendedCtx.createSignedUrl).not.toHaveBeenCalled()

    // Admin list & detail via User Client RLS (no recipient PII leaked), then binary rulings.
    const adminPage = await adminAfs.disputes.listDisputesForAdmin(admin, { page: 1, pageSize: 10 })
    expect(adminPage.total).toBe(1)
    const adminDetail = await adminAfs.disputes.getDisputeForAdmin(admin, disputeOne.id)
    expect(JSON.stringify(adminDetail)).not.toContain('0912345678')

    await adminAfs.disputes.adjudicateDispute(admin, disputeOne.id, { ruling: 'BUYER_FAVORED' })
    await expect(adminAfs.disputes.adjudicateDispute(admin, disputeOne.id, { ruling: 'SELLER_FAVORED' }))
      .rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', httpStatus: 409 })
    await expect(buyerAfs.reviews.submitReview(buyer, { orderId: caseOneOrder.orderId, rating: 5 }, new Date()))
      .rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', httpStatus: 409 })
    expect(sql(`SELECT o.status, l.status, o.review_deadline IS NULL FROM public.orders o
      JOIN public.listings l ON l.id = o.listing_id WHERE o.id = '${caseOneOrder.orderId}';`)).toBe('CANCELLED|INACTIVE|t')

    const disputeTwo = await buyerAfs.disputes.raiseDispute(buyer, {
      orderId: caseTwoOrder.orderId,
      reason: 'CONDITION_MISMATCH',
      description: '第二筆爭議',
      evidencePhotoPaths: [buyerPhoto],
    }, new Date())
    await adminAfs.disputes.adjudicateDispute(admin, disputeTwo.id, { ruling: 'SELLER_FAVORED' })
    expect(sql(`SELECT o.status, l.status, o.review_deadline IS NOT NULL FROM public.orders o
      JOIN public.listings l ON l.id = o.listing_id WHERE o.id = '${caseTwoOrder.orderId}';`)).toBe('COMPLETED|SOLD|t')

    // Audit log RPC records both DISPUTE_ADJUDICATE entries and open disputes are now cleared.
    const auditResult = await createScopedClient('service_role').rpc('list_audit_logs_for_admin', {
      p_actor_id: admin.userId,
      p_page: 1,
      p_page_size: 20,
    })
    expect(auditResult.error).toBeNull()
    const disputeAudits = (auditResult.data as { items: Array<{ actionType: string, targetId: string }> }).items
      .filter(entry => entry.actionType === 'DISPUTE_ADJUDICATE')
    expect(disputeAudits.map(entry => entry.targetId).sort()).toEqual([disputeOne.id, disputeTwo.id].sort())
    await expect(buyerAfs.disputes.hasOpenDisputesForUser(buyer.userId)).resolves.toBe(false)
    await expect(sellerAfs.disputes.hasOpenDisputesForUser(seller.userId)).resolves.toBe(false)
  })
})
