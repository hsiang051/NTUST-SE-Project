/**
 * [FR-006][UT-INF-10] Prefer Google Books, fall back on misses and outages, and normalize both responses.
 */
import type { BookRequest, ExternalBookClient, ExternalBookMetadata } from '#server/modules/shared-infra/external-book.client'
import { describe, expect, it, vi } from 'vitest'
import { FallbackBookClient, GoogleBooksAdapter, OpenLibraryAdapter } from '#server/modules/shared-infra/external-book.client'

const isbn = '9780804429573'
const book: ExternalBookMetadata = {
  isbn,
  title: '合成書目',
  author: '測試作者',
  publisher: '範例出版社',
  coverUrl: 'https://images.example.test/cover.jpg',
  source: 'GOOGLE_BOOKS',
}
const backup = { ...book, source: 'OPEN_LIBRARY' as const }

function sources() {
  const primary = { lookupByIsbn: vi.fn<ExternalBookClient['lookupByIsbn']>().mockResolvedValue(book) }
  const fallback = { lookupByIsbn: vi.fn<ExternalBookClient['lookupByIsbn']>().mockResolvedValue(backup) }
  return { primary, fallback, client: new FallbackBookClient(primary, fallback) }
}

describe('[FR-006][UT-INF-10] ISBN fallback order', () => {
  it('[FR-006][UT-INF-10] returns the primary hit without calling the backup', async () => {
    const { primary, fallback, client } = sources()
    expect(await client.lookupByIsbn(isbn)).toStrictEqual(book)
    expect(primary.lookupByIsbn).toHaveBeenCalledExactlyOnceWith(isbn)
    expect(fallback.lookupByIsbn).not.toHaveBeenCalled()
  })

  it.each([
    { reason: 'timeout', error: new DOMException('timed out', 'TimeoutError') },
    { reason: '429', error: { statusCode: 429 } },
    { reason: '500', error: { statusCode: 500 } },
    { reason: '503', error: { statusCode: 503 } },
    { reason: 'no result', error: null },
  ])('[FR-006][UT-INF-10] uses the same ISBN for Open Library on $reason', async ({ error }) => {
    const { primary, fallback, client } = sources()
    if (error) primary.lookupByIsbn.mockRejectedValue(error)
    else primary.lookupByIsbn.mockResolvedValue(null)
    expect(await client.lookupByIsbn(isbn)).toStrictEqual(backup)
    expect(primary.lookupByIsbn).toHaveBeenCalledExactlyOnceWith(isbn)
    expect(fallback.lookupByIsbn).toHaveBeenCalledExactlyOnceWith(isbn)
    expect(primary.lookupByIsbn).toHaveBeenCalledBefore(fallback.lookupByIsbn)
  })

  it.each(['miss', 'network failure'])('[FR-006][UT-INF-10] allows manual entry after a double %s', async (outcome) => {
    const { primary, fallback, client } = sources()
    for (const source of [primary, fallback]) {
      if (outcome === 'miss') source.lookupByIsbn.mockResolvedValue(null)
      else source.lookupByIsbn.mockRejectedValue(new Error('offline'))
    }
    await expect(client.lookupByIsbn(isbn)).resolves.toBeNull()
    expect(fallback.lookupByIsbn).toHaveBeenCalledExactlyOnceWith(isbn)
  })
})

describe('[FR-006][UT-INF-10] Provider request and field mapping', () => {
  it('[FR-006][UT-INF-10] queries Google Books once with a four-second timeout and maps volumeInfo', async () => {
    const request = vi.fn<BookRequest>().mockResolvedValue({
      items: [{
        volumeInfo: {
          title: `  ${book.title} `, authors: [` ${book.author} `], publisher: ` ${book.publisher} `,
          imageLinks: { thumbnail: book.coverUrl }, description: 'unused',
        },
      }],
    })
    const client = new GoogleBooksAdapter(request)
    expect(await client.lookupByIsbn(isbn)).toStrictEqual(book)
    expect(request).toHaveBeenCalledExactlyOnceWith('https://www.googleapis.com/books/v1/volumes', {
      query: { q: `isbn:${isbn}` }, timeout: 4000, retry: 0,
    })
  })

  it('[FR-006][UT-INF-10] uses the ISBN key in the Open Library response and maps the nested fields', async () => {
    const request = vi.fn<BookRequest>().mockResolvedValue({
      'ISBN:9791090636071': { title: '另一筆書目' },
      [`ISBN:${isbn}`]: {
        title: ` ${book.title} `, authors: [{ name: ` ${book.author} ` }],
        publishers: [{ name: ` ${book.publisher} ` }], cover: { large: book.coverUrl },
      },
    })
    expect(await new OpenLibraryAdapter(request).lookupByIsbn(isbn)).toStrictEqual(backup)
    expect(request).toHaveBeenCalledExactlyOnceWith('https://openlibrary.org/api/books', {
      query: { bibkeys: `ISBN:${isbn}`, format: 'json', jscmd: 'data' }, timeout: 4000, retry: 0,
    })
  })

  it('[FR-006][UT-INF-10] trims and truncates to 200 Unicode code points without splitting surrogate pairs', async () => {
    const kept = '書'.repeat(199) + '📚'
    const raw = `  ${kept}尾  `
    const request = vi.fn<BookRequest>().mockResolvedValue({
      items: [{ volumeInfo: { title: raw, authors: [raw], publisher: raw } }],
    })
    expect(await new GoogleBooksAdapter(request).lookupByIsbn(isbn)).toStrictEqual({
      isbn, title: kept, author: kept, publisher: kept, coverUrl: null, source: 'GOOGLE_BOOKS',
    })
  })

  it('[FR-006][UT-INF-10] keeps missing optional fields null and leaves an absent author for the seller to supply', async () => {
    const google = vi.fn<BookRequest>().mockResolvedValue({ items: [{ volumeInfo: { title: '   ' } }] })
    const library = vi.fn<BookRequest>().mockResolvedValue({ [`ISBN:${isbn}`]: { title: ' 書名 ' } })
    const client = new FallbackBookClient(new GoogleBooksAdapter(google), new OpenLibraryAdapter(library))
    expect(await client.lookupByIsbn(isbn)).toStrictEqual({
      isbn, title: '書名', author: '', publisher: null, coverUrl: null, source: 'OPEN_LIBRARY',
    })
  })

  it('[FR-006][UT-INF-10] returns null for empty provider payloads and keeps optional Google configuration out of the backup request', async () => {
    const google = vi.fn<BookRequest>().mockResolvedValue({ totalItems: 0 })
    const library = vi.fn<BookRequest>().mockResolvedValue({})
    const client = new FallbackBookClient(new GoogleBooksAdapter(google, 'offline-marker'), new OpenLibraryAdapter(library))
    expect(await client.lookupByIsbn(isbn)).toBeNull()
    expect(google.mock.calls[0]?.[1].query.key).toBe('offline-marker')
    expect(library).toHaveBeenCalledOnce()
    expect(library.mock.calls[0]?.[1].query).not.toHaveProperty('key')
  })

  it('[FR-006][UT-INF-10] drops an unsafe cover URL while preserving the book', async () => {
    const request = vi.fn<BookRequest>().mockResolvedValue({
      items: [{ volumeInfo: { title: book.title, imageLinks: { thumbnail: 'data:text/plain,fixture' } } }],
    })
    expect(await new GoogleBooksAdapter(request).lookupByIsbn(isbn)).toMatchObject({ title: book.title, coverUrl: null })
  })
})
