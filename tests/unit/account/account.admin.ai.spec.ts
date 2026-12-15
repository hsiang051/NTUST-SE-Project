/**
 * [FR-020][UT-ADM-02] Account admin list & detail projection including anonymized users and PGRST103 empty pages.
 * [FR-020][NFR-006][UT-ADM-03] Account setUserActiveStatus delegation and NOT_FOUND mapping.
 * [FR-020][NFR-005][NFR-006][UT-ADM-04] Account grantAdmin and last-active-admin / self-suspend error mapping.
 */
import type { H3Event } from 'h3'
import type { SupabaseClientProvider } from '#server/modules/shared-infra/supabase.client'
import type { AuthContext } from '#shared/types/auth'
import { describe, expect, it, vi } from 'vitest'
import { ERROR_CODES } from '#shared/constants/error-codes'
import { SupabaseAccountRepository, type AdminAccountRow } from '#server/modules/account/account.repository'
import { AccountService } from '#server/modules/account/account.service'

const ADMIN_ID = '10000000-0000-4000-8000-000000000001'
const TARGET_ID = '20000000-0000-4000-8000-000000000002'
const DELETED_ID = '30000000-0000-4000-8000-000000000003'

const adminActor: AuthContext = {
  userId: ADMIN_ID,
  email: 'admin@example.test',
  role: 'ADMIN',
  isEmailVerified: true,
  isActive: true,
}

const activeMemberRow: AdminAccountRow = {
  id: TARGET_ID,
  email: 'reader@example.test',
  nickname: '讀者甲',
  role: 'MEMBER',
  registeredAt: '2026-12-01T00:00:00.000Z',
  averageRating: 4.8,
  isEmailVerified: true,
  isActive: true,
  deletedAt: null,
}

const deletedUserRow: AdminAccountRow = {
  id: DELETED_ID,
  email: null,
  nickname: '已刪除使用者',
  role: 'MEMBER',
  registeredAt: '2026-11-30T00:00:00.000Z',
  averageRating: null,
  isEmailVerified: false,
  isActive: false,
  deletedAt: '2026-12-02T00:00:00.000Z',
}

function setupRepo(options: {
  listResult?: { data: unknown, count: number | null, error: unknown }
  fallbackCountResult?: { count: number | null, error: unknown }
  detailResult?: { data: unknown, error: unknown }
  rpcResult?: { data: unknown, error: unknown }
} = {}) {
  const range = vi.fn().mockResolvedValue(options.listResult ?? { data: [], count: 0, error: null })
  const secondOrder = vi.fn(() => ({ range }))
  const firstOrder = vi.fn(() => ({ order: secondOrder }))
  const maybeSingle = vi.fn().mockResolvedValue(options.detailResult ?? { data: null, error: null })
  const eq = vi.fn(() => ({ maybeSingle }))

  const select = vi.fn((_cols: string, opts?: { head?: boolean, count?: string }) => {
    if (opts?.head) {
      return Promise.resolve(options.fallbackCountResult ?? { count: 0, error: null })
    }
    return { order: firstOrder, eq }
  })
  const from = vi.fn(() => ({ select }))
  const rpc = vi.fn().mockResolvedValue(options.rpcResult ?? { data: null, error: null })

  const getUserClient = vi.fn().mockResolvedValue({ from })
  const getServiceRoleClient = vi.fn(() => ({ rpc }))
  const clients: SupabaseClientProvider = {
    getUserClient: getUserClient as unknown as SupabaseClientProvider['getUserClient'],
    getServiceRoleClient: getServiceRoleClient as unknown as SupabaseClientProvider['getServiceRoleClient'],
  }

  return {
    repo: new SupabaseAccountRepository(clients),
    event: {} as H3Event,
    from,
    select,
    firstOrder,
    secondOrder,
    range,
    eq,
    rpc,
    getUserClient,
    getServiceRoleClient,
  }
}

