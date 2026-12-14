import type { SupabaseClient } from '@supabase/supabase-js'
import type { ActiveListingDto, BookCardDto, BookDetailDto, BrowseSearchDto, BrowseSearchQuery } from '#shared/types/browse'
import { BROWSE_PAGE_SIZE } from '#shared/constants/browse'
import { AppError } from '#shared/constants/error-codes'
import { compactIsbn, normalizeIsbn } from '#shared/utils/isbn'

const DETAIL_BATCH_SIZE = 100
const BOOK_CARD_COLUMNS = 'id, title, author, category, cover_url'
const ACTIVE_OFFER = 'offer:browse_active_listings()'

type BookCardRow = Omit<BookCardDto, 'coverUrl'> & { cover_url: string | null }
type BookDetailRow = BookCardRow & Pick<BookDetailDto['book'], 'isbn' | 'publisher' | 'edition'>

interface ActiveListingRow {
  listing_id: string
  seller_id: string
  price: number
  condition_description: string
  photo_paths: string[]
}

interface PublicSellerRow {
  id: string
  nickname: string
  average_rating: number | null
}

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
    const offset = (page - 1) * BROWSE_PAGE_SIZE
    const query = this.client.from('books')
      .select(`${BOOK_CARD_COLUMNS}, ${ACTIVE_OFFER}`)
      .not('offer', 'is', null)
      .order('title', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + BROWSE_PAGE_SIZE)

    if (q !== undefined) query.or(keywordFilter(q))
    if (category !== undefined) query.eq('category', category)
    if (minPrice !== undefined) query.gte('offer.price', minPrice)
    if (maxPrice !== undefined) query.lte('offer.price', maxPrice)

    const { data, error } = await query.overrideTypes<BookCardRow[], { merge: false }>()
    if (error) throw new AppError('INTERNAL_ERROR')

    return {
      books: data.slice(0, BROWSE_PAGE_SIZE).map(toBookCard),
      page,
      hasNext: data.length > BROWSE_PAGE_SIZE,
    }
  }

  async findBookDetail(bookId: string): Promise<BookDetailDto | null> {
    const { data: book, error } = await this.client.from('books')
      .select(`${BOOK_CARD_COLUMNS}, isbn, publisher, edition, ${ACTIVE_OFFER}`)
      .eq('id', bookId)
      .not('offer', 'is', null)
      .maybeSingle()
      .overrideTypes<BookDetailRow, { merge: false }>()
    if (error) throw new AppError('INTERNAL_ERROR')
    if (book === null) return null

    const listings = await this.findActiveListings(bookId)
    if (listings.length === 0) return null

    const sellers = await this.findSellerProfiles(listings.map(listing => listing.seller_id))
    const photos = this.client.storage.from('listing-photos')

    return {
      book: {
        ...toBookCard(book),
        isbn: book.isbn,
        publisher: book.publisher,
        edition: book.edition,
      },
      listings: listings.map((listing) => {
        const seller = sellers.get(listing.seller_id)
        if (!seller) throw new AppError('INTERNAL_ERROR')

        return {
          id: listing.listing_id,
          sellerId: listing.seller_id,
          price: listing.price,
          conditionDescription: listing.condition_description,
          photoUrls: listing.photo_paths.map(path => photos.getPublicUrl(path).data.publicUrl),
          seller,
        }
      }),
    }
  }

  private async findActiveListings(bookId: string): Promise<ActiveListingRow[]> {
    const listings: ActiveListingRow[] = []
    let afterId: string | undefined

    // A short batch may reflect the Data API row cap, so keep reading until empty.
    for (;;) {
      const query = this.client.from('browse_active_listings')
        .select('listing_id, seller_id, price, condition_description, photo_paths')
        .eq('book_id', bookId)
        .order('listing_id', { ascending: true })
        .limit(DETAIL_BATCH_SIZE)

      if (afterId !== undefined) query.gt('listing_id', afterId)

      const { data, error } = await query.overrideTypes<ActiveListingRow[], { merge: false }>()
      if (error) throw new AppError('INTERNAL_ERROR')

      const last = data.at(-1)
      if (last === undefined) return listings

      listings.push(...data)
      afterId = last.listing_id
    }
  }

  private async findSellerProfiles(sellerIds: string[]): Promise<Map<string, ActiveListingDto['seller']>> {
    const ids = [...new Set(sellerIds)]
    const sellers = new Map<string, ActiveListingDto['seller']>()

    for (let offset = 0; offset < ids.length; offset += DETAIL_BATCH_SIZE) {
      let pending = ids.slice(offset, offset + DETAIL_BATCH_SIZE)

      // A short batch may reflect the Data API row cap, so keep fetching unresolved IDs until no progress.
      while (pending.length > 0) {
        const { data, error } = await this.client.from('public_user_profiles')
          .select('id, nickname, average_rating')
          .in('id', pending)
          .overrideTypes<PublicSellerRow[], { merge: false }>()
        if (error) throw new AppError('INTERNAL_ERROR')

        const unresolved = new Set(pending)
        for (const row of data) {
          if (unresolved.delete(row.id)) {
            sellers.set(row.id, { nickname: row.nickname, averageRating: row.average_rating })
          }
        }

        if (unresolved.size === pending.length) break
        pending = [...unresolved]
      }
    }

    return sellers
  }
}
