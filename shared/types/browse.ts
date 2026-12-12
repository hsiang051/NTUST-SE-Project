import type { BookCategory } from './listing'

export interface BrowseSearchQuery {
  q?: string
  category?: BookCategory
  minPrice?: number
  maxPrice?: number
  page: number
}
