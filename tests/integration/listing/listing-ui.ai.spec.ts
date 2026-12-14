/**
 * [FR-005][FR-006][FR-007][FR-008][BR-010][BR-013][NFR-001][NFR-007]
 * Listing UI components (ListingStatusBadge, IsbnLookupBar, ListingPhotoUploader, ListingPublishForm)
 * and seller pages (/listings, /listings/new, /listings/[id]) integration specs.
 */
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ISBN_NOT_FOUND_MESSAGE, LISTING_PHOTOS_MAX } from '#shared/constants/listing'
import type { UserProfileDto } from '#shared/types/account'
import type {
  BookDto,
  ListingDto,
  ListingPhotoDto,
  ListingStatus,
} from '#shared/types/listing'
import type { UploadedImageDto } from '#shared/types/upload'
import { formatTaipeiDateTime } from '#shared/utils/date'
import IsbnLookupBar from '~/components/listing/IsbnLookupBar.vue'
import ListingPhotoUploader from '~/components/listing/ListingPhotoUploader.vue'
import ListingPublishForm from '~/components/listing/ListingPublishForm.vue'
import ListingStatusBadge from '~/components/listing/ListingStatusBadge.vue'
import ListingDetailPage from '~/pages/listings/[id].vue'
import ListingsIndexPage from '~/pages/listings/index.vue'
import NewListingPage from '~/pages/listings/new.vue'

interface EndpointTestEvent {
  path: string
  web?: { request?: Request }
  _requestBody?: unknown
  node: { res: { statusCode: number } }
}

function readEventQuery(event: EndpointTestEvent): Record<string, string> {
  return Object.fromEntries(new URL(event.path, 'http://localhost').searchParams.entries())
}

async function readEventJsonBody(event: EndpointTestEvent): Promise<unknown> {
  if (event.web?.request) {
    return await event.web.request.json()
  }
  if (typeof event._requestBody === 'string') {
    return JSON.parse(event._requestBody) as unknown
  }
  if (event._requestBody !== undefined) {
    return await new Response(event._requestBody as BodyInit).json()
  }
  return undefined
}

function setEventStatus(event: EndpointTestEvent, statusCode: number): void {
  event.node.res.statusCode = statusCode
}

function button(wrapper: VueWrapper, label: string) {
  const found = wrapper.findAll('button').find(item => item.text().trim() === label)
  if (!found) {
    throw new Error(`Expected button "${label}" to exist, found: ${wrapper.findAll('button').map(b => b.text().trim()).join(', ')}`)
  }
  return found
}

async function selectInputFile(wrapper: VueWrapper, file: File): Promise<void> {
  const input = wrapper.get('input[type="file"]')
  Object.defineProperty(input.element, 'files', {
    value: [file],
    configurable: true,
  })
  await input.trigger('change')
}

const SELLER_ID = '11111111-1111-4111-8111-111111111111'
const BOOK_ID = '22222222-2222-4222-8222-222222222222'
const LISTING_ID = '33333333-3333-4333-8333-333333333333'
const LISTING_ID_2 = '33333333-3333-4333-8333-333333333334'
const CREATED_AT = '2026-04-01T08:00:00.000Z'
const UPDATED_AT = '2026-04-02T09:30:00.000Z'

function uploadedPhotoPath(index: number): string {
  return `listing_photo/${SELLER_ID}/55555555-5555-4555-8555-5555555555${String(index).padStart(2, '0')}.jpg`
}

const PHOTO_1_PATH = `listing_photo/${SELLER_ID}/44444444-4444-4444-8444-444444444401.jpg`
const PHOTO_2_PATH = `listing_photo/${SELLER_ID}/44444444-4444-4444-8444-444444444402.png`

const PHOTO_1: ListingPhotoDto = {
  path: PHOTO_1_PATH,
  url: `https://example.invalid/storage/v1/object/public/listing-photos/${PHOTO_1_PATH}`,
}

const PHOTO_2: ListingPhotoDto = {
  path: PHOTO_2_PATH,
  url: `https://example.invalid/storage/v1/object/public/listing-photos/${PHOTO_2_PATH}`,
}

const { navigateToMock } = vi.hoisted(() => ({
  navigateToMock: vi.fn(),
}))

mockNuxtImport('navigateTo', () => navigateToMock)

