/**
 * [FR-017][BR-011][NFR-009][INT-AFS-03]
 * Verifies against real PostgreSQL 17 + PostgREST v16.7 that raising a dispute immediately masks
 * seller recipient PII through the official OrderService.getOrderDetail runtime.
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
import { createOrderServiceForEvent } from '#server/modules/order/order.runtime'
import { SupabaseAuditLogService } from '#server/modules/shared-infra/audit-log.service'
import { SystemDeadlineClock } from '#server/modules/shared-infra/deadline-clock'

const MIGRATIONS_DIR = 'supabase/migrations'
const POSTGRES_IMAGE = 'public.ecr.aws/supabase/postgres:17.12.0.006'
const POSTGREST_IMAGE = 'public.ecr.aws/supabase/postgrest:v16.7'
const SUPABASE_TEST_ORIGIN = 'http://order-dispute-pii.local'
const TEST_JWT_SECRET = 'order-dispute-pii-test-secret-32b'
const TEST_AUTHENTICATOR_PASSWORD = 'order_dispute_pii_auth_pw'

function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

function migrationSequence(last: number): string[] {
  const files = readdirSync(MIGRATIONS_DIR)
  return Array.from({ length: last + 1 }, (_, index) => {
    const prefix = String(index).padStart(4, '0')
    const matches = files.filter(file => file.startsWith(`${prefix}_`) && file.endsWith('.sql'))
    if (matches.length !== 1) throw new Error(`Expected one official migration for ${prefix}; found ${matches.length}`)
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
      res.on('end', () => resolve({ status: res.statusCode ?? 500, headers: res.headers, body: Buffer.concat(chunks) }))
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
  if (!pgContainer) throw new Error('Isolated Postgres container is not running')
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
      if (key.toLowerCase() !== 'host' && key.toLowerCase() !== 'content-length') headers[key] = value
    })
    let body: Buffer | undefined
    if (input instanceof Request && method !== 'GET' && method !== 'HEAD') {
      body = Buffer.from(await input.arrayBuffer())
    }
    else if (init?.body !== undefined && init.body !== null && method !== 'GET' && method !== 'HEAD') {
      body = typeof init.body === 'string' ? Buffer.from(init.body) : Buffer.from(init.body as Uint8Array)
    }
    const targetPath = (url.pathname.startsWith('/rest/v1') ? url.pathname.slice('/rest/v1'.length) || '/' : url.pathname) + url.search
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
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: makePostgrestFetch(pgrstPort) },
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
        if (spec.includes('orders') && spec.includes('disputes')) return
      }
    }
    catch {
      // PostgREST is booting.
    }
    await delay(100)
  }
  throw new Error('PostgREST did not expose orders and disputes in time')
}

async function startStack(): Promise<void> {
  const suffix = randomUUID().slice(0, 8)
  networkName = `ord_pii_${suffix}`
  const pgName = `ord_pii_pg_${suffix}`
  const pgrstName = `ord_pii_rest_${suffix}`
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

function makeEvent(actorId: string): H3Event {
  const clients: SupabaseClientProvider = {
    getUserClient: async () => createScopedClient('authenticated', actorId),
    getServiceRoleClient: () => createScopedClient('service_role'),
  }
  const clock = new SystemDeadlineClock()
  return {
    context: {
      infra: {
        clients,
        clock,
        auditLog: new SupabaseAuditLogService(clients, clock),
        emailGateway: {},
        bookClient: {},
        imageValidator: {},
        imageUpload: {
          uploadImage: vi.fn(),
          verifyOwnedImages: vi.fn(async ({ paths }: Parameters<ImageUploadService['verifyOwnedImages']>[0]) =>
            paths.map(path => ({ bucket: 'dispute-evidence' as const, path, publicUrl: null })),
          ),
        } as unknown as Pick<ImageUploadService, 'uploadImage' | 'verifyOwnedImages'>,
        storage: { createSignedUrl: vi.fn() } as unknown as StorageGateway,
      },
    },
  } as unknown as H3Event
}

describe('[FR-017][BR-011][NFR-009][INT-AFS-03] official OrderService runtime PII masking on dispute', () => {
  beforeAll(startStack, 220_000)
  afterAll(stopStack, 30_000)

  it('[FR-017][BR-011][NFR-009][INT-AFS-03] exposes seller PII in PENDING_CONFIRMATION and masks immediately after buyer raises dispute', async () => {
    const buyerId = randomUUID()
    const sellerId = randomUUID()
    for (const [id, nickname] of [[buyerId, '買家'], [sellerId, '賣家']] as const) {
      sql(`INSERT INTO public.users (id, email, nickname, role, is_active, is_email_verified)
        VALUES ('${id}', ${quote(`${id}@example.invalid`)}, ${quote(nickname)}, 'MEMBER', true, true);`)
    }
    const listingPayload = JSON.stringify({
      book: { isbn: null, title: '個資遮罩驗證書', author: '作者', publisher: null, edition: null, category: 'OTHER', coverUrl: null },
      price: 200,
      conditionDescription: '良好',
      photoPaths: [`listing_photo/${sellerId}/${randomUUID()}.png`],
      photoDeclaration: true,
    })
    const createdListing = JSON.parse(sql(`SET ROLE service_role; SELECT public.listing_create('${sellerId}', ${quote(listingPayload)}::jsonb);`)) as {
      listing: { id: string }
    }
    const orderId = sql(`SET ROLE service_role; SELECT id FROM public.create_order_atomic(
      '${buyerId}', '${createdListing.listing.id}', 'HOME_DELIVERY', '王小明', '0912345678', '台北市大安區測試路1號'
    );`)
    sql(`SET ROLE service_role; SELECT id FROM public.ship_order_atomic('${orderId}', '${sellerId}', '宅配', 'TW-999', clock_timestamp());`)
    sql(`SET ROLE service_role; SELECT id FROM public.mark_order_picked_up_atomic('${orderId}', '${buyerId}');`)

    const buyer: AuthContext = { userId: buyerId, email: `${buyerId}@example.invalid`, role: 'MEMBER', isEmailVerified: true, isActive: true }
    const seller: AuthContext = { userId: sellerId, email: `${sellerId}@example.invalid`, role: 'MEMBER', isEmailVerified: true, isActive: true }

    const sellerEventBefore = makeEvent(sellerId)
    const { service: sellerOrderBefore } = await createOrderServiceForEvent(sellerEventBefore)
    const beforeDetail = await sellerOrderBefore.getOrderDetail(seller, sellerEventBefore, orderId)
    expect(beforeDetail.status).toBe('PENDING_CONFIRMATION')
    expect(beforeDetail.isRecipientPiiMasked).toBe(false)
    expect(beforeDetail.recipientPii).toEqual({
      deliveryType: 'HOME_DELIVERY',
      recipientName: '王小明',
      recipientPhone: '0912345678',
      recipientAddress: '台北市大安區測試路1號',
      storeChain: null,
      storeName: null,
    })

    const buyerEvent = makeEvent(buyerId)
    const { disputes } = await getAfterSales(buyerEvent)
    await disputes.raiseDispute(buyer, {
      orderId,
      reason: 'CONDITION_MISMATCH',
      description: '書況與描述不符',
      evidencePhotoPaths: [`dispute_evidence/${buyerId}/${randomUUID()}.png`],
    }, new Date())

    const sellerEventAfter = makeEvent(sellerId)
    const { service: sellerOrderAfter } = await createOrderServiceForEvent(sellerEventAfter)
    const afterDetail = await sellerOrderAfter.getOrderDetail(seller, sellerEventAfter, orderId)
    expect(afterDetail.status).toBe('DISPUTED')
    expect(afterDetail.isRecipientPiiMasked).toBe(true)
    expect(afterDetail.recipientPii).toBeNull()

    const buyerEventAfter = makeEvent(buyerId)
    const { service: buyerOrderAfter } = await createOrderServiceForEvent(buyerEventAfter)
    const buyerDetail = await buyerOrderAfter.getOrderDetail(buyer, buyerEventAfter, orderId)
    expect(buyerDetail.status).toBe('DISPUTED')
    expect(buyerDetail.isRecipientPiiMasked).toBe(false)
    expect(buyerDetail.recipientPii?.recipientPhone).toBe('0912345678')
  })
})
