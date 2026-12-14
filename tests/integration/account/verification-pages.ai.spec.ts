/**
 * [FR-001][FR-003][NFR-008][INT-ACC-04] 註冊頁面及驗證信連結頁面。
 * [FR-003][UT-ACC-06] 個人檔案重寄驗證信。
 */
import { randomBytes } from 'node:crypto'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProfilePage from '~/pages/profile/index.vue'
import type { UserProfileDto } from '#shared/types/account'
import type { Component } from 'vue'

const { useFetch, fetchMock } = vi.hoisted(() => ({
  useFetch: vi.fn(),
  fetchMock: vi.fn(),
}))
mockNuxtImport('useFetch', () => useFetch)
mockNuxtImport('$fetch', () => fetchMock)

// Resolve the actual page when added. An absent page should fail its assertions without preventing collection.
const pages = import.meta.glob<{ default: Component }>('/app/pages/auth/*.vue')
async function mountPage(name: 'register' | 'verify', route = `/auth/${name}`) {
  const load = pages[`/app/pages/auth/${name}.vue`]
  expect(typeof load, `Nuxt page ${name} can be loaded`).toBe('function')
  return mountSuspended((await load!()).default, { route })
}

const profile: UserProfileDto = {
  id: '00000000-0000-4000-8000-000000000047',
  email: 'reader@example.test',
  nickname: '合成讀者',
  role: 'MEMBER',
  isEmailVerified: false,
  averageRating: null,
  listingCount: 0,
  registeredAt: '2026-12-12T00:00:00.000Z',
}

function returnProfile(isEmailVerified: boolean) {
  useFetch.mockImplementation(() => ({
    data: ref({ ...profile, isEmailVerified }),
    error: ref(null),
    status: ref('success'),
    refresh: vi.fn(),
  }))
}

function apiError(statusCode: number, message: string) {
  return { statusCode, data: { error: { message } } }
}

function resendButton(wrapper: Awaited<ReturnType<typeof mountSuspended>>) {
  return wrapper.findAll('button').find(button => /重[新寄].*驗證信/.test(button.text()))
}

beforeEach(() => {
  fetchMock.mockReset()
  returnProfile(false)
})

describe('[FR-001][FR-003][NFR-008][INT-ACC-04] 註冊表單', () => {
  it('[FR-001][FR-003][NFR-008][INT-ACC-04] 以 POST 只送必填資料，完成後提示驗證信並提供登入入口', async () => {
    const password = `Aa0${randomBytes(18).toString('hex')}`
    fetchMock.mockResolvedValueOnce(profile)
    const wrapper = await mountPage('register')
    try {
      const form = wrapper.get('form')
      expect(form.attributes('method')?.toLowerCase()).toBe('post')
      await form.get('input[type="email"]').setValue(profile.email)
      await form.get('input[type="password"]').setValue(password)
      await form.get('input[name="nickname"], input[autocomplete="nickname"]').setValue(profile.nickname)
      await form.trigger('submit')
      await flushPromises()
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [path, options] = fetchMock.mock.calls[0]!
      expect(path).toBe('/api/auth/register')
      expect(options.method).toBe('POST')
      expect(Object.keys(options.body).sort()).toEqual(['email', 'nickname', 'password'])
      expect(options.body.email).toBe(profile.email)
      expect(options.body.nickname).toBe(profile.nickname)
      expect(options.body.password === password).toBe(true)
      expect(wrapper.text()).toMatch(/驗證信/)
      expect(wrapper.find('a[href="/auth/login"]').exists()).toBe(true)
    }
    finally {
      wrapper.unmount()
    }
  })

  it('[FR-001][INT-ACC-04] 重複信箱顯示 API 錯誤', async () => {
    fetchMock.mockRejectedValueOnce(apiError(409, '此 Email 已被註冊'))
    const wrapper = await mountPage('register')
    try {
      await wrapper.get('input[type="email"]').setValue(profile.email)
      await wrapper.get('input[type="password"]').setValue(`Aa0${randomBytes(18).toString('hex')}`)
      await wrapper.get('input[name="nickname"], input[autocomplete="nickname"]').setValue(profile.nickname)
      await wrapper.get('form').trigger('submit')
      await flushPromises()
      expect(wrapper.text()).toContain('此 Email 已被註冊')
    }
    finally {
      wrapper.unmount()
    }
  })
})

describe('[FR-003][INT-ACC-04] 郵件連結頁面', () => {
  it.each([
    { status: 200, message: /驗證成功|已完成.*驗證/ },
    { status: 409, message: /驗證連結無效或已過期，請重新寄送驗證信/ },
  ])('[FR-003][INT-ACC-04] 頁面掛載後 POST，呈現 $status 的結果', async ({ status, message }) => {
    const token = randomBytes(32).toString('hex')
    if (status === 200) fetchMock.mockResolvedValueOnce({ verified: true })
    else fetchMock.mockRejectedValueOnce(apiError(status, '驗證連結無效或已過期，請重新寄送驗證信'))
    const wrapper = await mountPage('verify', `/auth/verify?token=${token}`)
    try {
      await flushPromises()
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [path, options] = fetchMock.mock.calls[0]!
      expect(path).toBe('/api/auth/verify-email')
      expect(options.method).toBe('POST')
      expect(options.body?.token === token).toBe(true)
      expect(wrapper.text()).toMatch(message)
      expect(wrapper.text().includes(token)).toBe(false)
    }
    finally {
      wrapper.unmount()
    }
  })
})

describe('[FR-003][UT-ACC-06] 個人檔案重寄', () => {
  it('[FR-003][UT-ACC-06] 已驗證會員沒有重寄操作', async () => {
    returnProfile(true)
    const wrapper = await mountSuspended(ProfilePage)
    try {
      expect(resendButton(wrapper)).toBeUndefined()
    }
    finally {
      wrapper.unmount()
    }
  })

  it.each([
    { status: 200, message: /驗證信已寄出|已寄出驗證信|已重新寄送/ },
    { status: 409, message: /請於 60 秒後再重新寄送驗證信/ },
    { status: 503, message: /寄信服務暫時無法使用，請稍後再試/ },
  ])('[FR-003][UT-ACC-06] 未驗證會員可重寄，在個人檔案呈現 $status 的結果', async ({ status, message }) => {
    if (status === 200) fetchMock.mockResolvedValueOnce({ sent: true })
    else fetchMock.mockRejectedValueOnce(apiError(status, status === 409
      ? '請於 60 秒後再重新寄送驗證信'
      : '寄信服務暫時無法使用，請稍後再試'))
    const wrapper = await mountSuspended(ProfilePage)
    try {
      const button = resendButton(wrapper)
      expect(!!button).toBe(true)
      await button!.trigger('click')
      await flushPromises()
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [path, options] = fetchMock.mock.calls[0]!
      expect(path).toBe('/api/auth/verification/resend')
      expect(options.method).toBe('POST')
      expect(options.body ?? {}).toEqual({})
      expect(wrapper.text()).toMatch(message)
    }
    finally {
      wrapper.unmount()
    }
  })
})
