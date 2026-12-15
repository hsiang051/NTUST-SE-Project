import type { SupabaseClient } from '@supabase/supabase-js'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import type { AddressInfo } from 'node:net'
import type { ImageUploadService } from '#server/modules/shared-infra/image-upload.service'
import type { StorageGateway } from '#server/modules/shared-infra/storage.adapter'
import type { SupabaseClientProvider } from '#server/modules/shared-infra/supabase.client'
import { execFileSync, spawn } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import http from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { createClient } from '@supabase/supabase-js'
import {
  createApp,
  createRouter,
  defineEventHandler,
  getHeader,
  getQuery,
  getRouterParam,
  readBody,
  setResponseHeader,
  setResponseStatus,
  toNodeListener,
} from 'h3'
import { vi } from 'vitest'
import { getAfterSales } from '~~/server/modules/after-sales/after-sales.runtime'
import { SupabaseAuditLogService } from '~~/server/modules/shared-infra/audit-log.service'
import { SystemDeadlineClock } from '~~/server/modules/shared-infra/deadline-clock'

const MIGRATIONS_DIR = 'supabase/migrations'
const POSTGRES_IMAGE = 'public.ecr.aws/supabase/postgres:17.12.0.006'
const POSTGREST_IMAGE = 'public.ecr.aws/supabase/postgrest:v16.7'
const SUPABASE_TEST_ORIGIN = 'http://admin-int.local'
const TEST_JWT_SECRET = 'admin-integration-test-secret-32b'
const TEST_AUTHENTICATOR_PASSWORD = 'admin_int_authenticator_pw'

export interface TestActor {
  id: string
  email: string
}

export interface HttpResult<T = unknown> {
  status: number
  headers: http.IncomingHttpHeaders
  data: T
  rawBody: string
}

export interface HeldTransaction {
  release: (action: 'COMMIT' | 'ROLLBACK') => Promise<string>
}

export function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

function migrationSequence(last = 12): string[] {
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
    const responseBody = res.status === 204 || res.status === 304 ? null : new Uint8Array(res.body)
    return new Response(responseBody, { status: res.status, headers: responseHeaders })
  }
}

function ensureNitroGlobals() {
  const globals = globalThis as Record<string, unknown>
  globals.defineEventHandler ??= defineEventHandler
  globals.getQuery ??= getQuery
  globals.getRouterParam ??= getRouterParam
  globals.readBody ??= readBody
  globals.setResponseHeader ??= setResponseHeader
  globals.setResponseStatus ??= setResponseStatus
}

