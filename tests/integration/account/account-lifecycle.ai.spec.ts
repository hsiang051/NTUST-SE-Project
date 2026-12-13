/**
 * [FR-003][INT-ACC-01] Token cooldown, rotation and consumption using independent sessions.
 * [FR-024][FR-020][NFR-005][INT-ACC-02] Last effective administrator is preserved.
 * [FR-004][FR-024][NFR-005][INT-ACC-05] Profile RLS and anonymized history.
 * [FR-024][INT-ACC-06] Database state persists across the separate Auth cleanup step.
 */
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { describe, expect, it } from 'vitest'
import { browser, databaseBaseline, service } from '../shared-infra/database-baseline.fixture'

const db = databaseBaseline()
const digest = () => createHash('sha256').update(randomUUID()).digest('hex')

function seedToken(user: string, hash: string, ageInSeconds: number) {
  db.sql(`INSERT INTO public.email_verification_tokens (user_id, token_hash, created_at, expires_at)
    SELECT '${user}', '${hash}', issued, issued + interval '24 hours'
    FROM (SELECT clock_timestamp() - make_interval(secs => ${ageInSeconds}) AS issued) t;`)
}

describe('[FR-003][INT-ACC-01] 原子驗證與重寄', () => {
  it('[FR-003][INT-ACC-01] 冷卻與並行換發只留下單一有效新 Token', async () => {
    const user = db.member({ verified: false })
    const original = digest()
    const next = digest()
    const other = digest()
    seedToken(user, original, 15)
    const rotate = (hash: string) => `SELECT email, nickname FROM public.rotate_email_verification_token('${user}', '${hash}');`

    expect(() => db.sql(service(rotate(next)))).toThrow(/VERIFICATION_RESEND_COOLDOWN/)
    db.sql(`UPDATE public.email_verification_tokens SET created_at = clock_timestamp() - interval '60 seconds'
      WHERE token_hash = '${original}';`)
    const [won, lost] = await db.contest(rotate(next), rotate(other))
    expect(won.code).toBe(0)
    expect(won.stdout).toContain(user + '@example.invalid|合成會員')
    expect(lost.code).not.toBe(0)
    expect(lost.stderr).toContain('VERIFICATION_RESEND_COOLDOWN')
    expect(db.sql(`SELECT token_hash = '${next}', expires_at - created_at = interval '24 hours'
      FROM public.email_verification_tokens WHERE user_id = '${user}' AND used_at IS NULL;`))
      .toBe('t|t')
    expect(() => db.sql(service(`SELECT public.consume_email_verification_token('${original}');`)))
      .toThrow(/INVALID_OR_EXPIRED_VERIFICATION_TOKEN/)
    expect(db.sql(service(`SELECT public.consume_email_verification_token('${next}');`))).toBe(user)
    expect(() => db.sql(service(`SELECT public.consume_email_verification_token('${next}');`)))
      .toThrow(/INVALID_OR_EXPIRED_VERIFICATION_TOKEN/)
    expect(db.sql(`SELECT is_email_verified FROM public.users WHERE id = '${user}';`)).toBe('t')
  })

  it('[FR-003][INT-ACC-01] 重寄等待帳號鎖跨過冷卻線後以核發時間計算效期', async () => {
    const user = db.member({ verified: false })
    const original = digest()
    const next = digest()
    seedToken(user, original, 58)
    const [holder, contender] = await db.contest(
      `SELECT id FROM public.users WHERE id = '${user}' FOR UPDATE;`,
      `SELECT email FROM public.rotate_email_verification_token('${user}', '${next}');`,
      () => delay(2200),
    )
    expect(holder.code).toBe(0)
    expect(contender.code).toBe(0)
    expect(db.sql(`SELECT issued.created_at >= previous.created_at + interval '60 seconds',
      issued.expires_at - issued.created_at = interval '24 hours'
      FROM public.email_verification_tokens issued, public.email_verification_tokens previous
      WHERE issued.token_hash = '${next}' AND previous.token_hash = '${original}';`)).toBe('t|t')
  })

  it.each(['consume', 'rotate'] as const)('[FR-003][INT-ACC-01] %s 先提交後另一個操作失敗', async (first) => {
    const user = db.member({ verified: false })
    const original = digest()
    seedToken(user, original, 75)
    const consume = `SELECT public.consume_email_verification_token('${original}');`
    const rotate = `SELECT email FROM public.rotate_email_verification_token('${user}', '${digest()}');`
    const [winner, contender] = await db.contest(...(first === 'consume' ? [consume, rotate] as const : [rotate, consume] as const))
    expect(winner.code).toBe(0)
    expect(contender.code).not.toBe(0)
    expect(contender.stderr).toContain(first === 'consume' ? 'EMAIL_ALREADY_VERIFIED' : 'INVALID_OR_EXPIRED_VERIFICATION_TOKEN')
  })
})