describe('[FR-020][UT-ADM-02] SupabaseAccountRepository admin read operations', () => {
  it('[FR-020][UT-ADM-02] lists users ordered by registered_at DESC, id DESC including anonymized profiles', async () => {
    const ctx = setupRepo({
      listResult: {
        count: 2,
        error: null,
        data: [
          {
            id: TARGET_ID,
            nickname: '讀者甲',
            role: 'MEMBER',
            is_active: true,
            registered_at: '2026-12-01T00:00:00.000Z',
            deleted_at: null,
          },
          {
            id: DELETED_ID,
            nickname: '已刪除使用者',
            role: 'MEMBER',
            is_active: false,
            registered_at: '2026-11-30T00:00:00.000Z',
            deleted_at: '2026-12-02T00:00:00.000Z',
          },
        ],
      },
    })

    const page = await ctx.repo.listUsersForAdmin(ctx.event, { page: 1, pageSize: 20 })
    expect(ctx.getUserClient).toHaveBeenCalledExactlyOnceWith(ctx.event)
    expect(ctx.getServiceRoleClient).not.toHaveBeenCalled()
    expect(ctx.firstOrder).toHaveBeenCalledWith('registered_at', { ascending: false })
    expect(ctx.secondOrder).toHaveBeenCalledWith('id', { ascending: false })
    expect(ctx.range).toHaveBeenCalledWith(0, 19)
    expect(page).toEqual({
      total: 2,
      items: [
        {
          id: TARGET_ID,
          nickname: '讀者甲',
          role: 'MEMBER',
          isActive: true,
          registeredAt: '2026-12-01T00:00:00.000Z',
          deletedAt: null,
        },
        {
          id: DELETED_ID,
          nickname: '已刪除使用者',
          role: 'MEMBER',
          isActive: false,
          registeredAt: '2026-11-30T00:00:00.000Z',
          deletedAt: '2026-12-02T00:00:00.000Z',
        },
      ],
    })
  })

  it('[FR-020][UT-ADM-02] returns empty items with exact total on PGRST103 out-of-range page', async () => {
    const ctx = setupRepo({
      listResult: { data: null, count: null, error: { code: 'PGRST103', message: 'Range Not Satisfiable' } },
      fallbackCountResult: { count: 3, error: null },
    })

    await expect(ctx.repo.listUsersForAdmin(ctx.event, { page: 5, pageSize: 20 })).resolves.toEqual({
      items: [],
      total: 3,
    })
  })

  it('[FR-020][UT-ADM-02] finds an anonymized user detail row with null email', async () => {
    const ctx = setupRepo({
      detailResult: {
        error: null,
        data: {
          id: DELETED_ID,
          email: null,
          nickname: '已刪除使用者',
          role: 'MEMBER',
          registered_at: '2026-11-30T00:00:00.000Z',
          average_rating: null,
          is_email_verified: false,
          is_active: false,
          deleted_at: '2026-12-02T00:00:00.000Z',
        },
      },
    })

    await expect(ctx.repo.findUserForAdmin(ctx.event, DELETED_ID)).resolves.toEqual(deletedUserRow)
  })
})

describe('[FR-020][NFR-005][NFR-006][UT-ADM-03][UT-ADM-04] SupabaseAccountRepository admin RPC mapping', () => {
  it('[FR-020][NFR-006][UT-ADM-03] calls set_user_active_status RPC with actor, target and flag', async () => {
    const ctx = setupRepo({
      rpcResult: {
        error: null,
        data: {
          id: TARGET_ID,
          email: 'reader@example.test',
          nickname: '讀者甲',
          role: 'MEMBER',
          registered_at: '2026-12-01T00:00:00.000Z',
          average_rating: 4.8,
          is_email_verified: true,
          is_active: false,
          deleted_at: null,
        },
      },
    })

    const updated = await ctx.repo.setUserActiveStatusRpc(ADMIN_ID, TARGET_ID, false)
    expect(ctx.rpc).toHaveBeenCalledExactlyOnceWith('set_user_active_status', {
      p_actor_id: ADMIN_ID,
      p_target_user_id: TARGET_ID,
      p_is_active: false,
    })
    expect(updated.isActive).toBe(false)
  })

  it.each([
    ['FORBIDDEN:ADMIN_REQUIRED', ERROR_CODES.FORBIDDEN, 403],
    ['NOT_FOUND:USER_NOT_FOUND', ERROR_CODES.NOT_FOUND, 404],
    ['CONFLICT:CANNOT_SUSPEND_SELF', ERROR_CODES.CONFLICT, 409],
    ['CONFLICT:LAST_ACTIVE_ADMIN', ERROR_CODES.CONFLICT, 409],
    ['VALIDATION_ERROR:ACCOUNT_STATUS_REQUIRED', ERROR_CODES.VALIDATION_ERROR, 400],
    ['TEST_AUDIT_WRITE_FAILURE', ERROR_CODES.INTERNAL_ERROR, 500],
  ] as const)(
    '[FR-020][NFR-005][NFR-006][UT-ADM-03][UT-ADM-04] maps set_user_active_status RPC error %s to %s',
    async (message, code, httpStatus) => {
      const ctx = setupRepo({ rpcResult: { data: null, error: { code: 'P0001', message } } })
      await expect(ctx.repo.setUserActiveStatusRpc(ADMIN_ID, TARGET_ID, false)).rejects.toMatchObject({
        code,
        httpStatus,
      })
    },
  )

  it.each([
    ['FORBIDDEN:ADMIN_REQUIRED', ERROR_CODES.FORBIDDEN, 403],
    ['NOT_FOUND:USER_NOT_FOUND', ERROR_CODES.NOT_FOUND, 404],
    ['CONFLICT:USER_MUST_BE_ACTIVE', ERROR_CODES.CONFLICT, 409],
    ['TEST_AUDIT_WRITE_FAILURE', ERROR_CODES.INTERNAL_ERROR, 500],
  ] as const)(
    '[FR-020][NFR-005][NFR-006][UT-ADM-04] maps grant_user_admin RPC error %s to %s',
    async (message, code, httpStatus) => {
      const ctx = setupRepo({ rpcResult: { data: null, error: { code: 'P0001', message } } })
      await expect(ctx.repo.grantAdminRpc(ADMIN_ID, TARGET_ID)).rejects.toMatchObject({
        code,
        httpStatus,
      })
    },
  )
})

