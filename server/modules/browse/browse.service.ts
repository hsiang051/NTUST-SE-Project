import type { BookDetailDto, BrowseSearchDto, BrowseSearchQuery } from '#shared/types/browse'
import type { BrowseRepository } from './browse.repository'
import { AppError } from '#shared/constants/error-codes'

export class BrowseService {
  constructor(private readonly repository: BrowseRepository) {}

  searchBooks(query: BrowseSearchQuery): Promise<BrowseSearchDto> {
    return this.repository.searchBooks(query)
  }

  async getBookDetail(bookId: string): Promise<BookDetailDto> {
    const detail = await this.repository.findBookDetail(bookId)
    if (detail === null) throw new AppError('NOT_FOUND', '找不到可瀏覽的書籍')
    return detail
  }
}
