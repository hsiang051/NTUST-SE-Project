/**
 * Shared ISBN-10 / ISBN-13 normalization and check-digit validation.
 *
 * Promoted from HW5 Design Review DR-10 (`validation/design-review/src/shared/isbn.ts`).
 * Requirements: FR-006, FR-007, FR-009, BR-010 (SRS §6.1).
 */

export function compactIsbn(input: string): string {
  return input.replace(/[-\s]/g, '').toUpperCase()
}

function isbn13CheckDigit(first12Digits: string): number {
  const sum = [...first12Digits].reduce(
    (total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3),
    0,
  )
  return (10 - (sum % 10)) % 10
}

export function normalizeIsbn(input: string): string | null {
  const isbn = compactIsbn(input)

  if (/^\d{9}[\dX]$/.test(isbn)) {
    const sum = [...isbn].reduce((total, digit, index) => {
      const value = digit === 'X' ? 10 : Number(digit)
      return total + value * (10 - index)
    }, 0)
    if (sum % 11 !== 0) return null

    const first12Digits = `978${isbn.slice(0, 9)}`
    return `${first12Digits}${isbn13CheckDigit(first12Digits)}`
  }

  if (/^97[89]\d{10}$/.test(isbn) && isbn13CheckDigit(isbn.slice(0, 12)) === Number(isbn[12])) {
    return isbn
  }

  return null
}
