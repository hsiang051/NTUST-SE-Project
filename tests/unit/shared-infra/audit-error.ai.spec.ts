/**
 * [NFR-010][UT-INF-14] Map known errors and mask internal exceptions at the HTTP boundary.
 * [NFR-006][UT-INF-14] Persist complete audit entries through the privileged client or fail closed.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AuditLogInput } from '#server/modules/shared-infra/audit-log.service'
import type { ErrorCode } from '#shared/constants/error-codes'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { SupabaseAuditLogService } from '#server/modules/shared-infra/audit-log.service'
import { toHttpError } from '#server/utils/http-error'
import { AppError } from '#shared/constants/error-codes'

const requestId = 'req_test_14'
const internalMessage = 'PRIVATE_MARKER SELECT * FROM audit_logs'
const statuses = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  ACCOUNT_SUSPENDED: 403,
  EMAIL_NOT_VERIFIED: 403,
  VALIDATION_ERROR: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  LISTING_ALREADY_ORDERED: 409,
  INVALID_STATE_TRANSITION: 409,
  DEADLINE_EXPIRED: 422,
  IMAGE_TOO_LARGE: 413,
  IMAGE_UNSUPPORTED_FORMAT: 422,
  IMAGE_CORRUPTED: 422,
  IMAGE_NOT_FOUND: 422,
  EXTERNAL_SERVICE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
} satisfies Record<ErrorCode, number>

describe('[NFR-010][UT-INF-14] HTTP error boundary', () => {
  it.each([
    { kind: 'native exception', value: new Error(internalMessage) },
    { kind: 'database error', value: { code: '23505', message: internalMessage, hint: 'PRIVATE_HINT' } },
    { kind: 'unregistered code', value: { code: 'constructor', message: internalMessage } },
  ])('[NFR-010][UT-INF-14] masks a $kind and preserves the request ID', ({ value }) => {
    const response = toHttpError(value, requestId)
    expect(response).toStrictEqual({
      statusCode: 500,
      body: { error: { code: 'INTERNAL_ERROR', message: expect.stringMatching(/\S/), details: null, requestId } },
    })
    expect(JSON.stringify(response)).not.toMatch(/PRIVATE_|SELECT|audit_logs|stack|\.spec\.ts/i)
  })

  it.each(Object.keys(statuses) as ErrorCode[])('[NFR-010][UT-INF-14] maps %s to the registered HTTP status', (code) => {
    const error = new AppError(code)
    expect(error.httpStatus).toBe(statuses[code])
    const response = toHttpError(error, requestId)
    expect(response.statusCode).toBe(statuses[code])
    expect(response.body.error).toMatchObject({ code, requestId, message: expect.stringMatching(/\S/) })
  })

  it('[NFR-010][UT-INF-14] preserves the public message and deadline details of an explicit AppError', () => {
    const details = { deadline: '2026-12-10T10:00:00.000Z' }
    const message = '已超過操作期限，無法執行此操作'
    const error = new AppError(422, 'DEADLINE_EXPIRED', message, details)
    expect(toHttpError(error, requestId)).toStrictEqual({
      statusCode: 422,
      body: { error: { code: 'DEADLINE_EXPIRED', message, details, requestId } },
    })
  })

  it('[NFR-010][UT-INF-14] never forwards internal AppError messages or details', () => {
    const error = new AppError('INTERNAL_ERROR', internalMessage, { query: internalMessage })
    const response = toHttpError(error, requestId)
    expect(response.statusCode).toBe(500)
    expect(response.body.error.details).toBeNull()
    expect(JSON.stringify(response)).not.toMatch(/PRIVATE_|SELECT|audit_logs/)
  })

  it('[NFR-010][UT-INF-14] maps an Account-style domain error without copying arbitrary properties', () => {
    const error = Object.assign(new Error('暱稱不可為空'), { code: 'VALIDATION_ERROR', debug: internalMessage })
    const response = toHttpError(error, requestId)
    expect(response.statusCode).toBe(400)
    expect(response.body.error).toMatchObject({ code: 'VALIDATION_ERROR', requestId })
    expect(JSON.stringify(response)).not.toContain('PRIVATE_MARKER')
  })

  it('[NFR-010][UT-INF-14] exposes only field paths for Zod issues', () => {
    const schema = z.object({ photos: z.array(z.object({ path: z.string().min(50, internalMessage) })) })
    const { error } = schema.safeParse({ photos: [{ path: 'PRIVATE_INPUT' }] })
    const response = toHttpError(error, requestId)
    expect(response.statusCode).toBe(400)
    expect(response.body.error).toMatchObject({
      code: 'VALIDATION_ERROR', requestId, details: { fields: ['photos.0.path'] },
    })
    expect(JSON.stringify(response)).not.toMatch(/PRIVATE_|SELECT|audit_logs/)
  })
})

const timestamp = '2026-12-07T16:00:00.123Z'
const entry: AuditLogInput = {
  operatorId: '00000000-0000-4000-8000-000000000001',
  actionType: 'USER_SUSPEND',
  targetEntity: 'USER',
  targetId: '00000000-0000-4000-8000-000000000002',
  previousState: { isActive: true },
  newState: { isActive: false },
  note: '合成測試事件',
}

function auditFixture() {
  // The service role has INSERT only. Chaining a read would break this contract.
  const insert = vi.fn(async () => ({ error: null as Error | null }))
  const from = vi.fn(() => ({ insert }))
  const clients = {
    getServiceRoleClient: vi.fn(() => ({ from }) as unknown as SupabaseClient),
    getUserClient: vi.fn(),
  }
  const service = new SupabaseAuditLogService(clients, { nowUtc: () => new Date(timestamp) })
  return { service, clients, from, insert }
}

describe('[NFR-006][UT-INF-14] Audit log writes', () => {
  it('[NFR-006][UT-INF-14] records one complete suspension event via the privileged client', async () => {
    const { service, clients, from, insert } = auditFixture()
    await service.record(entry)
    expect(clients.getServiceRoleClient).toHaveBeenCalledOnce()
    expect(clients.getUserClient).not.toHaveBeenCalled()
    expect(from).toHaveBeenCalledWith('audit_logs')
    expect(insert).toHaveBeenCalledExactlyOnceWith({
      created_at: timestamp,
      operator_id: entry.operatorId,
      action_type: 'USER_SUSPEND',
      target_entity: 'USER',
      target_id: entry.targetId,
      previous_state: { isActive: true },
      new_state: { isActive: false },
      note: '合成測試事件',
    })
  })

  it('[NFR-006][UT-INF-14] accepts null states and stores an omitted note as null', async () => {
    const { service, insert } = auditFixture()
    await service.record({
      operatorId: entry.operatorId,
      actionType: 'RECIPIENT_PII_VIEW',
      targetEntity: 'ORDER',
      targetId: entry.targetId,
      previousState: null,
      newState: null,
    })
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      action_type: 'RECIPIENT_PII_VIEW', target_entity: 'ORDER', previous_state: null, new_state: null, note: null,
    }))
  })

  it.each(['returned', 'thrown'])('[NFR-006][NFR-010][UT-INF-14] fails closed on a %s write error', async (mode) => {
    const { service, insert } = auditFixture()
    const failure = new Error(internalMessage)
    if (mode === 'returned') insert.mockResolvedValueOnce({ error: failure })
    else insert.mockRejectedValueOnce(failure)
    await expect(service.record(entry)).rejects.toMatchObject({
      httpStatus: 500, code: 'INTERNAL_ERROR', message: expect.not.stringContaining('PRIVATE_MARKER'),
    })
    expect(insert).toHaveBeenCalledOnce()
  })
})
