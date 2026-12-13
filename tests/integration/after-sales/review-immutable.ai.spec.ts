/**
 * [FR-019][BR-009][NFR-005][INT-AFS-02] Real PostgreSQL concurrency, privileges and review immutability.
 * Applies only the repository's official migrations in an isolated Docker database.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { isolatedDatabase, missingMigrations } from './after-sales-db.fixture'

const missing = missingMigrations(9)
const db = isolatedDatabase(9)

describe.skipIf(missing.length > 0)('[FR-019][BR-009][NFR-005][INT-AFS-02] real review transactions', () => {
  beforeAll(db.start, 220_000)
  afterAll(db.stop, 15_000)

  it('[FR-019][BR-009][NFR-005][INT-AFS-02] serializes duplicate buyer submissions and protects both ratings', async () => {
    const { buyerId, sellerId, outsiderId, orderId, receivedAt } = db.seedOrder('COMPLETED')
    const submit = (actorId: string, rating: number) => `
      SELECT rating FROM public.submit_review_atomic(
        '${orderId}', '${actorId}', ${rating}::smallint, '${receivedAt}', '測試評語'
      );
    `
    const [first, duplicate] = await db.contest(submit(buyerId, 5), submit(buyerId, 1))
    expect(first.code).toBe(0)
    expect(first.stdout).toContain('5')
    expect(duplicate.code).not.toBe(0)
    expect(duplicate.stderr).toMatch(/CONFLICT:ALREADY_REVIEWED|23505/)
    expect(db.sql(`SET ROLE service_role; ${submit(sellerId, 4)}`)).toBe('4')
    expect(() => db.sql(`SET ROLE service_role; ${submit(outsiderId, 3)}`)).toThrow(/FORBIDDEN/)
    expect(() => db.sql(`SET ROLE authenticated; ${submit(buyerId, 3)}`)).toThrow(/42501/)

    const persisted = () => db.sql(`
      SELECT reviewer_id, reviewee_id, rating, average_rating
      FROM public.reviews JOIN public.users ON users.id = reviews.reviewee_id
      WHERE order_id = '${orderId}' ORDER BY rating DESC;
    `)
    const expected = `${buyerId}|${sellerId}|5|5.0\n${sellerId}|${buyerId}|4|4.0`
    expect(persisted()).toBe(expected)
    expect(db.sql(`
      SET ROLE anon;
      SELECT reviewee_id, rating FROM public.public_reviews
      WHERE reviewee_id IN ('${buyerId}', '${sellerId}') ORDER BY rating DESC;
    `)).toBe(`${sellerId}|5\n${buyerId}|4`)
    expect(db.sql(`
      SELECT pg_get_constraintdef(oid) FROM pg_constraint
      WHERE conrelid = 'public.reviews'::regclass AND contype = 'u';
    `)).toContain('UNIQUE (order_id, reviewer_id)')
    expect(db.sql(`
      SELECT tgname FROM pg_trigger
      WHERE tgrelid = 'public.reviews'::regclass AND NOT tgisinternal;
    `)).toContain('trg_reviews_immutable')

    expect(() => db.sql(`BEGIN; UPDATE public.reviews SET rating = 1 WHERE order_id = '${orderId}'; ROLLBACK;`)).toThrow(/immutable/i)
    expect(() => db.sql(`BEGIN; DELETE FROM public.reviews WHERE order_id = '${orderId}'; ROLLBACK;`)).toThrow(/immutable/i)
    expect(persisted()).toBe(expected)
  }, 20_000)
})
