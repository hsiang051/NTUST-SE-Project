/**
 * [NFR-005][NFR-006][INT-ADM-01] Restricted and immutable audit history.
 * [FR-020][NFR-006][INT-ADM-02] Account administration, audit and idempotency.
 * [FR-020][FR-021][BR-002][INT-ADM-03] Suspension and delisting versus checkout.
 * [FR-022][NFR-006][NFR-009][INT-ADM-04] Audited PII access with locked role revalidation.
 * [FR-028][BR-012][NFR-006][INT-ADM-06] Deadline snapshots and atomic audit failure.
 */
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { browser, databaseBaseline, service } from '../shared-infra/database-baseline.fixture'

const db = databaseBaseline()

const rejectAuditWrites = `
  CREATE FUNCTION pg_temp.reject_baseline_audit_write() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'TEST_AUDIT_WRITE_FAILURE';
  END;
  $$;
  CREATE TRIGGER test_reject_baseline_audit_write BEFORE INSERT ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_baseline_audit_write();
`

function readPii(admin: string, order: string, dispute?: string) {
  const context = dispute ? `'DISPUTE', '${dispute}'` : "'ORDER', NULL"
  return `SELECT row_to_json(pii) FROM public.read_order_recipient_pii_for_admin('${admin}', '${order}', ${context}) pii;`
}

describe('[NFR-005][NFR-006][INT-ADM-01] 稽核的讀取與不可變性', () => {
  it('[NFR-005][NFR-006][INT-ADM-01] 僅有效管理員經專用 RPC 查閱，資料表不可直接改寫', () => {
    const admin = db.member({ role: 'ADMIN' })
    const suspended = db.member({ role: 'ADMIN', active: false })
    const ordinary = db.member()
    db.sql(service(`SELECT public.append_audit_log('${admin}', 'USER_SUSPEND', 'USER', '${ordinary}',
      '{"isActive":true}', '{"isActive":false}', NULL);`))
    const rpc = (actor: string, page = 1) =>
      `SELECT public.list_audit_logs_for_admin('${actor}', ${page}, 20);`
    const page = JSON.parse(db.sql(service(rpc(admin))))
    expect(page.total).toBe(1)
    expect(page.items).toMatchObject([{ operatorId: admin, actionType: 'USER_SUSPEND', targetId: ordinary }])
    expect(JSON.parse(db.sql(service(rpc(admin, 2147483647))))).toEqual({ items: [], total: 1 })
    for (const actor of [ordinary, suspended]) expect(() => db.sql(service(rpc(actor)))).toThrow(/FORBIDDEN/)
    expect(() => db.sql(browser(rpc(admin), admin))).toThrow(/42501/)
    expect(() => db.sql(browser('SELECT id FROM public.audit_logs;', admin))).toThrow(/42501/)
    for (const change of [
      'UPDATE public.audit_logs SET note = NULL;',
      'DELETE FROM public.audit_logs;',
      'TRUNCATE public.audit_logs;',
    ]) {
      expect(() => db.sql(service(change))).toThrow(/42501/)
    }
    expect(() => db.sql("UPDATE public.audit_logs SET note = '改寫';")).toThrow(/immutable/)
    expect(() => db.sql('DELETE FROM public.audit_logs;')).toThrow(/immutable/)
  })
})

describe('[FR-020][NFR-006][INT-ADM-02] 停用、恢復及角色指定', () => {
  it('[FR-020][NFR-006][INT-ADM-02] 重送不重複稽核，恢復不重上架，刪除目標不可恢復', () => {
    const admin = db.member({ role: 'ADMIN' })
    const target = db.member()
    const deleted = db.member({ active: false, deleted: true })
    const listing = db.listing(target)
    const locked = db.listing(target, 'LOCKED')
    const suspend = `SELECT id, is_active FROM public.set_user_active_status('${admin}', '${target}', false);`
    const restore = `SELECT id, is_active FROM public.set_user_active_status('${admin}', '${target}', true);`
    const grant = `SELECT public.grant_user_admin('${admin}', '${target}');`

    for (let attempt = 0; attempt < 2; attempt++) expect(db.sql(service(suspend))).toBe(`${target}|f`)
    expect(db.sql(`SELECT status FROM public.listings WHERE id = '${listing.listingId}';`)).toBe('INACTIVE')
    expect(db.sql(`SELECT status FROM public.listings WHERE id = '${locked.listingId}';`)).toBe('LOCKED')
    for (let attempt = 0; attempt < 2; attempt++) expect(db.sql(service(restore))).toBe(`${target}|t`)
    for (let attempt = 0; attempt < 2; attempt++) db.sql(service(grant))
    expect(() => db.sql(service(`SELECT public.set_user_active_status('${admin}', '${deleted}', true);`))).toThrow(/NOT_FOUND/)
    expect(db.sql(`SELECT role FROM public.users WHERE id = '${target}';`)).toBe('ADMIN')
    expect(db.sql(`SELECT status FROM public.listings WHERE id = '${listing.listingId}';`)).toBe('INACTIVE')
    expect(db.sql(`SELECT action_type FROM public.audit_logs WHERE target_id = '${target}' ORDER BY action_type;`))
      .toBe('USER_ADMIN_GRANT\nUSER_RESTORE\nUSER_SUSPEND')
  })
})

