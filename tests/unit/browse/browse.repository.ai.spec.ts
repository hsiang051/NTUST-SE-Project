/**
 * [FR-009][UT-BRW-03] 字面搜尋與 ISBN 等價鍵
 * [FR-010][UT-BRW-04] 同筆價格交集與書目分頁
 */
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { SupabaseBrowseRepository } from '#server/modules/browse/browse.repository'

function bookRows(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `11111111-1111-4111-8111-${String(index + 1).padStart(12, '0')}`,
    title: '同名書目',
    author: '測試作者',
    category: 'SCIENCE',
    cover_url: null,
  }))
}

function mockSearch(rows = bookRows(0)) {
  const requests: URL[] = []
  const client = createClient('https://browse.example.test', 'test-publishable-key', {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: {
      fetch: async (input) => {
        const url = new URL(input instanceof Request ? input.url : input)
        requests.push(url)
        return Response.json(rows)
      },
    },
  })
  return {
    repository: new SupabaseBrowseRepository(client),
    query() {
      expect(requests).toHaveLength(1)
      expect(requests[0]?.pathname).toBe('/rest/v1/books')
      return requests[0]!.searchParams
    },
  }
}

describe('[FR-009][UT-BRW-03] 字面搜尋與 ISBN 等價鍵', () => {
  it.each([
    { q: 'aBc', literal: 'aBc', isbnFilters: [] },
    {
      q: String.raw`引號"反斜線\%_*,().`,
      literal: String.raw`引號\"反斜線\\%_*,().`,
      isbnFilters: [],
    },
    { q: '8044-29', literal: '8044-29', isbnFilters: ['isbn.imatch."***=804429"'] },
    {
      q: '0-8044-2957-X',
      literal: '0-8044-2957-X',
      isbnFilters: ['isbn.imatch."***=080442957X"', 'isbn.eq."9780804429573"'],
    },
    { q: '0804429570', literal: '0804429570', isbnFilters: [] },
  ])('[FR-009][UT-BRW-03] 以字面值搜尋 $q 並檢查 ISBN 條件', async ({ q, literal, isbnFilters }) => {
    const search = mockSearch()
    await search.repository.searchBooks({ q, page: 1 })

    const expectedFilters = [
      `title.imatch."***=${literal}"`,
      `author.imatch."***=${literal}"`,
      `isbn.imatch."***=${literal}"`,
      ...isbnFilters,
    ]
    expect(search.query().get('or')).toBe(`(${expectedFilters.join(',')})`)
  })
})

describe('[FR-010][UT-BRW-04] 同筆價格交集與書目分頁', () => {
  it.each([
    { prices: { minPrice: 100, maxPrice: 200 }, filters: ['gte.100', 'lte.200'] },
    { prices: { minPrice: 100 }, filters: ['gte.100'] },
    { prices: { maxPrice: 200 }, filters: ['lte.200'] },
    { prices: {}, filters: [] },
  ])('[FR-010][UT-BRW-04] 在同一在售投影套用價格 $prices', async ({ prices, filters }) => {
    const search = mockSearch()
    await search.repository.searchBooks({ category: 'SCIENCE', page: 1, ...prices })

    const params = search.query()
    expect(params.get('select')).toContain('offer:browse_active_listings()')
    expect(params.get('offer')).toBe('not.is.null')
    expect(params.getAll('offer.price')).toEqual(filters)
    expect(params.get('category')).toBe('eq.SCIENCE')
    expect(params.get('order')).toBe('title.asc,id.asc')
  })

  it.each([
    { count: 24, page: 1, offset: 0, returned: 24, hasNext: false },
    { count: 25, page: 1, offset: 0, returned: 24, hasNext: true },
    { count: 1, page: 2, offset: 24, returned: 1, hasNext: false },
    { count: 0, page: 4, offset: 72, returned: 0, hasNext: false },
  ])('[FR-010][UT-BRW-04] 第 $page 頁收到 $count 筆書目時正確回傳分頁', async ({
    count, page, offset, returned, hasNext,
  }) => {
    const rows = bookRows(count)
    const search = mockSearch(rows)
    const result = await search.repository.searchBooks({ page })

    expect(search.query().get('offset')).toBe(String(offset))
    expect(search.query().get('limit')).toBe('25')
    expect(result).toStrictEqual({
      page,
      hasNext,
      books: rows.slice(0, returned).map(row => ({
        id: row.id,
        title: row.title,
        author: row.author,
        category: row.category,
        coverUrl: null,
      })),
    })
  })
})
