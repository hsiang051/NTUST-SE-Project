/**
 * [FR-004][FR-019][BR-009][INT-AFS-01] 公開檔案顯示已保存的平均與該使用者的公開評價。
 */
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { PublicUserProfileDto } from '#shared/types/account'
import type { PublicReviewListDto } from '#shared/types/after-sales'
import PublicProfilePage from '~/pages/users/[id].vue'

const ratedUser: PublicUserProfileDto = {
  id: '20000000-0000-4000-8000-000000000001',
  nickname: '測試賣家',
  averageRating: 4.8,
}
const unratedUser: PublicUserProfileDto = {
  id: '20000000-0000-4000-8000-000000000002',
  nickname: '新加入賣家',
  averageRating: null,
}
const missingUserId = '20000000-0000-4000-8000-000000000003'
const latestReview = {
  id: '20000000-0000-4000-8000-000000000004',
  reviewerNickname: '測試買家',
  rating: 5,
  comment: '書況如實描述',
  createdAt: '2026-06-01T12:00:00Z',
}
const ratedReviews = [latestReview, ...[5, 5, 4].map((rating, index) => ({
  id: `20000000-0000-4000-8000-00000000000${index + 5}`,
  reviewerNickname: '另一位測試買家',
  rating,
  comment: null,
  createdAt: `2026-05-${31 - index}T12:00:00Z`,
}))]

function registerReviews() {
  const queries: URLSearchParams[] = []
  onTestFinished(registerEndpoint('/api/reviews', (event): PublicReviewListDto => {
    const query = new URL(event.path, 'http://localhost').searchParams
    queries.push(query)
    if (query.get('userId') === ratedUser.id) {
      return { items: ratedReviews, total: ratedReviews.length, averageRating: 4.8 }
    }
    return { items: [], total: 0, averageRating: null }
  }))
  return queries
}

describe('[FR-004][FR-019][BR-009][INT-AFS-01] 公開檔案的評價起始頁', () => {
  it('[FR-004][FR-019][BR-009][INT-AFS-01] 訪客能看見指定使用者的公開評價，平均仍為保存的 4.8', async () => {
    onTestFinished(registerEndpoint(`/api/users/${ratedUser.id}/public`, () => ratedUser))
    const queries = registerReviews()
    const wrapper = await mountSuspended(PublicProfilePage, { route: `/users/${ratedUser.id}` })
    onTestFinished(() => wrapper.unmount())

    expect(wrapper.get('h1').text()).toBe(ratedUser.nickname)
    expect(wrapper.text()).toContain('4.8')
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('測試買家 · 5 星')
      expect(wrapper.text()).toContain(latestReview.comment)
    })
    expect(queries[0]?.get('userId')).toBe(ratedUser.id)
    expect(queries[0]?.get('page')).toBe('1')
    expect(wrapper.text()).toContain('4.8')
    expect(wrapper.text()).not.toMatch(/5\.0\s*(?:星|\/\s*5)/)
  })

  it('[FR-004][FR-019][INT-AFS-01] 無評價使用者也會載入公開列表並保留空狀態', async () => {
    onTestFinished(registerEndpoint(`/api/users/${unratedUser.id}/public`, () => unratedUser))
    const queries = registerReviews()
    const wrapper = await mountSuspended(PublicProfilePage, { route: `/users/${unratedUser.id}` })
    onTestFinished(() => wrapper.unmount())

    expect(wrapper.get('h1').text()).toBe(unratedUser.nickname)
    await vi.waitFor(() => expect(queries[0]?.get('userId')).toBe(unratedUser.id))
    await flushPromises()
    expect(wrapper.text()).toContain('尚無評價')
    expect(wrapper.text()).not.toContain(latestReview.comment)
  })

  it('[FR-004][FR-019][INT-AFS-01] 查無公開檔案時維持 404 畫面且不請求評價', async () => {
    onTestFinished(registerEndpoint(`/api/users/${missingUserId}/public`, (event) => {
      event.node.res.statusCode = 404
      return { error: { code: 'NOT_FOUND', message: '查無此使用者' } }
    }))
    const queries = registerReviews()
    const wrapper = await mountSuspended(PublicProfilePage, { route: `/users/${missingUserId}` })
    onTestFinished(() => wrapper.unmount())

    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('查無此使用者')
    expect(queries).toHaveLength(0)
  })
})
