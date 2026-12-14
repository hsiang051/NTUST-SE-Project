/**
 * [FR-004][NFR-005][INT-ACC-05] 公開檔案頁面呈現（僅公開部分）。
 */
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import PublicProfilePage from '~/pages/users/[id].vue'

const { useFetch, useRoute } = vi.hoisted(() => ({ useFetch: vi.fn(), useRoute: vi.fn() }))
mockNuxtImport('useFetch', () => useFetch)
mockNuxtImport('useRoute', () => useRoute)

const userId = '00000000-0000-4000-8000-000000000098'

describe('[FR-004][NFR-005][INT-ACC-05] 公開檔案頁', () => {
  it('[FR-004][NFR-005][INT-ACC-05] 呈現暱稱與空評價，頁面不顯示其他欄位', async () => {
    useRoute.mockReturnValue({ params: { id: userId } })
    useFetch.mockReturnValueOnce({
      data: ref({ id: userId, nickname: '測試讀者', averageRating: null, email: 'private@example.test' }),
      error: ref(null),
      status: ref('success'),
    })
    const wrapper = await mountSuspended(PublicProfilePage)
    expect(wrapper.get('h1').text()).toBe('測試讀者')
    expect(wrapper.text()).toContain('尚無評價')
    expect(wrapper.text()).not.toContain('private@example.test')
    wrapper.unmount()
  })

  it('[FR-004][INT-ACC-05] 查無資料時顯示清楚的訊息', async () => {
    useRoute.mockReturnValue({ params: { id: userId } })
    useFetch.mockReturnValueOnce({
      data: ref(null),
      error: ref({ statusCode: 404 }),
      status: ref('error'),
    })
    const wrapper = await mountSuspended(PublicProfilePage)
    expect(wrapper.text()).toContain('查無此使用者')
    wrapper.unmount()
  })
})