describe('[FR-020][NFR-005][NFR-006][UT-ADM-02][UT-ADM-03][UT-ADM-04] AccountService admin methods', () => {
  it('[FR-020][UT-ADM-02] getUserForAdmin attaches listingCount, preserves null email for deleted users, and throws 404 when missing', async () => {
    const findUserForAdmin = vi.fn()
      .mockResolvedValueOnce(activeMemberRow)
      .mockResolvedValueOnce(deletedUserRow)
      .mockResolvedValueOnce(null)
    const countListingsBySeller = vi.fn().mockResolvedValueOnce(4).mockResolvedValueOnce(1)
    const event = {} as H3Event
    const service = new AccountService({
      repo: { findUserForAdmin },
      listingService: { countListingsBySeller },
      event,
    })

    await expect(service.getUserForAdmin(adminActor, TARGET_ID)).resolves.toEqual({
      ...activeMemberRow,
      listingCount: 4,
    })
    await expect(service.getUserForAdmin(adminActor, DELETED_ID)).resolves.toEqual({
      ...deletedUserRow,
      email: null,
      listingCount: 1,
    })
    await expect(service.getUserForAdmin(adminActor, TARGET_ID)).rejects.toMatchObject({
      code: ERROR_CODES.NOT_FOUND,
      httpStatus: 404,
    })
    expect(countListingsBySeller).toHaveBeenNthCalledWith(1, adminActor, TARGET_ID)
    expect(countListingsBySeller).toHaveBeenNthCalledWith(2, adminActor, DELETED_ID)
  })

  it('[FR-020][NFR-005][NFR-006][UT-ADM-03][UT-ADM-04] setUserActiveStatus and grantAdmin delegate to repository RPCs', async () => {
    const setUserActiveStatusRpc = vi.fn().mockResolvedValue({ ...activeMemberRow, isActive: false })
    const grantAdminRpc = vi.fn().mockResolvedValue(undefined)
    const countListingsBySeller = vi.fn().mockResolvedValue(2)
    const service = new AccountService({
      repo: { setUserActiveStatusRpc, grantAdminRpc },
      listingService: { countListingsBySeller },
    })

    const profile = await service.setUserActiveStatus(ADMIN_ID, TARGET_ID, false)
    expect(setUserActiveStatusRpc).toHaveBeenCalledExactlyOnceWith(ADMIN_ID, TARGET_ID, false)
    expect(profile).toMatchObject({ id: TARGET_ID, email: activeMemberRow.email, listingCount: 2 })

    await service.grantAdmin(adminActor, TARGET_ID)
    expect(grantAdminRpc).toHaveBeenCalledExactlyOnceWith(ADMIN_ID, TARGET_ID)
  })
})
