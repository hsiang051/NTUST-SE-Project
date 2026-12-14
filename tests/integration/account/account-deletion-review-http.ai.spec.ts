// @vitest-environment node
/**
 * [FR-024][NFR-005][INT-ACC-05] 刪帳 HTTP 邊界只接受物件，格式錯誤回繁體中文。
 */
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  createApp,
  defineEventHandler,
  readBody,
  setResponseHeader,
  setResponseStatus,
  toNodeListener,
} from 'h3'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AuthContext } from '#shared/types/auth'
import { AccountService } from '#server/modules/account/account.service'

const actor: AuthContext = {
  userId: '00000000-0000-4000-8000-000000000075',
  email: 'reader@example.test',
  role: 'MEMBER',
  isEmailVerified: true,
  isActive: true,
}

let server: ReturnType<typeof createServer> | undefined
let origin: string
const getUserClient = vi.fn()
const getServiceRoleClient = vi.fn()

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', defineEventHandler)
  vi.stubGlobal('readBody', readBody)
  vi.stubGlobal('setResponseHeader', setResponseHeader)
  vi.stubGlobal('setResponseStatus', setResponseStatus)
  vi.stubGlobal('useRuntimeConfig', () => ({ public: { supabase: {} } }))
  const { default: deleteAccount } = await import('~~/server/api/auth/account/delete.post')

  const app = createApp()
  app.use('/api/auth/account/delete', defineEventHandler((event) => {
    // Model a request for which the existing server guard has already resolved the member.
    event.context.auth = actor
    event.context.authSource = {
      clients: { getUserClient, getServiceRoleClient },
      verifySession: vi.fn(),
    }
    event.context.requestId = 'account-deletion-review'
    return deleteAccount(event)
  }))
  const listener = createServer(toNodeListener(app))
  server = listener
  await new Promise<void>((resolve, reject) => {
    listener.once('error', reject)
    listener.listen(0, '127.0.0.1', resolve)
  })
  origin = `http://127.0.0.1:${(listener.address() as AddressInfo).port}`
})

afterAll(async () => {
  vi.unstubAllGlobals()
  if (server?.listening) {
    server.closeAllConnections()
    await new Promise<void>(resolve => server?.close(() => resolve()))
  }
})

function requestDeletion(body?: string) {
  return fetch(new URL('/api/auth/account/delete', origin), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  })
}

describe('[FR-024][NFR-005][INT-ACC-05] 刪帳 HTTP 請求格式', () => {
  it.each([
    { label: '空 body', body: undefined },
    { label: 'null', body: 'null' },
    { label: '陣列', body: '[]' },
  ])('[FR-024][NFR-005][INT-ACC-05] $label 回相同的繁體中文 400，未執行刪帳服務', async ({ body }) => {
    const deleteAccount = vi.spyOn(AccountService.prototype, 'requestAccountDeletion')
    try {
      const response = await requestDeletion(body)
      expect(response.status).toBe(400)
      expect.soft(await response.json()).toMatchObject({
        error: { code: 'VALIDATION_ERROR', message: '請提供有效的請求內容' },
      })
      expect(deleteAccount).not.toHaveBeenCalled()
    }
    finally {
      deleteAccount.mockRestore()
    }
  })

  it('[FR-024][NFR-005][INT-ACC-05] 目前密碼為空字串時保留欄位提示', async () => {
    const response = await requestDeletion('{"currentPassword":""}')
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR', message: '請輸入目前密碼以確認刪除帳號' },
    })
  })
})
