import { execFileSync } from 'node:child_process'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

const images = {
  database: 'public.ecr.aws/supabase/postgres:17.12.0.006',
  auth: 'public.ecr.aws/supabase/gotrue:v2.199.0',
  rest: 'public.ecr.aws/supabase/postgrest:v16.7',
  mailpit: 'public.ecr.aws/supabase/mailpit:v1.31.3',
}

export function verificationStack() {
  const network = `acc_verify_${randomUUID()}`
  const containers: string[] = []
  const secret = randomBytes(32).toString('hex')
  let db: string
  let createdNetwork = false
  let proxy: ReturnType<typeof createServer> | undefined

  function docker(args: string[], input?: string) {
    return execFileSync('docker', args, {
      input, encoding: 'utf8', stdio: 'pipe', timeout: 120_000,
      env: { ...process.env, GOTRUE_JWT_SECRET: secret, PGRST_JWT_SECRET: secret },
    }).trim()
  }

  function run(args: string[]) {
    const id = docker(['run', '-d', '--rm', ...args])
    containers.push(id)
    return id
  }

  function sql(statement: string, user = 'postgres') {
    return docker(['exec', '-i', db, 'psql', '-XqAt', '-d', 'postgres', '-U', user, '-v', 'ON_ERROR_STOP=1'], statement)
  }

  function port(container: string, exposed: number) {
    const match = docker(['port', container, `${exposed}/tcp`]).match(/^127\.0\.0\.1:(\d+)$/)
    if (!match?.[1]) throw new Error('Expected an isolated loopback port')
    return Number(match[1])
  }

  function key(role: 'anon' | 'service_role') {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
      role, iss: 'supabase', exp: Math.floor(Date.now() / 1000) + 3600,
    })}`
    return `${unsigned}.${createHmac('sha256', secret).update(unsigned).digest('base64url')}`
  }

  async function start() {
    docker(['network', 'create', network])
    createdNetwork = true
    // Share the database container's network namespace so only loopback ports are published.
    // Use a bridge with published ports for host access, with no external addresses in any service configuration.
    db = run([
      '--network', network,
      ...[9999, 3000, 8025, 1025].flatMap(value => ['-p', `127.0.0.1::${value}`]),
      '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', images.database,
      '-c', 'shared_preload_libraries=pg_cron', '-c', 'cron.database_name=postgres',
    ])
    docker(['exec', db, 'sh', '-ec', 'until pg_isready -q -h 127.0.0.1 -U postgres; do sleep 0.2; done'])
    sql('CREATE EXTENSION IF NOT EXISTS pg_cron;', 'supabase_admin')
    for (const file of readdirSync('supabase/migrations').filter(file => /^\d{4}_.*\.sql$/.test(file)).sort()) {
      sql(readFileSync(`supabase/migrations/${file}`, 'utf8'))
    }

    const authPort = port(db, 9999)
    const restPort = port(db, 3000)
    const mailpit = `http://127.0.0.1:${port(db, 8025)}`
    const smtp = `smtp://127.0.0.1:${port(db, 1025)}`
    run([
      '--network', `container:${db}`,
      '-e', 'GOTRUE_API_HOST=0.0.0.0', '-e', 'GOTRUE_API_PORT=9999',
      '-e', `API_EXTERNAL_URL=http://127.0.0.1:${authPort}`,
      '-e', `GOTRUE_SITE_URL=http://127.0.0.1:${authPort}`,
      '-e', 'GOTRUE_DB_DRIVER=postgres',
      '-e', 'GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin@127.0.0.1:5432/postgres?sslmode=disable',
      '-e', 'GOTRUE_JWT_SECRET', '-e', 'GOTRUE_JWT_ADMIN_ROLES=service_role',
      '-e', 'GOTRUE_JWT_AUD=authenticated', '-e', 'GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated',
      '-e', 'GOTRUE_MAILER_AUTOCONFIRM=true', '-e', 'GOTRUE_EXTERNAL_EMAIL_ENABLED=true', images.auth,
    ])
    run([
      '--network', `container:${db}`,
      '-e', 'PGRST_DB_URI=postgres://authenticator@127.0.0.1:5432/postgres?sslmode=disable',
      '-e', 'PGRST_DB_SCHEMAS=public', '-e', 'PGRST_DB_ANON_ROLE=anon',
      '-e', 'PGRST_JWT_SECRET', '-e', 'PGRST_SERVER_PORT=3000', images.rest,
    ])
    run(['--network', `container:${db}`, images.mailpit])

    const endpoints = [
      `http://127.0.0.1:${authPort}/health`,
      `http://127.0.0.1:${restPort}/public_user_profiles`,
      `${mailpit}/api/v1/messages`,
    ]
    await Promise.all(endpoints.map(async (endpoint) => {
      for (let attempt = 0; attempt < 100; attempt++) {
        const response = await fetch(endpoint, { signal: AbortSignal.timeout(1000) }).catch(() => null)
        await response?.body?.cancel()
        if (response?.ok) return
        await delay(200)
      }
      throw new Error(`Isolated Supabase or Mailpit failed to start: ${new URL(endpoint).pathname}`)
    }))

    const server = createServer((incoming, outgoing) => {
      const path = incoming.url ?? '/'
      const route = path.match(/^\/(auth|rest)\/v1(\/.*)$/)
      if (!route) {
        outgoing.writeHead(404).end()
        return
      }
      const upstream = request({
        host: '127.0.0.1',
        port: route[1] === 'auth' ? authPort : restPort,
        path: route[2],
        method: incoming.method,
        headers: incoming.headers,
      }, (response) => {
        outgoing.writeHead(response.statusCode ?? 502, response.headers)
        response.pipe(outgoing)
      })
      upstream.on('error', () => outgoing.writeHead(502).end())
      incoming.pipe(upstream)
    })
    proxy = server
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    return {
      url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      anonKey: key('anon'),
      serviceKey: key('service_role'),
      mailpit,
      smtp,
    }
  }

  async function stop() {
    if (proxy?.listening) {
      proxy.closeAllConnections()
      await new Promise<void>(resolve => proxy?.close(() => resolve()))
    }
    // Continue cleanup if Docker has already removed any container.
    for (const container of containers.reverse()) {
      try {
        docker(['rm', '-f', container])
      }
      catch {
        // The run containers were created with --rm.
      }
    }
    if (createdNetwork) docker(['network', 'rm', network])
  }

  return { start, stop, sql }
}
