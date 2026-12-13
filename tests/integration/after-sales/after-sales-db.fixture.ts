import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'

const migrationsDirectory = 'supabase/migrations'
const image = 'public.ecr.aws/supabase/postgres:17.12.0.006'
const migrationFiles = readdirSync(migrationsDirectory)

export function missingMigrations(last: number) {
  return Array.from({ length: last + 1 }, (_, index) => String(index).padStart(4, '0'))
    .filter(prefix => !migrationFiles.some(file => file.startsWith(`${prefix}_`) && file.endsWith('.sql')))
}

function migrationSequence(last: number) {
  return Array.from({ length: last + 1 }, (_, index) => {
    const prefix = String(index).padStart(4, '0')
    const matches = migrationFiles.filter(file => file.startsWith(`${prefix}_`) && file.endsWith('.sql'))
    if (matches.length !== 1) throw new Error(`Expected one official migration for ${prefix}; found ${matches.length}`)
    return `${migrationsDirectory}/${matches[0]}`
  })
}

export function isolatedDatabase(lastMigration: number) {
  let container: string | undefined

  function psql(applicationName: string) {
    if (!container) throw new Error('The isolated test database has not started')
    return [
      'exec', '-i', '-e', `PGAPPNAME=${applicationName}`, container,
      'psql', '-XqAt', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose',
    ]
  }

  function sql(input: string) {
    return execFileSync('docker', psql('afs_assertions'), {
      input, encoding: 'utf8', stdio: 'pipe', timeout: 15_000,
    }).trim()
  }

  function session(name: string) {
    const child = spawn('docker', psql(name), { stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let ended = false
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk })
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk })
    child.stdin.on('error', () => {
      // A failed SQL command may close stdin early. The exit code and stderr carry the result.
    })
    const finished = new Promise<{ code: number | null, stdout: string, stderr: string }>((resolve) => {
      child.once('error', (error) => { stderr += error.message })
      child.once('close', (code) => {
        ended = true
        resolve({ code, stdout, stderr })
      })
    })
    return {
      write: (command: string) => child.stdin.write(command),
      end: (command: string) => child.stdin.end(command),
      output: () => stdout,
      ended: () => ended,
      stop: () => {
        if (!ended) child.kill()
      },
      finished,
    }
  }

  async function waitUntil(ready: () => boolean, failure: () => boolean, message: string) {
    for (let attempt = 0; attempt < 80; attempt++) {
      if (ready()) return
      if (failure()) break
      await delay(50)
    }
    throw new Error(message)
  }

  async function waitForSession(ready: () => boolean, connection: ReturnType<typeof session>, message: string) {
    try {
      await waitUntil(ready, connection.ended, message)
    }
    catch (error) {
      if (!connection.ended()) throw error
      const result = await connection.finished
      throw new Error(message + ': ' + result.stderr.trim(), { cause: error })
    }
  }

  async function contest(winnerSql: string, contenderSql: string, whileBlocked?: () => Promise<void>) {
    const first = session('afs_winner')
    let second: ReturnType<typeof session> | undefined
    try {
      first.write(`BEGIN; SET LOCAL ROLE service_role;\n${winnerSql}\n\\echo AFS_LOCK_HELD\n`)
      await waitForSession(() => first.output().includes('AFS_LOCK_HELD'), first, 'The winning RPC did not hold its transaction open')
      second = session('afs_contender')
      second.end(`SET ROLE service_role;\n${contenderSql}\n`)
      await waitForSession(
        () => sql(`
          SELECT EXISTS (
            SELECT FROM pg_stat_activity
            WHERE application_name = 'afs_contender' AND wait_event_type = 'Lock'
              AND EXISTS (
                SELECT FROM pg_stat_activity winner
                WHERE winner.application_name = 'afs_winner'
                  AND winner.pid = ANY(pg_blocking_pids(pg_stat_activity.pid))
              )
          );
        `) === 't',
        second,
        'The competing RPC did not block on the winning transaction',
      )
      await whileBlocked?.()
      first.end('COMMIT;\n')
      return await Promise.all([first.finished, second.finished])
    }
    finally {
      first.stop()
      second?.stop()
    }
  }

  async function whileHolding<T>(lockingSql: string, observe: () => Promise<T>) {
    const holder = session('baseline_lock_holder')
    try {
      holder.write(`BEGIN;\n${lockingSql}\n\\echo BASELINE_LOCK_HELD\n`)
      await waitForSession(() => holder.output().includes('BASELINE_LOCK_HELD'), holder, 'The fixture did not acquire its lock')
      const observation = await observe()
      holder.end('COMMIT;\n')
      const result = await holder.finished
      if (result.code !== 0) throw new Error('The fixture could not release its transaction: ' + result.stderr)
      return observation
    }
    finally {
      holder.stop()
    }
  }

  function start() {
    const migrations = migrationSequence(lastMigration)
    const args = ['run', '--rm', '-d', '--network', 'none', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', image]
    if (lastMigration >= 11) args.push('-c', 'shared_preload_libraries=pg_cron', '-c', 'cron.database_name=postgres')
    container = execFileSync('docker', args, { encoding: 'utf8', timeout: 180_000 }).trim()
    execFileSync('docker', [
      'exec', container, 'sh', '-ec',
      'until pg_isready -q -h 127.0.0.1 -U postgres; do sleep 0.2; done',
    ], { timeout: 30_000 })
    if (lastMigration >= 11) {
      // Match the Supabase CLI bootstrap before applying project migrations as postgres.
      execFileSync('docker', [
        'exec', container, 'psql', '-Xq', '-U', 'supabase_admin', '-d', 'postgres',
        '-v', 'ON_ERROR_STOP=1', '-c', 'CREATE EXTENSION IF NOT EXISTS pg_cron;',
      ], { timeout: 15_000, stdio: 'pipe' })
    }
    for (const file of migrations) sql(readFileSync(file, 'utf8'))
  }

  function stop() {
    if (container) execFileSync('docker', ['rm', '-f', container], { timeout: 10_000 })
  }

  function seedOrder(status: 'COMPLETED' | 'PENDING_CONFIRMATION') {
    const [buyerId, sellerId, outsiderId, bookId, listingId, orderId] = Array.from({ length: 6 }, () => randomUUID())
    const listingStatus = status === 'COMPLETED' ? 'SOLD' : 'LOCKED'
    const receivedAt = sql(`
      BEGIN;
      INSERT INTO public.users (id, email, nickname, is_email_verified)
      VALUES ('${buyerId}', '${buyerId}@example.invalid', '測試買家', true),
             ('${sellerId}', '${sellerId}@example.invalid', '測試賣家', true),
             ('${outsiderId}', '${outsiderId}@example.invalid', '測試會員', true);
      INSERT INTO public.books (id, title, author, category)
      VALUES ('${bookId}', '測試書目', '合成作者', 'OTHER');
      INSERT INTO public.listings (id, book_id, seller_id, price, condition_description, photo_declaration, status)
      VALUES ('${listingId}', '${bookId}', '${sellerId}', 100, '合成書況', true, '${listingStatus}');
      INSERT INTO public.orders (
        id, listing_id, buyer_id, seller_id, closing_price, snapshot_book_title, snapshot_book_author,
        snapshot_book_category, snapshot_condition, status, delivery_type, recipient_name, recipient_phone,
        recipient_address, ship_deadline, confirm_deadline, review_deadline
      ) VALUES (
        '${orderId}', '${listingId}', '${buyerId}', '${sellerId}', 100, '測試書目', '合成作者', 'OTHER',
        '合成書況', '${status}', 'HOME_DELIVERY', '測試收件人', '0000000000', '合成地址',
        clock_timestamp() - interval '1 day', clock_timestamp() + interval '8 seconds',
        ${status === 'COMPLETED' ? "clock_timestamp() + interval '1 day'" : 'NULL'}
      );
      COMMIT;
      SELECT clock_timestamp();
    `)
    return { buyerId, sellerId, outsiderId, orderId, listingId, receivedAt }
  }

  return { sql, contest, whileHolding, seedOrder, start, stop }
}