const handlers = {
  authMe: vi.fn<(event: EndpointTestEvent) => Promise<unknown> | unknown>(),
  lookupIsbn: vi.fn<(event: EndpointTestEvent) => Promise<unknown> | unknown>(),
  uploadImage: vi.fn<(event: EndpointTestEvent) => Promise<unknown> | unknown>(),
  listListings: vi.fn<(event: EndpointTestEvent) => Promise<unknown> | unknown>(),
  createListing: vi.fn<(event: EndpointTestEvent) => Promise<unknown> | unknown>(),
  getListing: vi.fn<(event: EndpointTestEvent) => Promise<unknown> | unknown>(),
  editListing: vi.fn<(event: EndpointTestEvent) => Promise<unknown> | unknown>(),
  delistListing: vi.fn<(event: EndpointTestEvent) => Promise<unknown> | unknown>(),
  relistListing: vi.fn<(event: EndpointTestEvent) => Promise<unknown> | unknown>(),
}

registerEndpoint('/api/auth/me', {
  method: 'GET',
  handler: event => handlers.authMe(event as unknown as EndpointTestEvent),
})
registerEndpoint('/api/books/isbn', {
  method: 'GET',
  handler: event => handlers.lookupIsbn(event as unknown as EndpointTestEvent),
})
registerEndpoint('/api/uploads/images', {
  method: 'POST',
  handler: event => handlers.uploadImage(event as unknown as EndpointTestEvent),
})
registerEndpoint('/api/listings', {
  method: 'GET',
  handler: event => handlers.listListings(event as unknown as EndpointTestEvent),
})
registerEndpoint('/api/listings', {
  method: 'POST',
  handler: event => handlers.createListing(event as unknown as EndpointTestEvent),
})
registerEndpoint(`/api/listings/${LISTING_ID}`, {
  method: 'GET',
  handler: event => handlers.getListing(event as unknown as EndpointTestEvent),
})
registerEndpoint(`/api/listings/${LISTING_ID}`, {
  method: 'PATCH',
  handler: event => handlers.editListing(event as unknown as EndpointTestEvent),
})
registerEndpoint(`/api/listings/${LISTING_ID}/delist`, {
  method: 'POST',
  handler: event => handlers.delistListing(event as unknown as EndpointTestEvent),
})
registerEndpoint(`/api/listings/${LISTING_ID}/relist`, {
  method: 'POST',
  handler: event => handlers.relistListing(event as unknown as EndpointTestEvent),
})

function makeProfile(id: string): UserProfileDto {
  return {
    id,
    nickname: '測試賣家',
    averageRating: 4.8,
    email: 'seller@ntust.example.test',
    role: 'MEMBER',
    isEmailVerified: true,
    listingCount: 2,
    registeredAt: CREATED_AT,
  }
}

function makeBook(overrides: Partial<BookDto> = {}): BookDto {
  return {
    id: BOOK_ID,
    isbn: '9780804429573',
    title: '軟體工程導論',
    author: '測試作者',
    publisher: '測試出版社',
    edition: '初版',
    category: 'COMPUTER_IT',
    coverUrl: 'https://example.invalid/cover.jpg',
    ...overrides,
  }
}

function makeListing(overrides: Partial<ListingDto> = {}): ListingDto {
  return {
    id: LISTING_ID,
    book: makeBook(),
    price: 350,
    conditionDescription: '九成新，無劃記',
    status: 'ACTIVE',
    photoDeclaration: true,
    photos: [PHOTO_1, PHOTO_2],
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    ...overrides,
  }
}

function makeUploadedImage(index: number): UploadedImageDto {
  const path = uploadedPhotoPath(index)
  return {
    bucket: 'listing-photos',
    path,
    publicUrl: `https://example.invalid/storage/v1/object/public/listing-photos/${path}`,
    mimeType: 'image/jpeg',
    sizeBytes: 128,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  let uploadCounter = 0
  handlers.authMe.mockImplementation(() => makeProfile(SELLER_ID))
  handlers.lookupIsbn.mockImplementation(() => ({
    found: true,
    book: {
      title: '作業系統概念',
      author: '作者乙',
      publisher: '科學出版社',
      coverUrl: 'https://example.invalid/isbn-cover.jpg',
    },
  }))
  handlers.uploadImage.mockImplementation((event) => {
    setEventStatus(event, 201)
    uploadCounter += 1
    return makeUploadedImage(uploadCounter)
  })
  handlers.listListings.mockImplementation(() => [])
  handlers.createListing.mockImplementation((event) => {
    setEventStatus(event, 201)
    return makeListing()
  })
  handlers.getListing.mockImplementation(() => makeListing())
  handlers.editListing.mockImplementation(() => makeListing())
  handlers.delistListing.mockImplementation(() => makeListing({ status: 'INACTIVE' }))
  handlers.relistListing.mockImplementation(() => makeListing({ status: 'ACTIVE' }))
})

