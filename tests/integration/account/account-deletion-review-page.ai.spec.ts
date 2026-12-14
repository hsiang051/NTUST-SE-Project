/**
 * [FR-024][NFR-005][INT-ACC-05] 刪帳成功後等待登入頁跳轉，區分導航錯誤與刪帳錯誤。
 */
import { randomBytes } from 'node:crypto'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { UserProfileDto } from '#shared/types/account'
import ProfilePage from '~/pages/profile/index.vue'

const { useFetch, fetchMock, navigateTo, signOut } = vi.hoisted(() => ({
  useFetch: vi.fn(),
  fetchMock: vi.fn(),
  navigateTo: vi.fn(),
  signOut: vi.fn(),
}))
mockNuxtImport('useFetch', () => useFetch)
mockNuxtImport('$fetch', () => fetchMock)
mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useSupabaseClient', () => () => ({ auth: { signOut } }))

const profile: UserProfileDto = {
  id: '00000000-0000-4000-8000-000000000075',
  email: 'reader@example.test',
  nickname: '合成會員',
  role: 'MEMBER',
  isEmailVerified: true,
  averageRating: null,
  listingCount: 1,
  registeredAt: '2026-12-12T00:00:00.000Z',
}

beforeEach(() => {
  useFetch.mockReset().mockReturnValue({
    data: ref(profile), error: ref(null), status: ref('success'), refresh: vi.fn(),
  })
  fetchMock.mockReset().mockResolvedValue({ deleted: true })
  navigateTo.mockReset()
  signOut.mockReset().mockResolvedValue({ error: null })
})

async function openDeletionForm(errorHandler?: (error: unknown) => void) {
  const wrapper = await mountSuspended(ProfilePage, { global: { config: { errorHandler } } })
  const section = wrapper.get('section[aria-labelledby="delete-account-heading"]')
  await section.get('button').trigger('click')
  const form = section.get('form')
  await form.get('input[type="password"]').setValue(`Aa0${randomBytes(16).toString('hex')}`)
  return { wrapper, form }
}

describe('[FR-024][NFR-005][INT-ACC-05] 刪帳後的登入頁跳轉', () => {
  it('[FR-024][NFR-005][INT-ACC-05] 等待跳轉期間保留提交鎖並阻擋第二次 POST', async () => {
    const navigation = Promise.withResolvers<undefined>()
    navigateTo.mockReturnValue(navigation.promise)
    const { wrapper, form } = await openDeletionForm()
    try {
      await form.trigger('submit')
      await flushPromises()
      expect(navigateTo).toHaveBeenCalledExactlyOnceWith('/auth/login')
      expect.soft((form.get('button[type="submit"]').element as HTMLButtonElement).disabled).toBe(true)
      // Also exercise the handler guard, independent of the disabled button.
      await form.trigger('submit')
      await flushPromises()

      expect(fetchMock).toHaveBeenCalledTimes(1)
    }
    finally {
      navigation.resolve(undefined)
      await flushPromises()
      wrapper.unmount()
    }
  })

  it('[FR-024][NFR-005][INT-ACC-05] 跳轉拒絕時不報成刪帳失敗，也不交出未處理的錯誤', async () => {
    const navigation = Promise.withResolvers<undefined>()
    navigateTo.mockReturnValueOnce(navigation.promise)
    const errorHandler = vi.fn()
    const { wrapper, form } = await openDeletionForm(errorHandler)
    try {
      await form.trigger('submit')
      await flushPromises()
      expect(navigateTo).toHaveBeenCalledExactlyOnceWith('/auth/login')

      navigation.reject(new Error('模擬登入頁跳轉失敗'))
      await flushPromises()

      expect(wrapper.text()).not.toContain('刪除帳號失敗')
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(errorHandler).not.toHaveBeenCalled()
    }
    finally {
      navigation.resolve(undefined)
      wrapper.unmount()
    }
  })
})
