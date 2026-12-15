/**
 * [NFR-005][NFR-006][INT-ADM-01] Real Nitro admin authorization, browser role denial of audit/RPCs, and immutable audit_logs protection.
 */
import type { AuditLogDto, Page } from '#shared/types/admin'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SYSTEM_SETTINGS_SINGLETON_ID } from '#server/modules/admin/admin.repository'
import { createAdminIntegrationStack, quote } from './admin-http-stack.fixture'

describe('[NFR-005][NFR-006][INT-ADM-01] 後台授權與永久稽核保護', () => {
  const stack = createAdminIntegrationStack()

  beforeAll(stack.start, 220_000)
  afterAll(stack.stop, 15_000)

  it('[NFR-005][NFR-006][INT-ADM-01] 僅有效管理員可經後台路由查閱，瀏覽器角色無直接讀取稽核或呼叫特權 RPC 權限', async () => {
    const admin = stack.createUser({ role: 'ADMIN', active: true })
    const suspendedAdmin = stack.createUser({ role: 'ADMIN', active: false })
    const member = stack.createUser({ role: 'MEMBER', active: true })

    // Seed an existing audit row via the official RPC so list_audit_logs_for_admin has data.
    stack.serviceSql(`SELECT public.update_deadline_hours(${quote(admin.id)}, 'ship', 48);`)

    const protectedGets = [
      '/api/admin/users',
      '/api/admin/listings',
      '/api/admin/orders',
      '/api/admin/disputes',
      '/api/admin/settings/deadlines',
      '/api/admin/audit-logs',
    ]

    for (const path of protectedGets) {
      const anon = await stack.request<{ error: { code: string } }>('GET', path)
      expect(anon.status).toBe(401)
      expect(anon.data.error.code).toBe('UNAUTHORIZED')

      const asMember = await stack.request<{ error: { code: string } }>('GET', path, { actor: member })
      expect(asMember.status).toBe(403)
      expect(asMember.data.error.code).toBe('FORBIDDEN')

      const asSuspended = await stack.request<{ error: { code: string } }>('GET', path, { actor: suspendedAdmin })
      expect(asSuspended.status).toBe(403)
      expect(asSuspended.data.error.code).toBe('ACCOUNT_SUSPENDED')

      const asAdmin = await stack.request('GET', path, { actor: admin })
      expect(asAdmin.status).toBe(200)
      expect(asAdmin.headers['cache-control']).toBe('private, no-store')
    }

    const auditRes = await stack.request<Page<AuditLogDto>>('GET', '/api/admin/audit-logs?page=1&pageSize=20', { actor: admin })
    expect(auditRes.status).toBe(200)
    expect(auditRes.data.total).toBeGreaterThanOrEqual(1)
    expect(auditRes.data.items[0]).toMatchObject({
      operatorId: admin.id,
      actionType: 'DEADLINE_SETTING_UPDATE',
      targetEntity: 'SYSTEM_SETTING',
      targetId: SYSTEM_SETTINGS_SINGLETON_ID,
    })

    // Browser roles (even an active ADMIN's authenticated JWT) must have zero direct SELECT on audit_logs or EXECUTE on privileged RPCs.
    for (const client of [stack.browserClient(), stack.browserClient(member.id), stack.browserClient(admin.id)]) {
      const directSelect = await client.from('audit_logs').select('id')
      expect(directSelect.error).not.toBeNull()

      const directAuditRpc = await client.rpc('list_audit_logs_for_admin', { p_actor_id: admin.id, p_page: 1, p_page_size: 20 })
      expect(directAuditRpc.error).not.toBeNull()

      const directDeadlineRpc = await client.rpc('update_deadline_hours', { p_actor_id: admin.id, p_kind: 'ship', p_hours: 12 })
      expect(directDeadlineRpc.error).not.toBeNull()

      const directStatusRpc = await client.rpc('set_user_active_status', {
        p_actor_id: admin.id, p_target_user_id: member.id, p_is_active: false,
      })
      expect(directStatusRpc.error).not.toBeNull()

      const directGrantRpc = await client.rpc('grant_user_admin', {
        p_actor_id: admin.id, p_target_user_id: member.id,
      })
      expect(directGrantRpc.error).not.toBeNull()
    }
  })

  it('[NFR-006][INT-ADM-01] 應用角色無更新、刪除與清空稽核權限，不可變 Trigger 保護既存紀錄且無定期清除規則', () => {
    const admin = stack.createUser({ role: 'ADMIN', active: true })
    stack.serviceSql(`SELECT public.update_deadline_hours(${quote(admin.id)}, 'confirm', 36);`)
    const beforeCount = Number(stack.sql('SELECT count(*) FROM public.audit_logs;'))
    expect(beforeCount).toBeGreaterThanOrEqual(1)

    const privileges = stack.sql(`SELECT string_agg(role_name || ':' || has_priv::text, ',')
      FROM (
        SELECT r AS role_name,
          (has_table_privilege(r, 'public.audit_logs', 'UPDATE')
            OR has_table_privilege(r, 'public.audit_logs', 'DELETE')
            OR has_table_privilege(r, 'public.audit_logs', 'TRUNCATE')) AS has_priv
        FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS r
      ) t;`)
    expect(privileges).toBe('anon:false,authenticated:false,service_role:false')

    expect(() => stack.sql("UPDATE public.audit_logs SET note = 'tampered';")).toThrow(/immutable/)
    expect(() => stack.sql('DELETE FROM public.audit_logs;')).toThrow(/immutable/)

    const afterCount = Number(stack.sql('SELECT count(*) FROM public.audit_logs;'))
    expect(afterCount).toBe(beforeCount)

    const cleanupJobs = Number(stack.sql("SELECT count(*) FROM cron.job WHERE command ILIKE '%audit_logs%';"))
    expect(cleanupJobs).toBe(0)
  })
})
