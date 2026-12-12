/**
 * Verification smoke unit tests for promoted DR-10 ISBN utility and Zod 4 schema.
 *
 * Author classification: AI-generated (`*.ai.spec.ts`, per AGENTS.md §5).
 * Requirement IDs: FR-006, FR-007, FR-009, BR-010 (SRS §6.1), DR-03, DR-10.
 * Test Case IDs: INIT-UT-01, INIT-UT-02 (initialization smoke tests only).
 * Formal cases use UT-*, INT-*, UI-* or E2E-* IDs per tests/README.md.
 */
import { describe, expect, it } from 'vitest'
import { IsbnFormSchema, IsbnSchema } from '#shared/schemas/isbn.schema'
import { compactIsbn, normalizeIsbn } from '#shared/utils/isbn'

describe('[FR-006][FR-007][FR-009][BR-010][INIT-UT-01] shared/utils/isbn', () => {
  it('removes hyphens and whitespace and uppercases check digit X', () => {
    expect(compactIsbn(' 0-8044 2957-x\t')).toBe('080442957X')
  })

  it.each([
    ['0-8044-2957-X', '9780804429573'],
    [' 0-8044 2957-x\t', '9780804429573'],
    ['978-0-8044-2957-3', '9780804429573'],
    ['0-306-40615-2', '9780306406157'],
    ['979-10-90636-07-1', '9791090636071'],
    ['9780000000040', '9780000000040'],
  ])('normalizes valid ISBN %s to canonical ISBN-13 %s', (input, expected) => {
    expect(normalizeIsbn(input)).toBe(expected)
  })

  it.each([
    ['invalid ISBN-10 check digit', '0-8044-2957-9'],
    ['invalid ISBN-13 check digit', '9780804429574'],
    ['invalid ISBN-13 prefix 977', '9771234567898'],
    ['X in middle of ISBN-10', '08044X9570'],
    ['X at end of ISBN-13', '978080442957X'],
    ['partial digits only', '442957'],
    ['separators only', ' - - '],
    ['extra text prefix', 'ISBN:9780804429573'],
    ['empty string', ''],
  ])('rejects %s (%s)', (_, input) => {
    expect(normalizeIsbn(input)).toBeNull()
  })
})

describe('[DR-03][DR-10][INIT-UT-02] shared/schemas/isbn.schema (Zod 4)', () => {
  it('parses and normalizes valid ISBN-10 input via Zod 4 schema', () => {
    expect(IsbnSchema.parse(' 0-8044-2957-x ')).toBe('9780804429573')
    expect(IsbnFormSchema.parse({ isbn: '978-0-8044-2957-3' })).toEqual({
      isbn: '9780804429573',
    })
  })

  it('rejects empty and malformed ISBN with validation error messages', () => {
    const emptyResult = IsbnSchema.safeParse('   ')
    expect(emptyResult.success).toBe(false)

    const invalidResult = IsbnFormSchema.safeParse({ isbn: '9780804429574' })
    expect(invalidResult.success).toBe(false)
    if (!invalidResult.success) {
      expect(invalidResult.error.issues[0]?.message).toContain('ISBN')
    }
  })
})