describe('[FR-005][NFR-001] ListingStatusBadge 元件', () => {
  it.each([
    ['ACTIVE', '上架中'],
    ['LOCKED', '交易進行中'],
    ['SOLD', '已售出'],
    ['INACTIVE', '已下架'],
  ] as const satisfies readonly [ListingStatus, string][])('[FR-005][NFR-001] 顯示刊登狀態 %s 中文標籤「%s」', async (status, label) => {
    const wrapper = await mountSuspended(ListingStatusBadge, { props: { status } })
    expect(wrapper.text()).toContain(label)
  })
})

describe('[FR-006][FR-007][BR-010][NFR-001] IsbnLookupBar 元件', () => {
  it('[FR-006][BR-010] 無效 ISBN 不得呼叫 API，顯示錯誤訊息且不觸發查詢事件', async () => {
    const wrapper = await mountSuspended(IsbnLookupBar)

    await wrapper.get('input[name="lookupIsbn"]').setValue('12345')
    await button(wrapper, '查詢 ISBN').trigger('click')
    await flushPromises()

    expect(handlers.lookupIsbn).not.toHaveBeenCalled()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.emitted('found')).toBeUndefined()
    expect(wrapper.emitted('notFound')).toBeUndefined()
  })

  it('[FR-006][FR-007] 合法 ISBN 命中時發出 found 事件；未命中時顯示「查無資料，請手動填寫」並保留輸入', async () => {
    let seenIsbn: string | undefined
    handlers.lookupIsbn.mockImplementationOnce((event) => {
      seenIsbn = readEventQuery(event).isbn
      return {
        found: true,
        book: {
          title: '離散數學',
          author: '作者丙',
          publisher: '理工出版',
          coverUrl: 'https://example.invalid/discrete.jpg',
        },
      }
    })

    const hitWrapper = await mountSuspended(IsbnLookupBar)
    await hitWrapper.get('input[name="lookupIsbn"]').setValue('978-0-8044-2957-3')
    await button(hitWrapper, '查詢 ISBN').trigger('click')
    await flushPromises()

    expect(handlers.lookupIsbn).toHaveBeenCalledTimes(1)
    expect(seenIsbn).toBe('9780804429573')
    expect(hitWrapper.emitted('found')?.[0]?.[0]).toStrictEqual({
      isbn: '9780804429573',
      book: {
        title: '離散數學',
        author: '作者丙',
        publisher: '理工出版',
        coverUrl: 'https://example.invalid/discrete.jpg',
      },
    })

    handlers.lookupIsbn.mockImplementationOnce(() => ({
      found: false,
      message: ISBN_NOT_FOUND_MESSAGE,
    }))

    const missWrapper = await mountSuspended(IsbnLookupBar)
    await missWrapper.get('input[name="lookupIsbn"]').setValue('9789861234564')
    await button(missWrapper, '查詢 ISBN').trigger('click')
    await flushPromises()

    expect(missWrapper.text()).toContain(ISBN_NOT_FOUND_MESSAGE)
    expect(missWrapper.emitted('notFound')?.[0]?.[0]).toBe('9789861234564')
    expect((missWrapper.get('input[name="lookupIsbn"]').element as HTMLInputElement).value).toBe('9789861234564')
  })
})

