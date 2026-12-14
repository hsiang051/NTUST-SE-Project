/**
 * [FR-002][FR-004][NFR-005][INT-ACC-03] 密碼表單在 Vue 接手前以 POST 原生送出。
 * [FR-004][UT-ACC-10][INT-ACC-05] 暱稱表單採用修剪後的 Unicode 碼點上限。
 */
import type { UserProfileDto } from '#shared/types/account'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { Browser } from 'happy-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LoginPage from '~/pages/auth/login.vue'
import ProfilePage from '~/pages/profile/index.vue'

const { useFetch, fetchMock } = vi.hoisted(() => ({
  useFetch: vi.fn(),
  fetchMock: vi.fn(),
}))
mockNuxtImport('useFetch', () => useFetch)
mockNuxtImport('$fetch', () => fetchMock)

const profile: UserProfileDto = {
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
  fetchMock.mockReset()
  useFetch.mockReturnValue({
    data: ref({ ...profile }),
    error: ref(null),
    status: ref('success'),
  })
})

describe('[FR-002][FR-004][NFR-005][INT-ACC-03] 密碼表單原生送出', () => {
  it.each([
    { path: '/auth/login', component: LoginPage, selector: 'form', passwordNames: ['password'] },
    { path: '/profile', component: ProfilePage, selector: '[data-testid="password-form"]', passwordNames: ['currentPassword', 'newPassword'] },
  ])('[FR-002][FR-004][NFR-005][INT-ACC-03] $path 無 JavaScript 時密碼只在 POST body', async ({ path, component, selector, passwordNames }) => {
    const wrapper = await mountSuspended(component)
    const html = wrapper.html()
    wrapper.unmount()

    const submissions: { method: string, url: URL, body: Record<string, unknown> }[] = []
    const browser = new Browser({
      settings: {
        enableJavaScriptEvaluation: false,
        fetch: {
          interceptor: {
            beforeAsyncRequest: async ({ request, window }) => {
              submissions.push({
                method: request.method,
                url: new URL(request.url),
                body: request.method === 'POST' ? Object.fromEntries(await request.formData()) : {},
              })
              return new window.Response('<p>received</p>', { headers: { 'Content-Type': 'text/html' } })
            },
          },
        },
      },
    })
    try {
      const page = browser.newPage()
      page.url = `https://app.example.test${path}`
      page.content = html
      const form = page.mainFrame.document.querySelector<HTMLFormElement>(selector)!
      const email = form.querySelector<HTMLInputElement>('input[type="email"]')
      if (email) email.value = profile.email
      for (const name of passwordNames) {
        form.querySelector<HTMLInputElement>(`input[name="${name}"]`)!.value = 'Example123'
      }
      form.requestSubmit(form.querySelector<HTMLButtonElement>('button[type="submit"]')!)
      await page.waitUntilComplete()

      expect(submissions).toHaveLength(1)
      const [submission] = submissions
      expect(submission!.method).toBe('POST')
      expect(submission!.url.search).toBe('')
      for (const name of passwordNames) expect(submission!.body[name]).toBe('Example123')
      expect(fetchMock).not.toHaveBeenCalled()
    }
    finally {
      await browser.close()
    }
  })
})

describe('[FR-004][UT-ACC-10][INT-ACC-05] 頁面暱稱長度', () => {
  it('[FR-004][UT-ACC-10][INT-ACC-05] 可輸入並送出修剪後的 49 個中文字加 📚', async () => {
    const nickname = '甲'.repeat(49) + '📚'
    fetchMock.mockResolvedValue({ ...profile, nickname })
    const wrapper = await mountSuspended(ProfilePage)
    try {
      const form = wrapper.get('form[data-testid="nickname-form"]')
      const input = form.get('input[name="nickname"]')
      expect(input.attributes('maxlength')).toBeUndefined()
      await input.setValue(`  ${nickname}  `)
      await form.trigger('submit')
      await flushPromises()

      expect(fetchMock).toHaveBeenCalledWith('/api/auth/profile', {
        method: 'PATCH',
        body: { nickname },
      })
      expect(wrapper.text()).toContain(nickname)
    }
    finally {
      wrapper.unmount()
    }
  })

  it('[FR-004][UT-ACC-10][INT-ACC-05] 超過 50 個 Unicode 碼點時顯示錯誤並拒絕 API 請求', async () => {
    const wrapper = await mountSuspended(ProfilePage)
    try {
      const form = wrapper.get('form[data-testid="nickname-form"]')
      await form.get('input[name="nickname"]').setValue('甲'.repeat(50) + '📚')
      await form.trigger('submit')

      expect(fetchMock).not.toHaveBeenCalled()
      expect(form.get('[role="alert"]').text()).toBe('暱稱不可超過 50 字')
    }
    finally {
      wrapper.unmount()
    }
  })
})
