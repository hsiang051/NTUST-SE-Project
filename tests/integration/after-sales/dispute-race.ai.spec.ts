/**
 * [FR-015][FR-017][BR-005][BR-006][NFR-002][INT-AFS-04] Real lock competition and expiry behavior.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { isolatedDatabase, missingMigrations } from './after-sales-db.fixture'

const missing = missingMigrations(11)
const db = isolatedDatabase(11)

describe.skipIf(missing.length > 0)('[FR-015][FR-017][BR-005][BR-006][NFR-002][INT-AFS-04] dispute and confirmation contention', () => {
  beforeAll(db.start, 220_000)
  afterAll(db.stop, 15_000)

  it.each([
    { winner: 'confirmation', status: 'COMPLETED', listingStatus: 'SOLD', count: 0 },
    { winner: 'dispute', status: 'DISPUTED', listingStatus: 'LOCKED', count: 1 },
  ])('[FR-015][FR-017][BR-005][BR-006][NFR-002][INT-AFS-04] commits $winner first and rejects the competing RPC', async ({ winner, status, listingStatus, count }) => {
    const { buyerId, orderId, receivedAt } = db.seedOrder('PENDING_CONFIRMATION')
    const path = `dispute_evidence/${buyerId}/${randomUUID()}.jpg`
    const confirm = `SELECT status FROM public.confirm_order_receipt_atomic('${orderId}', '${buyerId}', '${receivedAt}');`
    const dispute = `
      SELECT ruling FROM public.create_dispute_atomic(
        '${buyerId}', '${orderId}', '封面破損', ARRAY['${path}'], '${receivedAt}'
      );
    `
    const [first, second] = await db.contest(...(winner === 'confirmation' ? [confirm, dispute] : [dispute, confirm]) as [string, string])
    expect(first.code).toBe(0)
    expect(first.stdout).toContain(winner === 'confirmation' ? 'COMPLETED' : 'PENDING')
    expect(second.code).not.toBe(0)
    expect(second.stderr).toContain('INVALID_STATE_TRANSITION')
    const state = () => db.sql(`
      SELECT o.status, l.status, count(d.id) FROM public.orders o
      JOIN public.listings l ON l.id = o.listing_id
      LEFT JOIN public.disputes d ON d.order_id = o.id
      WHERE o.id = '${orderId}'
      GROUP BY o.status, l.status;
    `)
    expect(state()).toBe(`${status}|${listingStatus}|${count}`)
    if (winner === 'dispute') {
      db.sql(`
        SELECT pg_sleep(GREATEST(0, extract(epoch FROM confirm_deadline - clock_timestamp()) + 0.1))
        FROM public.orders WHERE id = '${orderId}';
        SELECT * FROM public.process_expired_orders();
      `)
      expect(state()).toBe('DISPUTED|LOCKED|1')
    }
  }, 25_000)
})
