/**
 * [FR-009][FR-010][FR-011][INT-BRW-01] 真實搜尋交集、分頁、書目詳情與 EXPLAIN／pg_trgm 結果一致性。
 * Uses the official Supabase 0000-0011 migrations and real PostgREST 16.7.
 * Cross-module note: Listing's GET /api/books/isbn route precedence (FR-006) is not merged on main yet
 * and remains tracked as a cross-module dependency on Listing #49.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BookDetailDto, BrowseSearchDto } from '#shared/types/browse'
import { browseDatabase, quote, service } from './browse-db.fixture'

const db = browseDatabase()
const isbn13 = '9780804429573'

let sellerId: string
let bookJiaId: string
let bookYiId: string
let wrongCategoryBookId: string
let nonSymbolBookId: string
let matching24BookIds: string[]
let expected25IdsInOrder: string[]

let handlers: Awaited<ReturnType<typeof db.loadBrowseHandlers>>

beforeAll(async () => {
  handlers = await db.loadBrowseHandlers()
  sellerId = db.member({ nickname: '搜尋測試賣家', averageRating: 4.5 })

  const makeBook = (
    title: string,
    author: string,
    category: 'SCIENCE' | 'LITERATURE',
    price: number,
    isbn: string | null = null,
  ) => db.createListingViaRpc(sellerId, {
    book: { title, author, isbn, publisher: '測試出版社', edition: '初版', category, coverUrl: null },
    price,
    conditionDescription: `價格 ${price} 書況`,
    photoPaths: [db.photo(sellerId)],
    photoDeclaration: true,
  })

  // Book 乙: same ISBN deduplication creates 1 book with 2 ACTIVE listings at 100 and 200.
  const yiFirst = makeBook('Alpha%', 'Beta', 'SCIENCE', 100, isbn13)
  const yiSecond = makeBook('Alpha%', 'Beta', 'SCIENCE', 200, isbn13)
  expect(yiSecond.book.id).toBe(yiFirst.book.id)
  bookYiId = yiFirst.book.id

  // 24 additional matching books in SCIENCE at price 150.
  matching24BookIds = Array.from({ length: 24 }, () => makeBook('Alpha%', 'Beta', 'SCIENCE', 150).book.id)

  // Book 甲: one book with two ACTIVE listings at 99 and 201 (neither inside 100..200).
  const jiaFirst = makeBook('Alpha%', 'Beta', 'SCIENCE', 99)
  bookJiaId = jiaFirst.book.id
  const jiaSecondListingId = randomUUID()
  db.sql(`BEGIN;
    INSERT INTO public.listings (id, book_id, seller_id, price, condition_description, photo_declaration, status)
    VALUES ('${jiaSecondListingId}', '${bookJiaId}', '${sellerId}', 201, '價格 201 書況', true, 'ACTIVE');
    INSERT INTO public.listing_photos (listing_id, position, storage_path)
    VALUES ('${jiaSecondListingId}', 1, ${quote(db.photo(sellerId))});
    COMMIT;`)

  // Wrong-category book and non-symbol control book (price 300 so excluded from 100..200).
  wrongCategoryBookId = makeBook('Alpha%', 'Beta', 'LITERATURE', 150).book.id
  nonSymbolBookId = makeBook('AlphaPlain', 'Gamma', 'SCIENCE', 300).book.id

  expected25IdsInOrder = [bookYiId, ...matching24BookIds].sort()
})

afterAll(() => {
  handlers?.restore()
})

describe('[FR-009][FR-010][FR-011][INT-BRW-01] 真實搜尋交集、分頁與查詢計畫', () => {
  it('[FR-009][FR-010][INT-BRW-01] 不分大小寫包含、ISBN 片段與等價鍵、符號字面比對及分類交集', async () => {
    const titleMatch = await handlers.callSearch<BrowseSearchDto>({ q: 'lPh', category: 'SCIENCE' })
    expect(titleMatch.status).toBe(200)
    expect(titleMatch.headers['Cache-Control']).toBe('no-store')
    const titleAllIds = [
      ...titleMatch.body.books.map(book => book.id),
      ...(await handlers.callSearch<BrowseSearchDto>({ q: 'lPh', category: 'SCIENCE', page: '2' })).body.books.map(book => book.id),
    ]
    expect(titleAllIds).toContain(bookYiId)
    expect(titleAllIds).toContain(bookJiaId)
    expect(titleAllIds).toContain(nonSymbolBookId)
    expect(titleAllIds).not.toContain(wrongCategoryBookId)

    const authorMatch = await handlers.callSearch<BrowseSearchDto>({ q: 'eTa', category: 'SCIENCE' })
    expect(authorMatch.status).toBe(200)
    expect(authorMatch.body.books.length).toBeGreaterThan(0)
    expect(authorMatch.body.books.every(book => book.author === 'Beta')).toBe(true)

    const isbnFragment = await handlers.callSearch<BrowseSearchDto>({ q: '8044-29' })
    expect(isbnFragment.status).toBe(200)
    expect(isbnFragment.body.books.map(book => book.id)).toStrictEqual([bookYiId])

    const isbn10Equivalent = await handlers.callSearch<BrowseSearchDto>({ q: '0-8044-2957-X' })
    expect(isbn10Equivalent.status).toBe(200)
    expect(isbn10Equivalent.body.books.map(book => book.id)).toStrictEqual([bookYiId])

    // Literal '%' must only match titles containing '%', never 'AlphaPlain'.
    const literalPercentPage1 = await handlers.callSearch<BrowseSearchDto>({ q: '%', category: 'SCIENCE', page: '1' })
    const literalPercentPage2 = await handlers.callSearch<BrowseSearchDto>({ q: '%', category: 'SCIENCE', page: '2' })
    const literalPercentIds = [
      ...literalPercentPage1.body.books.map(book => book.id),
      ...literalPercentPage2.body.books.map(book => book.id),
    ]
    expect(literalPercentIds).toHaveLength(26)
    expect(literalPercentIds).toContain(bookYiId)
    expect(literalPercentIds).toContain(bookJiaId)
    expect(literalPercentIds).not.toContain(nonSymbolBookId)
    expect(literalPercentIds).not.toContain(wrongCategoryBookId)
  })

  it('[FR-010][INT-BRW-01] 價格區間須由同一在售刊登同時滿足，且同書多筆僅出現一次並按順序分頁', async () => {
    const page1 = await handlers.callSearch<BrowseSearchDto>({
      q: 'lPh', category: 'SCIENCE', minPrice: '100', maxPrice: '200', page: '1',
    })
    const page2 = await handlers.callSearch<BrowseSearchDto>({
      q: 'lPh', category: 'SCIENCE', minPrice: '100', maxPrice: '200', page: '2',
    })
    const page3 = await handlers.callSearch<BrowseSearchDto>({
      q: 'lPh', category: 'SCIENCE', minPrice: '100', maxPrice: '200', page: '3',
    })

    expect(page1.status).toBe(200)
    expect(page1.body.page).toBe(1)
    expect(page1.body.hasNext).toBe(true)
    expect(page1.body.books).toHaveLength(24)

    expect(page2.status).toBe(200)
    expect(page2.body.page).toBe(2)
    expect(page2.body.hasNext).toBe(false)
    expect(page2.body.books).toHaveLength(1)

    expect(page3.status).toBe(200)
    expect(page3.body.page).toBe(3)
    expect(page3.body.hasNext).toBe(false)
    expect(page3.body.books).toStrictEqual([])

    const combinedIds = [...page1.body.books, ...page2.body.books].map(book => book.id)
    expect(combinedIds).toStrictEqual(expected25IdsInOrder)
    expect(new Set(combinedIds).size).toBe(25)
    expect(combinedIds).not.toContain(bookJiaId)
    expect(combinedIds).not.toContain(wrongCategoryBookId)
    expect(combinedIds).not.toContain(nonSymbolBookId)

    // Single-sided bounds include Book 甲 (201 >= 200; 99 <= 100) and Book 乙 (200 >= 200; 100 <= 100).
    const minOnlyPage1 = await handlers.callSearch<BrowseSearchDto>({ q: 'lPh', category: 'SCIENCE', minPrice: '200' })
    expect(minOnlyPage1.body.books.map(book => book.id)).toContain(bookYiId)
    expect(minOnlyPage1.body.books.map(book => book.id)).toContain(bookJiaId)

    const maxOnlyPage1 = await handlers.callSearch<BrowseSearchDto>({ q: 'lPh', category: 'SCIENCE', maxPrice: '100' })
    expect(maxOnlyPage1.body.books.map(book => book.id)).toContain(bookYiId)
    expect(maxOnlyPage1.body.books.map(book => book.id)).toContain(bookJiaId)
  })

  it('[FR-011][INT-BRW-01] 公開書目 UUID 路由回傳完整書目與在售刊登', async () => {
    const detail = await handlers.callDetail<BookDetailDto>(bookYiId)
    expect(detail.status).toBe(200)
    expect(detail.headers['Cache-Control']).toBe('no-store')
    expect(detail.body.book).toMatchObject({
      id: bookYiId,
      title: 'Alpha%',
      author: 'Beta',
      category: 'SCIENCE',
      isbn: isbn13,
    })
    expect(detail.body.listings.map(listing => listing.price).sort((a, b) => a - b)).toStrictEqual([100, 200])
  })

  it('[FR-009][FR-010][INT-BRW-01] 驗證 PostgREST 關聯與 EXPLAIN 查詢計畫及 pg_trgm 前後結果集合一致', async () => {
    const beforePage1 = await handlers.callSearch<BrowseSearchDto>({
      q: 'lPh', category: 'SCIENCE', minPrice: '100', maxPrice: '200', page: '1',
    })
    const beforePage2 = await handlers.callSearch<BrowseSearchDto>({
      q: 'lPh', category: 'SCIENCE', minPrice: '100', maxPrice: '200', page: '2',
    })
    const beforeIds = [...beforePage1.body.books, ...beforePage2.body.books].map(book => book.id)

    const explainSql = `EXPLAIN (FORMAT JSON)
      SELECT b.id, b.title, b.author, b.category, b.cover_url
      FROM public.books AS b
      WHERE EXISTS (
        SELECT 1 FROM public.browse_active_listings AS o
        WHERE o.book_id = b.id AND o.price >= 100 AND o.price <= 200
      )
      AND b.category = 'SCIENCE'
      AND (b.title ~* '***=lPh' OR b.author ~* '***=lPh' OR b.isbn ~* '***=lPh')
      ORDER BY b.title ASC, b.id ASC
      LIMIT 25 OFFSET 0;`

    const planBefore = JSON.parse(db.sql(service(explainSql)))
    expect(planBefore[0]?.Plan?.['Node Type']).toBeTruthy()

    db.sql(`
      CREATE EXTENSION IF NOT EXISTS pg_trgm;
      CREATE INDEX idx_test_books_title_trgm ON public.books USING gin (title gin_trgm_ops);
      CREATE INDEX idx_test_books_author_trgm ON public.books USING gin (author gin_trgm_ops);
      CREATE INDEX idx_test_books_isbn_trgm ON public.books USING gin (isbn gin_trgm_ops);
      ANALYZE public.books;
    `)

    try {
      const planAfter = JSON.parse(db.sql(service(explainSql)))
      expect(planAfter[0]?.Plan?.['Node Type']).toBeTruthy()

      const afterPage1 = await handlers.callSearch<BrowseSearchDto>({
        q: 'lPh', category: 'SCIENCE', minPrice: '100', maxPrice: '200', page: '1',
      })
      const afterPage2 = await handlers.callSearch<BrowseSearchDto>({
        q: 'lPh', category: 'SCIENCE', minPrice: '100', maxPrice: '200', page: '2',
      })
      const afterIds = [...afterPage1.body.books, ...afterPage2.body.books].map(book => book.id)
      expect(afterIds).toStrictEqual(beforeIds)
    }
    finally {
      db.sql(`
        DROP INDEX IF EXISTS public.idx_test_books_title_trgm;
        DROP INDEX IF EXISTS public.idx_test_books_author_trgm;
        DROP INDEX IF EXISTS public.idx_test_books_isbn_trgm;
      `)
    }
  })
})