describe('[FR-008][NFR-007] ListingPhotoUploader 元件', () => {
  it('[FR-008][NFR-007] 阻擋不允許的檔案類型、上傳合法圖片並發出 update:modelValue', async () => {
    let seenPurpose: FormDataEntryValue | null = null
    let seenFileName: string | null = null
    handlers.uploadImage.mockImplementationOnce(async (event) => {
      if (!event.web?.request) {
        throw new Error('Expected event.web.request for FormData inspection')
      }
      const formData = await event.web.request.formData()
      seenPurpose = formData.get('purpose')
      const uploaded = formData.get('file')
      seenFileName = uploaded instanceof File ? uploaded.name : null
      setEventStatus(event, 201)
      return makeUploadedImage(1)
    })

    const wrapper = await mountSuspended(ListingPhotoUploader, {
      props: { modelValue: [], declaration: false },
    })

    const invalidFile = new File(['gif-bytes'], 'bad.gif', { type: 'image/gif' })
    await selectInputFile(wrapper, invalidFile)
    await flushPromises()

    expect(handlers.uploadImage).not.toHaveBeenCalled()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)

    const validFile = new File(['jpeg-bytes'], 'front.jpg', { type: 'image/jpeg' })
    await selectInputFile(wrapper, validFile)

    await vi.waitFor(() => {
      expect(wrapper.emitted('update:modelValue')?.[0]?.[0]).toStrictEqual([
        {
          path: uploadedPhotoPath(1),
          url: `https://example.invalid/storage/v1/object/public/listing-photos/${uploadedPhotoPath(1)}`,
        },
      ])
    })

    expect(handlers.uploadImage).toHaveBeenCalledTimes(1)
    expect(seenPurpose).toBe('listing_photo')
    expect(seenFileName).toBe('front.jpg')
  })

  it('[FR-008] 支援上移／下移／移除實拍照片、聲明勾選與最多 5 張上限鎖定', async () => {
    const photos: ListingPhotoDto[] = [PHOTO_1, PHOTO_2]
    const wrapper = await mountSuspended(ListingPhotoUploader, {
      props: { modelValue: photos, declaration: false },
    })

    const moveDownButtons = wrapper.findAll('button').filter(item => item.text().trim() === '下移')
    expect(moveDownButtons).toHaveLength(2)
    await moveDownButtons[0]!.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0]?.[0]).toStrictEqual([PHOTO_2, PHOTO_1])

    const moveUpButtons = wrapper.findAll('button').filter(item => item.text().trim() === '上移')
    await moveUpButtons[1]!.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[1]?.[0]).toStrictEqual([PHOTO_2, PHOTO_1])

    const removeButtons = wrapper.findAll('button').filter(item => item.text().trim() === '移除')
    await removeButtons[0]!.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[2]?.[0]).toStrictEqual([PHOTO_2])

    await wrapper.get('input[name="photoDeclaration"]').setValue(true)
    expect(wrapper.emitted('update:declaration')?.[0]?.[0]).toBe(true)

    const maxPhotos = Array.from({ length: LISTING_PHOTOS_MAX }, (_, idx) => {
      const path = `listing_photo/${SELLER_ID}/66666666-6666-4666-8666-6666666666${String(idx + 1).padStart(2, '0')}.jpg`
      return {
        path,
        url: `https://example.invalid/storage/v1/object/public/listing-photos/${path}`,
      }
    })
    const fullWrapper = await mountSuspended(ListingPhotoUploader, {
      props: { modelValue: maxPhotos, declaration: true },
    })
    expect((fullWrapper.get('input[type="file"]').element as HTMLInputElement).disabled).toBe(true)
  })
})