describe('[FR-020][FR-021][BR-002][INT-ADM-03] 管理異動與下單的鎖定順序', () => {
  it.each([
    { operation: 'suspend', first: 'management' },
    { operation: 'suspend', first: 'checkout' },
    { operation: 'delist', first: 'management' },
    { operation: 'delist', first: 'checkout' },
  ])('[FR-020][FR-021][BR-002][INT-ADM-03] $operation 與下單競爭，由 $first 先取得鎖', async ({ operation, first }) => {
    const seller = db.member()
    const buyer = db.member()
    const admin = db.member({ role: 'ADMIN' })
    const { listingId } = db.listing(seller)
    const management = operation === 'suspend'
      ? `SELECT id FROM public.set_user_active_status('${admin}', '${seller}', false);`
      : `SELECT public.listing_force_delist('${admin}', '${listingId}');`
    const checkout = `SELECT id FROM ${db.checkout(buyer, listingId)};`
    const [winner, contender] = await db.contest(...(first === 'management'
      ? [management, checkout] as const
      : [checkout, management] as const))
    const purchaseSucceeded = first === 'checkout'

    expect(winner.code).toBe(0)
    if (purchaseSucceeded && operation === 'suspend') {
      expect(contender.code).toBe(0)
    }
    else {
      expect(contender.code).not.toBe(0)
      expect(contender.stderr).toContain('INVALID_STATE_TRANSITION')
    }
    expect(db.sql(`SELECT l.status, count(o.id) FROM public.listings l
      LEFT JOIN public.orders o ON l.id = o.listing_id
      WHERE l.id = '${listingId}' GROUP BY l.status;`))
      .toBe(purchaseSucceeded ? 'LOCKED|1' : 'INACTIVE|0')
    expect(db.sql(`SELECT count(*) FROM public.audit_logs WHERE operator_id = '${admin}'
      AND action_type IN ('USER_SUSPEND', 'LISTING_FORCE_DELIST');`))
      .toBe(purchaseSucceeded && operation === 'delist' ? '0' : '1')
  })
})

