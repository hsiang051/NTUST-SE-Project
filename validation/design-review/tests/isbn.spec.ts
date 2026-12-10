import { describe, expect, it } from 'vitest'
import { buildBrowseKeywordFilter } from '../src/browse/keyword-filter'
import { parseBookIsbn, parseLookupIsbn } from '../src/listing/isbn-input'
import { normalizeIsbn } from '../src/shared/isbn'

const equivalentIsbns = [
  ['0-8044-2957-X', '9780804429573'],
  [' 0-8044 2957-x\t', '9780804429573'],
  ['978-0-8044-2957-3', '9780804429573'],
  ['0-306-40615-2', '9780306406157'],
  ['979-10-90636-07-1', '9791090636071'],
  ['9780000000040', '9780000000040'],
] as const

describe('共用完整 ISBN', () => {
  it.each(equivalentIsbns)('將 %s 正規化為 %s', (input, expected) => {
    expect(normalizeIsbn(input)).toBe(expected)
  })

  it.each([
    ['ISBN-10 校驗碼錯誤', '0-8044-2957-9'],
    ['ISBN-13 校驗碼錯誤', '9780804429574'],
    ['校驗碼正確但前綴無效', '9771234567898'],
    ['X 出現在 ISBN-10 中間', '08044X9570'],
    ['ISBN-13 末碼為 X', '978080442957X'],
    ['只有部分數字', '442957'],
    ['只有分隔符', ' - - '],
    ['夾帶其他符號', 'ISBN:9780804429573'],
  ])('拒絕 %s（%s）', (_, input) => {
    expect(normalizeIsbn(input)).toBeNull()
  })
})

describe('Listing 與 Browse 的呼叫端', () => {
  it.each(equivalentIsbns)('把 %s 用於相同的刊登鍵與完整 ISBN 搜尋', (input, expected) => {
    const listingKey = parseBookIsbn(input)
    expect(listingKey).toBe(expected)
    expect(parseLookupIsbn(input)).toBe(listingKey)
    expect(buildBrowseKeywordFilter(input)).toMatchObject({
      literal: input.trim(),
      isbnExact: listingKey,
    })
  })

  it.each([
    ['44-295', '44295'],
    ['442957-x', '442957X'],
    ['0-8044-2957-9', '0804429579'],
    ['978-0-8044-2957-4', '9780804429574'],
    ['9771234567898', '9771234567898'],
  ])('Listing 拒絕 %s，Browse 保留原詞及 ISBN 片段', (input, fragment) => {
    expect(() => parseBookIsbn(input)).toThrow('VALIDATION_ERROR')
    expect(() => parseLookupIsbn(input)).toThrow('VALIDATION_ERROR')
    expect(buildBrowseKeywordFilter(input)).toEqual({
      literal: input,
      isbnFragment: fragment,
      isbnExact: null,
    })
  })

  it('讓 ISBN 片段命中 Listing 產生的儲存鍵', () => {
    const shortQuery = buildBrowseKeywordFilter('44-295')
    expect(shortQuery).toEqual({ literal: '44-295', isbnFragment: '44295', isbnExact: null })
    expect(parseBookIsbn('9780804429573')).toContain(shortQuery?.isbnFragment)
    expect(buildBrowseKeywordFilter('0-8044-2957-X')).toEqual({
      literal: '0-8044-2957-X',
      isbnFragment: '080442957X',
      isbnExact: '9780804429573',
    })
  })

  it('保留一般搜尋文字的大小寫和符號供字面比對', () => {
    expect(buildBrowseKeywordFilter('  Hoare_100% (ed.)  ')).toEqual({
      literal: 'Hoare_100% (ed.)',
      isbnFragment: null,
      isbnExact: null,
    })
  })

  it.each([undefined, null, '', ' \t '])('Listing 將選填空值 %j 解析為 null', (input) => {
    expect(parseBookIsbn(input)).toBeNull()
  })

  it('必填查詢拒絕空白，Browse 空白查詢不加關鍵字條件', () => {
    expect(() => parseLookupIsbn(' \t ')).toThrow('VALIDATION_ERROR')
    expect(buildBrowseKeywordFilter(' \t ')).toBeNull()
  })

  it('只含連字號的輸入保留為 Browse 原詞', () => {
    expect(() => parseBookIsbn(' - ')).toThrow('VALIDATION_ERROR')
    expect(buildBrowseKeywordFilter(' - ')).toEqual({
      literal: '-',
      isbnFragment: null,
      isbnExact: null,
    })
  })
})
