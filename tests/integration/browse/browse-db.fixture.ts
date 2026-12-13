import { execFileSync } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import http from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, vi } from 'vitest'
import type { AuthContext } from '#shared/types/auth'
import type { BookCategory, CreateListingInput, RelistListingInput } from '#shared/types/listing'

const MIGRATIONS_DIR = 'supabase/migrations'
const POSTGRES_IMAGE = 'public.ecr.aws/supabase/postgres:17.12.0.006'
const POSTGREST_IMAGE = 'public.ecr.aws/supabase/postgrest:v16.7'
const SUPABASE_TEST_ORIGIN = 'http://browse-official.local'
// Synthetic test-only HS256 secret shared solely with the ephemeral PostgREST container.
const TEST_JWT_SECRET = 'browse-integration-test-jwt-secret-key-32bytes'
const TEST_AUTHENTICATOR_PASSWORD = 'browse_test_authenticator_pw'

export interface BrowseHandlerResponse<T = unknown> {
  status: number
  headers: Record<string, string>
  body: T
}

export interface CreatedListingResult {
  book: {
    id: string
    isbn: string | null
    title: string
    author: string
    publisher: string | null
    edition: string | null
    category: BookCategory
    cover_url: string | null
  }
  listing: {
    id: string
    book_id: string
    seller_id: string
    price: number
    condition_description: string
    status: string
  }
  photos: Array<{
    listing_id: string
    position: number
    storage_path: string
  }>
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

export function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

export function service(statement: string): string {
  return `SET ROLE service_role;\n${statement}`
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url')
}

export function mintTestJwt(actor?: string): string {
  const now = Math.floor(Date.now() / 1000)
  const payload = actor
    ? { role: 'authenticated', sub: actor, aud: 'authenticated', iss: 'supabase-test', iat: now, exp: now + 3600 }
    : { role: 'anon', iss: 'supabase-test', iat: now, exp: now + 3600 }

  const headerSegment = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payloadSegment = toBase64Url(JSON.stringify(payload))
  const signingInput = `${headerSegment}.${payloadSegment}`
  const signature = toBase64Url(createHmac('sha256', TEST_JWT_SECRET).update(signingInput).digest())
  return `${signingInput}.${signature}`
}

function nodeHttpRequest(
  port: number,
  pathAndQuery: string,
  method: string,
  headers: Record<string, string | string[]>,
  body?: Buffer,
): Promise<{ status: number, headers: http.IncomingHttpHeaders, body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: pathAndQuery,
        method,
        headers,
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 500,
            headers: res.headers,
            body: Buffer.concat(chunks),
          })
        })
      },
    )
    req.on('error', reject)
    if (body && body.length > 0) req.write(body)
    req.end()
  })
}

