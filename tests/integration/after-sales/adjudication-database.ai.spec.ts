/**
 * [FR-018][FR-023][BR-008][NFR-002][NFR-006][INT-ADM-05] Concurrent rulings and rollback.
 * [FR-017][FR-018][NFR-005][INT-AFS-03] Participants and evidence ownership at the database boundary.
 */
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { browser, databaseBaseline, service } from '../shared-infra/database-baseline.fixture'

const db = databaseBaseline()

function pendingDispute() {
  const buyer = db.member()
  const seller = db.member()
  const { listingId } = db.listing(seller)
  const order = db.checkoutId(buyer, listingId)
  db.sql(`UPDATE public.orders SET status = 'PENDING_CONFIRMATION',
    confirm_deadline = clock_timestamp() + interval '1 hour' WHERE id = '${order}';`)
  const evidence = `dispute_evidence/${buyer}/${randomUUID()}.png`
  const id = db.sql(service(`SELECT id FROM public.create_dispute_atomic('${buyer}', '${order}', '合成爭議',
     ARRAY['${evidence}'], clock_timestamp());`))
  return { id, order, buyer, seller, listingId }
}

describe('[FR-018][FR-023][NFR-002][NFR-006][INT-ADM-05] 原子裁決與跨模組聯動', () => {
  it.each(['BUYER_FAVORED', 'SELLER_FAVORED'] as const)('[FR-018][FR-023][NFR-006][INT-ADM-05] %s 先提交只留一筆裁決及稽核', async (ruling) => {
    const { id, order } = pendingDispute()
    const firstAdmin = db.member({ role: 'ADMIN' })
    const otherAdmin = db.member({ role: 'ADMIN' })
    const otherRuling = ruling === 'BUYER_FAVORED' ? 'SELLER_FAVORED' : 'BUYER_FAVORED'
    const judge = (actor: string, result: string) => `SELECT ruling FROM public.adjudicate_dispute_atomic('${actor}', '${id}', '${result}');`
    const [winner, contender] = await db.contest(judge(firstAdmin, ruling), judge(otherAdmin, otherRuling))
    expect(winner.code).toBe(0)
    expect(contender.code).not.toBe(0)
    expect(contender.stderr).toContain('INVALID_STATE_TRANSITION')
    const state = db.sql(`SELECT d.ruling, o.status, l.status, o.review_deadline IS NOT NULL
      FROM public.disputes d JOIN public.orders o ON o.id = d.order_id
      JOIN public.listings l ON l.id = o.listing_id WHERE o.id = '${order}';`)
    expect(state).toBe(ruling === 'BUYER_FAVORED' ? 'BUYER_FAVORED|CANCELLED|INACTIVE|f' : 'SELLER_FAVORED|COMPLETED|SOLD|t')
    expect(db.sql(`SELECT operator_id FROM public.audit_logs
      WHERE action_type = 'DISPUTE_ADJUDICATE' AND target_entity = 'DISPUTE' AND target_id = '${id}';`)).toBe(firstAdmin)
  })
  it('[FR-023][NFR-006][INT-ADM-05] 裁決的稽核不可寫入時四項資料一起回滾', () => {
    const { id, order, listingId } = pendingDispute()
    const admin = db.member({ role: 'ADMIN' })
    expect(db.sql(`BEGIN;
      CREATE FUNCTION pg_temp.reject_ruling_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'TEST_RULING_AUDIT_FAILURE';
      END;
      $$;
      CREATE TRIGGER test_reject_ruling_audit BEFORE INSERT ON public.audit_logs
        FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_ruling_audit();
      SET LOCAL ROLE service_role;
      DO $$
      BEGIN
        PERFORM public.adjudicate_dispute_atomic('${admin}', '${id}', 'SELLER_FAVORED');
        RAISE EXCEPTION 'TEST_EXPECTED_RULING_AUDIT_FAILURE';
      EXCEPTION WHEN raise_exception THEN
        IF SQLERRM <> 'TEST_RULING_AUDIT_FAILURE' THEN RAISE; END IF;
      END;
      $$;
      RESET ROLE;
      SELECT (SELECT ruling FROM public.disputes WHERE id = '${id}'),
        (SELECT status FROM public.orders WHERE id = '${order}'),
        (SELECT status FROM public.listings WHERE id = '${listingId}'),
        (SELECT count(*) FROM public.audit_logs WHERE target_id = '${id}');
      ROLLBACK;`)).toBe('PENDING|DISPUTED|LOCKED|0')
  })
})

describe('[FR-017][FR-018][NFR-005][INT-AFS-03] 爭議讀取與證據路徑', () => {
  it('[FR-017][FR-018][NFR-005][INT-AFS-03] 買賣方與有效管理員可見，其他角色及非本人證據遭拒', () => {
    const { id, buyer, seller } = pendingDispute()
    const admin = db.member({ role: 'ADMIN' })
    const outsider = db.member()
    const read = `SELECT id FROM public.disputes WHERE id = '${id}';`
    for (const actor of [buyer, seller, admin]) expect(db.sql(browser(read, actor))).toBe(id)
    expect(db.sql(browser(read, outsider))).toBe('')
    expect(() => db.sql(browser(read))).toThrow(/42501/)
    const wrong = `dispute_evidence/${outsider}/${randomUUID()}.jpg`
    expect(() => db.sql(service(`SELECT public.respond_dispute_atomic('${seller}', '${id}', '合成回覆', ARRAY['${wrong}']);`)))
      .toThrow(/FORBIDDEN:EVIDENCE_OWNER_MISMATCH/)
    expect(db.sql(`SELECT seller_response IS NULL FROM public.disputes WHERE id = '${id}';`)).toBe('t')
  })
})
