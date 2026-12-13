/**
 * [FR-028][BR-012][NFR-006][INT-ADM-06] Limits, concurrent updates, audit ordering and rollback.
 * [FR-015][FR-018][FR-019][BR-012][INT-ADM-06] Shipment, confirmation and review deadline snapshots.
 */
import { randomUUID } from 'node:crypto'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { databaseBaseline, quote, service } from '../shared-infra/database-baseline.fixture'

const db = databaseBaseline()
const kinds = ['ship', 'confirm', 'review'] as const
type DeadlineKind = typeof kinds[number]
const defaults: Record<DeadlineKind, number> = { ship: 72, confirm: 72, review: 336 }

interface DeadlineAudit {
  id: string
  operatorId: string
  actionType: string
  targetEntity: string
  targetId: string
  createdAt: string
  previousState: { kind: DeadlineKind, hours: number }
  newState: { kind: DeadlineKind, hours: number }
}

function update(actor: string, kind: DeadlineKind, hours: number) {
  return `SELECT * FROM public.update_deadline_hours('${actor}', '${kind}', ${hours});`
}

function settings() {
  return db.sql('SELECT ship_deadline_hours, confirm_deadline_hours, review_deadline_hours FROM public.system_settings;')
}

function auditPage(actor: string): DeadlineAudit[] {
  const sql = service(`SELECT public.list_audit_logs_for_admin('${actor}', 1, 50);`)
  return (JSON.parse(db.sql(sql)) as { items: DeadlineAudit[] }).items
}

beforeAll(() => {
  db.sql("SELECT cron.unschedule('process-expired-orders');")
})

beforeEach(() => {
  db.sql('UPDATE public.system_settings SET ship_deadline_hours = 72, confirm_deadline_hours = 72, review_deadline_hours = 336;')
})

