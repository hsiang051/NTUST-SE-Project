import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

export const liveSupabaseRequested = process.env.NTUST_AFS_LIVE === '1'

function required(name: string) {
  const value = process.env[name]
  if (!value) throw new Error(`Missing isolated After-sales test configuration: ${name}`)
  return value
}

function localOrigin(name: string) {
  const url = new URL(required(name))
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.protocol !== 'http:') {
    throw new Error(`${name} must target an isolated local HTTP service`)
  }
  return url.origin
}

export function liveSupabaseFixture() {
  const app = localOrigin('NTUST_AFS_APP_URL')
  const supabase = localOrigin('NTUST_AFS_SUPABASE_URL')
  const dbContainer = required('NTUST_AFS_SUPABASE_DB_CONTAINER')
  if (!/^[a-z0-9][a-z0-9_.-]*$/i.test(dbContainer)) {
    throw new Error('NTUST_AFS_SUPABASE_DB_CONTAINER must name the isolated PostgreSQL container')
  }
  const auth = { persistSession: false, autoRefreshToken: false }
  const service = createClient(supabase, required('NTUST_AFS_SUPABASE_SECRET_KEY'), { auth })
  const anon = createClient(supabase, required('NTUST_AFS_SUPABASE_KEY'), { auth })

  async function request(path: string, init?: RequestInit, cookie?: string) {
    const url = new URL(path, app)
    const headers = new Headers(init?.headers)
    if (cookie) headers.set('Cookie', cookie)
    if (init?.body instanceof FormData) {
      // Serialize happy-dom FormData with Nuxt's compatible Request before using Node fetch.
      const multipart = new Request(url, { method: init.method, body: init.body })
      const contentType = multipart.headers.get('Content-Type')
      if (!contentType?.startsWith('multipart/form-data;')) {
        throw new Error('The live test could not serialize multipart FormData')
      }
      headers.set('Content-Type', contentType)
      const body = Buffer.from(await multipart.arrayBuffer())
      return fetch(url, { ...init, headers, body, redirect: 'error' })
    }
    return fetch(url, { ...init, headers, redirect: 'error' })
  }

  async function json<T>(path: string, expectedStatus: number, init?: RequestInit, cookie?: string): Promise<T> {
    const response = await request(path, init, cookie)
    if (response.status !== expectedStatus) {
      throw new Error(`${init?.method ?? 'GET'} ${new URL(path, app).pathname} returned ${response.status}; expected ${expectedStatus}`)
    }
    return await response.json() as T
  }

  async function account(role: 'MEMBER' | 'ADMIN' = 'MEMBER', authenticated = false) {
    const email = `${randomUUID()}@example.invalid`
    const credential = randomUUID()
    const { data, error } = await service.auth.admin.createUser({ email, password: credential, email_confirm: true })
    if (error || !data.user) throw new Error('Failed to provision a synthetic Auth user')
    const id = data.user.id
    const { error: profileError } = await service.from('users').upsert({
      id, email, nickname: '合成會員', role, is_email_verified: true, is_active: true,
    })
    if (profileError) throw new Error(`Failed to provision a synthetic profile: ${profileError.code}`)
    if (!authenticated) return { id, cookie: undefined }

    const response = await request('/api/auth/login', postJson({ email, password: credential }))
    if (response.status !== 200) throw new Error(`Synthetic test login returned ${response.status}`)
    const cookie = response.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ')
    if (!cookie) throw new Error('The real Account login did not issue a session cookie')
    return { id, cookie }
  }

  function seedCatalog(statement: string, values: Record<string, string>) {
    // The listing migration permits service_role to read these tables. Seed directly as the fixture owner.
    const variables = Object.entries(values).flatMap(([name, value]) => ['-v', `${name}=${value}`])
    execFileSync('docker', [
      'exec', '-i', dbContainer,
      'psql', '-Xq', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', ...variables,
    ], { input: statement, encoding: 'utf8', stdio: 'pipe', timeout: 15_000 })
  }

  function book() {
    const id = randomUUID()
    seedCatalog(`
      INSERT INTO public.books (id, title, author, category)
      VALUES (:'id', '合成書目', '合成作者', 'OTHER');
    `, { id })
    return id
  }

  function listing(bookId: string, sellerId: string, status: 'ACTIVE' | 'SOLD' | 'LOCKED') {
    const id = randomUUID()
    seedCatalog(`
      INSERT INTO public.listings (id, book_id, seller_id, price, status, condition_description, photo_declaration)
      VALUES (:'id', :'bookId', :'sellerId', 100, :'status', '合成書況', true);
    `, { id, bookId, sellerId, status })
    return id
  }

  async function order(bookId: string, buyerId: string, sellerId: string, status: 'COMPLETED' | 'PENDING_CONFIRMATION') {
    const listingId = listing(bookId, sellerId, status === 'COMPLETED' ? 'SOLD' : 'LOCKED')
    const id = randomUUID()
    const now = Date.now()
    const tomorrow = new Date(now + 86_400_000).toISOString()
    const { error } = await service.from('orders').insert({
      id, listing_id: listingId, buyer_id: buyerId, seller_id: sellerId, closing_price: 100, status,
      snapshot_book_title: '合成書目', snapshot_book_author: '合成作者', snapshot_book_category: 'OTHER',
      snapshot_condition: '合成書況', delivery_type: 'HOME_DELIVERY', recipient_name: '合成收件人',
      recipient_phone: '0000000000', recipient_address: '合成地址', ship_deadline: new Date(now).toISOString(),
      confirm_deadline: tomorrow, review_deadline: status === 'COMPLETED' ? tomorrow : null,
    })
    if (error) throw new Error(`Failed to seed a synthetic order: ${error.code}`)
    if (status === 'PENDING_CONFIRMATION') {
      const { error: shipmentError } = await service.from('shipments').insert({
        order_id: id, shipping_method: '測試配送', tracking_number: 'AFS-TEST', status: 'DELIVERED',
        shipped_at: new Date(now - 60_000).toISOString(), picked_up_at: new Date(now).toISOString(),
      })
      if (shipmentError) throw new Error(`Failed to seed synthetic delivery: ${shipmentError.code}`)
    }
    return id
  }

  return { service, anon, request, json, account, book, listing, order }
}

export function postJson(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
}
