/**
 * [BR-003][BR-005][NFR-002][INT-INF-02] Independent concurrent expiry workers and idempotency.
 * [BR-003][BR-005][BR-013][INT-INF-02] Rollback for missing settings and a mismatched listing.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { databaseBaseline, service } from './database-baseline.fixture'

const db = databaseBaseline()

beforeAll(() => {
  // These scenarios invoke the real job manually and own their isolated database.
  db.sql("SELECT cron.unschedule('process-expired-orders');")
})

function prepareExpiredOrders() {
  const seller = db.member()
  const buyer = db.member()
  const shipListing = db.listing(seller).listingId
  const confirmListing = db.listing(seller).listingId
  const ship = db.checkoutId(buyer, shipListing)
  const confirm = db.checkoutId(buyer, confirmListing)
  db.sql(`BEGIN;
    UPDATE public.orders SET ship_deadline = clock_timestamp() - interval '1 minute' WHERE id = '${ship}';
    UPDATE public.orders SET status = 'PENDING_CONFIRMATION',
      confirm_deadline = clock_timestamp() - interval '1 minute' WHERE id = '${confirm}';
    COMMIT;`)

  function state() {
    return db.sql(`SELECT o.id, o.status, o.updated_at, o.review_deadline,
        l.id, l.status, l.updated_at
      FROM public.orders o JOIN public.listings l ON l.id = o.listing_id
      WHERE o.id IN ('${ship}', '${confirm}') ORDER BY o.id;`)
  }

  return { ship, confirm, shipListing, confirmListing, state }
}

describe('[BR-003][BR-005][NFR-002][INT-INF-02] 並行的到期批次', () => {
  it('[BR-003][BR-005][NFR-002][INT-INF-02] 兩個獨立 session 同時執行只處理一次，再執行回傳零', async () => {
    const order = prepareExpiredOrders()
    db.sql(`CREATE TABLE public.test_expiry_first_worker (
      pid integer, cancelled integer, completed integer
    );
    GRANT INSERT ON public.test_expiry_first_worker TO service_role;
    CREATE FUNCTION public.test_pause_expiry_first_worker() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF current_setting('application_name') = 'test_expiry_worker_one' THEN
          PERFORM pg_advisory_xact_lock(65, 2);
        END IF;
        RETURN NEW;
      END;
      $$;
    CREATE TRIGGER test_pause_expiry_first_worker BEFORE UPDATE OF status ON public.orders
      FOR EACH ROW WHEN (NEW.status = 'CANCELLED')
      EXECUTE FUNCTION public.test_pause_expiry_first_worker();`)

    let firstWorker: Promise<void> | undefined
    const second = await db.whileHolding('SELECT pg_advisory_xact_lock(65, 2);', async () => {
      firstWorker = db.whileHolding(`SET LOCAL ROLE service_role;
        SET LOCAL application_name = 'test_expiry_worker_one';
        INSERT INTO public.test_expiry_first_worker
        SELECT pg_backend_pid(), auto_cancelled_count, auto_completed_count
        FROM public.process_expired_orders();`, async () => {})
      void firstWorker.catch(() => {})
      // The first RPC is still executing and already owns the expired shipment row lock.
      await vi.waitFor(() => {
        expect(db.sql(`SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity
          WHERE application_name = 'test_expiry_worker_one' AND wait_event = 'advisory'
        );`)).toBe('t')
      }, { timeout: 3_000 })
      return db.sql(service('SELECT pg_backend_pid(), auto_cancelled_count, auto_completed_count FROM public.process_expired_orders();'))
    })
    await firstWorker
    const [firstPid, firstCancelled, firstCompleted] = db.sql(
      'SELECT pid, cancelled, completed FROM public.test_expiry_first_worker;',
    ).split('|').map(Number) as [number, number, number]
    const [secondPid, secondCancelled, secondCompleted] = second.split('|').map(Number) as [number, number, number]
    expect(firstPid).not.toBe(secondPid)
    expect([firstCancelled, firstCompleted]).toEqual([1, 0])
    expect([secondCancelled, secondCompleted]).toEqual([0, 1])
    expect([firstCancelled + secondCancelled, firstCompleted + secondCompleted]).toEqual([1, 1])

    const state = order.state()
    expect(state.split('\n')).toHaveLength(2)
    expect(state).toContain(`${order.ship}|CANCELLED|`)
    expect(state).toContain(`|${order.shipListing}|INACTIVE|`)
    expect(state).toContain(`${order.confirm}|COMPLETED|`)
    expect(state).toContain(`|${order.confirmListing}|SOLD|`)
    expect(db.sql(`SELECT
      (SELECT review_deadline IS NULL FROM public.orders WHERE id = '${order.ship}'),
      (SELECT review_deadline IS NOT NULL FROM public.orders WHERE id = '${order.confirm}');`)).toBe('t|t')
    expect(db.sql(service('SELECT * FROM public.process_expired_orders();'))).toBe('0|0')
    expect(order.state()).toBe(state)
  })
})

describe('[BR-003][BR-005][BR-013][INT-INF-02] 故障批次整體回滾', () => {
  it.each([
    { fault: '設定列缺失', code: 'DEADLINE_SETTINGS_MISSING' },
    { fault: '確認訂單的刊登非 LOCKED', code: 'LISTING_NOT_LOCKED' },
  ])('[BR-003][BR-005][BR-013][INT-INF-02] $fault 時新連線讀到故障前的狀態、時間及評價期限', ({ code }) => {
    const order = prepareExpiredOrders()
    const settingId = db.sql('SELECT id FROM public.system_settings;')
    if (code === 'DEADLINE_SETTINGS_MISSING') {
      db.sql('DELETE FROM public.system_settings;')
    }
    else {
      db.sql(`UPDATE public.listings SET status = 'ACTIVE' WHERE id = '${order.confirmListing}';`)
    }

    const original = order.state()
    expect(original).toContain(`${order.ship}|PENDING_SHIPMENT|`)
    expect(original).toContain(`${order.confirm}|PENDING_CONFIRMATION|`)
    try {
      // The manually triggered RPC fails in one connection and is verified in another.
      expect(() => db.sql(service('SELECT * FROM public.process_expired_orders();')))
        .toThrow(`P0001: INTERNAL_ERROR:${code}`)
      expect(order.state()).toBe(original)
      expect(db.sql(`SELECT count(*) FROM public.orders WHERE id IN ('${order.ship}', '${order.confirm}')
        AND review_deadline IS NOT NULL;`)).toBe('0')
    }
    finally {
      if (code === 'DEADLINE_SETTINGS_MISSING') {
        db.sql(`INSERT INTO public.system_settings (id) VALUES ('${settingId}');`)
      }
      db.sql(`UPDATE public.orders SET ship_deadline = clock_timestamp() + interval '1 hour' WHERE id = '${order.ship}';
        UPDATE public.orders SET confirm_deadline = clock_timestamp() + interval '1 hour' WHERE id = '${order.confirm}';`)
    }
  })
})
