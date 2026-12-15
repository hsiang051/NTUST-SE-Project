/** [FR-011][FR-012][UI-BRW-01] Detail retry restores the verified buyer's checkout entry when both requests recover. */
import type { BookDetailDto } from '#shared/types/browse'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { expect, it, onTestFinished, vi } from 'vitest'
import BookDetailPage from '~/pages/books/[id].vue'

it('[FR-011][FR-012][UI-BRW-01] 詳情與身分查詢同時恢復後，重新載入會恢復已驗證買家的購買入口', async () => {
  const bookId = '10000000-0000-4000-8000-000000000001'
  const listingId = '20000000-0000-4000-8000-000000000001'
  const detail: BookDetailDto = {
    book: {
      id: bookId,
      title: '重試測試書目',
      author: '合成作者',
      category: 'OTHER',
      coverUrl: null,
      isbn: null,
      publisher: null,
      edition: null,
    },
    listings: [{
      id: listingId,
      sellerId: '30000000-0000-4000-8000-000000000001',
      price: 250,
      conditionDescription: '合成書況',
      photoUrls: [],
      seller: { nickname: '合成賣家', averageRating: null },
    }],
  }
  const verifiedBuyer = { id: '30000000-0000-4000-8000-000000000002', isEmailVerified: true }
  let recovered = false
  const failure = () => new Response(null, { status: 500 })
  onTestFinished(registerEndpoint(`/api/books/${bookId}`, () => recovered ? detail : failure()))
  onTestFinished(registerEndpoint('/api/auth/me', () => recovered ? verifiedBuyer : failure()))

  const wrapper = await mountSuspended(BookDetailPage, { route: `/books/${bookId}` })
  onTestFinished(() => wrapper.unmount())
  const retry = wrapper.get('[role="alert"] button')
  expect(retry.text()).toBe('重新載入')

  recovered = true
  await retry.trigger('click')
  await vi.waitFor(() => expect(wrapper.get('h1').text()).toBe(detail.book.title))
  await vi.waitFor(() => {
    expect(wrapper.find(`a[href="/orders/new?listingId=${listingId}"]`).exists()).toBe(true)
  })
})