describe('[FR-028][BR-012][NFR-006][INT-ADM-06] 設定異動與稽核', () => {
  it('[FR-028][BR-012][NFR-006][INT-ADM-06] 三項設定逐一驗證預設值、上下限、非法值、同值重送及稽核欄位', () => {
    const actor = db.member({ role: 'ADMIN' })
    const settingId = db.sql('SELECT id FROM public.system_settings;')
    expect(settings()).toBe('72|72|336')

    for (const [index, kind] of kinds.entries()) {
      db.sql(service(update(actor, kind, 1)))
      expect(settings().split('|')[index]).toBe('1')
      db.sql(service(update(actor, kind, 720)))
      expect(settings().split('|')[index]).toBe('720')
      const beforeRepeat = db.sql('SELECT to_jsonb(s) FROM public.system_settings s;')
      db.sql(service(update(actor, kind, 720)))
      for (const invalid of [0, 721]) {
        expect(() => db.sql(service(update(actor, kind, invalid)))).toThrow(/VALIDATION_ERROR:INVALID_DEADLINE/)
      }
      expect(() => db.sql(service(update(actor, kind, 1.5)))).toThrow(/42883/)
      expect(db.sql('SELECT to_jsonb(s) FROM public.system_settings s;')).toBe(beforeRepeat)
    }

    const entries = auditPage(actor).filter(entry => entry.operatorId === actor)
    expect(entries).toHaveLength(6)
    for (const entry of entries) {
      expect(entry).toMatchObject({ actionType: 'DEADLINE_SETTING_UPDATE', targetEntity: 'SYSTEM_SETTING', targetId: settingId })
      expect(Number.isFinite(Date.parse(entry.createdAt))).toBe(true)
      expect(entry.previousState.kind).toBe(entry.newState.kind)
    }
    for (const kind of kinds) {
      expect(entries.filter(entry => entry.newState.kind === kind).map(entry => [entry.previousState.hours, entry.newState.hours]))
        .toEqual([[1, 720], [defaults[kind], 1]])
    }
  }, 15_000)

  it('[FR-028][BR-012][NFR-006][INT-ADM-06] 兩位管理員以獨立連線異動不同欄位均保留', async () => {
    const shipAdmin = db.member({ role: 'ADMIN' })
    const confirmAdmin = db.member({ role: 'ADMIN' })

    const [ship, confirm] = await db.contest(update(shipAdmin, 'ship', 2), update(confirmAdmin, 'confirm', 3))
    expect(ship.code).toBe(0)
    expect(confirm.code).toBe(0)
    expect(settings()).toBe('2|3|336')
    const entries = auditPage(shipAdmin).filter(entry => [shipAdmin, confirmAdmin].includes(entry.operatorId))
    expect(entries).toMatchObject([
      { operatorId: confirmAdmin, previousState: { kind: 'confirm', hours: 72 }, newState: { kind: 'confirm', hours: 3 } },
      { operatorId: shipAdmin, previousState: { kind: 'ship', hours: 72 }, newState: { kind: 'ship', hours: 2 } },
    ])
  })

  it('[FR-028][NFR-006][INT-ADM-06] 先開始但後取得鎖的更新使用實際異動與稽核時間', async () => {
    const waitingAdmin = db.member({ role: 'ADMIN' })
    const firstAdmin = db.member({ role: 'ADMIN' })
    let earlierUpdatedAt = ''

    const [holder, waiting] = await db.contest(
      `SELECT id FROM public.users WHERE id = '${waitingAdmin}' FOR UPDATE;`,
      update(waitingAdmin, 'ship', 3),
      async () => {
        // The waiting transaction is already blocked on its account row while this update commits.
        db.sql(service(update(firstAdmin, 'ship', 2)))
        earlierUpdatedAt = db.sql('SELECT updated_at FROM public.system_settings;')
      },
    )

    expect(holder.code).toBe(0)
    expect(waiting.code).toBe(0)
    expect(settings()).toBe('3|72|336')
    expect.soft(db.sql(`SELECT updated_at > ${quote(earlierUpdatedAt)}::timestamptz FROM public.system_settings;`)).toBe('t')

    const entries = auditPage(waitingAdmin).filter(entry => [waitingAdmin, firstAdmin].includes(entry.operatorId))
    expect.soft(entries).toMatchObject([
      { operatorId: waitingAdmin, previousState: { hours: 2 }, newState: { hours: 3 } },
      { operatorId: firstAdmin, previousState: { hours: 72 }, newState: { hours: 2 } },
    ])
  })

  it('[FR-028][NFR-006][INT-ADM-06] 稽核故障後從獨立連線核對設定列與稽核無異動', () => {
    const actor = db.member({ role: 'ADMIN' })
    const readSettings = 'SELECT to_jsonb(s) FROM public.system_settings s;'
    const settingBefore = db.sql(readSettings)
    const auditBefore = auditPage(actor)

    db.sql(`CREATE FUNCTION public.test_reject_deadline_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.action_type = 'DEADLINE_SETTING_UPDATE' THEN
          RAISE EXCEPTION 'TEST_DEADLINE_AUDIT_FAILURE';
        END IF;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER test_reject_deadline_audit BEFORE INSERT ON public.audit_logs
        FOR EACH ROW EXECUTE FUNCTION public.test_reject_deadline_audit();`)
    try {
      expect(() => db.sql(service(update(actor, 'review', 48)))).toThrow(/P0001: TEST_DEADLINE_AUDIT_FAILURE/)
      expect(db.sql(readSettings)).toBe(settingBefore)
      expect(auditPage(actor)).toEqual(auditBefore)
    }
    finally {
      db.sql(`DROP TRIGGER test_reject_deadline_audit ON public.audit_logs;
        DROP FUNCTION public.test_reject_deadline_audit();`)
    }
  })
})

