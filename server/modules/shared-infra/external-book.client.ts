import { z } from 'zod'

export interface ExternalBookMetadata {
  isbn: string
  title: string
  author: string
  publisher: string | null
  coverUrl: string | null
  source: 'GOOGLE_BOOKS' | 'OPEN_LIBRARY'
}

export interface ExternalBookClient {
  lookupByIsbn(isbn13: string): Promise<ExternalBookMetadata | null>
}

export type BookRequest = (
  url: string,
  options: { query: Record<string, string>, timeout: number, retry: number },
) => Promise<unknown>

const requestOptions = { timeout: 4000, retry: 0 }
const text = z.string().trim().catch('')
const cover = z.string().trim().pipe(z.url({ protocol: /^https?$/ })).nullish().catch(null)
const googleVolumes = z.object({
  items: z.array(z.object({
    volumeInfo: z.object({
      title: text,
      authors: z.array(text).catch([]),
      publisher: text,
      imageLinks: z.object({ thumbnail: cover, smallThumbnail: cover }).nullish(),
    }).nullish(),
  })),
})
const names = z.array(z.object({ name: text })).catch([])
const libraryBook = z.object({
  title: text,
  authors: names,
  publishers: names,
  cover: z.object({ large: cover, medium: cover, small: cover }).nullish(),
})

// Match the listing form's limit in Unicode code points, not UTF-16 code units.
function field(value: string): string {
  return Array.from(value).slice(0, 200).join('').trimEnd()
}

export class GoogleBooksAdapter implements ExternalBookClient {
  constructor(private readonly request: BookRequest, private readonly apiKey?: string) {}

  async lookupByIsbn(isbn13: string): Promise<ExternalBookMetadata | null> {
    const query: Record<string, string> = { q: `isbn:${isbn13}` }
    if (this.apiKey) query.key = this.apiKey
    const result = await this.request('https://www.googleapis.com/books/v1/volumes', { ...requestOptions, query })
    const { data } = googleVolumes.safeParse(result)
    const book = data?.items.find(item => item.volumeInfo?.title)?.volumeInfo
    if (!book) return null
    return {
      isbn: isbn13,
      title: field(book.title),
      author: field(book.authors.filter(Boolean).join('、')),
      publisher: field(book.publisher) || null,
      coverUrl: book.imageLinks?.thumbnail ?? book.imageLinks?.smallThumbnail ?? null,
      source: 'GOOGLE_BOOKS',
    }
  }
}

export class OpenLibraryAdapter implements ExternalBookClient {
  constructor(private readonly request: BookRequest) {}

  async lookupByIsbn(isbn13: string): Promise<ExternalBookMetadata | null> {
    const key = `ISBN:${isbn13}`
    const result = await this.request('https://openlibrary.org/api/books', {
      ...requestOptions,
      query: { bibkeys: key, format: 'json', jscmd: 'data' },
    })
    const { data } = z.object({ [key]: libraryBook }).safeParse(result)
    const book = data?.[key]
    if (!book?.title) return null
    return {
      isbn: isbn13,
      title: field(book.title),
      author: field(book.authors.map(author => author.name).filter(Boolean).join('、')),
      publisher: field(book.publishers.map(publisher => publisher.name).filter(Boolean).join('、')) || null,
      coverUrl: book.cover?.large ?? book.cover?.medium ?? book.cover?.small ?? null,
      source: 'OPEN_LIBRARY',
    }
  }
}

export class FallbackBookClient implements ExternalBookClient {
  constructor(
    private readonly primary: ExternalBookClient,
    private readonly fallback: ExternalBookClient,
  ) {}

  async lookupByIsbn(isbn13: string): Promise<ExternalBookMetadata | null> {
    // A failed lookup must leave manual entry available, even if both providers are offline.
    for (const provider of [this.primary, this.fallback]) {
      const result = await provider.lookupByIsbn(isbn13).catch(() => null)
      if (result) return result
    }
    return null
  }
}
