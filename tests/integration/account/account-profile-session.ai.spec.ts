/**
 * [FR-002][FR-004][INT-ACC-03] 個人檔案頁面改密碼後重登提示，以及登出遇 401（Session 已撤銷或逾期）時導回登入頁。
 */
import type { UserProfileDto } from '#shared/types/account'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProfilePage from '~/pages/profile/index.vue'

const { navigateTo, useFetch, fetchMock } = vi.hoisted(() => ({
  navigateTo: vi.fn(),
  useFetch: vi.fn(),
  fetchMock: vi.fn(),
}))

mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useFetch', () => useFetch)
mockNuxtImport('$fetch', () => fetchMock)

const profileData: UserProfileDto = {
  id: '00000000-0000-4000-8000-000000000047',
  email: 'reader@example.test',
  nickname: '書櫃讀者',
  role: 'MEMBER',
  isEmailVerified: true,
  averageRating: 4.8,
  listingCount: 3,
  registeredAt: '2026-12-12T00:00:00.000Z',
}

beforeEach(() => {
  vi.clearAllMocks()
  useFetch.mockReturnValue({
    data: ref<UserProfileDto | null>({ ...profileData }),
    error: ref(null),
    status: ref('success'),
    refresh: vi.fn(),
  })
})

describe('[FR-002][FR-004][INT-ACC-03] 個人檔案改密碼與逾期登出處理', () => {
  it('[FR-004][INT-ACC-03] 改密碼成功後提示使用者以新密碼重新登入', async () => {
    fetchMock.mockResolvedValueOnce({ updated: true })
    const wrapper = await mountSuspended(ProfilePage)
    const passwordForm = wrapper.get('form[data-testid="password-form"]')

    await passwordForm.get('input[name="currentPassword"]').setValue('OldPass123')
    await passwordForm.get('input[name="newPassword"]').setValue('NewPass123')
    await passwordForm.trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('密碼已更新')
    expect(wrapper.text()).toContain('重新登入')
    wrapper.unmount()
  })

  it('[FR-002][FR-004][INT-ACC-03] 登出遇 401（Session 已遭 GoTrue 撤銷或逾期）仍導回 /auth/login', async () => {
    fetchMock.mockRejectedValueOnce({
      statusCode: 401,
      data: { error: { code: 'UNAUTHORIZED', message: '請先登入' } },
    })
    const wrapper = await mountSuspended(ProfilePage)
    await wrapper.get('button[data-testid="logout-button"]').trigger('click')
    await flushPromises()

    expect(navigateTo).toHaveBeenCalledWith('/auth/login')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('[FR-002][INT-ACC-03] 登出遇非 401 錯誤（500）保留原頁並顯示錯誤訊息', async () => {
    fetchMock.mockRejectedValueOnce({
      statusCode: 500,
      data: { error: { code: 'INTERNAL_ERROR', message: '系統發生錯誤，請稍後再試' } },
    })
    const wrapper = await mountSuspended(ProfilePage)
    await wrapper.get('button[data-testid="logout-button"]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('系統發生錯誤，請稍後再試')
    expect(navigateTo).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
