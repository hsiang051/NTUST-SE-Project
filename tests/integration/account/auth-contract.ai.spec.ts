/**
 * [FR-004][INT-ACC-03] Direct GoTrue email changes are rejected by 0004.
 * [FR-001][FR-004][NFR-004][INT-ACC-03] Auth registration and password storage.
 * [FR-002][FR-004][INT-ACC-03] Old and new credentials after a password change.
 *
 * Real GoTrue and PostgreSQL in disposable containers. The Nitro /me session-cookie
 * check needs the baseline users policy and the production Listing dependency.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const dbImage = 'public.ecr.aws/supabase/postgres:17.12.0.006'
const authImage = 'public.ecr.aws/supabase/gotrue:v2.199.0'
const jwtSecret = randomBytes(32).toString('hex')
let network: string | undefined
let db: string | undefined
let auth: string | undefined
let baseUrl: string

function docker(args: string[], input?: string) {
  return execFileSync('docker', args, {
    encoding: 'utf8',
    env: { ...process.env, GOTRUE_JWT_SECRET: jwtSecret },
    input,
    stdio: 'pipe',
    timeout: 180000,
  }).trim()
}

function sql(statement: string) {
  return docker(['exec', '-i', db!, 'psql', '-XqAt', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], statement)
}

function adminJwt() {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({ role: 'service_role', exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url')
  const signature = createHmac('sha256', jwtSecret).update(`${header}.${payload}`).digest('base64url')
  return `${header}.${payload}.${signature}`
}

function authRequest(path: string, method = 'GET', body?: object, bearer?: string) {
  return fetch(baseUrl + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(5000),
  })
}

beforeAll(async () => {
  network = docker(['network', 'create', `account-auth-${randomUUID()}`])
  db = docker(['run', '-d', '--rm', '--network', network, '-p', '127.0.0.1::9999',
    '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', dbImage])
  docker(['exec', db, 'sh', '-ec', 'for i in $(seq 1 100); do if pg_isready -h 127.0.0.1 -q -U postgres; then exit 0; fi; sleep 0.25; done; exit 1'])
  const port = docker(['port', db, '9999/tcp'])
  if (!/^127\.0\.0\.1:\d+$/.test(port)) throw new Error('GoTrue test port is not on loopback')
  baseUrl = `http://${port}`
  auth = docker(['run', '-d', '--rm', '--network', `container:${db}`,
    '-e', 'GOTRUE_API_HOST=0.0.0.0', '-e', 'GOTRUE_API_PORT=9999',
    '-e', `API_EXTERNAL_URL=${baseUrl}`, '-e', `GOTRUE_SITE_URL=${baseUrl}`,
    '-e', 'GOTRUE_DB_DRIVER=postgres',
    '-e', 'GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin@127.0.0.1:5432/postgres?sslmode=disable',
    '-e', 'GOTRUE_JWT_SECRET', '-e', 'GOTRUE_JWT_ADMIN_ROLES=service_role',
    '-e', 'GOTRUE_JWT_AUD=authenticated', '-e', 'GOTRUE_MAILER_AUTOCONFIRM=true',
    '-e', 'GOTRUE_EXTERNAL_EMAIL_ENABLED=true', authImage])

  for (let attempt = 0; attempt < 75; attempt++) {
    const health = await authRequest('/health').catch(() => null)
    if (health?.ok) {
      await health.body?.cancel()
      // 0004's only database prerequisite for this isolated check is Supabase Auth itself.
      sql(readFileSync('supabase/migrations/0000_account_schema.sql', 'utf8'))
      sql(readFileSync('supabase/migrations/0004_immutable_auth_email.sql', 'utf8'))
      return
    }
    await health?.body?.cancel()
    await delay(200)
  }
  throw new Error('GoTrue did not become healthy')
}, 420000)

afterAll(() => {
  for (const container of [auth, db]) {
    if (container) spawnSync('docker', ['rm', '-f', container], { stdio: 'ignore', timeout: 10000 })
  }
  if (network) spawnSync('docker', ['network', 'rm', network], { stdio: 'ignore', timeout: 5000 })
}, 30000)

function syntheticEmail() {
  return `${randomUUID()}@example.test`
}

async function createMember() {
  const email = syntheticEmail()
  const password = randomBytes(12).toString('hex') + 'A1'
  const response = await authRequest('/admin/users', 'POST', { email, password, email_confirm: true }, adminJwt())
  expect(response.ok).toBe(true)
  const { id } = await response.json() as { id: string }
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('Unexpected Auth ID')
  sql(`INSERT INTO public.users (id, email, nickname) VALUES ('${id}', '${email}', '測試讀者');`)
  return { id, email, password }
}

function login(email: string, password: string) {
  return authRequest('/token?grant_type=password', 'POST', { email, password })
}

function acceptablePasswordHash(id: string) {
  return sql(`
    SELECT COALESCE((CASE WHEN left(encrypted_password, 4) IN ('$2a$', '$2b$', '$2y$')
      THEN split_part(encrypted_password, '$', 3)::integer >= 10 ELSE false END), false)
    FROM auth.users WHERE id = '${id}';
  `) === 't'
}

describe('[FR-001][FR-002][FR-004][NFR-004][INT-ACC-03] GoTrue 與資料庫', () => {
  it('[FR-004][INT-ACC-03] 使用有效 Session 直呼 GoTrue 改信箱會被拒，Auth 與 public 仍為原值', async () => {
    const f = await createMember()
    const signedIn = await login(f.email, f.password)
    expect(signedIn.status).toBe(200)
    const { access_token: accessToken } = await signedIn.json() as { access_token: string }
    const response = await authRequest('/user', 'PUT', { email: syntheticEmail() }, accessToken)
    const rejected = response.status >= 400
    await response.body?.cancel()
    expect(rejected).toBe(true)
    const current = await authRequest('/user', 'GET', undefined, accessToken)
    expect(current.status).toBe(200)
    const { email } = await current.json() as { email: string }
    expect(email === f.email).toBe(true)
    expect(sql(`SELECT email = '${f.email}' FROM public.users WHERE id = '${f.id}';`)).toBe('t')
  })

  it('[FR-001][FR-004][NFR-004][INT-ACC-03] 建立與修改後，庫內密碼均為 bcrypt cost ≥ 10', async () => {
    const f = await createMember()
    expect(acceptablePasswordHash(f.id)).toBe(true)
    const next = randomBytes(12).toString('hex') + 'B1'
    const changed = await authRequest(`/admin/users/${f.id}`, 'PUT', { password: next }, adminJwt())
    expect(changed.ok).toBe(true)
    await changed.body?.cancel()
    expect(acceptablePasswordHash(f.id)).toBe(true)
  })

  it('[FR-002][FR-004][INT-ACC-03] 更新密碼後舊密碼失效，新密碼可登入', async () => {
    const f = await createMember()
    const next = randomBytes(12).toString('hex') + 'B1'
    const changed = await authRequest(`/admin/users/${f.id}`, 'PUT', { password: next }, adminJwt())
    expect(changed.ok).toBe(true)
    await changed.body?.cancel()
    const oldLogin = await login(f.email, f.password)
    const newLogin = await login(f.email, next)
    const oldLoginSucceeded = oldLogin.ok
    const newLoginSucceeded = newLogin.ok
    await oldLogin.body?.cancel()
    await newLogin.body?.cancel()
    expect(oldLoginSucceeded).toBe(false)
    expect(newLoginSucceeded).toBe(true)
  })
})
