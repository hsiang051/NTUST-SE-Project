import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll } from 'vitest'
import { isolatedDatabase, missingMigrations } from '../after-sales/after-sales-db.fixture'

export function quote(value: string) {
  return "'" + value.replaceAll("'", "''") + "'"
}

export function service(statement: string) {
  return 'SET ROLE service_role;\n' + statement
}

export function browser(statement: string, actor?: string) {
  if (!actor) return 'SET ROLE anon;\n' + statement
  return `SET ROLE authenticated;
    SET request.jwt.claim.sub = ${quote(actor)};
    SET request.jwt.claims = ${quote(JSON.stringify({ sub: actor, role: 'authenticated' }))};
    ${statement}`
}

export function databaseBaseline(lastMigration = 11) {
  const [firstMissing] = missingMigrations(lastMigration)
  const last = firstMissing === undefined ? lastMigration : Number(firstMissing) - 1
  // Run against the available official prefix so missing contracts produce a database RED.
  // The platform suite independently requires the exact complete sequence.
  const db = isolatedDatabase(last)
  beforeAll(db.start, 220_000)
  afterAll(db.stop, 15_000)

  function member({ role = 'MEMBER', active = true, verified = true, deleted = false }:
  { role?: 'MEMBER' | 'ADMIN', active?: boolean, verified?: boolean, deleted?: boolean } = {}) {
    const id = randomUUID()
    db.sql(`INSERT INTO public.users (id, email, nickname, role, is_active, is_email_verified, deleted_at)
      VALUES ('${id}', ${deleted ? 'NULL' : quote(id + '@example.invalid')},
        ${quote(deleted ? '已刪除使用者' : '合成會員')}, '${role}', ${active}, ${verified},
        ${deleted ? 'clock_timestamp()' : 'NULL'});`)
    return id
  }

  function listing(sellerId: string, status = 'ACTIVE') {
    const bookId = randomUUID()
    const listingId = randomUUID()
    const path = `listing_photo/${sellerId}/${randomUUID()}.jpg`
    db.sql(`BEGIN;
      INSERT INTO public.books (id, title, author, category)
      VALUES ('${bookId}', '合成書名', '合成作者', 'OTHER');
      INSERT INTO public.listings (id, book_id, seller_id, price, condition_description, photo_declaration, status)
      VALUES ('${listingId}', '${bookId}', '${sellerId}', 100, '合成書況', true, ${quote(status)});
      INSERT INTO public.listing_photos (listing_id, position, storage_path)
      VALUES ('${listingId}', 1, ${quote(path)});
      COMMIT;`)
    return { bookId, listingId, path }
  }

  function checkout(buyer: string, listingId: string) {
    return `public.create_order_atomic(
      '${buyer}', '${listingId}', 'HOME_DELIVERY', '合成收件人', '0123456789', '合成地址'
    )`
  }

  function checkoutId(buyer: string, listingId: string) {
    return db.sql(service(`SELECT id FROM ${checkout(buyer, listingId)};`))
  }

  return { ...db, member, listing, checkout, checkoutId }
}
