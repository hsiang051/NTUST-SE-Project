/**
 * [FR-024][NFR-005][INT-ACC-05] 個人檔案由本人送出目前密碼，並顯示刪帳阻擋結果。
 */
import { randomBytes } from 'node:crypto'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { UserProfileDto } from '#shared/types/account'
import ProfilePage from '~/pages/profile/index.vue'

const { useFetch, fetchMock } = vi.hoisted(() => ({ useFetch: vi.fn(), fetchMock: vi.fn() }))
mockNuxtImport('useFetch', () => useFetch)
mockNuxtImport('$fetch', () => fetchMock)

const profile: UserProfileDto = {
  id: '00000000-0000-4000-8000-000000000047',
  email: 'reader@example.test',
  nickname: '合成會員',
  role: 'MEMBER',
  isEmailVerified: true,
  averageRating: null,
  listingCount: 1,
  registeredAt: '2026-12-12T00:00:00.000Z',
}

beforeEach(() => {
  fetchMock.mockReset()
  useFetch.mockReturnValue({ data: ref(profile), error: ref(null), status: ref('success') })
})

describe('[FR-024][NFR-005][INT-ACC-05] 個人檔案刪帳表單', () => {
  it.each([
    { statusCode: 401, message: 'Email 或密碼不正確' },
    { statusCode: 409, message: '尚有未結束訂單或爭議，請處理完成後再申請刪除帳號' },
  ])('[FR-024][NFR-005][INT-ACC-05] 由會員輸入密碼送出 POST，保留並顯示 $statusCode 的拒絕訊息', async ({ statusCode, message }) => {
    fetchMock.mockRejectedValueOnce({ statusCode, data: { error: { message } } })
    const password = `Aa0${randomBytes(16).toString('hex')}`
    const wrapper = await mountSuspended(ProfilePage, { global: { stubs: { teleport: true } } })
    try {
      // Allow the action to reveal a form or dialog, then require an explicit password submission.
      if (!wrapper.findAll('form').some(form => /刪除帳號/.test(form.text()))) {
        const open = wrapper.findAll('button').find(button => /刪除帳號/.test(button.text()))
        expect(!!open, '個人檔案提供刪帳操作').toBe(true)
        await open!.trigger('click')
        await flushPromises()
      }
      const form = wrapper.findAll('form').find(candidate => /刪除帳號/.test(candidate.text()))
      expect(form?.attributes('method')?.toLowerCase()).toBe('post')
      await form!.get('input[type="password"]').setValue(password)
      await form!.trigger('submit')
      await flushPromises()

      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [path, options] = fetchMock.mock.calls[0]!
      expect(path).toBe('/api/auth/account/delete')
      expect(options.method).toBe('POST')
      expect(Object.keys(options.body)).toEqual(['currentPassword'])
      expect(options.body.currentPassword === password).toBe(true)
      expect(wrapper.text()).toContain(message)
    }
    finally {
      wrapper.unmount()
    }
  })
})
