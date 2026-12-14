import type { PublicUserProfileDto } from './account'
import type { BookCategory } from './listing'

export interface BrowseSearchQuery {
  q?: string
  category?: BookCategory
  minPrice?: number
  maxPrice?: number
  page: number
}

export interface BookCardDto {
  id: string
  title: string
  author: string
  category: BookCategory
  coverUrl: string | null
}

export interface BrowseSearchDto {
  books: BookCardDto[]
  page: number
  hasNext: boolean
}

export interface ActiveListingDto {
  id: string
  sellerId: string
  price: number
  conditionDescription: string
  photoUrls: string[]
  seller: Pick<PublicUserProfileDto, 'nickname' | 'averageRating'>
}

export interface BookDetailDto {
  book: BookCardDto & {
    isbn: string | null
    publisher: string | null
    edition: string | null
  }
  listings: ActiveListingDto[]
}
