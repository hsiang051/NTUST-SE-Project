/**
 * [NFR-005][UT-INF-11] Resolve a verified session against the caller's current users row.
 * [FR-003][NFR-005][UT-INF-12] Require application email verification for transactions.
 * [NFR-005][UT-INF-13] Authorize administrators using their current account role.
 */
import type { GuardDependencies } from '#server/utils/guards'
import type { SystemRole } from '#shared/types/auth'
import { describe, expect, it, vi } from 'vitest'
import { requireAdmin, requireAuth, requireVerifiedUser, resolveAuthContext } from '#server/utils/guards'

const identity = { sub: '00000000-0000-4000-8000-000000000011', email: 'member@example.test' }
const member = {
  role: 'MEMBER' as SystemRole,
  is_email_verified: true,
  is_active: true,
  deleted_at: null as string | null,
}
const actor = {
  userId: identity.sub,
  email: identity.email,
  role: 'MEMBER',
  isActive: true,
  isEmailVerified: true,
}

function request() {
  return { context: {} } as Parameters<typeof requireAuth>[0]
}

function guardFixture(row: typeof member | null = member) {
  const event = request()
  const verifySession = vi.fn<GuardDependencies['verifySession']>().mockResolvedValue(identity)
  const maybeSingle = vi.fn().mockResolvedValue({ data: row, error: null })
  const eq = vi.fn(() => ({ maybeSingle }))
  const select = vi.fn(() => ({ eq }))
  const from = vi.fn(() => ({ select }))
  const clients = {
    getUserClient: vi.fn().mockResolvedValue({ from }),
    getServiceRoleClient: vi.fn(),
  }
  return { event, deps: { verifySession, clients }, from, eq, maybeSingle }
}