export function createAdminIntegrationStack() {
  let networkName: string | undefined
  let pgContainer: string | undefined
  let pgrstContainer: string | undefined
  let pgrstPort: number | undefined
  let httpServer: http.Server | undefined
  let httpPort: number | undefined
  const activeProcesses = new Set<ChildProcessWithoutNullStreams>()

  const clock = new SystemDeadlineClock()
  const createSignedUrlSpy = vi.fn(async (bucket: string, path: string, expiresInSeconds: number) => ({
    signedUrl: `https://signed.example.test/${bucket}/${encodeURIComponent(path)}?exp=${expiresInSeconds}`,
    expiresAt: new Date(clock.nowUtc().getTime() + expiresInSeconds * 1000).toISOString(),
  }))

  function sql(statement: string): string {
    if (!pgContainer) throw new Error('Isolated Postgres container is not running')
    return execFileSync(
      'docker',
      ['exec', '-i', pgContainer, 'psql', '-XqAt', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
      { input: statement, encoding: 'utf8', stdio: 'pipe', timeout: 20_000 },
    ).trim()
  }

  function serviceSql(statement: string): string {
    return sql(`SET ROLE service_role;\n${statement}`)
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
    for (let attempt = 0; attempt < 120; attempt++) {
      try {
        const res = await nodeHttpRequest(port, '/', 'GET', {
          accept: 'application/openapi+json',
          authorization: `Bearer ${serviceToken}`,
        })
        if (res.status === 200) {
          const spec = res.body.toString('utf8')
          if (spec.includes('system_settings') && spec.includes('disputes') && spec.includes('users')) return
        }
      }
      catch {
        // PostgREST is booting.
      }
      await delay(100)
    }
    throw new Error('PostgREST did not become ready in time')
  }

  async function buildHttpServer() {
    ensureNitroGlobals()
    const [
      usersList, usersDetail, usersSuspend, usersRestore, usersGrantAdmin,
      listingsList, listingsDetail, listingsForceDelist,
      ordersList, ordersDetail, ordersRecipientPii,
      disputesList, disputesDetail, disputesAdjudicate,
      deadlinesGet, deadlinesPut,
      auditLogsList,
      signedUrlGet,
      booksList, booksDetail,
    ] = await Promise.all([
      import('~~/server/api/admin/users/index.get'),
      import('~~/server/api/admin/users/[id]/index.get'),
      import('~~/server/api/admin/users/[id]/suspend.post'),
      import('~~/server/api/admin/users/[id]/restore.post'),
      import('~~/server/api/admin/users/[id]/grant-admin.post'),
      import('~~/server/api/admin/listings/index.get'),
      import('~~/server/api/admin/listings/[id]/index.get'),
      import('~~/server/api/admin/listings/[id]/force-delist.post'),
      import('~~/server/api/admin/orders/index.get'),
      import('~~/server/api/admin/orders/[id]/index.get'),
      import('~~/server/api/admin/orders/[id]/recipient-pii.post'),
      import('~~/server/api/admin/disputes/index.get'),
      import('~~/server/api/admin/disputes/[id]/index.get'),
      import('~~/server/api/admin/disputes/[id]/adjudicate.post'),
      import('~~/server/api/admin/settings/deadlines/index.get'),
      import('~~/server/api/admin/settings/deadlines/[kind].put'),
      import('~~/server/api/admin/audit-logs/index.get'),
      import('~~/server/api/uploads/signed-url.get'),
      import('~~/server/api/books/index.get'),
      import('~~/server/api/books/[id].get'),
    ])

    const app = createApp()
    app.use(defineEventHandler((event) => {
      event.context.receivedAt = clock.nowUtc()
      event.context.requestId = `req_${randomUUID()}`
      setResponseHeader(event, 'x-request-id', event.context.requestId)

      const headerUserId = getHeader(event, 'x-test-user-id')
      const headerUserEmail = getHeader(event, 'x-test-user-email')
      const clients: SupabaseClientProvider = {
        getUserClient: async () => headerUserId
          ? createScopedClient('authenticated', headerUserId)
          : createScopedClient('anon'),
        getServiceRoleClient: () => createScopedClient('service_role'),
      }

      event.context.authSource = {
        verifySession: async () => headerUserId ? { sub: headerUserId, email: headerUserEmail ?? `${headerUserId}@example.test` } : null,
        clients,
      }

      const storage = {
        upload: vi.fn(),
        remove: vi.fn(),
        createSignedUrl: createSignedUrlSpy,
      } as unknown as StorageGateway

      event.context.infra = {
        clients,
        clock,
        auditLog: new SupabaseAuditLogService(clients, clock),
        emailGateway: { sendVerificationEmail: vi.fn() },
        bookClient: { lookupByIsbn: vi.fn() },
        imageValidator: { validate: vi.fn() },
        storage,
        imageUpload: {
          uploadImage: vi.fn(),
          verifyOwnedImages: vi.fn(),
        } as unknown as ImageUploadService,
        evidence: {
          async getEvidenceSignedUrl(actor, disputeId, path) {
            const { disputes } = await getAfterSales(event)
            return disputes.getEvidenceSignedUrl(actor, disputeId, path)
          },
        },
      }
    }))

    const router = createRouter()
    router.get('/api/admin/users', usersList.default)
    router.get('/api/admin/users/:id', usersDetail.default)
    router.post('/api/admin/users/:id/suspend', usersSuspend.default)
    router.post('/api/admin/users/:id/restore', usersRestore.default)
    router.post('/api/admin/users/:id/grant-admin', usersGrantAdmin.default)
    router.get('/api/admin/listings', listingsList.default)
    router.get('/api/admin/listings/:id', listingsDetail.default)
    router.post('/api/admin/listings/:id/force-delist', listingsForceDelist.default)
    router.get('/api/admin/orders', ordersList.default)
    router.get('/api/admin/orders/:id', ordersDetail.default)
    router.post('/api/admin/orders/:id/recipient-pii', ordersRecipientPii.default)
    router.get('/api/admin/disputes', disputesList.default)
    router.get('/api/admin/disputes/:id', disputesDetail.default)
    router.post('/api/admin/disputes/:id/adjudicate', disputesAdjudicate.default)
    router.get('/api/admin/settings/deadlines', deadlinesGet.default)
    router.put('/api/admin/settings/deadlines/:kind', deadlinesPut.default)
    router.get('/api/admin/audit-logs', auditLogsList.default)
    router.get('/api/uploads/signed-url', signedUrlGet.default)
    router.get('/api/books', booksList.default)
    router.get('/api/books/:id', booksDetail.default)
    app.use(router)

    httpServer = http.createServer(toNodeListener(app))
    await new Promise<void>(resolve => httpServer!.listen(0, '127.0.0.1', () => resolve()))
    httpPort = (httpServer.address() as AddressInfo).port
  }

  async function start(): Promise<void> {
    const suffix = randomUUID().slice(0, 8)
    networkName = `adm_int_${suffix}`
    const pgName = `adm_int_pg_${suffix}`
    const pgrstName = `adm_int_rest_${suffix}`
    try {
      const migrations = migrationSequence(12)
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
      await buildHttpServer()
    }
    catch (err) {
      await stop()
      throw err
    }
  }

  async function stop(): Promise<void> {
    for (const proc of activeProcesses) {
      try {
        proc.kill('SIGKILL')
      }
      catch {
        // Ignore cleanup errors.
      }
    }
    activeProcesses.clear()
    if (httpServer) {
      await new Promise<void>(resolve => httpServer!.close(() => resolve()))
      httpServer = undefined
      httpPort = undefined
    }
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

  async function request<T = unknown>(
    method: string,
    path: string,
    options: { actor?: TestActor, body?: unknown } = {},
  ): Promise<HttpResult<T>> {
    if (httpPort === undefined) throw new Error('HTTP server is not running')
    const headers: Record<string, string> = {}
    if (options.actor) {
      headers['x-test-user-id'] = options.actor.id
      headers['x-test-user-email'] = options.actor.email
    }
    let bodyBuf: Buffer | undefined
    if (options.body !== undefined) {
      headers['content-type'] = 'application/json'
      bodyBuf = Buffer.from(JSON.stringify(options.body))
    }
    const res = await nodeHttpRequest(httpPort, path, method, headers, bodyBuf)
    const rawBody = res.body.toString('utf8')
    let data: unknown = rawBody.length ? rawBody : undefined
    if (rawBody.length && String(res.headers['content-type'] ?? '').includes('application/json')) {
      data = JSON.parse(rawBody)
    }
    return { status: res.status, headers: res.headers, data: data as T, rawBody }
  }

  async function spawnHeldPsql(setupSql: string): Promise<HeldTransaction> {
    if (!pgContainer) throw new Error('Isolated Postgres container is not running')
    const proc = spawn(
      'docker',
      ['exec', '-i', pgContainer, 'psql', '-XqAt', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    )
    activeProcesses.add(proc)
    let stdout = ''
    let stderr = ''
    proc.stderr.on('data', chunk => { stderr += chunk.toString('utf8') })

    await new Promise<void>((resolve, reject) => {
      const onData = (chunk: Buffer) => {
        stdout += chunk.toString('utf8')
        if (stdout.includes('__READY__')) {
          proc.stdout.off('data', onData)
          resolve()
        }
      }
      proc.stdout.on('data', onData)
      proc.once('exit', code => reject(new Error(`Held psql exited early (${code}): ${stderr}`)))
      proc.stdin.write(`BEGIN;\n${setupSql}\nSELECT '__READY__';\n`)
    })

    return {
      release(action: 'COMMIT' | 'ROLLBACK') {
        return new Promise<string>((resolve, reject) => {
          let tail = ''
          proc.stdout.on('data', chunk => { tail += chunk.toString('utf8') })
          proc.once('exit', (code) => {
            activeProcesses.delete(proc)
            if (code !== 0) reject(new Error(`Held psql ${action} failed (${code}): ${stderr}`))
            else resolve(tail.trim())
          })
          proc.stdin.end(`${action};\n\\q\n`)
        })
      },
    }
  }

  async function withAuditFailure<T>(actionType: string, fn: () => Promise<T>): Promise<T> {
    sql(`CREATE OR REPLACE FUNCTION public.test_fail_admin_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.action_type = ${quote(actionType)} THEN
          RAISE EXCEPTION 'TEST_AUDIT_WRITE_FAILURE';
        END IF;
        RETURN NEW;
      END;
    $$;
    DROP TRIGGER IF EXISTS trg_test_fail_admin_audit ON public.audit_logs;
    CREATE TRIGGER trg_test_fail_admin_audit
      BEFORE INSERT ON public.audit_logs
      FOR EACH ROW EXECUTE FUNCTION public.test_fail_admin_audit();`)
    try {
      return await fn()
    }
    finally {
      sql(`DROP TRIGGER IF EXISTS trg_test_fail_admin_audit ON public.audit_logs;
        DROP FUNCTION IF EXISTS public.test_fail_admin_audit();`)
    }
  }

  function createUser(options: {
    role?: 'MEMBER' | 'ADMIN'
    active?: boolean
    verified?: boolean
    deleted?: boolean
    nickname?: string
  } = {}): TestActor {
    const id = randomUUID()
    const email = `${id}@example.test`
    const role = options.role ?? 'MEMBER'
    const active = options.active ?? true
    const verified = options.verified ?? true
    const deleted = options.deleted ?? false
    const nickname = options.nickname ?? (deleted ? '已刪除使用者' : `合成使用者-${id.slice(0, 6)}`)
    sql(`INSERT INTO public.users (id, email, nickname, role, is_active, is_email_verified, deleted_at)
      VALUES (${quote(id)}, ${deleted ? 'NULL' : quote(email)}, ${quote(nickname)}, ${quote(role)}, ${active}, ${verified},
        ${deleted ? 'clock_timestamp()' : 'NULL'});`)
    return { id, email }
  }

  function createListing(
    sellerId: string,
    options: { status?: 'ACTIVE' | 'LOCKED' | 'SOLD' | 'INACTIVE', price?: number, title?: string } = {},
  ) {
    const bookId = randomUUID()
    const listingId = randomUUID()
    const photoPath = `listing_photo/${sellerId}/${randomUUID()}.jpg`
    const title = options.title ?? `合成書名-${listingId.slice(0, 6)}`
    const status = options.status ?? 'ACTIVE'
    const price = options.price ?? 180
    sql(`BEGIN;
      INSERT INTO public.books (id, title, author, category)
      VALUES (${quote(bookId)}, ${quote(title)}, '合成作者', 'COMPUTER_IT');
      INSERT INTO public.listings (id, book_id, seller_id, price, condition_description, photo_declaration, status)
      VALUES (${quote(listingId)}, ${quote(bookId)}, ${quote(sellerId)}, ${price}, '九成新無劃記', true, ${quote(status)});
      INSERT INTO public.listing_photos (listing_id, position, storage_path)
      VALUES (${quote(listingId)}, 1, ${quote(photoPath)});
      COMMIT;`)
    return { bookId, listingId, photoPath, title }
  }

  function createOrder(
    buyerId: string,
    listingId: string,
    options: { deliveryType?: 'HOME_DELIVERY' | 'CONVENIENCE_STORE' } = {},
  ): string {
    const deliveryType = options.deliveryType ?? 'HOME_DELIVERY'
    if (deliveryType === 'HOME_DELIVERY') {
      return serviceSql(`SELECT id FROM public.create_order_atomic(
        ${quote(buyerId)}, ${quote(listingId)}, 'HOME_DELIVERY',
        '合成宅配收件人', '0900111222', '測試市測試區一號'
      );`)
    }
    return serviceSql(`SELECT id FROM public.create_order_atomic(
      ${quote(buyerId)}, ${quote(listingId)}, 'CONVENIENCE_STORE',
      '合成超商收件人', '0900333444', NULL, '7-ELEVEN', '台科門市'
    );`)
  }

  function createDispute(
    orderId: string,
    buyerId: string,
    options: { buyerPaths?: string[], sellerResponse?: string | null, sellerPaths?: string[] } = {},
  ): string {
    const disputeId = randomUUID()
    const buyerPaths = options.buyerPaths ?? [`dispute_evidence/${buyerId}/${randomUUID()}.jpg`]
    const sellerPaths = options.sellerPaths ?? []
    const toPgArray = (items: string[]) => items.length === 0
      ? `'{}'::text[]`
      : `ARRAY[${items.map(quote).join(', ')}]::text[]`
    sql(`BEGIN;
      UPDATE public.orders SET status = 'DISPUTED', updated_at = clock_timestamp() WHERE id = ${quote(orderId)};
      INSERT INTO public.disputes (
        id, order_id, initiator_id, reason, buyer_description, buyer_evidence_paths,
        seller_response, seller_evidence_paths, ruling
      ) VALUES (
        ${quote(disputeId)}, ${quote(orderId)}, ${quote(buyerId)}, 'CONDITION_MISMATCH',
        '書況與刊登描述不符', ${toPgArray(buyerPaths)},
        ${options.sellerResponse ? quote(options.sellerResponse) : 'NULL'},
        ${toPgArray(sellerPaths)}, 'PENDING'
      );
      COMMIT;`)
    return disputeId
  }

  return {
    start,
    stop,
    sql,
    serviceSql,
    request,
    browserClient: (actorId?: string) => actorId ? createScopedClient('authenticated', actorId) : createScopedClient('anon'),
    spawnHeldPsql,
    withAuditFailure,
    createUser,
    createListing,
    createOrder,
    createDispute,
    createSignedUrlSpy,
  }
}
