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
