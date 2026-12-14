/**
 * [FR-009][FR-010][NFR-001][UI-BRW-01] 搜尋、單側與雙側篩選、翻頁及清除空結果。
 * [FR-011][NFR-001][UI-BRW-01] 書目與在售刊登、缺封面及無評價。
 * Nuxt interaction tests use offline endpoint fixtures. Device layout is checked separately.
 */
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { BookCardDto, BookDetailDto, BrowseSearchDto } from '#shared/types/browse'
import IndexPage from '~/pages/index.vue'
import BookDetailPage from '~/pages/books/[id].vue'

const firstBook: BookCardDto = {
  id: '10000000-0000-4000-8000-000000000001',
  title: '河岸與星圖',
  author: '測試作者甲',
  category: 'SCIENCE',
  coverUrl: null,
}

const secondBook: BookCardDto = {
  id: '10000000-0000-4000-8000-000000000002',
  title: '夜空觀察',
  author: '測試作者乙',
  category: 'SCIENCE',
  coverUrl: null,
}

const firstPhoto = 'https://browse.example.test/photos/first.jpg'
const secondPhoto = 'https://browse.example.test/photos/second.jpg'

function mockSearchEndpoint() {
  const requests: URLSearchParams[] = []
  onTestFinished(registerEndpoint('/api/books', (event): BrowseSearchDto => {
    const search = new URL(event.path, 'http://localhost').searchParams
    requests.push(search)
    const page = Number(search.get('page') ?? 1)
    return {
      books: search.get('q') === '查無此書' ? [] : [page === 2 ? secondBook : firstBook],
      hasNext: page === 1 && search.get('q') !== '查無此書',
      page,
    }
  }))
  return requests
}

function latestParams(requests: URLSearchParams[]) {
  const params = requests.at(-1)
  return {
    q: params?.get('q') || null,
    category: params?.get('category') || null,
    minPrice: params?.get('minPrice') || null,
    maxPrice: params?.get('maxPrice') || null,
    page: params === undefined ? null : Number(params.get('page') ?? 1),
  }
}

async function press(wrapper: VueWrapper, label: string) {
  const control = wrapper.findAll('button, a').find(node => node.text().trim() === label)
  if (!control) throw new Error(`找不到操作「${label}」`)
  await control.trigger('click')
}

describe('[FR-009][FR-010][NFR-001][UI-BRW-01] 瀏覽首頁互動', () => {
  it('[FR-009][FR-010][NFR-001][UI-BRW-01] 套用分類與價格、切換頁面、再次篩選回第一頁', async () => {
    const requests = mockSearchEndpoint()
    const wrapper = await mountSuspended(IndexPage, { route: '/?page=3' })
    onTestFinished(() => wrapper.unmount())

    await wrapper.get('input[name="q"]').setValue('星圖')
    await wrapper.get('select[name="category"]').setValue('SCIENCE')
    await wrapper.get('input[name="minPrice"]').setValue('100')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => {
      expect(latestParams(requests)).toStrictEqual({
        q: '星圖', category: 'SCIENCE', minPrice: '100', maxPrice: null, page: 1,
      })
      expect(wrapper.get(`a[href="/books/${firstBook.id}"]`).text()).toContain(firstBook.title)
    })

    await press(wrapper, '下一頁')

    await vi.waitFor(() => {
      expect(latestParams(requests)).toStrictEqual({
        q: '星圖', category: 'SCIENCE', minPrice: '100', maxPrice: null, page: 2,
      })
      expect(wrapper.get(`a[href="/books/${secondBook.id}"]`).text()).toContain(secondBook.title)
    })

    await press(wrapper, '上一頁')
    await vi.waitFor(() => expect(latestParams(requests).page).toBe(1))
    await press(wrapper, '下一頁')
    await vi.waitFor(() => expect(latestParams(requests).page).toBe(2))

    await wrapper.get('input[name="maxPrice"]').setValue('200')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => expect(latestParams(requests)).toStrictEqual({
      q: '星圖', category: 'SCIENCE', minPrice: '100', maxPrice: '200', page: 1,
    }))
  })

  it('[FR-009][FR-010][NFR-001][UI-BRW-01] 只填價格上限，空結果可清除條件', async () => {
    const requests = mockSearchEndpoint()
    const wrapper = await mountSuspended(IndexPage)
    onTestFinished(() => wrapper.unmount())

    await wrapper.get('input[name="q"]').setValue('查無此書')
    await wrapper.get('input[name="maxPrice"]').setValue('150')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => {
      expect(latestParams(requests)).toStrictEqual({
        q: '查無此書', category: null, minPrice: null, maxPrice: '150', page: 1,
      })
      expect(wrapper.text()).toContain('沒有符合條件的書籍')
    })

    await press(wrapper, '清除條件')

    await vi.waitFor(() => {
      expect(latestParams(requests)).toStrictEqual({
        q: null, category: null, minPrice: null, maxPrice: null, page: 1,
      })
      expect(wrapper.text()).toContain(firstBook.title)
    })
  })
})

describe('[FR-011][NFR-001][UI-BRW-01] 書籍詳情互動', () => {
  it('[FR-011][NFR-001][UI-BRW-01] 顯示缺封面、兩筆刊登及正確的評價與照片', async () => {
    const detail: BookDetailDto = {
      book: { ...firstBook, isbn: null, publisher: null, edition: null },
      listings: [
        {
          id: '20000000-0000-4000-8000-000000000001',
          sellerId: '30000000-0000-4000-8000-000000000001',
          price: 100,
          conditionDescription: '封面微磨損',
          photoUrls: [firstPhoto, secondPhoto],
          seller: { nickname: '賣家甲', averageRating: null },
        },
        {
          id: '20000000-0000-4000-8000-000000000002',
          sellerId: '30000000-0000-4000-8000-000000000002',
          price: 200,
          conditionDescription: '內頁無劃記',
          photoUrls: [],
          seller: { nickname: '賣家乙', averageRating: 4.8 },
        },
      ],
    }
    onTestFinished(registerEndpoint(`/api/books/${firstBook.id}`, () => detail))
    const wrapper = await mountSuspended(BookDetailPage, { route: `/books/${firstBook.id}` })
    onTestFinished(() => wrapper.unmount())

    expect(wrapper.get('h1').text()).toBe(firstBook.title)
    expect(wrapper.text()).toContain('無封面')
    expect(wrapper.text()).toContain('封面微磨損')
    expect(wrapper.text()).toContain('內頁無劃記')
    expect(wrapper.text()).toContain('賣家甲')
    expect(wrapper.text()).toContain('賣家乙')
    expect(wrapper.text()).toContain('尚無評價')
    expect(wrapper.text()).toContain('4.8')
    expect(wrapper.text()).not.toContain('0.0')

    const photos = wrapper.findAll('img')
      .filter(img => [firstPhoto, secondPhoto].includes(img.attributes('src') ?? ''))
    expect(photos.map(img => img.attributes('src'))).toStrictEqual([firstPhoto, secondPhoto])
    expect(photos.every(img => Boolean(img.attributes('alt')?.trim()))).toBe(true)
  })
})