describe('[FR-005][FR-006][FR-007][FR-008][BR-010][BR-013][NFR-001][NFR-007] ListingPublishForm 元件（create / edit / relist）', () => {
  it('[FR-005][FR-006][FR-007][FR-008] create 模式阻擋未填／未聲明、支援 ISBN 自動回填並送出嚴格 CreateListingInput', async () => {
    const wrapper = await mountSuspended(ListingPublishForm, {
      props: { mode: 'create' },
    })

    await wrapper.get('form').trigger('submit')
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.emitted('submitCreate')).toBeUndefined()

    await wrapper.get('input[name="lookupIsbn"]').setValue('9780804429573')
    await button(wrapper, '查詢 ISBN').trigger('click')
    await flushPromises()

    expect((wrapper.get('input[name="isbn"]').element as HTMLInputElement).value).toBe('9780804429573')
    expect((wrapper.get('input[name="title"]').element as HTMLInputElement).value).toBe('作業系統概念')
    expect((wrapper.get('input[name="author"]').element as HTMLInputElement).value).toBe('作者乙')
    expect((wrapper.get('input[name="publisher"]').element as HTMLInputElement).value).toBe('科學出版社')
    expect((wrapper.get('input[name="coverUrl"]').element as HTMLInputElement).value).toBe('https://example.invalid/isbn-cover.jpg')

    await wrapper.get('select[name="category"]').setValue('COMPUTER_IT')
    await wrapper.get('input[name="price"]').setValue('480')
    await wrapper.get('textarea[name="conditionDescription"]').setValue('  九成五新，僅書角微損  ')
    await selectInputFile(wrapper, new File(['img'], 'book.jpg', { type: 'image/jpeg' }))
    await flushPromises()

    // Photo declaration is not checked yet
    await wrapper.get('form').trigger('submit')
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.emitted('submitCreate')).toBeUndefined()

    await wrapper.get('input[name="photoDeclaration"]').setValue(true)
    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('submitCreate')?.[0]?.[0]).toStrictEqual({
      book: {
        isbn: '9780804429573',
        title: '作業系統概念',
        author: '作者乙',
        publisher: '科學出版社',
        edition: null,
        category: 'COMPUTER_IT',
        coverUrl: 'https://example.invalid/isbn-cover.jpg',
      },
      conditionDescription: '九成五新，僅書角微損',
      price: 480,
      photoPaths: [uploadedPhotoPath(1)],
      photoDeclaration: true,
    })
  })

  it('[FR-006][FR-007][BR-010] create 模式 ISBN 查無資料時仍帶入合法 ISBN 至表單，手動補填送出保留 isbn', async () => {
    handlers.lookupIsbn.mockImplementationOnce(() => ({
      found: false,
      message: ISBN_NOT_FOUND_MESSAGE,
    }))

    const wrapper = await mountSuspended(ListingPublishForm, {
      props: { mode: 'create' },
    })

    await wrapper.get('input[name="lookupIsbn"]').setValue('978-986-1234-56-4')
    await button(wrapper, '查詢 ISBN').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain(ISBN_NOT_FOUND_MESSAGE)
    expect((wrapper.get('input[name="isbn"]').element as HTMLInputElement).value).toBe('9789861234564')

    await wrapper.get('input[name="title"]').setValue('手動補填書名')
    await wrapper.get('input[name="author"]').setValue('手動作者')
    await wrapper.get('select[name="category"]').setValue('SCIENCE')
    await wrapper.get('input[name="price"]').setValue('260')
    await wrapper.get('textarea[name="conditionDescription"]').setValue('八成新')
    await selectInputFile(wrapper, new File(['img'], 'manual.jpg', { type: 'image/jpeg' }))
    await flushPromises()
    await wrapper.get('input[name="photoDeclaration"]').setValue(true)
    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('submitCreate')?.[0]?.[0]).toStrictEqual({
      book: {
        isbn: '9789861234564',
        title: '手動補填書名',
        author: '手動作者',
        publisher: null,
        edition: null,
        category: 'SCIENCE',
        coverUrl: null,
      },
      conditionDescription: '八成新',
      price: 260,
      photoPaths: [uploadedPhotoPath(1)],
      photoDeclaration: true,
    })
  })

  it('[FR-005][FR-008] edit 模式唯讀書目、未異動照片省略 photo 欄位，異動照片時必須重新勾選實拍聲明', async () => {
    const wrapper = await mountSuspended(ListingPublishForm, {
      props: {
        mode: 'edit',
        initialListing: makeListing(),
      },
    })

    expect(wrapper.text()).toContain('軟體工程導論')
    expect(wrapper.text()).toContain('測試作者')
    for (const selector of ['input[name="title"]', 'input[name="author"]', 'select[name="category"]']) {
      const field = wrapper.find(selector)
      if (field.exists()) {
        expect((field.element as HTMLInputElement | HTMLSelectElement).disabled).toBe(true)
      }
    }

    await wrapper.get('input[name="price"]').setValue('300')
    await wrapper.get('textarea[name="conditionDescription"]').setValue('調整售價為 300')
    await wrapper.get('form').trigger('submit')

    const firstEmit = wrapper.emitted('submitEdit')?.[0]?.[0] as Record<string, unknown>
    expect(firstEmit).toStrictEqual({
      price: 300,
      conditionDescription: '調整售價為 300',
    })
    expect('photoPaths' in firstEmit).toBe(false)
    expect('photoDeclaration' in firstEmit).toBe(false)

    // Reorder photos -> photoDeclaration becomes required again
    const moveUpButtons = wrapper.findAll('button').filter(item => item.text().trim() === '上移')
    await moveUpButtons[1]!.trigger('click')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.emitted('submitEdit')).toHaveLength(1)

    await wrapper.get('input[name="photoDeclaration"]').setValue(true)
    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('submitEdit')?.[1]?.[0]).toStrictEqual({
      price: 300,
      conditionDescription: '調整售價為 300',
      photoPaths: [PHOTO_2.path, PHOTO_1.path],
      photoDeclaration: true,
    })
  })

  it('[FR-005][FR-008][BR-013] relist 模式必須同時勾選庫存確認與實拍聲明才發出 submitRelist', async () => {
    const wrapper = await mountSuspended(ListingPublishForm, {
      props: {
        mode: 'relist',
        initialListing: makeListing({ status: 'INACTIVE' }),
      },
    })

    await wrapper.get('form').trigger('submit')
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.emitted('submitRelist')).toBeUndefined()

    await wrapper.get('input[name="inStockConfirmed"]').setValue(true)
    await wrapper.get('form').trigger('submit')
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.emitted('submitRelist')).toBeUndefined()

    await wrapper.get('input[name="photoDeclaration"]').setValue(true)
    await wrapper.get('input[name="price"]').setValue('320')
    await wrapper.get('textarea[name="conditionDescription"]').setValue('重新上架確認庫存')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('submitRelist')?.[0]?.[0]).toStrictEqual({
      inStockConfirmed: true,
      price: 320,
      conditionDescription: '重新上架確認庫存',
      photoPaths: [PHOTO_1.path, PHOTO_2.path],
      photoDeclaration: true,
    })
  })

  it('[FR-005][FR-008][BR-013][NFR-001] 切換 edit／relist 保留未送出草稿與已上傳照片，且照片上傳中停用表單送出', async () => {
    const draftWrapper = await mountSuspended(ListingPublishForm, {
      props: {
        mode: 'edit',
        initialListing: makeListing({ status: 'INACTIVE' }),
      },
    })

    await draftWrapper.get('input[name="price"]').setValue('275')
    await draftWrapper.get('textarea[name="conditionDescription"]').setValue('尚未送出的草稿書況')
    await selectInputFile(draftWrapper, new File(['draft'], 'draft.jpg', { type: 'image/jpeg' }))
    await flushPromises()

    await draftWrapper.setProps({ mode: 'relist' })
    expect((draftWrapper.get('input[name="price"]').element as HTMLInputElement).value).toBe('275')
    expect((draftWrapper.get('textarea[name="conditionDescription"]').element as HTMLTextAreaElement).value).toBe('尚未送出的草稿書況')
    expect((draftWrapper.get('input[name="inStockConfirmed"]').element as HTMLInputElement).checked).toBe(false)

    await draftWrapper.get('input[name="inStockConfirmed"]').setValue(true)
    await draftWrapper.get('input[name="photoDeclaration"]').setValue(true)
    await draftWrapper.get('form').trigger('submit')

    expect(draftWrapper.emitted('submitRelist')?.[0]?.[0]).toStrictEqual({
      inStockConfirmed: true,
      price: 275,
      conditionDescription: '尚未送出的草稿書況',
      photoPaths: [PHOTO_1.path, PHOTO_2.path, uploadedPhotoPath(1)],
      photoDeclaration: true,
    })

    let resolveUpload!: (value: UploadedImageDto) => void
    handlers.uploadImage.mockImplementationOnce((event) => {
      setEventStatus(event, 201)
      return new Promise<UploadedImageDto>((resolve) => {
        resolveUpload = resolve
      })
    })

    const uploadWrapper = await mountSuspended(ListingPublishForm, {
      props: {
        mode: 'edit',
        initialListing: makeListing(),
      },
    })

    await selectInputFile(uploadWrapper, new File(['pending'], 'pending.jpg', { type: 'image/jpeg' }))
    await vi.waitFor(() => {
      expect((uploadWrapper.get('button[type="submit"]').element as HTMLButtonElement).disabled).toBe(true)
    })

    await uploadWrapper.get('form').trigger('submit')
    expect(uploadWrapper.emitted('submitEdit')).toBeUndefined()

    resolveUpload(makeUploadedImage(2))
    await vi.waitFor(() => {
      expect((uploadWrapper.get('button[type="submit"]').element as HTMLButtonElement).disabled).toBe(false)
    })

    await uploadWrapper.get('input[name="photoDeclaration"]').setValue(true)
    await uploadWrapper.get('form').trigger('submit')

    expect(uploadWrapper.emitted('submitEdit')?.[0]?.[0]).toStrictEqual({
      price: 350,
      conditionDescription: '九成新，無劃記',
      photoPaths: [PHOTO_1.path, PHOTO_2.path, uploadedPhotoPath(2)],
      photoDeclaration: true,
    })
  })
})

