/**
 * [FR-009][FR-010][UT-BRW-01] 搜尋欄位與分類白名單
 * [FR-010][UT-BRW-02] 價格範圍含端點
 * [FR-009][FR-011][UT-BRW-05] 書目識別與安全頁碼上限
 */
import { describe, expect, it } from 'vitest'
import { BookIdParamSchema, BrowseSearchQuerySchema } from '#shared/schemas/browse.schema'

describe('[FR-009][FR-010][UT-BRW-01] 搜尋欄位與分類白名單', () => {
  it('[FR-009][FR-010][UT-BRW-01] 省略空白選填條件', () => {
    expect(BrowseSearchQuerySchema.parse({
      q: '\u3000 ',
      category: '',
      minPrice: ' ',
      maxPrice: '',
    })).toStrictEqual({ page: 1 })
  })

  it.each([
    'LITERATURE',
    'BUSINESS',
    'SCIENCE',
    'HUMANITIES',
    'ART_DESIGN',
    'COMPUTER_IT',
    'LANGUAGE',
    'EXAM',
    'COMIC_LIGHT_NOVEL',
    'LIFESTYLE',
    'CHILDREN',
    'OTHER',
  ])('[FR-010][UT-BRW-01] 接受分類 %s', (category) => {
    expect(BrowseSearchQuerySchema.parse({ category }).category).toBe(category)
  })

  it('[FR-009][UT-BRW-01] 修剪前後空白並保留 200 字關鍵字及字面符號', () => {
    const keyword = `書${'📚'.repeat(196)}%_*`
    expect(BrowseSearchQuerySchema.parse({ q: `\u3000${keyword}  ` }).q).toBe(keyword)
  })

  it.each([
    { category: 'UNKNOWN' },
    { q: ['書名', '作者'] },
    { category: ['SCIENCE', 'HUMANITIES'] },
    { minPrice: ['1', '2'] },
    { maxPrice: ['100', '200'] },
    { page: ['1', '2'] },
    { sort: 'price' },
    { q: '甲\u0000乙' },
    { q: '書'.repeat(201) },
  ])('[FR-009][FR-010][UT-BRW-01] 拒絕不合法的查詢 %j', (query) => {
    expect(BrowseSearchQuerySchema.safeParse(query).success).toBe(false)
  })
})

describe('[FR-010][UT-BRW-02] 價格範圍含端點', () => {
  it.each([
    [{ minPrice: ' 100 ' }, { page: 1, minPrice: 100 }],
    [{ maxPrice: '100' }, { page: 1, maxPrice: 100 }],
    [{ minPrice: '100', maxPrice: '100' }, { page: 1, minPrice: 100, maxPrice: 100 }],
    [{ minPrice: '1', maxPrice: '100000' }, { page: 1, minPrice: 1, maxPrice: 100_000 }],
  ])('[FR-010][UT-BRW-02] 將有效價格 %j 轉成整數', (query, expected) => {
    expect(BrowseSearchQuerySchema.parse(query)).toStrictEqual(expected)
  })

  it('[FR-010][UT-BRW-02] 拒絕下限高於上限', () => {
    expect(BrowseSearchQuerySchema.safeParse({ minPrice: '101', maxPrice: '100' }).success).toBe(false)
  })

  it.each(['0', '100001', '1.5', '+1', '-1', '1e2'])(
    '[FR-010][UT-BRW-02] 上限與下限都拒絕無效價格 %s',
    (price) => {
      expect(BrowseSearchQuerySchema.safeParse({ minPrice: price }).success).toBe(false)
      expect(BrowseSearchQuerySchema.safeParse({ maxPrice: price }).success).toBe(false)
    },
  )
})

describe('[FR-009][FR-011][UT-BRW-05] 書目識別與安全頁碼上限', () => {
  it('[FR-011][UT-BRW-05] 接受有效書目 UUID', () => {
    const id = '11111111-1111-4111-8111-111111111111'
    expect(BookIdParamSchema.parse({ id })).toStrictEqual({ id })
  })

  it.each([{}, { id: '' }, { id: 'not-a-uuid' }])(
    '[FR-011][UT-BRW-05] 拒絕缺少或無效的書目 UUID %j',
    (params) => {
      expect(BookIdParamSchema.safeParse(params).success).toBe(false)
    },
  )

  it('[FR-009][UT-BRW-05] 缺省頁碼預設為 1', () => {
    expect(BrowseSearchQuerySchema.parse({})).toStrictEqual({ page: 1 })
  })

  it.each([
    ['2', 2],
    ['89478485', 89_478_485],
  ])('[FR-009][UT-BRW-05] 接受合法頁碼 %s', (page, expected) => {
    expect(BrowseSearchQuerySchema.parse({ page }).page).toBe(expected)
  })

  it.each(['', ' ', '0', '-1', '+1', '1.5', '1e2', '89478486'])(
    '[FR-009][UT-BRW-05] 拒絕空白或無效頁碼 %j',
    (page) => {
      expect(BrowseSearchQuerySchema.safeParse({ page }).success).toBe(false)
    },
  )
})
