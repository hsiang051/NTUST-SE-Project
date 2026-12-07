import { compactIsbn, normalizeIsbn } from '../shared/isbn'

type BrowseKeywordFilter = {
  literal: string
  isbnFragment: string | null
  isbnExact: string | null
}

export function buildBrowseKeywordFilter(query: string): BrowseKeywordFilter | null {
  const literal = query.trim()
  if (literal === '') return null

  const compact = compactIsbn(literal)
  const isIsbnFragment = /^(?:\d{1,13}|\d{1,9}X)$/.test(compact)
  return {
    literal,
    isbnFragment: isIsbnFragment ? compact : null,
    isbnExact: normalizeIsbn(literal),
  }
}
