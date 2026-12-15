/**
 * [FR-020][NFR-005][NFR-006][INT-ADM-02] Account mutations, idempotent resends, active-admin quorum lock, and audit rollback.
 */
import type { AdminUserDetail, AdminUserSummary, AuditLogDto, Page } from '#shared/types/admin'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAdminIntegrationStack, quote } from './admin-http-stack.fixture'

describe('[FR-020][NFR-005][NFR-006][INT-ADM-02] 帳號異動與管理員集合鎖', () => {
  const stack = createAdminIntegrationStack()

  beforeAll(stack.start, 220_000)
  afterAll(stack.stop, 15_000)

  it('[FR-020][NFR-005][NFR-006][INT-ADM-02] 停用、恢復、指定管理員與同值重送正確記錄稽核並保護刪帳／自身／停用目標', async () => {
    const admin = stack.createUser({ role: 'ADMIN', active: true })
    const member = stack.createUser({ role: 'MEMBER', active: true })
    const deletedUser = stack.createUser({ role: 'MEMBER', active: false, deleted: true })

    // Verify list and detail include deleted user with null email.
    const listRes = await stack.request<Page<AdminUserSummary>>('GET', '/api/admin/users?page=1&pageSize=20', { actor: admin })
    expect(listRes.status).toBe(200)
    expect(listRes.data.items.some(u => u.id === deletedUser.id && u.deletedAt !== null)).toBe(true)

    const deletedDetail = await stack.request<AdminUserDetail>('GET', `/api/admin/users/${deletedUser.id}`, { actor: admin })
    expect(deletedDetail.status).toBe(200)
    expect(deletedDetail.data.email).toBeNull()
    expect(deletedDetail.data.deletedAt).not.toBeNull()

    // Cannot suspend self, mutate deleted user, or grant admin to suspended user.
    const selfSuspend = await stack.request<{ error: { code: string } }>('POST', `/api/admin/users/${admin.id}/suspend`, { actor: admin })
    expect(selfSuspend.status).toBe(409)
    expect(selfSuspend.data.error.code).toBe('CONFLICT')

    const deletedSuspend = await stack.request<{ error: { code: string } }>('POST', `/api/admin/users/${deletedUser.id}/suspend`, { actor: admin })
    expect(deletedSuspend.status).toBe(404)

    // Suspend twice -> only one USER_SUSPEND audit row.
    expect((await stack.request('POST', `/api/admin/users/${member.id}/suspend`, { actor: admin })).status).toBe(204)
    expect((await stack.request('POST', `/api/admin/users/${member.id}/suspend`, { actor: admin })).status).toBe(204)

    // Granting admin while suspended is rejected with 409.
    const grantSuspended = await stack.request<{ error: { code: string } }>('POST', `/api/admin/users/${member.id}/grant-admin`, { actor: admin })
    expect(grantSuspended.status).toBe(409)
    expect(grantSuspended.data.error.code).toBe('CONFLICT')

    // Restore twice -> only one USER_RESTORE audit row.
    expect((await stack.request('POST', `/api/admin/users/${member.id}/restore`, { actor: admin })).status).toBe(204)
    expect((await stack.request('POST', `/api/admin/users/${member.id}/restore`, { actor: admin })).status).toBe(204)

    // Grant admin twice -> only one USER_ADMIN_GRANT audit row.
    expect((await stack.request('POST', `/api/admin/users/${member.id}/grant-admin`, { actor: admin })).status).toBe(204)
    expect((await stack.request('POST', `/api/admin/users/${member.id}/grant-admin`, { actor: admin })).status).toBe(204)

    const auditRes = await stack.request<Page<AuditLogDto>>('GET', '/api/admin/audit-logs?page=1&pageSize=50', { actor: admin })
    expect(auditRes.status).toBe(200)
    const memberAudits = auditRes.data.items.filter(a => a.targetId === member.id)
    expect(memberAudits.map(a => a.actionType).sort()).toEqual(['USER_ADMIN_GRANT', 'USER_RESTORE', 'USER_SUSPEND'])

    const suspendAudit = memberAudits.find(a => a.actionType === 'USER_SUSPEND')!
    expect(suspendAudit.operatorId).toBe(admin.id)
    expect(suspendAudit.previousState).toEqual({ isActive: true })
    expect(suspendAudit.newState).toEqual({ isActive: false, delistedCount: 0 })

    const restoreAudit = memberAudits.find(a => a.actionType === 'USER_RESTORE')!
    expect(restoreAudit.previousState).toEqual({ isActive: false })
    expect(restoreAudit.newState).toEqual({ isActive: true })

    const grantAudit = memberAudits.find(a => a.actionType === 'USER_ADMIN_GRANT')!
    expect(grantAudit.previousState).toEqual({ role: 'MEMBER' })
    expect(grantAudit.newState).toEqual({ role: 'ADMIN' })
  })

  it('[FR-020][NFR-005][INT-ADM-02] 僅留兩位有效管理員互停至多一方成功，指定與自助刪帳依集合鎖序列化並保留至少一位有效管理員', async () => {
    // Isolate active admin set to exactly 2 admins.
    stack.sql("UPDATE public.users SET is_active = false WHERE role = 'ADMIN';")
    const adminA = stack.createUser({ role: 'ADMIN', active: true })
    const adminB = stack.createUser({ role: 'ADMIN', active: true })

    const [resA, resB] = await Promise.all([
      stack.request('POST', `/api/admin/users/${adminB.id}/suspend`, { actor: adminA }),
      stack.request('POST', `/api/admin/users/${adminA.id}/suspend`, { actor: adminB }),
    ])
    const statuses = [resA.status, resB.status].sort((a, b) => a - b)
    expect(statuses[0]).toBe(204)
    expect([403, 409]).toContain(statuses[1])

    const activeAdmins = Number(stack.sql("SELECT count(*) FROM public.users WHERE role = 'ADMIN' AND is_active AND deleted_at IS NULL;"))
    expect(activeAdmins).toBe(1)

    // Race grantAdmin (HTTP) against self-deletion of the sole remaining active admin while holding advisory lock (2026, 1).
    const survivor = resA.status === 204 ? adminA : adminB
    const candidate = stack.createUser({ role: 'MEMBER', active: true })
    const held = await stack.spawnHeldPsql('SELECT pg_catalog.pg_advisory_xact_lock(2026, 1);')
    const grantPromise = stack.request('POST', `/api/admin/users/${candidate.id}/grant-admin`, { actor: survivor })
    await held.release('COMMIT')
    expect((await grantPromise).status).toBe(204)

    // Now survivor can self-delete because candidate became an active admin; candidate remains active.
    stack.serviceSql(`SELECT public.delete_user_account_data(${quote(survivor.id)});`)
    const remainingAdmins = Number(stack.sql("SELECT count(*) FROM public.users WHERE role = 'ADMIN' AND is_active AND deleted_at IS NULL;"))
    expect(remainingAdmins).toBeGreaterThanOrEqual(1)
  })

  it('[FR-020][NFR-006][INT-ADM-02] 三種帳號異動於稽核寫入失敗時回 500 並完整回滾帳號與稽核紀錄', async () => {
    const admin = stack.createUser({ role: 'ADMIN', active: true })
    const activeTarget = stack.createUser({ role: 'MEMBER', active: true })
    const suspendedTarget = stack.createUser({ role: 'MEMBER', active: false })
    const countAudits = () => Number(stack.sql('SELECT count(*) FROM public.audit_logs;'))

    const beforeSuspend = countAudits()
    const suspendFail = await stack.withAuditFailure('USER_SUSPEND', () =>
      stack.request<{ error: { code: string } }>('POST', `/api/admin/users/${activeTarget.id}/suspend`, { actor: admin }),
    )
    expect(suspendFail.status).toBe(500)
    expect(suspendFail.data.error.code).toBe('INTERNAL_ERROR')
    expect(stack.sql(`SELECT is_active FROM public.users WHERE id = ${quote(activeTarget.id)};`)).toBe('t')
    expect(countAudits()).toBe(beforeSuspend)

    const beforeRestore = countAudits()
    const restoreFail = await stack.withAuditFailure('USER_RESTORE', () =>
      stack.request<{ error: { code: string } }>('POST', `/api/admin/users/${suspendedTarget.id}/restore`, { actor: admin }),
    )
    expect(restoreFail.status).toBe(500)
    expect(stack.sql(`SELECT is_active FROM public.users WHERE id = ${quote(suspendedTarget.id)};`)).toBe('f')
    expect(countAudits()).toBe(beforeRestore)

    const beforeGrant = countAudits()
    const grantFail = await stack.withAuditFailure('USER_ADMIN_GRANT', () =>
      stack.request<{ error: { code: string } }>('POST', `/api/admin/users/${activeTarget.id}/grant-admin`, { actor: admin }),
    )
    expect(grantFail.status).toBe(500)
    expect(stack.sql(`SELECT role FROM public.users WHERE id = ${quote(activeTarget.id)};`)).toBe('MEMBER')
    expect(countAudits()).toBe(beforeGrant)
  })
})
