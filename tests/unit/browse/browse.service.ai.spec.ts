/**
 * [FR-009][FR-011][UT-BRW-06] 空搜尋與不存在的書籍頁
 * [FR-011][UT-BRW-10] 書籍頁保留選填空值與全部在售刊登
 */
import { describe, expect, it, vi } from 'vitest'
import type { BrowseRepository } from '#server/modules/browse/browse.repository'
import type { BookDetailDto, BrowseSearchQuery } from '#shared/types/browse'
import { BrowseService } from '#server/modules/browse/browse.service'

const bookId = '10000000-0000-4000-8000-000000000001'

function mockService() {
  const repository = {
    searchBooks: vi.fn<BrowseRepository['searchBooks']>(),
    findBookDetail: vi.fn<BrowseRepository['findBookDetail']>(),
  }
  return { service: new BrowseService(repository), repository }
}

describe('[FR-009][FR-011][UT-BRW-06] 空搜尋與不存在的書籍頁', () => {
  it('[FR-009][UT-BRW-06] 查無關鍵字結果時回傳空清單，保留頁碼', async () => {
    const { service, repository } = mockService()
    const query: BrowseSearchQuery = { q: '無符合書目', page: 2 }
    const emptyPage = { books: [], page: 2, hasNext: false }
    repository.searchBooks.mockResolvedValueOnce(emptyPage)

    await expect(service.searchBooks(query)).resolves.toStrictEqual(emptyPage)
    expect(repository.searchBooks).toHaveBeenCalledExactlyOnceWith(query)
  })

  it('[FR-011][UT-BRW-06] 無公開詳情時回傳統一的 404 NOT_FOUND', async () => {
    const { service, repository } = mockService()
    repository.findBookDetail.mockResolvedValueOnce(null)

    await expect(service.getBookDetail(bookId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      httpStatus: 404,
    })
    expect(repository.findBookDetail).toHaveBeenCalledExactlyOnceWith(bookId)
  })
})

describe('[FR-011][UT-BRW-10] 書籍頁保留選填空值與全部在售刊登', () => {
  it('[FR-011][UT-BRW-10] 保留空白書目欄位及兩筆完整的刊登', async () => {
    const { service, repository } = mockService()
    const detail: BookDetailDto = {
      book: {
        id: bookId,
        title: '測試書目',
        author: '測試作者',
        category: 'HUMANITIES',
        coverUrl: null,
        isbn: null,
        publisher: null,
        edition: null,
      },
      listings: [
        {
          id: '20000000-0000-4000-8000-000000000001',
          sellerId: '30000000-0000-4000-8000-000000000001',
          price: 175,
          conditionDescription: '封面稍有折痕',
          photoUrls: ['https://browse.example.test/photos/front.jpg', 'https://browse.example.test/photos/back.jpg'],
          seller: { nickname: '賣家甲', averageRating: null },
        },
        {
          id: '20000000-0000-4000-8000-000000000002',
          sellerId: '30000000-0000-4000-8000-000000000002',
          price: 230,
          conditionDescription: '內頁無筆記',
          photoUrls: ['https://browse.example.test/photos/inside.jpg'],
          seller: { nickname: '賣家乙', averageRating: 4.8 },
        },
      ],
    }
    repository.findBookDetail.mockResolvedValueOnce(detail)

    await expect(service.getBookDetail(bookId)).resolves.toStrictEqual(detail)
    expect(repository.findBookDetail).toHaveBeenCalledExactlyOnceWith(bookId)
  })
})
