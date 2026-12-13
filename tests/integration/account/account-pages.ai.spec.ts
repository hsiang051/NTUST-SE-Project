/**
 * [FR-002][FR-003][FR-004][NFR-001][NFR-005][INT-ACC-03][INT-ACC-05] 登入與私人個人檔案頁面呈現與互動。
 */
import type { UserProfileDto } from '#shared/types/account'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginPage from '~/pages/auth/login.vue'
import ProfilePage from '~/pages/profile/index.vue'
import { formatTaipeiDateTime } from '#shared/utils/date'

const { navigateTo, useFetch, fetchMock } = vi.hoisted(() => ({
  navigateTo: vi.fn(),
  useFetch: vi.fn(),
  fetchMock: vi.fn(),
}))

mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useFetch', () => useFetch)

const profileData: UserProfileDto = {
  id: '00000000-0000-4000-8000-000000000047',
  email: 'reader@example.test',
  nickname: '書櫃讀者',
  role: 'MEMBER',
  isEmailVerified: false,
  averageRating: 4.8,
  listingCount: 3,
  registeredAt: '2026-12-12T00:00:00.000Z',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('$fetch', fetchMock)
  fetchMock.mockResolvedValue(profileData)
  useFetch.mockReturnValue({
    data: ref<UserProfileDto | null>({ ...profileData }),
    error: ref(null),
    status: ref('success'),
    refresh: vi.fn(),
  })
})

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('[FR-002][NFR-001][INT-ACC-03] 登入頁面 /auth/login', () => {
  it('[FR-002][NFR-001][INT-ACC-03] 送出合法 Email 與密碼呼叫登入 API 並導向 /profile', async () => {
    const wrapper = await mountSuspended(LoginPage)
    await wrapper.get('input[type="email"]').setValue('Reader@Example.Test')
    await wrapper.get('input[type="password"]').setValue('Password123')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledWith('/api/auth/login', expect.objectContaining({
      method: 'POST',
      body: { email: 'Reader@Example.Test', password: 'Password123' },
    }))
    expect(navigateTo).toHaveBeenCalledWith('/profile')
    wrapper.unmount()
  })

  it.each([
    { statusCode: 401, message: 'Email 或密碼不正確' },
    { statusCode: 403, message: '此帳號已被停用，無法登入' },
  ])('[FR-002][NFR-005][INT-ACC-03] 登入失敗（$statusCode）顯示錯誤訊息且不導轉', async ({ statusCode, message }) => {
    fetchMock.mockRejectedValueOnce({ statusCode, data: { error: { message } } })
    const wrapper = await mountSuspended(LoginPage)
    await wrapper.get('input[type="email"]').setValue('reader@example.test')
    await wrapper.get('input[type="password"]').setValue('WrongPass123')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain(message)
    expect(navigateTo).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})

describe('[FR-003][FR-004][NFR-001][NFR-005][INT-ACC-05] 私人個人檔案頁面 /profile', () => {
  it('[FR-003][FR-004][NFR-005][INT-ACC-05] 顯示暱稱、唯讀 Email、未驗證提示、評價、刊登數與台灣時間', async () => {
    const wrapper = await mountSuspended(ProfilePage)
    const text = wrapper.text()
    expect(text).toContain(profileData.nickname)
    expect(text).toContain(profileData.email)
    expect(text).toContain('4.8')
    expect(text).toContain('3')
    expect(text).toContain(formatTaipeiDateTime(profileData.registeredAt))
    expect(text).toContain('尚未驗證')
    expect(wrapper.find('input[name="email"], input[type="email"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('[FR-004][INT-ACC-05] 送出暱稱表單僅傳送 nickname 並更新畫面顯示', async () => {
    fetchMock.mockResolvedValueOnce({ ...profileData, nickname: '更新後暱稱' })
    const wrapper = await mountSuspended(ProfilePage)
    const nicknameForm = wrapper.find('form[data-testid="nickname-form"]')
    expect(nicknameForm.exists()).toBe(true)

    await nicknameForm.get('input[name="nickname"]').setValue('更新後暱稱')
    await nicknameForm.trigger('submit')
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledWith('/api/auth/profile', expect.objectContaining({
      method: 'PATCH',
      body: { nickname: '更新後暱稱' },
    }))
    expect(wrapper.text()).toContain('更新後暱稱')
    wrapper.unmount()
  })

  it('[FR-004][INT-ACC-03] 送出改密碼表單成功顯示成功訊息並清空欄位；401 顯示錯誤訊息', async () => {
    fetchMock.mockResolvedValueOnce({ updated: true })
    const wrapper = await mountSuspended(ProfilePage)
    const passwordForm = wrapper.find('form[data-testid="password-form"]')
    expect(passwordForm.exists()).toBe(true)

    const currentInput = passwordForm.get('input[name="currentPassword"]')
    const newInput = passwordForm.get('input[name="newPassword"]')
    await currentInput.setValue('OldPass123')
    await newInput.setValue('NewPass123')
    await passwordForm.trigger('submit')
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledWith('/api/auth/password', expect.objectContaining({
      method: 'PUT',
      body: { currentPassword: 'OldPass123', newPassword: 'NewPass123' },
    }))
    expect((currentInput.element as HTMLInputElement).value).toBe('')
    expect((newInput.element as HTMLInputElement).value).toBe('')

    fetchMock.mockRejectedValueOnce({ statusCode: 401, data: { error: { message: 'Email 或密碼不正確' } } })
    await currentInput.setValue('WrongPass123')
    await newInput.setValue('NewPass123')
    await passwordForm.trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Email 或密碼不正確')
    wrapper.unmount()
  })

  it('[FR-002][INT-ACC-03] 點擊登出呼叫登出 API 並導回 /auth/login', async () => {
    fetchMock.mockResolvedValueOnce(undefined)
    const wrapper = await mountSuspended(ProfilePage)
    const logoutButton = wrapper.find('button[data-testid="logout-button"]')
    expect(logoutButton.exists()).toBe(true)

    await logoutButton.trigger('click')
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }))
    expect(navigateTo).toHaveBeenCalledWith('/auth/login')
    wrapper.unmount()
  })
})
