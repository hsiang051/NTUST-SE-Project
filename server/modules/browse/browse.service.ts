import type { BookDetailDto, BrowseSearchDto, BrowseSearchQuery } from '#shared/types/browse'
import type { BrowseRepository } from './browse.repository'

export class BrowseService {
  constructor(private readonly repository: BrowseRepository) {}

  async searchBooks(_query: BrowseSearchQuery): Promise<BrowseSearchDto> {
    throw new Error('Browse service search is pending implementation')
  }

  async getBookDetail(_bookId: string): Promise<BookDetailDto> {
    throw new Error('Browse service detail is pending implementation')
  }
}
