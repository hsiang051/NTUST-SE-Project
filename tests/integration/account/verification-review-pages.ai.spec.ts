/**
 * [FR-003][INT-ACC-04] 瀏覽器端的驗證連結與路由狀態。
 * [FR-003][FR-004][UT-ACC-06] 個人檔案與另一分頁完成的驗證同步。
 */
import { randomBytes } from 'node:crypto'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import VerifyPage from '~/pages/auth/verify.vue'
import ProfilePage from '~/pages/profile/index.vue'
import type { UserProfileDto } from '#shared/types/account'

const { useFetch, fetchMock, useResponseHeader } = vi.hoisted(() => ({
  useFetch: vi.fn(),
  fetchMock: vi.fn(),
  useResponseHeader: vi.fn(),
}))
mockNuxtImport('useFetch', () => useFetch)
mockNuxtImport('$fetch', () => fetchMock)
mockNuxtImport('useResponseHeader', () => useResponseHeader)

beforeEach(() => {
  fetchMock.mockReset()
  useFetch.mockReset()
  useResponseHeader.mockReset().mockImplementation(() => ref())
})

describe('[FR-003][INT-ACC-04] 驗證連結的瀏覽器行為', () => {
  it('[FR-003][INT-ACC-04] 客戶端掛載時不呼叫 SSR 回應 Header composable', async () => {
    const wrapper = await mountSuspended(VerifyPage, { route: '/auth/verify' })
    try {
      expect(useResponseHeader).not.toHaveBeenCalled()
    }
    finally {
      wrapper.unmount()
    }
  })

  it('[FR-003][INT-ACC-04] 驗證 POST 使用原始 Token，等待回應時即從網址與路由移除 Token', async () => {
    const token = randomBytes(32).toString('hex')
    const result = Promise.withResolvers<{ verified: true }>()
    const entryCount = window.history.length
    fetchMock.mockReturnValueOnce(result.promise)
    const wrapper = await mountSuspended(VerifyPage, {
      route: `/auth/verify?source=mail&token=${token}&source=inbox#verify-heading`,
    })
    try {
      const router = wrapper.vm.$router
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [path, options] = fetchMock.mock.calls[0]!
      expect(path).toBe('/api/auth/verify-email')
      expect(options.method).toBe('POST')
      expect(options.body?.token === token).toBe(true)
      expect(wrapper.text()).toContain('正在驗證 Email')
      await vi.waitFor(() => {
        expect('token' in router.currentRoute.value.query).toBe(false)
        expect(new URL(window.location.href).searchParams.has('token')).toBe(false)
      })
      expect(router.currentRoute.value.fullPath).toBe('/auth/verify?source=mail&source=inbox#verify-heading')
      expect(window.location.pathname).toBe('/auth/verify')
      expect(window.location.search).toBe('?source=mail&source=inbox')
      expect(window.location.hash).toBe('#verify-heading')
      expect(window.history.length).toBe(entryCount)
      expect(window.history.state.current).toBe(router.currentRoute.value.fullPath)

      result.resolve({ verified: true })
      await flushPromises()
      expect(wrapper.get('[role="status"]').text()).toContain('Email 驗證成功')
      expect(fetchMock).toHaveBeenCalledTimes(1)
    }
    finally {
      wrapper.unmount()
      result.resolve({ verified: true })
    }
  })

  it('[FR-003][INT-ACC-04] 重複 Token 參數會被清除並顯示無效連結', async () => {
    const tokens = Array.from({ length: 2 }, () => randomBytes(32).toString('hex'))
    const wrapper = await mountSuspended(VerifyPage, {
      route: `/auth/verify?token=${tokens[0]}&token=${tokens[1]}`,
    })
    try {
      expect(wrapper.get('[role="alert"]').text()).toContain('驗證連結無效或已過期')
      expect(fetchMock).not.toHaveBeenCalled()
      await vi.waitFor(() => {
        expect('token' in wrapper.vm.$router.currentRoute.value.query).toBe(false)
        expect(new URL(window.location.href).searchParams.has('token')).toBe(false)
      })
    }
    finally {
      wrapper.unmount()
    }
  })
})

describe('[FR-003][FR-004][UT-ACC-06] 個人檔案重寄時同步驗證狀態', () => {
  const profile: UserProfileDto = {
    id: '00000000-0000-4000-8000-000000000073',
    email: 'reader@example.test',
    nickname: '合成讀者',
    role: 'MEMBER',
    isEmailVerified: false,
    averageRating: null,
    listingCount: 0,
    registeredAt: '2026-12-12T00:00:00.000Z',
  }

  it.each([
    { message: '此帳號已完成 Email 驗證', shouldRefresh: true },
    { message: '請於 60 秒後再重新寄送驗證信', shouldRefresh: false },
    { message: '其他衝突', shouldRefresh: false },
  ])('[FR-003][FR-004][UT-ACC-06] 收到 409「$message」時，依原因決定是否重新讀取會員資料', async ({ message, shouldRefresh }) => {
    const data = ref({ ...profile })
    const refresh = vi.fn(async () => { data.value = { ...profile, isEmailVerified: true } })
    useFetch.mockReturnValue({ data, error: ref(null), status: ref('success'), refresh })
    fetchMock.mockRejectedValueOnce({ statusCode: 409, data: { error: { code: 'CONFLICT', message } } })
    const wrapper = await mountSuspended(ProfilePage)
    try {
      const resendButton = () => wrapper.findAll('button').find(button => button.text() === '重新寄送驗證信')
      await resendButton()!.trigger('click')
      await flushPromises()
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/auth/verification/resend', { method: 'POST' })
      expect(refresh).toHaveBeenCalledTimes(Number(shouldRefresh))
      expect(resendButton() === undefined).toBe(shouldRefresh)
      expect(wrapper.findAll('dd').map(element => element.text())).toContain(shouldRefresh ? '已驗證' : '尚未驗證')
      if (!shouldRefresh) expect(wrapper.get('[role="alert"]').text()).toBe(message)
    }
    finally {
      wrapper.unmount()
    }
  })
})