export function browseDatabase({ maxRows = 1000 }: { maxRows?: number } = {}) {
  let networkName: string | undefined
  let pgContainer: string | undefined
  let pgrstContainer: string | undefined
  let pgrstPort: number | undefined

  function sql(statement: string): string {
    if (!pgContainer) throw new Error('The isolated Browse Postgres container has not started')
    return execFileSync(
      'docker',
      [
        'exec', '-i', pgContainer,
        'psql', '-XqAt', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose',
      ],
      { input: statement, encoding: 'utf8', stdio: 'pipe', timeout: 15_000 },
    ).trim()
  }

  async function waitForPostgrest(port: number): Promise<void> {
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        const res = await nodeHttpRequest(port, '/', 'GET', { accept: 'application/openapi+json' })
        if (res.status === 200) {
          const text = res.body.toString('utf8')
          if (text.includes('browse_active_listings') && text.includes('public_user_profiles')) {
            return
          }
        }
      }
      catch {
        // PostgREST is still booting.
      }
      await delay(100)
    }
    const logs = pgrstContainer
      ? execFileSync('docker', ['logs', '--tail', '40', pgrstContainer], { encoding: 'utf8', stdio: 'pipe' })
      : ''
    throw new Error(`PostgREST did not expose browse_active_listings and public_user_profiles in time:\n${logs}`)
  }

  async function start(): Promise<void> {
    const suffix = randomUUID().slice(0, 8)
    networkName = `browse_it_${suffix}`
    const pgName = `browse_pg_${suffix}`
    const pgrstName = `browse_pgrst_${suffix}`

    try {
      const migrations = migrationSequence(11)
      execFileSync('docker', ['network', 'create', '--driver', 'bridge', networkName], {
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: 15_000,
      })

      pgContainer = execFileSync(
        'docker',
        [
          'run', '--rm', '-d',
          '--name', pgName,
          '--network', networkName,
          '-e', 'POSTGRES_HOST_AUTH_METHOD=trust',
          POSTGRES_IMAGE,
          '-c', 'listen_addresses=*',
          '-c', 'shared_preload_libraries=pg_cron',
          '-c', 'cron.database_name=postgres',
        ],
        { encoding: 'utf8', stdio: 'pipe', timeout: 180_000 },
      ).trim()

      execFileSync(
        'docker',
        ['exec', pgContainer, 'sh', '-ec', 'until pg_isready -q -h 127.0.0.1 -U postgres; do sleep 0.2; done'],
        { timeout: 30_000 },
      )

      execFileSync(
        'docker',
        [
          'exec', pgContainer,
          'psql', '-Xq', '-U', 'supabase_admin', '-d', 'postgres',
          '-v', 'ON_ERROR_STOP=1', '-c', 'CREATE EXTENSION IF NOT EXISTS pg_cron;',
        ],
        { timeout: 15_000, stdio: 'pipe' },
      )

      for (const file of migrations) {
        sql(readFileSync(file, 'utf8'))
      }

      execFileSync(
        'docker',
        [
          'exec', pgContainer,
          'psql', '-Xq', '-U', 'supabase_admin', '-d', 'postgres',
          '-v', 'ON_ERROR_STOP=1', '-c',
          `ALTER ROLE authenticator WITH LOGIN PASSWORD ${quote(TEST_AUTHENTICATOR_PASSWORD)};
           CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
             SELECT coalesce(
               nullif(current_setting('request.jwt.claim.sub', true), ''),
               (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
             )::uuid;
           $$;`,
        ],
        { timeout: 15_000, stdio: 'pipe' },
      )

      pgrstContainer = execFileSync(
        'docker',
        [
          'run', '--rm', '-d',
          '--name', pgrstName,
          '--network', networkName,
          '-p', '127.0.0.1::3000',
          '-e', `PGRST_DB_URI=postgres://authenticator:${TEST_AUTHENTICATOR_PASSWORD}@${pgName}:5432/postgres`,
          '-e', 'PGRST_DB_SCHEMAS=public',
          '-e', 'PGRST_DB_ANON_ROLE=anon',
          '-e', `PGRST_JWT_SECRET=${TEST_JWT_SECRET}`,
          '-e', `PGRST_DB_MAX_ROWS=${maxRows}`,
          POSTGREST_IMAGE,
        ],
        { encoding: 'utf8', stdio: 'pipe', timeout: 60_000 },
      ).trim()

      const portOutput = execFileSync('docker', ['port', pgrstContainer, '3000/tcp'], {
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: 10_000,
      }).trim()
      const match = portOutput.match(/:(\d+)$/m)
      if (!match?.[1]) {
        throw new Error(`Could not determine PostgREST mapped port from: ${portOutput}`)
      }
      pgrstPort = Number(match[1])
      await waitForPostgrest(pgrstPort)
    }
    catch (error) {
      stop()
      throw error
    }
  }

  function stop(): void {
    for (const id of [pgrstContainer, pgContainer]) {
      if (!id) continue
      try {
        execFileSync('docker', ['rm', '-f', id], { stdio: 'pipe', timeout: 10_000 })
      }
      catch {
        // Best-effort cleanup.
      }
    }
    if (networkName) {
      try {
        execFileSync('docker', ['network', 'rm', networkName], { stdio: 'pipe', timeout: 10_000 })
      }
      catch {
        // Best-effort cleanup.
      }
    }
    pgrstContainer = undefined
    pgContainer = undefined
    networkName = undefined
    pgrstPort = undefined
  }

  beforeAll(start, 220_000)
  afterAll(stop, 30_000)

  function requirePort(): number {
    if (pgrstPort === undefined) throw new Error('PostgREST container is not running')
    return pgrstPort
  }

  function postgrestFetch(): typeof fetch {
    const port = requirePort()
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
        body = typeof init.body === 'string'
          ? Buffer.from(init.body)
          : Buffer.from(init.body as Uint8Array)
      }

      const targetPath = (url.pathname.startsWith('/rest/v1')
        ? url.pathname.slice('/rest/v1'.length) || '/'
        : url.pathname) + url.search

      const res = await nodeHttpRequest(port, targetPath, method, headers, body)
      const responseHeaders = new Headers()
      for (const [key, value] of Object.entries(res.headers)) {
        if (value === undefined) continue
        if (Array.isArray(value)) {
          for (const entry of value) responseHeaders.append(key, entry)
        }
        else {
          responseHeaders.set(key, value)
        }
      }
      return new Response(new Uint8Array(res.body), { status: res.status, headers: responseHeaders })
    }
  }

  function userClient(actor?: string): SupabaseClient {
    const token = mintTestJwt(actor)
    const anonToken = mintTestJwt()
    return createClient(SUPABASE_TEST_ORIGIN, anonToken, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: {
        headers: { Authorization: `Bearer ${token}` },
        fetch: postgrestFetch(),
      },
    })
  }

  async function restRequest(pathAndQuery: string, actor?: string) {
    const token = mintTestJwt(actor)
    const res = await nodeHttpRequest(requirePort(), pathAndQuery, 'GET', {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    })
    const text = res.body.toString('utf8')
    let body: unknown = text
    try {
      body = text ? JSON.parse(text) : null
    }
    catch {
      // Return raw text if not JSON.
    }
    return { status: res.status, body, text }
  }

  function member({
    role = 'MEMBER',
    active = true,
    verified = true,
    deleted = false,
    nickname = '合成會員',
    averageRating = null,
  }: {
    role?: 'MEMBER' | 'ADMIN'
    active?: boolean
    verified?: boolean
    deleted?: boolean
    nickname?: string
    averageRating?: number | null
  } = {}): string {
    const id = randomUUID()
    sql(`INSERT INTO public.users (id, email, nickname, role, is_active, is_email_verified, average_rating, deleted_at)
      VALUES (
        '${id}',
        ${deleted ? 'NULL' : quote(`${id}@example.invalid`)},
        ${quote(deleted ? '已刪除使用者' : nickname)},
        '${role}',
        ${active},
        ${verified},
        ${averageRating === null ? 'NULL' : String(averageRating)},
        ${deleted ? 'clock_timestamp()' : 'NULL'}
      );`)
    return id
  }

  function photo(owner: string): string {
    return `listing_photo/${owner}/${randomUUID()}.jpg`
  }

  function createListingViaRpc(sellerId: string, input: CreateListingInput): CreatedListingResult {
    const raw = sql(service(`SELECT public.listing_create('${sellerId}', ${quote(JSON.stringify(input))}::jsonb);`))
    return JSON.parse(raw) as CreatedListingResult
  }

  function delistViaRpc(sellerId: string, listingId: string): CreatedListingResult {
    const raw = sql(service(`SELECT public.listing_delist('${sellerId}', '${listingId}');`))
    return JSON.parse(raw) as CreatedListingResult
  }

  function relistViaRpc(sellerId: string, listingId: string, input: RelistListingInput): CreatedListingResult {
    const raw = sql(service(`SELECT public.listing_relist('${sellerId}', '${listingId}', ${quote(JSON.stringify(input))}::jsonb);`))
    return JSON.parse(raw) as CreatedListingResult
  }

  function setUserActiveViaRpc(adminId: string, targetUserId: string, isActive: boolean): void {
    sql(service(`SELECT public.set_user_active_status('${adminId}', '${targetUserId}', ${isActive});`))
  }

  async function loadBrowseHandlers() {
    let currentQuery: Record<string, unknown> = {}
    let currentParams: Record<string, string> = {}
    const statusByEvent = new WeakMap<object, number>()
    const headersByEvent = new WeakMap<object, Record<string, string>>()

    vi.stubGlobal('defineEventHandler', <T>(handler: T) => handler)
    vi.stubGlobal('getQuery', () => currentQuery)
    vi.stubGlobal('getRouterParams', () => currentParams)
    vi.stubGlobal('setResponseStatus', (event: object, status: number) => {
      statusByEvent.set(event, status)
    })
    vi.stubGlobal('setResponseHeader', (event: object, name: string, value: string) => {
      const headers = headersByEvent.get(event) ?? {}
      headers[name] = value
      headersByEvent.set(event, headers)
    })

    const searchHandler = (await import('~~/server/api/books/index.get')).default
    const detailHandler = (await import('~~/server/api/books/[id].get')).default

    function makeEvent(actor?: string, auth: AuthContext | null = null) {
      const client = userClient(actor)
      return {
        context: {
          requestId: `req_${randomUUID()}`,
          auth,
          authSource: {
            clients: {
              getUserClient: async () => client,
              getServiceRoleClient: () => {
                throw new Error('Browse must never call getServiceRoleClient')
              },
            },
            verifySession: async () => {
              throw new Error('Browse must never call verifySession')
            },
          },
        },
      }
    }

    async function callSearch<T = unknown>(
      query: Record<string, unknown> = {},
      actor?: string,
      auth: AuthContext | null = null,
    ): Promise<BrowseHandlerResponse<T>> {
      currentQuery = query
      const event = makeEvent(actor, auth)
      const body = await searchHandler(event as Parameters<typeof searchHandler>[0])
      return {
        status: statusByEvent.get(event) ?? 200,
        headers: headersByEvent.get(event) ?? {},
        body: body as T,
      }
    }

    async function callDetail<T = unknown>(
      id: string,
      actor?: string,
      auth: AuthContext | null = null,
    ): Promise<BrowseHandlerResponse<T>> {
      currentParams = { id }
      const event = makeEvent(actor, auth)
      const body = await detailHandler(event as Parameters<typeof detailHandler>[0])
      return {
        status: statusByEvent.get(event) ?? 200,
        headers: headersByEvent.get(event) ?? {},
        body: body as T,
      }
    }

    return {
      callSearch,
      callDetail,
      restore: () => vi.unstubAllGlobals(),
    }
  }

  return {
    sql,
    userClient,
    restRequest,
    member,
    photo,
    createListingViaRpc,
    delistViaRpc,
    relistViaRpc,
    setUserActiveViaRpc,
    loadBrowseHandlers,
  }
}
