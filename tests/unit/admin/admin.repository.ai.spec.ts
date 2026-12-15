/**
 * [FR-028][BR-012][NFR-006][UT-ADM-10] SupabaseAdminRepository deadline settings reads and atomic update RPC mapping.
 * [NFR-006][UT-ADM-11] SupabaseAdminRepository controlled audit log RPC query and error mapping.
 */
import type { H3Event } from 'h3'
import type { SupabaseClientProvider } from '#server/modules/shared-infra/supabase.client'
import { describe, expect, it, vi } from 'vitest'
import { ERROR_CODES } from '#shared/constants/error-codes'
import { SupabaseAdminRepository, SYSTEM_SETTINGS_SINGLETON_ID } from '#server/modules/admin/admin.repository'

const ADMIN_ID = '10000000-0000-4000-8000-000000000001'
const TARGET_ID = '20000000-0000-4000-8000-000000000002'
const AUDIT_ID = '30000000-0000-4000-8000-000000000003'

function setupRepository(options: {
  settingsResult?: { data: unknown, error: unknown }
  rpcResult?: { data: unknown, error: unknown }
} = {}) {
  const maybeSingle = vi.fn().mockResolvedValue(options.settingsResult ?? {
    data: {
      id: SYSTEM_SETTINGS_SINGLETON_ID,
      ship_deadline_hours: 72,
      confirm_deadline_hours: 72,
      review_deadline_hours: 336,
      updated_at: '2026-12-01T00:00:00.000Z',
    },
    error: null,
  })
  const eq = vi.fn(() => ({ maybeSingle }))
  const select = vi.fn(() => ({ eq }))
  const from = vi.fn(() => ({ select }))

  const rpc = vi.fn().mockResolvedValue(options.rpcResult ?? { data: null, error: null })
  const getUserClient = vi.fn().mockResolvedValue({ from })
  const getServiceRoleClient = vi.fn(() => ({ rpc }))
  const event = {} as H3Event
  const clients: SupabaseClientProvider = {
    getUserClient: getUserClient as unknown as SupabaseClientProvider['getUserClient'],
    getServiceRoleClient: getServiceRoleClient as unknown as SupabaseClientProvider['getServiceRoleClient'],
  }

  return {
    repo: new SupabaseAdminRepository(event, clients),
    event,
    from,
    select,
    eq,
    maybeSingle,
    rpc,
    getUserClient,
    getServiceRoleClient,
  }
}

describe('[FR-028][BR-012][NFR-006][UT-ADM-10] SupabaseAdminRepository deadline settings', () => {
  it('[FR-028][BR-012][UT-ADM-10] reads singleton deadline settings through User Client only', async () => {
    const ctx = setupRepository()
    await expect(ctx.repo.readDeadlineSettings()).resolves.toEqual({
      shipDeadlineHours: 72,
      confirmDeadlineHours: 72,
      reviewDeadlineHours: 336,
    })
    expect(ctx.getUserClient).toHaveBeenCalledExactlyOnceWith(ctx.event)
    expect(ctx.getServiceRoleClient).not.toHaveBeenCalled()
    expect(ctx.from).toHaveBeenCalledWith('system_settings')
    expect(ctx.eq).toHaveBeenCalledWith('id', SYSTEM_SETTINGS_SINGLETON_ID)
  })

  it('[FR-028][UT-ADM-10] throws INTERNAL_ERROR when singleton row is missing or query fails', async () => {
    const missing = setupRepository({ settingsResult: { data: null, error: null } })
    await expect(missing.repo.readDeadlineSettings()).rejects.toMatchObject({
      code: ERROR_CODES.INTERNAL_ERROR,
      httpStatus: 500,
    })

    const failed = setupRepository({ settingsResult: { data: null, error: { message: 'permission denied' } } })
    await expect(failed.repo.readDeadlineSettings()).rejects.toMatchObject({
      code: ERROR_CODES.INTERNAL_ERROR,
      httpStatus: 500,
    })
  })

  it('[FR-028][BR-012][NFR-006][UT-ADM-10] updates a single deadline via update_deadline_hours RPC', async () => {
    const ctx = setupRepository({
      rpcResult: {
        data: {
          id: SYSTEM_SETTINGS_SINGLETON_ID,
          ship_deadline_hours: 24,
          confirm_deadline_hours: 72,
          review_deadline_hours: 336,
          updated_at: '2026-12-01T01:00:00.000Z',
        },
        error: null,
      },
    })

    await expect(ctx.repo.updateDeadlineHours(ADMIN_ID, 'ship', 24)).resolves.toEqual({
      shipDeadlineHours: 24,
      confirmDeadlineHours: 72,
      reviewDeadlineHours: 336,
    })
    expect(ctx.rpc).toHaveBeenCalledExactlyOnceWith('update_deadline_hours', {
      p_actor_id: ADMIN_ID,
      p_kind: 'ship',
      p_hours: 24,
    })
    expect(ctx.getUserClient).not.toHaveBeenCalled()
  })

  it.each([
    ['FORBIDDEN:ADMIN_REQUIRED', ERROR_CODES.FORBIDDEN, 403],
    ['VALIDATION_ERROR:INVALID_DEADLINE', ERROR_CODES.VALIDATION_ERROR, 400],
    ['TEST_AUDIT_WRITE_FAILURE', ERROR_CODES.INTERNAL_ERROR, 500],
  ] as const)(
    '[FR-028][NFR-006][UT-ADM-10] maps update_deadline_hours RPC error %s to %s',
    async (message, code, httpStatus) => {
      const ctx = setupRepository({
        rpcResult: { data: null, error: { code: 'P0001', message } },
      })
      await expect(ctx.repo.updateDeadlineHours(ADMIN_ID, 'confirm', 48)).rejects.toMatchObject({
        code,
        httpStatus,
      })
      expect(ctx.rpc).toHaveBeenCalledTimes(1)
    },
  )
})