describe('[NFR-005][UT-INF-11] Session and account status', () => {
  it('[NFR-005][UT-INF-11] caches an anonymous result and rejects a protected request without querying users', async () => {
    const { event, deps } = guardFixture()
    deps.verifySession.mockResolvedValue(null)
    expect(await resolveAuthContext(event, deps)).toBeNull()
    await expect(requireAuth(event, deps)).rejects.toMatchObject({ httpStatus: 401, code: 'UNAUTHORIZED' })
    expect(deps.verifySession).toHaveBeenCalledOnce()
    expect(deps.clients.getUserClient).not.toHaveBeenCalled()
    expect(deps.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[NFR-005][UT-INF-11] rejects an invalid JWT without consulting either database client', async () => {
    const { event, deps } = guardFixture()
    deps.verifySession.mockRejectedValue(new Error('Invalid session'))
    await expect(requireAuth(event, deps)).rejects.toMatchObject({ httpStatus: 401, code: 'UNAUTHORIZED' })
    expect(deps.clients.getUserClient).not.toHaveBeenCalled()
    expect(deps.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[NFR-005][UT-INF-11] cannot authenticate a session with no visible account row', async () => {
    const { event, deps } = guardFixture(null)
    await expect(requireAuth(event, deps)).rejects.toMatchObject({ httpStatus: 401, code: 'UNAUTHORIZED' })
    expect(deps.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it.each([
    { kind: 'suspended', row: { ...member, is_active: false } },
    { kind: 'deleted', row: { ...member, deleted_at: '2026-12-07T16:00:00Z' } },
  ])('[NFR-005][UT-INF-11] rejects a $kind account', async ({ row }) => {
    const { event, deps } = guardFixture(row)
    await expect(requireAuth(event, deps)).rejects.toMatchObject({ httpStatus: 403, code: 'ACCOUNT_SUSPENDED' })
    expect(deps.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[NFR-005][UT-INF-11] fails closed on an account query error without retrying as service role', async () => {
    const { event, deps, maybeSingle } = guardFixture()
    maybeSingle.mockResolvedValue({ data: null, error: { message: 'PRIVATE_MARKER' } })
    await expect(requireAuth(event, deps)).rejects.toMatchObject({
      httpStatus: 500, code: 'INTERNAL_ERROR', message: expect.not.stringContaining('PRIVATE_MARKER'),
    })
    expect(deps.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[NFR-005][UT-INF-11] shares one RLS read for concurrent guards on the same request', async () => {
    const { event, deps, from, eq, maybeSingle } = guardFixture()
    const results = await Promise.all([requireAuth(event, deps), requireVerifiedUser(event, deps)])
    expect(results).toEqual([actor, actor])
    expect(event.context.auth).toEqual(actor)
    expect(deps.verifySession).toHaveBeenCalledExactlyOnceWith(event)
    expect(deps.clients.getUserClient).toHaveBeenCalledExactlyOnceWith(event)
    expect(from).toHaveBeenCalledExactlyOnceWith('users')
    expect(eq).toHaveBeenCalledWith('id', identity.sub)
    expect(maybeSingle).toHaveBeenCalledOnce()
    expect(deps.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[NFR-005][UT-INF-11] isolates different users on separate requests', async () => {
    const { event, deps } = guardFixture()
    const other = { sub: '00000000-0000-4000-8000-000000000012', email: 'other@example.test' }
    deps.verifySession.mockResolvedValueOnce(identity).mockResolvedValueOnce(other)
    expect(await requireAuth(event, deps)).toEqual(actor)
    expect(await requireAuth(request(), deps)).toEqual({ ...actor, userId: other.sub, email: other.email })
    expect(await requireAuth(event, deps)).toEqual(actor)
    expect(deps.verifySession).toHaveBeenCalledTimes(2)
  })
})

describe('[FR-003][NFR-005][UT-INF-12] Email verification', () => {
  it('[FR-003][NFR-005][UT-INF-12] permits login but rejects transactions before application verification', async () => {
    const { event, deps } = guardFixture({ ...member, is_email_verified: false })
    expect(await requireAuth(event, deps)).toEqual({ ...actor, isEmailVerified: false })
    await expect(requireVerifiedUser(event, deps)).rejects.toMatchObject({ httpStatus: 403, code: 'EMAIL_NOT_VERIFIED' })
    expect(deps.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[FR-003][NFR-005][UT-INF-12] returns the verified caller for a transaction', async () => {
    const { event, deps } = guardFixture()
    await expect(requireVerifiedUser(event, deps)).resolves.toEqual(actor)
  })

  it('[FR-003][NFR-005][UT-INF-12] checks suspension before email verification', async () => {
    const { event, deps } = guardFixture({ ...member, is_email_verified: false, is_active: false })
    await expect(requireVerifiedUser(event, deps)).rejects.toMatchObject({ httpStatus: 403, code: 'ACCOUNT_SUSPENDED' })
    expect(deps.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })
})

describe('[NFR-005][UT-INF-13] Current administrator role', () => {
  it('[NFR-005][UT-INF-13] rejects a member even if stale claims say ADMIN', async () => {
    const { event, deps } = guardFixture()
    const staleClaims = { ...identity, role: 'ADMIN', app_metadata: { role: 'ADMIN' } }
    deps.verifySession.mockResolvedValue(staleClaims)
    await expect(requireAdmin(event, deps)).rejects.toMatchObject({ httpStatus: 403, code: 'FORBIDDEN' })
    expect(deps.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[NFR-005][UT-INF-13] admits an active admin and observes a demotion on the next request', async () => {
    const { event, deps, maybeSingle } = guardFixture()
    maybeSingle.mockResolvedValueOnce({ data: { ...member, role: 'ADMIN' }, error: null })
    await expect(requireAdmin(event, deps)).resolves.toEqual({ ...actor, role: 'ADMIN' })
    await expect(requireAdmin(request(), deps)).rejects.toMatchObject({ httpStatus: 403, code: 'FORBIDDEN' })
    expect(deps.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })

  it('[NFR-005][UT-INF-13] never admits a suspended admin', async () => {
    const { event, deps } = guardFixture({ ...member, role: 'ADMIN', is_active: false })
    await expect(requireAdmin(event, deps)).rejects.toMatchObject({ httpStatus: 403, code: 'ACCOUNT_SUSPENDED' })
    expect(deps.clients.getServiceRoleClient).not.toHaveBeenCalled()
  })
})