describe('[FR-004][FR-024][NFR-005][INT-ACC-05] 刪帳、公開投影與私有檔案', () => {
  it('[FR-004][NFR-005][INT-ACC-05] 本人與有效管理員讀取私有資料，停用管理員只有本人列', () => {
    const user = db.member()
    const other = db.member()
    const admin = db.member({ role: 'ADMIN' })
    const suspended = db.member({ role: 'ADMIN', active: false })
    const deleted = db.member({ role: 'ADMIN', active: false, deleted: true })
    const email = `SELECT email FROM public.users WHERE id = '${user}';`
    expect(db.sql(browser(email, user))).toBe(user + '@example.invalid')
    expect(db.sql(browser(email, admin))).toBe(user + '@example.invalid')
    expect(db.sql(browser(email, other))).toBe('')
    expect(db.sql(browser(email, suspended))).toBe('')
    expect(db.sql(browser(email, deleted))).toBe('')
    expect(db.sql(browser(`SELECT is_active FROM public.users WHERE id = '${suspended}';`, suspended))).toBe('f')
    expect(db.sql(browser(`SELECT id FROM public.users WHERE id = '${deleted}';`, deleted))).toBe('')
    expect(() => db.sql(browser(email))).toThrow(/42501/)
    expect(db.sql(browser(`SELECT nickname FROM public.public_user_profiles WHERE id = '${deleted}';`)))
      .toBe('已刪除使用者')
    expect(() => db.sql(browser('SELECT * FROM public.email_verification_tokens;', user))).toThrow(/42501/)
  })

  it('[FR-024][INT-ACC-05][INT-ACC-06] 未結訂單阻擋刪帳，結清後只去識別化並保留交易', () => {
    const buyer = db.member()
    const seller = db.member()
    const sale = db.listing(seller)
    const other = db.listing(seller)
    const order = db.checkoutId(buyer, sale.listingId)
    seedToken(seller, digest(), 120)
    const remove = `SELECT public.delete_user_account_data('${seller}');`

    expect(() => db.sql(service(remove))).toThrow(/ACCOUNT_HAS_ACTIVE_TRANSACTIONS/)
    expect(db.sql(`SELECT status FROM public.listings WHERE id = '${other.listingId}';`)).toBe('ACTIVE')
    expect(db.sql(service(`SELECT status FROM public.cancel_order_atomic('${order}', '${buyer}', clock_timestamp());`)))
      .toBe('CANCELLED')
    db.sql(service(remove))
    expect(db.sql(`SELECT email IS NULL, nickname, is_active, is_email_verified, deleted_at IS NOT NULL,
      (SELECT count(*) FROM public.email_verification_tokens WHERE user_id = public.users.id)
      FROM public.users WHERE id = '${seller}';`)).toBe('t|已刪除使用者|f|f|t|0')
    expect(db.sql(`SELECT o.status, o.seller_id, l.status FROM public.orders o
      JOIN public.listings l ON l.id = '${other.listingId}' WHERE o.id = '${order}';`))
      .toBe(`CANCELLED|${seller}|INACTIVE`)
  })
})

describe('[FR-024][FR-020][NFR-005][INT-ACC-02] 有效管理員集合鎖', () => {
  it.each(['deletion', 'suspension'] as const)('[FR-024][FR-020][NFR-005][INT-ACC-02] %s 優先仍至少有一位有效管理員', async (first) => {
    db.sql("UPDATE public.users SET is_active = false WHERE role = 'ADMIN';")
    const alice = db.member({ role: 'ADMIN' })
    const bob = db.member({ role: 'ADMIN' })
    const deletion = `SELECT public.delete_user_account_data('${alice}');`
    const suspension = `SELECT public.set_user_active_status('${alice}', '${bob}', false);`
    const [winner, contender] = await db.contest(...(first === 'deletion' ? [deletion, suspension] as const : [suspension, deletion] as const))
    expect(winner.code).toBe(0)
    expect(contender.code).not.toBe(0)
    expect(contender.stderr).toMatch(first === 'deletion' ? /FORBIDDEN/ : /LAST_ACTIVE_ADMIN/)
    expect(db.sql(`SELECT id FROM public.users WHERE role = 'ADMIN' AND is_active AND deleted_at IS NULL;`))
      .toBe(first === 'deletion' ? bob : alice)
  })
})
