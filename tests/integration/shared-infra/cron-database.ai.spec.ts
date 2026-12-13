/**
 * [FR-015][FR-016][BR-003][BR-005][BR-013][INT-INF-01] Real pg_cron timing and transitions.
 * [BR-003][BR-005][NFR-002][INT-INF-02] Batch rollback and idempotency.
 */
import { setTimeout as delay } from 'node:timers/promises'
import { describe, expect, it } from 'vitest'
import { databaseBaseline } from './database-baseline.fixture'

const db = databaseBaseline()

function scenario() {
  const buyer = db.member()
  const seller = db.member()
  const preparing = () => {
    const { listingId } = db.listing(seller)
    return { listingId, id: db.checkoutId(buyer, listingId) }
  }
  return { ship: preparing(), confirm: preparing(), prepare: preparing }
}

describe('[FR-015][FR-016][BR-003][BR-005][BR-013][INT-INF-01] 真實 pg_cron 排程', () => {
  it('[FR-015][FR-016][BR-003][BR-005][BR-013][INT-INF-01] 30 秒排程於期限內完成，保留未到期及爭議訂單', async () => {
    expect(db.sql(`SELECT active, schedule FROM cron.job WHERE jobname = 'process-expired-orders';`))
      .toBe('t|30 seconds')
    const { ship, confirm, prepare } = scenario()
    const heldShip = prepare()
    const heldConfirm = prepare()
    const control = prepare()
    const disputed = prepare()
    db.sql(`BEGIN;
      UPDATE public.orders SET ship_deadline = clock_timestamp() + interval '6 seconds' WHERE id IN ('${ship.id}', '${heldShip.id}');
      UPDATE public.orders SET status = 'PENDING_CONFIRMATION',
        confirm_deadline = clock_timestamp() + interval '6 seconds' WHERE id IN ('${confirm.id}', '${heldConfirm.id}');
      UPDATE public.orders SET status = 'DISPUTED',
        confirm_deadline = clock_timestamp() - interval '1 hour' WHERE id = '${disputed.id}';
      COMMIT;`)

    const results = new Map<string, { status: string, listingStatus: string, reviewDeadline: boolean, elapsed: number }>()
    const startedAt = Date.now()
    const targets = [ship, confirm, heldShip, heldConfirm]
    async function observeUntil(count: number) {
      while (Date.now() - startedAt < 66_000 && results.size < count) {
        const rows = db.sql(`SELECT o.id, o.status, l.status, o.review_deadline IS NOT NULL,
            extract(epoch FROM clock_timestamp() - CASE
              WHEN o.id IN ('${ship.id}', '${heldShip.id}') THEN o.ship_deadline ELSE o.confirm_deadline END)
          FROM public.orders o JOIN public.listings l ON l.id = o.listing_id
          WHERE o.id IN (${targets.map(({ id }) => "'" + id + "'").join(',')})
            AND o.status IN ('CANCELLED', 'COMPLETED');`)
        for (const row of rows.split('\n').filter(Boolean)) {
          const [id, status, listingStatus, reviewDeadline, elapsed] = row.split('|') as [string, string, string, string, string]
          if (!results.has(id)) results.set(id, { status, listingStatus, reviewDeadline: reviewDeadline === 't', elapsed: Number(elapsed) })
        }
        if (results.size < count) await delay(150)
      }
    }

    await db.whileHolding(
      `SELECT id FROM public.orders WHERE id IN ('${heldShip.id}', '${heldConfirm.id}') ORDER BY id FOR UPDATE;`,
      async () => {
        expect(db.sql(`SELECT status FROM public.orders WHERE id IN ('${ship.id}', '${confirm.id}') ORDER BY status;`))
          .toBe('PENDING_CONFIRMATION\nPENDING_SHIPMENT')
        await observeUntil(2)
        expect([...results.keys()].sort()).toEqual([ship.id, confirm.id].sort())
      },
    )
    await observeUntil(4)

    for (const order of [ship, heldShip])
      expect(results.get(order.id)).toMatchObject({ status: 'CANCELLED', listingStatus: 'INACTIVE', reviewDeadline: false })
    for (const order of [confirm, heldConfirm])
      expect(results.get(order.id)).toMatchObject({ status: 'COMPLETED', listingStatus: 'SOLD', reviewDeadline: true })

    for (const result of results.values()) {
      expect(result.elapsed).toBeGreaterThanOrEqual(0)
      expect(result.elapsed).toBeLessThanOrEqual(60)
    }
    expect(db.sql(`SELECT EXISTS (
        SELECT 1 FROM cron.job_run_details r JOIN cron.job j ON j.jobid = r.jobid
        WHERE j.jobname = 'process-expired-orders' AND r.status = 'succeeded'
      ), (SELECT status FROM public.orders WHERE id = '${control.id}'),
         (SELECT status FROM public.orders WHERE id = '${disputed.id}');`))
      .toBe('t|PENDING_SHIPMENT|DISPUTED')
  }, 80_000)
})

describe('[BR-003][BR-005][NFR-002][INT-INF-02] 到期批次的交易邊界', () => {
  it('[BR-003][BR-005][NFR-002][INT-INF-02] 逾期批次失敗全部回滾，修正後重跑不重複異動', () => {
    const { ship, confirm } = scenario()
    expect(db.sql(`BEGIN;
      UPDATE public.orders SET ship_deadline = clock_timestamp() - interval '1 second' WHERE id = '${ship.id}';
      UPDATE public.orders SET status = 'PENDING_CONFIRMATION',
        confirm_deadline = clock_timestamp() - interval '1 second' WHERE id = '${confirm.id}';
      UPDATE public.listings SET status = 'ACTIVE' WHERE id = '${confirm.listingId}';
      DO $$
      BEGIN
        PERFORM public.process_expired_orders();
        RAISE EXCEPTION 'TEST_EXPECTED_LISTING_NOT_LOCKED';
      EXCEPTION WHEN raise_exception THEN
        IF SQLERRM <> 'INTERNAL_ERROR:LISTING_NOT_LOCKED' THEN RAISE; END IF;
      END;
      $$;
      SELECT (SELECT status FROM public.orders WHERE id = '${ship.id}'),
        (SELECT status FROM public.listings WHERE id = '${ship.listingId}'),
        (SELECT status FROM public.orders WHERE id = '${confirm.id}'),
        (SELECT review_deadline IS NULL FROM public.orders WHERE id = '${confirm.id}');
      UPDATE public.listings SET status = 'LOCKED' WHERE id = '${confirm.listingId}';
      SELECT * FROM public.process_expired_orders();
      SELECT * FROM public.process_expired_orders();
      ROLLBACK;`)).toBe('PENDING_SHIPMENT|LOCKED|PENDING_CONFIRMATION|t\n1|1\n0|0')
  })
})