describe('[FR-005][FR-007][FR-008][BR-010][BR-013][NFR-001] /listings、/listings/new 與 /listings/[id] 頁面整合', () => {
  it('[FR-005][NFR-001] /listings 顯示刊登列表、狀態篩選、兩段式下架與載入失敗提示', async () => {
    const activeListing = makeListing({ id: LISTING_ID, status: 'ACTIVE' })
    const inactiveListing = makeListing({
      id: LISTING_ID_2,
      status: 'INACTIVE',
      book: makeBook({ id: '22222222-2222-4222-8222-222222222223', title: '已下架教科書' }),
      price: 220,
    })

    handlers.listListings.mockImplementation(() => [activeListing, inactiveListing])
    handlers.delistListing.mockImplementation(() => makeListing({ id: LISTING_ID, status: 'INACTIVE' }))

    const wrapper = await mountSuspended(ListingsIndexPage, { route: '/listings' })
    await flushPromises()

    expect(wrapper.text()).toContain('軟體工程導論')
    expect(wrapper.text()).toContain('NT$350')
    expect(wrapper.text()).toContain(formatTaipeiDateTime(CREATED_AT))
    expect(wrapper.text()).toContain('上架中')
    expect(wrapper.text()).toContain('已下架教科書')
    expect(wrapper.find('a[href="/listings/new"]').exists()).toBe(true)
    expect(wrapper.find(`a[href="/listings/${LISTING_ID}"]`).exists()).toBe(true)

    await wrapper.get('select[name="status"]').setValue('INACTIVE')
    expect(wrapper.text()).toContain('已下架教科書')
    expect(wrapper.text()).not.toContain('軟體工程導論')

    await wrapper.get('select[name="status"]').setValue('ACTIVE')
    expect(wrapper.text()).toContain('軟體工程導論')
    expect(wrapper.text()).not.toContain('已下架教科書')

    // Two-step delist
    await button(wrapper, '下架').trigger('click')
    expect(handlers.delistListing).not.toHaveBeenCalled()
    await button(wrapper, '確認下架').trigger('click')
    await vi.waitFor(() => {
      expect(handlers.delistListing).toHaveBeenCalledTimes(1)
      expect(wrapper.text()).not.toContain('確認下架')
    })

    // Switch back to all and ensure updated listing shows INACTIVE
    await wrapper.get('select[name="status"]').setValue('')
    await vi.waitFor(() => {
      const listText = wrapper.get('ul').text()
      expect(listText).toContain('軟體工程導論')
      expect(listText).toContain('已下架')
      expect(listText).not.toContain('上架中')
    })

    handlers.listListings.mockImplementationOnce((event) => {
      setEventStatus(event, 500)
      return {
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: '無法載入刊登列表',
          details: null,
          requestId: 'req_list_err',
        },
      }
    })
    const errWrapper = await mountSuspended(ListingsIndexPage, { route: '/listings' })
    await flushPromises()
    expect(errWrapper.get('[role="alert"]').text()).toContain('無法載入刊登列表')
  })

  it('[FR-005][FR-007][FR-008][BR-010] /listings/new 顯示 409 重複書目提示，於 201 成功後跳轉 /listings/:id', async () => {
    handlers.createListing.mockImplementationOnce((event) => {
      setEventStatus(event, 409)
      return {
        error: {
          code: 'DUPLICATE_BOOK_IDENTITY',
          message: '相同 ISBN 與版次已存在，請確認 ISBN 與版次',
          details: null,
          requestId: 'req_dup_book',
        },
      }
    })

    const wrapper = await mountSuspended(NewListingPage, { route: '/listings/new' })
    await flushPromises()

    await wrapper.get('input[name="isbn"]').setValue('9780804429573')
    await wrapper.get('input[name="title"]').setValue('軟體工程導論')
    await wrapper.get('input[name="author"]').setValue('測試作者')
    await wrapper.get('select[name="category"]').setValue('COMPUTER_IT')
    await wrapper.get('input[name="price"]').setValue('350')
    await wrapper.get('textarea[name="conditionDescription"]').setValue('九成新無劃記')
    await selectInputFile(wrapper, new File(['jpg'], 'cover.jpg', { type: 'image/jpeg' }))
    await flushPromises()
    await wrapper.get('input[name="photoDeclaration"]').setValue(true)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('請確認 ISBN 與版次')
    expect(navigateToMock).not.toHaveBeenCalled()

    handlers.createListing.mockImplementationOnce((event) => {
      setEventStatus(event, 201)
      return makeListing()
    })

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(navigateToMock).toHaveBeenCalledWith(`/listings/${LISTING_ID}`)
  })

  it('[FR-005] /listings/:id ACTIVE 狀態可編輯並可兩段式下架轉為 INACTIVE', async () => {
    let seenEditBody: unknown
    handlers.getListing.mockImplementation(() => makeListing({ status: 'ACTIVE' }))
    handlers.editListing.mockImplementation(async (event) => {
      seenEditBody = await readEventJsonBody(event)
      return makeListing({ status: 'ACTIVE', price: 290, conditionDescription: '微調售價' })
    })
    handlers.delistListing.mockImplementation(() =>
      makeListing({ status: 'INACTIVE', price: 290, conditionDescription: '微調售價' }),
    )

    const wrapper = await mountSuspended(ListingDetailPage, { route: `/listings/${LISTING_ID}` })
    await flushPromises()

    expect(wrapper.text()).toContain('上架中')
    expect(wrapper.text()).toContain('軟體工程導論')

    await wrapper.get('input[name="price"]').setValue('290')
    await wrapper.get('textarea[name="conditionDescription"]').setValue('微調售價')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => {
      expect(handlers.editListing).toHaveBeenCalledTimes(1)
      expect(wrapper.text()).toContain('NT$290')
      expect(wrapper.text()).toContain('微調售價')
    })
    expect(seenEditBody).toStrictEqual({
      price: 290,
      conditionDescription: '微調售價',
    })

    await button(wrapper, '下架刊登').trigger('click')
    expect(handlers.delistListing).not.toHaveBeenCalled()
    await button(wrapper, '確認下架').trigger('click')

    await vi.waitFor(() => {
      expect(handlers.delistListing).toHaveBeenCalledTimes(1)
      expect(wrapper.text()).toContain('已下架')
    })
  })

  it('[FR-005][BR-013] /listings/:id INACTIVE 可編輯並可切換重新上架恢復 ACTIVE；LOCKED 與 SOLD 僅呈現唯讀資訊', async () => {
    let seenEditBody: unknown
    let seenRelistBody: unknown
    handlers.getListing.mockImplementation(() => makeListing({ status: 'INACTIVE' }))
    handlers.editListing.mockImplementationOnce(async (event) => {
      seenEditBody = await readEventJsonBody(event)
      return makeListing({ status: 'INACTIVE', price: 330, conditionDescription: '已下架先降價' })
    })
    handlers.relistListing.mockImplementation(async (event) => {
      seenRelistBody = await readEventJsonBody(event)
      return makeListing({ status: 'ACTIVE', price: 310, conditionDescription: '確認有現貨重上架' })
    })

    const inactiveWrapper = await mountSuspended(ListingDetailPage, { route: `/listings/${LISTING_ID}` })
    await flushPromises()

    expect(inactiveWrapper.text()).toContain('已下架')
    await inactiveWrapper.get('input[name="price"]').setValue('330')
    await inactiveWrapper.get('textarea[name="conditionDescription"]').setValue('已下架先降價')
    await inactiveWrapper.get('form').trigger('submit')

    await vi.waitFor(() => {
      expect(handlers.editListing).toHaveBeenCalledTimes(1)
      expect(inactiveWrapper.text()).toContain('NT$330')
    })
    expect(seenEditBody).toStrictEqual({
      price: 330,
      conditionDescription: '已下架先降價',
    })

    await button(inactiveWrapper, '重新上架').trigger('click')
    await inactiveWrapper.get('input[name="inStockConfirmed"]').setValue(true)
    await inactiveWrapper.get('input[name="photoDeclaration"]').setValue(true)
    await inactiveWrapper.get('input[name="price"]').setValue('310')
    await inactiveWrapper.get('textarea[name="conditionDescription"]').setValue('確認有現貨重上架')
    await inactiveWrapper.get('form').trigger('submit')

    await vi.waitFor(() => {
      expect(handlers.relistListing).toHaveBeenCalledTimes(1)
      expect(inactiveWrapper.text()).toContain('上架中')
      expect(inactiveWrapper.text()).toContain('NT$310')
    })
    expect(seenRelistBody).toStrictEqual({
      inStockConfirmed: true,
      price: 310,
      conditionDescription: '確認有現貨重上架',
      photoPaths: [PHOTO_1.path, PHOTO_2.path],
      photoDeclaration: true,
    })

    for (const [status, label] of [['LOCKED', '交易進行中'], ['SOLD', '已售出']] as const) {
      handlers.getListing.mockImplementation(() => makeListing({ status }))
      const readOnlyWrapper = await mountSuspended(ListingDetailPage, { route: `/listings/${LISTING_ID}` })
      await flushPromises()

      expect(readOnlyWrapper.text()).toContain(label)
      expect(readOnlyWrapper.text()).toContain('軟體工程導論')
      expect(readOnlyWrapper.find('input[name="price"]').exists()).toBe(false)
      expect(readOnlyWrapper.findAll('button')).toHaveLength(0)
    }
  })
})