describe('[FR-015][FR-018][FR-019][BR-012][INT-ADM-06] 已開始階段使用原有期限快照', () => {
  it('[FR-015][FR-018][FR-019][BR-012][INT-ADM-06] 下單、取貨、三條完成路徑各保留開始當時的設定', () => {
    const admin = db.member({ role: 'ADMIN' })
    const buyer = db.member()
    const seller = db.member()
    function placeOrder() {
      return db.checkoutId(buyer, db.listing(seller).listingId)
    }

    function shipAndPickUp(id: string) {
      db.sql(service(`SELECT id FROM public.ship_order_atomic('${id}', '${seller}', '宅配', 'STS-ADM-06', clock_timestamp());
        SELECT id FROM public.mark_order_picked_up_atomic('${id}', '${buyer}');`))
    }

    function readOrderDeadlines(id: string) {
      return db.sql(`SELECT
        extract(epoch FROM o.ship_deadline - o.created_at) / 3600 = 72,
        extract(epoch FROM o.ship_deadline - o.created_at) / 3600 = 1,
        CASE WHEN s.picked_up_at IS NULL THEN NULL
          ELSE (extract(epoch FROM o.confirm_deadline - s.picked_up_at) / 3600)::integer
        END
        FROM public.orders o LEFT JOIN public.shipments s ON s.order_id = o.id WHERE o.id = '${id}';`)
    }

    const manual = placeOrder()
    db.sql(service(update(admin, 'ship', 1) + update(admin, 'confirm', 2)))
    const expired = placeOrder()
    shipAndPickUp(manual)
    expect(readOrderDeadlines(manual)).toBe('t|f|2')
    expect(readOrderDeadlines(expired)).toBe('f|t|')

    db.sql(service(update(admin, 'confirm', 3) + update(admin, 'review', 4)))
    const adjudicated = placeOrder()
    shipAndPickUp(expired)
    shipAndPickUp(adjudicated)
    expect(readOrderDeadlines(manual)).toBe('t|f|2')
    expect(readOrderDeadlines(expired)).toBe('f|t|3')
    expect(readOrderDeadlines(adjudicated)).toBe('f|t|3')

    db.sql(service(`SELECT id FROM public.confirm_order_receipt_atomic('${manual}', '${buyer}', clock_timestamp());`))
    db.sql(`UPDATE public.orders SET confirm_deadline = clock_timestamp() - interval '1 second' WHERE id = '${expired}';`)
    expect(db.sql(service('SELECT * FROM public.process_expired_orders();'))).toBe('0|1')

    const evidence = `dispute_evidence/${buyer}/${randomUUID()}.jpg`
    const dispute = db.sql(service(`SELECT id FROM public.create_dispute_atomic(
      '${buyer}', '${adjudicated}', '合成書況不符', ARRAY[${quote(evidence)}], clock_timestamp()
    );`))
    db.sql(service(`SELECT id FROM public.adjudicate_dispute_atomic('${admin}', '${dispute}', 'SELLER_FAVORED');`))

    const completedIds = [manual, expired, adjudicated].map(quote).join(',')
    const snapshots = `SELECT o.id, o.updated_at, o.review_deadline, o.status, l.status,
      extract(epoch FROM o.review_deadline - o.updated_at) / 3600 = 4
      FROM public.orders o JOIN public.listings l ON l.id = o.listing_id
      WHERE o.id IN (${completedIds}) ORDER BY o.id;`
    const original = db.sql(snapshots)
    expect(original.split('\n')).toHaveLength(3)
    for (const row of original.split('\n')) expect(row).toMatch(/\|COMPLETED\|SOLD\|t$/)

    db.sql(service(update(admin, 'review', 5)))
    const newer = placeOrder()
    shipAndPickUp(newer)
    db.sql(service(`SELECT id FROM public.confirm_order_receipt_atomic('${newer}', '${buyer}', clock_timestamp());`))
    expect(db.sql(`SELECT extract(epoch FROM review_deadline - updated_at) / 3600 = 5
      FROM public.orders WHERE id = '${newer}';`)).toBe('t')
    expect(db.sql(snapshots)).toBe(original)
  }, 20_000)
})
