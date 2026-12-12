import type { SupabaseClient } from '@supabase/supabase-js'
import type { BookCardDto, BookDetailDto, BrowseSearchDto, BrowseSearchQuery } from '#shared/types/browse'
import { AppError } from '#shared/constants/error-codes'
import { compactIsbn, normalizeIsbn } from '#shared/utils/isbn'

const PAGE_SIZE = 24
const BOOK_CARD_COLUMNS = 'id, title, author, category, cover_url'
const ACTIVE_OFFER = 'offer:browse_active_listings()'

type BookCardRow = Omit<BookCardDto, 'coverUrl'> & { cover_url: string | null }

function toBookCard(row: BookCardRow): BookCardDto {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    category: row.category,
    coverUrl: row.cover_url,
  }
}

function literalPattern(term: string): string {
  // PostgreSQL's ***= director treats the entire term as literal text.
  // Escape the PostgREST quoted value before the SDK encodes the URL.
  return `"***=${term.replace(/["\\]/g, '\\$&')}"`
}

function keywordFilter(keyword: string): string {
  const original = literalPattern(keyword)
  const conditions = [
    `title.imatch.${original}`,
    `author.imatch.${original}`,
    `isbn.imatch.${original}`,
  ]

  const compact = compactIsbn(keyword)
  if (compact !== keyword && /^(?:\d{1,13}|\d{1,9}X)$/.test(compact)) {
    conditions.push(`isbn.imatch.${literalPattern(compact)}`)
  }

  const normalized = normalizeIsbn(keyword)
  if (normalized !== null) {
    conditions.push(`isbn.eq."${normalized}"`)
  }

  return conditions.join(',')
}

export interface BrowseRepository {
  searchBooks(query: BrowseSearchQuery): Promise<BrowseSearchDto>
  findBookDetail(bookId: string): Promise<BookDetailDto | null>
}

export class SupabaseBrowseRepository implements BrowseRepository {
  constructor(private readonly client: SupabaseClient) {}

  async searchBooks({ q, category, minPrice, maxPrice, page }: BrowseSearchQuery): Promise<BrowseSearchDto> {
    const offset = (page - 1) * PAGE_SIZE
    const query = this.client.from('books')
      .select(`${BOOK_CARD_COLUMNS}, ${ACTIVE_OFFER}`)
      .not('offer', 'is', null)
      .order('title', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + PAGE_SIZE)

    if (q !== undefined) query.or(keywordFilter(q))
    if (category !== undefined) query.eq('category', category)
    if (minPrice !== undefined) query.gte('offer.price', minPrice)
    if (maxPrice !== undefined) query.lte('offer.price', maxPrice)

    const { data, error } = await query.overrideTypes<BookCardRow[], { merge: false }>()
    if (error) throw new AppError('INTERNAL_ERROR')

    return {
      books: data.slice(0, PAGE_SIZE).map(toBookCard),
      page,
      hasNext: data.length > PAGE_SIZE,
    }
  }

  async findBookDetail(_bookId: string): Promise<BookDetailDto | null> {
    throw new Error('Browse detail is pending implementation')
  }
}