describe('[NFR-006][UT-ADM-11] SupabaseAdminRepository audit log listing', () => {
  it('[NFR-006][UT-ADM-11] reads paginated audit logs via list_audit_logs_for_admin and normalizes UTC timestamps', async () => {
    const ctx = setupRepository({
      rpcResult: {
        data: {
          total: 2,
          items: [
            {
              id: AUDIT_ID,
              createdAt: '2026-12-02T03:04:05+00:00',
              operatorId: ADMIN_ID,
              actionType: 'DEADLINE_SETTING_UPDATE',
              targetEntity: 'SYSTEM_SETTING',
              targetId: SYSTEM_SETTINGS_SINGLETON_ID,
              previousState: { kind: 'ship', hours: 72 },
              newState: { kind: 'ship', hours: 24 },
              note: null,
            },
            {
              id: TARGET_ID,
              createdAt: '2026-12-02T03:04:05Z',
              operatorId: ADMIN_ID,
              actionType: 'RECIPIENT_PII_VIEW',
              targetEntity: 'ORDER',
              targetId: TARGET_ID,
              previousState: null,
              newState: null,
              note: 'ORDER',
            },
          ],
        },
        error: null,
      },
    })

    const result = await ctx.repo.listAuditLogs(ADMIN_ID, { page: 1, pageSize: 20 })
    expect(ctx.rpc).toHaveBeenCalledExactlyOnceWith('list_audit_logs_for_admin', {
      p_actor_id: ADMIN_ID,
      p_page: 1,
      p_page_size: 20,
    })
    expect(result).toEqual({
      total: 2,
      items: [
        {
          id: AUDIT_ID,
          createdAt: '2026-12-02T03:04:05.000Z',
          operatorId: ADMIN_ID,
          actionType: 'DEADLINE_SETTING_UPDATE',
          targetEntity: 'SYSTEM_SETTING',
          targetId: SYSTEM_SETTINGS_SINGLETON_ID,
          previousState: { kind: 'ship', hours: 72 },
          newState: { kind: 'ship', hours: 24 },
          note: null,
        },
        {
          id: TARGET_ID,
          createdAt: '2026-12-02T03:04:05.000Z',
          operatorId: ADMIN_ID,
          actionType: 'RECIPIENT_PII_VIEW',
          targetEntity: 'ORDER',
          targetId: TARGET_ID,
          previousState: null,
          newState: null,
          note: 'ORDER',
        },
      ],
    })
  })

  it.each([
    ['FORBIDDEN:ADMIN_REQUIRED', ERROR_CODES.FORBIDDEN, 403],
    ['VALIDATION_ERROR:INVALID_AUDIT_PAGE', ERROR_CODES.VALIDATION_ERROR, 400],
  ] as const)(
    '[NFR-006][UT-ADM-11] maps list_audit_logs_for_admin RPC error %s to %s',
    async (message, code, httpStatus) => {
      const ctx = setupRepository({
        rpcResult: { data: null, error: { code: 'P0001', message } },
      })
      await expect(ctx.repo.listAuditLogs(ADMIN_ID, { page: 1, pageSize: 20 })).rejects.toMatchObject({
        code,
        httpStatus,
      })
    },
  )
})