describe('[FR-022][NFR-006][NFR-009][INT-ADM-04] 管理員個資查閱交易', () => {
  function setup() {
    const buyer = db.member()
    const seller = db.member()
    const admin = db.member({ role: 'ADMIN' })
    const listing = db.listing(seller)
    return { admin, buyer, order: db.checkoutId(buyer, listing.listingId) }
  }

  it('[FR-022][NFR-006][NFR-009][INT-ADM-04] 每次有效查閱僅含必要欄位並追加情境稽核', () => {
    const { admin, buyer, order } = setup()
    const dispute = randomUUID()
    db.sql(`INSERT INTO public.disputes (id, order_id, initiator_id, buyer_description, buyer_evidence_paths)
      VALUES ('${dispute}', '${order}', '${buyer}', '合成說明', ARRAY['dispute_evidence/${buyer}/${randomUUID()}.jpg']);`)
    const expected = {
      delivery_type: 'HOME_DELIVERY', recipient_name: '合成收件人', recipient_phone: '0123456789',
      recipient_address: '合成地址', store_chain: null, store_name: null,
    }
    expect(JSON.parse(db.sql(service(readPii(admin, order))))).toEqual(expected)
    expect(JSON.parse(db.sql(service(readPii(admin, order, dispute))))).toEqual(expected)
    expect(() => db.sql(service(readPii(admin, order, randomUUID())))).toThrow(/NOT_FOUND/)
    expect(db.sql(`SELECT note, previous_state IS NULL, new_state IS NULL FROM public.audit_logs
      WHERE action_type = 'RECIPIENT_PII_VIEW' AND target_id = '${order}' AND target_entity = 'ORDER'
        AND operator_id = '${admin}' ORDER BY created_at;`)).toBe(`ORDER|t|t\nDISPUTE:${dispute}|t|t`)
  })

  it('[NFR-006][NFR-009][INT-ADM-04] 停用先搶到帳號鎖時查閱拒絕且不記成功稽核', async () => {
    const { admin, order } = setup()
    const operator = db.member({ role: 'ADMIN' })
    const [winner, contender] = await db.contest(
      `SELECT id FROM public.set_user_active_status('${operator}', '${admin}', false);`,
      readPii(admin, order),
    )
    expect(winner.code).toBe(0)
    expect(contender.code).not.toBe(0)
    expect(contender.stderr).toContain('FORBIDDEN')
    expect(contender.stdout).not.toContain('0123456789')
    expect(db.sql(`SELECT count(*) FROM public.audit_logs WHERE action_type = 'RECIPIENT_PII_VIEW' AND target_id = '${order}';`)).toBe('0')
  })

  it('[NFR-006][NFR-009][INT-ADM-04] 稽核寫入故障時不回傳個資', () => {
    const { admin, order } = setup()
    expect(db.sql(`BEGIN;
      ${rejectAuditWrites}
      SET LOCAL ROLE service_role;
      DO $$
      BEGIN
        ${readPii(admin, order).replace(/^SELECT /, 'PERFORM ')}
        RAISE EXCEPTION 'TEST_EXPECTED_AUDIT_WRITE_FAILURE';
      EXCEPTION WHEN raise_exception THEN
        IF SQLERRM <> 'TEST_AUDIT_WRITE_FAILURE' THEN RAISE; END IF;
      END;
      $$;
      RESET ROLE;
      SELECT count(*) FROM public.audit_logs WHERE action_type = 'RECIPIENT_PII_VIEW' AND target_id = '${order}';
      ROLLBACK;`)).toBe('0')
  })
})

describe('[FR-028][BR-012][NFR-006][INT-ADM-06] 期限設定與交易快照', () => {
  it('[FR-028][BR-012][NFR-006][INT-ADM-06] 合法邊界、同值重送、階段快照與稽核故障回滾', () => {
    const admin = db.member({ role: 'ADMIN' })
    const seller = db.member()
    const buyer = db.member()
    const initial = db.checkoutId(buyer, db.listing(seller).listingId)
    const update = (kind: string, hours: number) => `SELECT public.update_deadline_hours('${admin}', '${kind}', ${hours});`
    expect(() => db.sql(service(update('ship', 0)))).toThrow(/VALIDATION_ERROR/)
    expect(() => db.sql(service(update('ship', 721)))).toThrow(/VALIDATION_ERROR/)
    db.sql(service(update('ship', 1)))
    db.sql(service(update('ship', 1)))
    db.sql(service(update('confirm', 720)))
    const after = db.checkoutId(buyer, db.listing(seller).listingId)
    expect(db.sql(`SELECT extract(epoch FROM ship_deadline - created_at)::integer / 3600
      FROM public.orders WHERE id IN ('${initial}', '${after}') ORDER BY created_at;`)).toBe('72\n1')
    expect(db.sql(`BEGIN;
      ${rejectAuditWrites}
      SET LOCAL ROLE service_role;
      DO $$
      BEGIN
        ${update('ship', 2).replace(/^SELECT /, 'PERFORM ')}
        RAISE EXCEPTION 'TEST_EXPECTED_AUDIT_WRITE_FAILURE';
      EXCEPTION WHEN raise_exception THEN
        IF SQLERRM <> 'TEST_AUDIT_WRITE_FAILURE' THEN RAISE; END IF;
      END;
      $$;
      RESET ROLE;
      SELECT ship_deadline_hours, confirm_deadline_hours,
        (SELECT count(*) FROM public.audit_logs WHERE action_type = 'DEADLINE_SETTING_UPDATE' AND operator_id = '${admin}')
      FROM public.system_settings;
      ROLLBACK;`)).toBe('1|720|2')
  })
})
