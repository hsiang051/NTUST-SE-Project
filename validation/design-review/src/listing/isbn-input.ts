import { normalizeIsbn } from '../shared/isbn'

export function parseLookupIsbn(input: string): string {
  const isbn13 = normalizeIsbn(input)
  if (isbn13 === null) throw new Error('VALIDATION_ERROR')
  return isbn13
}

export function parseBookIsbn(input?: string | null): string | null {
  if (input == null || input.trim() === '') return null
  return parseLookupIsbn(input)
}
