/**
 * [FR-004][FR-011][UI-BRW-01] 從公開刊登前往正確的賣家檔案。
 * [FR-003][FR-004][FR-012][UI-BRW-01] 公開瀏覽及購買導覽的身分差異。
 * [FR-011][UI-BRW-01] 書籍詳情失效、載入失敗重試及返回搜尋。
 */
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { UserProfileDto } from '#shared/types/account'
import type { ActiveListingDto, BookDetailDto } from '#shared/types/browse'
import BookDetailPage from '~/pages/books/[id].vue'

const sellerId = '30000000-0000-4000-8000-000000000001'
const buyerId = '30000000-0000-4000-8000-000000000002'
const listingId = '20000000-0000-4000-8000-000000000001'
const bookId = '10000000-0000-4000-8000-000000000001'
const profileHref = `/users/${sellerId}`
const checkoutHref = `/orders/new?listingId=${listingId}`

// sellerId is the proposed public navigation identifier for this test baseline.
const listing: ActiveListingDto & { sellerId: string } = {
  id: listingId,
  sellerId,
  price: 150,
  conditionDescription: '封面微磨損',
  photoUrls: [],
  seller: { nickname: '測試賣家', averageRating: 4.8 },
}

const detail: BookDetailDto = {
  book: {
    id: bookId,
    title: '河岸與星圖',
    author: '測試作者',
    category: 'SCIENCE',
    coverUrl: null,
    isbn: null,
    publisher: null,
    edition: null,
  },
  listings: [listing],
}

function profile(id: string, isEmailVerified: boolean): UserProfileDto {
  return {
    id,
    isEmailVerified,
    role: 'MEMBER',
    nickname: '測試會員',
    averageRating: null,
    email: 'member@example.invalid',
    listingCount: 0,
    registeredAt: '2026-01-01T00:00:00.000Z',
  }
}

async function openBook(account: UserProfileDto | number = 401, loadDetail: () => BookDetailDto | Response = () => detail) {
  onTestFinished(registerEndpoint('/api/auth/me', () =>
    typeof account === 'number' ? new Response(null, { status: account }) : account,
  ))
  onTestFinished(registerEndpoint(`/api/books/${bookId}`, loadDetail))
  const wrapper = await mountSuspended(BookDetailPage, { route: `/books/${bookId}` })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

describe('[FR-003][FR-004][FR-011][FR-012][UI-BRW-01] 書籍詳情跨模組導覽', () => {
  it('[FR-004][FR-011][UI-BRW-01] 訪客可從無照片的刊登開啟賣家的公開檔案', async () => {
    const wrapper = await openBook()
    const card = wrapper.get('article')
    expect(card.find(`a[href="${profileHref}"]`).exists()).toBe(true)
    expect(card.get(`a[href="${profileHref}"]`).text()).toContain(listing.seller.nickname)
  })

  it('[FR-012][UI-BRW-01] 已驗證買家可從刊登開啟帶有正確 listingId 的結帳頁', async () => {
    const wrapper = await openBook(profile(buyerId, true))
    expect(wrapper.get('article').find(`a[href="${checkoutHref}"]`).exists()).toBe(true)
  })

  it('[FR-012][UI-BRW-01] 訪客可從刊登前往登入', async () => {
    const wrapper = await openBook()
    const card = wrapper.get('article')
    expect(card.find('a[href^="/orders/new"]').exists()).toBe(false)
    expect(card.find('a[href="/auth/login"]').exists()).toBe(true)
  })

  it.each([
    { scenario: '未驗證會員', account: profile(buyerId, false) },
    { scenario: '刊登本人', account: profile(sellerId, true) },
    { scenario: '停用帳號', account: 403 },
  ])('[FR-003][FR-004][FR-011][FR-012][UI-BRW-01] $scenario可看刊登，但無可用的結帳連結', async ({ account }) => {
    const wrapper = await openBook(account)
    const card = wrapper.get('article')
    expect(card.text()).toContain(listing.conditionDescription)
    expect(card.find('a[href^="/orders/new"]').exists()).toBe(false)
  })
})

describe('[FR-011][UI-BRW-01] 書籍詳情錯誤導覽', () => {
  it('[FR-011][UI-BRW-01] 沒有在售刊登時可返回搜尋，頁面沒有購買入口', async () => {
    const wrapper = await openBook(401, () => new Response(null, { status: 404 }))

    expect(wrapper.get('[role="alert"]').text()).toContain('找不到可瀏覽的書籍')
    expect(wrapper.get('a[href="/"]').text()).toContain('返回書籍搜尋')
    expect(wrapper.find('a[href^="/orders/new"]').exists()).toBe(false)
  })

  it('[FR-011][UI-BRW-01] 讀取錯誤可由使用者重試並恢復書籍詳情', async () => {
    let available = false
    const wrapper = await openBook(401, () => available ? detail : new Response(null, { status: 500 }))
    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toContain('無法載入書籍')

    available = true
    await alert.get('button').trigger('click')

    await vi.waitFor(() => {
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      expect(wrapper.get('h1').text()).toBe(detail.book.title)
    })
  })
})
