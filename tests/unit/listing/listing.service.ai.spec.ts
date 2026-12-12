/**
 * [FR-003][FR-005][NFR-005][UT-LST-02] Seller verification status, suspension, and listing ownership checks.
 * [FR-006][UT-LST-04] ISBN lookup hit mapping and manual entry fallback prompt.
 * [FR-008][NFR-005][NFR-007][UT-LST-07] Listing photo ownership, purpose, and existence verification.
 * [FR-005][BR-001][BR-002][UT-LST-08] Single-copy listing creation and stale edit/delist rejection.
 * [FR-005][FR-008][BR-013][UT-LST-09] Relist re-confirmation of stock, condition, and photos.
 * [FR-007][BR-010][UT-LST-10] Existing ISBN book reuse, null edition backfill, and edition conflict.
 * [FR-004][FR-021][NFR-005] Cross-module seller listing count and admin listing operations.
 */
import { describe, expect, it, vi } from 'vitest'
import { ERROR_CODES } from '#shared/constants/error-codes'
import { ISBN_NOT_FOUND_MESSAGE } from '#shared/constants/listing'
import type {
  BookDto,
  CreateListingInput,
  ListingActor,
  ListingAuthContext,
  ListingStatus,
  RelistListingInput,
} from '#shared/types/listing'
import { createListingError } from '#server/modules/listing/listing.errors'
import type {
  ListingExternalBookClient,
  ListingImageUploadPort,
  ListingRecord,
  ListingRepository,
} from '#server/modules/listing/listing.ports'
import { createListingService } from '#server/modules/listing/listing.service'

const SELLER_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222'
const ADMIN_ID = '33333333-3333-4333-8333-333333333333'
const BOOK_ID = '44444444-4444-4444-8444-444444444444'
const LISTING_ID = '55555555-5555-4555-8555-555555555555'

const PHOTO_PATH_1 = `listing_photo/${SELLER_ID}/aaaaaaaa-aaaa-4aaa-8aaa-000000000001.jpg`
const PHOTO_PATH_2 = `listing_photo/${SELLER_ID}/aaaaaaaa-aaaa-4aaa-8aaa-000000000002.png`
const PUBLIC_URL_BASE = 'https://storage.example.test/object/public/listing-photos'

function makeVerifiedActor(overrides: Partial<ListingActor> = {}): ListingActor {
  return {
    userId: SELLER_ID,
    isActive: true,
    isEmailVerified: true,
    ...overrides,
  }
}

function makeAuthContext(overrides: Partial<ListingAuthContext> = {}): ListingAuthContext {
  return {
    userId: SELLER_ID,
    email: 'seller@example.test',
    role: 'MEMBER',
    isActive: true,
    isEmailVerified: true,
    ...overrides,
  }
}

function makeBook(overrides: Partial<BookDto> = {}): BookDto {
  return {
    id: BOOK_ID,
    isbn: '9780804429573',
    title: '測試書甲',
    author: '作者甲',
    publisher: '測試出版社',
    edition: '初版',
    category: 'COMPUTER_IT',
    coverUrl: 'https://example.test/cover.jpg',
    ...overrides,
  }
}

function makeListingRecord(overrides: Partial<ListingRecord> = {}): ListingRecord {
  return {
    id: LISTING_ID,
    book: makeBook(),
    sellerId: SELLER_ID,
    price: 250,
    conditionDescription: '封面折痕',
    status: 'ACTIVE',
    photoDeclaration: true,
    photoPaths: [PHOTO_PATH_1],
    createdAt: '2026-12-12T00:00:00.000Z',
    updatedAt: '2026-12-12T00:00:00.000Z',
    ...overrides,
  }
}

function makeCreateInput(overrides: Partial<CreateListingInput> = {}): CreateListingInput {
  return {
    book: {
      isbn: '9780804429573',
      title: '測試書甲',
      author: '作者甲',
      publisher: '測試出版社',
      edition: '初版',
      category: 'COMPUTER_IT',
      coverUrl: 'https://example.test/cover.jpg',
    },
    conditionDescription: '封面折痕',
    price: 250,
    photoPaths: [PHOTO_PATH_1],
    photoDeclaration: true,
    ...overrides,
  }
}

function makeRelistInput(overrides: Partial<RelistListingInput> = {}): RelistListingInput {
  return {
    inStockConfirmed: true,
    conditionDescription: '確認仍在庫，封面折痕',
    price: 250,
    photoPaths: [PHOTO_PATH_1],
    photoDeclaration: true,
    ...overrides,
  }
}

function setupService() {
  const repository: { [K in keyof ListingRepository]: ReturnType<typeof vi.fn<ListingRepository[K]>> } = {
    findOwnedListings: vi.fn<ListingRepository['findOwnedListings']>().mockResolvedValue([]),
    findOwnedListing: vi.fn<ListingRepository['findOwnedListing']>().mockResolvedValue(null),
    createListing: vi.fn<ListingRepository['createListing']>().mockResolvedValue(makeListingRecord()),
    editListing: vi.fn<ListingRepository['editListing']>().mockResolvedValue(makeListingRecord()),
    delistListing: vi.fn<ListingRepository['delistListing']>().mockResolvedValue(makeListingRecord({ status: 'INACTIVE' })),
    relistListing: vi.fn<ListingRepository['relistListing']>().mockResolvedValue(makeListingRecord({ status: 'ACTIVE' })),
    countListingsBySeller: vi.fn<ListingRepository['countListingsBySeller']>().mockResolvedValue(0),
    listListingsForAdmin: vi.fn<ListingRepository['listListingsForAdmin']>().mockResolvedValue({ items: [], total: 0 }),
    findListingForAdmin: vi.fn<ListingRepository['findListingForAdmin']>().mockResolvedValue(null),
    forceDelistForAdmin: vi.fn<ListingRepository['forceDelistForAdmin']>().mockResolvedValue(undefined),
  }

  const externalBookClient: {
    lookupByIsbn: ReturnType<typeof vi.fn<ListingExternalBookClient['lookupByIsbn']>>
  } = {
    lookupByIsbn: vi.fn<ListingExternalBookClient['lookupByIsbn']>().mockResolvedValue(null),
  }

  const imageUploadService: {
    verifyOwnedImages: ReturnType<typeof vi.fn<ListingImageUploadPort['verifyOwnedImages']>>
  } = {
    verifyOwnedImages: vi.fn<ListingImageUploadPort['verifyOwnedImages']>(async ({ paths }) =>
      paths.map(path => ({
        bucket: 'listing-photos' as const,
        path,
        publicUrl: `${PUBLIC_URL_BASE}/${path}`,
      })),
    ),
  }

  const buildPublicPhotoUrl = vi.fn((path: string) => `${PUBLIC_URL_BASE}/${path}`)

  const service = createListingService({
    repository,
    externalBookClient,
    imageUploadService,
    buildPublicPhotoUrl,
  })

  function expectNoRepositoryWrites() {
    expect(repository.createListing).not.toHaveBeenCalled()
    expect(repository.editListing).not.toHaveBeenCalled()
    expect(repository.delistListing).not.toHaveBeenCalled()
    expect(repository.relistListing).not.toHaveBeenCalled()
    expect(repository.forceDelistForAdmin).not.toHaveBeenCalled()
  }

  return {
    service,
    repository,
    externalBookClient,
    imageUploadService,
    buildPublicPhotoUrl,
    expectNoRepositoryWrites,
  }
}

describe('[FR-003][FR-005][NFR-005][UT-LST-02] 驗證狀態與刊登所有權', () => {
  it('[FR-003][FR-005][NFR-005][UT-LST-02] 未驗證帳號查詢 ISBN、建立或重新上架一律回報 403 EMAIL_NOT_VERIFIED 並零寫入', async () => {
    const { service, externalBookClient, imageUploadService, expectNoRepositoryWrites } = setupService()
    const unverifiedActor = makeVerifiedActor({ isEmailVerified: false })

    await expect(service.lookupBookByIsbn(unverifiedActor, '9780804429573')).rejects.toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.EMAIL_NOT_VERIFIED,
    })
    await expect(service.createListing(unverifiedActor, makeCreateInput())).rejects.toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.EMAIL_NOT_VERIFIED,
    })
    await expect(service.relistListing(unverifiedActor, LISTING_ID, makeRelistInput())).rejects.toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.EMAIL_NOT_VERIFIED,
    })

    expect(externalBookClient.lookupByIsbn).not.toHaveBeenCalled()
    expect(imageUploadService.verifyOwnedImages).not.toHaveBeenCalled()
    expectNoRepositoryWrites()
  })

  it('[FR-005][NFR-005][UT-LST-02] 停用帳號執行查詢或任何賣家寫入一律回報 403 ACCOUNT_SUSPENDED 並零寫入', async () => {
    const { service, externalBookClient, imageUploadService, expectNoRepositoryWrites } = setupService()
    const suspendedActor = makeVerifiedActor({ isActive: false })

    await expect(service.lookupBookByIsbn(suspendedActor, '9780804429573')).rejects.toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.ACCOUNT_SUSPENDED,
    })
    await expect(service.createListing(suspendedActor, makeCreateInput())).rejects.toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.ACCOUNT_SUSPENDED,
    })
    await expect(service.editListing(suspendedActor, LISTING_ID, { price: 300 })).rejects.toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.ACCOUNT_SUSPENDED,
    })
    await expect(service.delistListing(suspendedActor, LISTING_ID)).rejects.toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.ACCOUNT_SUSPENDED,
    })
    await expect(service.relistListing(suspendedActor, LISTING_ID, makeRelistInput())).rejects.toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.ACCOUNT_SUSPENDED,
    })

    expect(externalBookClient.lookupByIsbn).not.toHaveBeenCalled()
    expect(imageUploadService.verifyOwnedImages).not.toHaveBeenCalled()
    expectNoRepositoryWrites()
  })

  it('[FR-005][NFR-005][UT-LST-02] 操作不存在或他人刊登時一律回報 404 NOT_FOUND 並零寫入', async () => {
    const { service, repository, imageUploadService, expectNoRepositoryWrites } = setupService()
    const otherActor = makeVerifiedActor({ userId: OTHER_USER_ID })

    repository.findOwnedListing.mockResolvedValue(null)
    await expect(service.getMyListing(otherActor, LISTING_ID)).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    })
    await expect(service.editListing(otherActor, LISTING_ID, { price: 300 })).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    })
    await expect(service.delistListing(otherActor, LISTING_ID)).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    })
    await expect(service.relistListing(otherActor, LISTING_ID, makeRelistInput())).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    })

    repository.findOwnedListing.mockResolvedValue(makeListingRecord({ sellerId: SELLER_ID, status: 'INACTIVE' }))
    await expect(service.getMyListing(otherActor, LISTING_ID)).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    })
    await expect(service.editListing(otherActor, LISTING_ID, { price: 300 })).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    })
    await expect(service.delistListing(otherActor, LISTING_ID)).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    })
    await expect(service.relistListing(otherActor, LISTING_ID, makeRelistInput())).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    })

    expect(imageUploadService.verifyOwnedImages).not.toHaveBeenCalled()
    expectNoRepositoryWrites()
  })
})

describe('[FR-006][UT-LST-04] ISBN 命中與手動填寫提示', () => {
  it('[FR-006][UT-LST-04] 外部查詢命中時僅回傳四個書目候選欄位且零寫入', async () => {
    const { service, externalBookClient, expectNoRepositoryWrites } = setupService()
    const actor = makeVerifiedActor()

    externalBookClient.lookupByIsbn.mockResolvedValueOnce({
      isbn: '9780804429573',
      title: 'Clean Code',
      author: 'Robert C. Martin',
      publisher: 'Prentice Hall',
      coverUrl: 'https://example.test/clean-code.jpg',
      source: 'GOOGLE_BOOKS',
    })

    await expect(service.lookupBookByIsbn(actor, '9780804429573')).resolves.toStrictEqual({
      found: true,
      book: {
        title: 'Clean Code',
        author: 'Robert C. Martin',
        publisher: 'Prentice Hall',
        coverUrl: 'https://example.test/clean-code.jpg',
      },
    })

    externalBookClient.lookupByIsbn.mockResolvedValueOnce({
      isbn: '9780804429573',
      title: 'Clean Code',
      author: 'Robert C. Martin',
      publisher: null,
      coverUrl: null,
      source: 'OPEN_LIBRARY',
    })

    await expect(service.lookupBookByIsbn(actor, '9780804429573')).resolves.toStrictEqual({
      found: true,
      book: {
        title: 'Clean Code',
        author: 'Robert C. Martin',
        publisher: null,
        coverUrl: null,
      },
    })

    expectNoRepositoryWrites()
  })

  it('[FR-006][UT-LST-04] 查無結果或降級逾時回傳 null 時皆回報手動填寫提示且零寫入', async () => {
    const { service, externalBookClient, expectNoRepositoryWrites } = setupService()
    const actor = makeVerifiedActor()

    externalBookClient.lookupByIsbn.mockResolvedValueOnce(null)
    await expect(service.lookupBookByIsbn(actor, '9780804429573')).resolves.toStrictEqual({
      found: false,
      message: ISBN_NOT_FOUND_MESSAGE,
    })

    externalBookClient.lookupByIsbn.mockResolvedValueOnce(null)
    await expect(service.lookupBookByIsbn(actor, '9791090636071')).resolves.toStrictEqual({
      found: false,
      message: ISBN_NOT_FOUND_MESSAGE,
    })

    expect(externalBookClient.lookupByIsbn).toHaveBeenCalledTimes(2)
    expectNoRepositoryWrites()
  })
})

describe('[FR-008][NFR-005][NFR-007][UT-LST-07] 刊登照片的歸屬及存在性', () => {
  it('[FR-008][NFR-007][UT-LST-07] 建立刊登依原順序寫入已驗證照片路徑並組合公開網址', async () => {
    const { service, repository, imageUploadService } = setupService()
    const actor = makeVerifiedActor()
    const orderedPaths = [PHOTO_PATH_2, PHOTO_PATH_1]

    repository.createListing.mockResolvedValueOnce(makeListingRecord({ photoPaths: orderedPaths }))

    const result = await service.createListing(actor, makeCreateInput({ photoPaths: orderedPaths }))

    expect(imageUploadService.verifyOwnedImages).toHaveBeenCalledTimes(1)
    expect(imageUploadService.verifyOwnedImages).toHaveBeenCalledWith({
      actorId: SELLER_ID,
      purpose: 'listing_photo',
      paths: orderedPaths,
    })
    expect(repository.createListing).toHaveBeenCalledTimes(1)
    expect(repository.createListing).toHaveBeenCalledWith(
      SELLER_ID,
      expect.objectContaining({ photoPaths: orderedPaths }),
    )
    expect(result.photos).toStrictEqual([
      { path: PHOTO_PATH_2, url: `${PUBLIC_URL_BASE}/${PHOTO_PATH_2}` },
      { path: PHOTO_PATH_1, url: `${PUBLIC_URL_BASE}/${PHOTO_PATH_1}` },
    ])
  })

  it.each([
    ['路徑格式錯誤', 400, ERROR_CODES.VALIDATION_ERROR, '照片路徑格式不正確'],
    ['引用他人照片', 403, ERROR_CODES.FORBIDDEN, '請使用本人上傳的刊登照片'],
    ['跨用途引用 dispute_evidence', 403, ERROR_CODES.FORBIDDEN, '請使用本人上傳的刊登照片'],
    ['物件不存在', 422, ERROR_CODES.IMAGE_NOT_FOUND, '找不到上傳的照片'],
    ['Storage 暫不可用', 503, ERROR_CODES.EXTERNAL_SERVICE_UNAVAILABLE, 'Storage 服務暫時無法使用'],
  ] as const)(
    '[FR-008][NFR-005][NFR-007][UT-LST-07] 照片查驗失敗（%s）回報 %i %s 並停止寫入',
    async (_, statusCode, code, message) => {
      const { service, imageUploadService, expectNoRepositoryWrites } = setupService()
      const actor = makeVerifiedActor()

      imageUploadService.verifyOwnedImages.mockRejectedValueOnce(
        createListingError(statusCode, code, message),
      )

      await expect(service.createListing(actor, makeCreateInput())).rejects.toMatchObject({
        statusCode,
        code,
      })

      expectNoRepositoryWrites()
    },
  )
})

describe('[FR-005][BR-001][BR-002][UT-LST-08] 一次建立一本及失效的編輯請求', () => {
  it('[FR-005][BR-001][UT-LST-08] 合法建立僅執行一次原子寫入並回傳一筆 ACTIVE 刊登', async () => {
    const { service, repository } = setupService()
    const actor = makeVerifiedActor()

    const result = await service.createListing(actor, makeCreateInput())

    expect(repository.createListing).toHaveBeenCalledTimes(1)
    expect(result.status).toBe('ACTIVE')
    expect(result.id).toBe(LISTING_ID)
  })

  it.each(['LOCKED', 'SOLD'] as const)(
    '[FR-005][UT-LST-08] 刊登已處於 %s 時直接拒絕編輯或下架並回報 409 INVALID_STATE_TRANSITION',
    async (status: ListingStatus) => {
      const { service, repository, imageUploadService, expectNoRepositoryWrites } = setupService()
      const actor = makeVerifiedActor()

      repository.findOwnedListing.mockResolvedValue(makeListingRecord({ status }))

      await expect(service.editListing(actor, LISTING_ID, { price: 300 })).rejects.toMatchObject({
        statusCode: 409,
        code: ERROR_CODES.INVALID_STATE_TRANSITION,
      })
      await expect(service.delistListing(actor, LISTING_ID)).rejects.toMatchObject({
        statusCode: 409,
        code: ERROR_CODES.INVALID_STATE_TRANSITION,
      })

      expect(imageUploadService.verifyOwnedImages).not.toHaveBeenCalled()
      expectNoRepositoryWrites()
    },
  )

  it('[FR-005][BR-002][UT-LST-08] 編輯或下架遇到下單並行鎖定時回報 409 INVALID_STATE_TRANSITION 不重試覆寫', async () => {
    const { service, repository } = setupService()
    const actor = makeVerifiedActor()

    repository.findOwnedListing.mockResolvedValue(makeListingRecord({ status: 'ACTIVE' }))
    repository.editListing.mockRejectedValueOnce(
      createListingError(409, ERROR_CODES.INVALID_STATE_TRANSITION, '刊登已被下單鎖定'),
    )
    await expect(service.editListing(actor, LISTING_ID, { price: 300 })).rejects.toMatchObject({
      statusCode: 409,
      code: ERROR_CODES.INVALID_STATE_TRANSITION,
    })
    expect(repository.editListing).toHaveBeenCalledTimes(1)

    repository.delistListing.mockRejectedValueOnce(
      createListingError(409, ERROR_CODES.INVALID_STATE_TRANSITION, '刊登已被下單鎖定'),
    )
    await expect(service.delistListing(actor, LISTING_ID)).rejects.toMatchObject({
      statusCode: 409,
      code: ERROR_CODES.INVALID_STATE_TRANSITION,
    })
    expect(repository.delistListing).toHaveBeenCalledTimes(1)
  })

  it('[FR-005][FR-008][UT-LST-08] 編輯僅改價格時不重複查圖，替換照片時須查驗新照片集合', async () => {
    const { service, repository, imageUploadService } = setupService()
    const actor = makeVerifiedActor()

    repository.findOwnedListing.mockResolvedValue(makeListingRecord({ status: 'ACTIVE' }))
    repository.editListing.mockResolvedValueOnce(makeListingRecord({ price: 300 }))

    await service.editListing(actor, LISTING_ID, { price: 300 })
    expect(imageUploadService.verifyOwnedImages).not.toHaveBeenCalled()

    const newPaths = [PHOTO_PATH_2]
    repository.editListing.mockResolvedValueOnce(makeListingRecord({ photoPaths: newPaths }))
    await service.editListing(actor, LISTING_ID, { photoPaths: newPaths, photoDeclaration: true })
    expect(imageUploadService.verifyOwnedImages).toHaveBeenCalledTimes(1)
    expect(imageUploadService.verifyOwnedImages).toHaveBeenCalledWith({
      actorId: SELLER_ID,
      purpose: 'listing_photo',
      paths: newPaths,
    })
  })
})

describe('[FR-005][FR-008][BR-013][UT-LST-09] 重新上架須再次驗庫與查圖', () => {
  it('[FR-005][FR-008][BR-013][UT-LST-09] 缺少庫存確認、書況為空、缺少聲明或照片失效時維持 INACTIVE 並零寫入', async () => {
    const { service, repository, imageUploadService, expectNoRepositoryWrites } = setupService()
    const actor = makeVerifiedActor()

    repository.findOwnedListing.mockResolvedValue(makeListingRecord({ status: 'INACTIVE' }))

    await expect(
      service.relistListing(
        actor,
        LISTING_ID,
        makeRelistInput({ inStockConfirmed: false as unknown as true }),
      ),
    ).rejects.toMatchObject({ statusCode: 400, code: ERROR_CODES.VALIDATION_ERROR })

    await expect(
      service.relistListing(actor, LISTING_ID, makeRelistInput({ conditionDescription: '   ' })),
    ).rejects.toMatchObject({ statusCode: 400, code: ERROR_CODES.VALIDATION_ERROR })

    await expect(
      service.relistListing(
        actor,
        LISTING_ID,
        makeRelistInput({ photoDeclaration: false as unknown as true }),
      ),
    ).rejects.toMatchObject({ statusCode: 400, code: ERROR_CODES.VALIDATION_ERROR })

    expect(imageUploadService.verifyOwnedImages).not.toHaveBeenCalled()

    imageUploadService.verifyOwnedImages.mockRejectedValueOnce(
      createListingError(422, ERROR_CODES.IMAGE_NOT_FOUND, '原有照片已遺失'),
    )
    await expect(service.relistListing(actor, LISTING_ID, makeRelistInput())).rejects.toMatchObject({
      statusCode: 422,
      code: ERROR_CODES.IMAGE_NOT_FOUND,
    })

    expectNoRepositoryWrites()
  })

  it('[FR-005][FR-008][BR-013][UT-LST-09] 重新上架省略 inStockConfirmed（缺省或 undefined）時回報 400 VALIDATION_ERROR 並零寫入', async () => {
    const { service, repository, imageUploadService, expectNoRepositoryWrites } = setupService()
    const actor = makeVerifiedActor()

    repository.findOwnedListing.mockResolvedValue(makeListingRecord({ status: 'INACTIVE' }))

    const omittedStockInput: Omit<RelistListingInput, 'inStockConfirmed'> = {
      conditionDescription: '確認仍在庫，封面折痕',
      price: 250,
      photoPaths: [PHOTO_PATH_1],
      photoDeclaration: true,
    }

    await expect(
      service.relistListing(
        actor,
        LISTING_ID,
        omittedStockInput as unknown as RelistListingInput,
      ),
    ).rejects.toMatchObject({ statusCode: 400, code: ERROR_CODES.VALIDATION_ERROR })

    await expect(
      service.relistListing(
        actor,
        LISTING_ID,
        makeRelistInput({ inStockConfirmed: undefined as unknown as true }),
      ),
    ).rejects.toMatchObject({ statusCode: 400, code: ERROR_CODES.VALIDATION_ERROR })

    expect(imageUploadService.verifyOwnedImages).not.toHaveBeenCalled()
    expectNoRepositoryWrites()
  })

  it('[FR-005][FR-008][BR-013][UT-LST-09] 確認在庫後以新書況或重送原書況皆重新查圖並以原刊登 ID 轉回 ACTIVE', async () => {
    const { service, repository, imageUploadService } = setupService()
    const actor = makeVerifiedActor()
    const inactiveRecord = makeListingRecord({
      status: 'INACTIVE',
      conditionDescription: '原書況：書背輕微泛黃',
    })

    repository.findOwnedListing.mockResolvedValue(inactiveRecord)

    const updatedCondition = '重新檢視後：內頁無畫記，書背輕微泛黃'
    repository.relistListing.mockResolvedValueOnce(
      makeListingRecord({ status: 'ACTIVE', conditionDescription: updatedCondition }),
    )
    const relistedUpdated = await service.relistListing(
      actor,
      LISTING_ID,
      makeRelistInput({ conditionDescription: updatedCondition }),
    )
    expect(relistedUpdated.id).toBe(LISTING_ID)
    expect(relistedUpdated.status).toBe('ACTIVE')
    expect(relistedUpdated.conditionDescription).toBe(updatedCondition)

    repository.relistListing.mockResolvedValueOnce(
      makeListingRecord({ status: 'ACTIVE', conditionDescription: inactiveRecord.conditionDescription }),
    )
    const relistedSame = await service.relistListing(
      actor,
      LISTING_ID,
      makeRelistInput({ conditionDescription: inactiveRecord.conditionDescription }),
    )
    expect(relistedSame.id).toBe(LISTING_ID)
    expect(relistedSame.status).toBe('ACTIVE')
    expect(relistedSame.conditionDescription).toBe(inactiveRecord.conditionDescription)

    expect(imageUploadService.verifyOwnedImages).toHaveBeenCalledTimes(2)
    expect(repository.relistListing).toHaveBeenCalledTimes(2)
  })
})

describe('[FR-007][BR-010][UT-LST-10] 既有 ISBN 書目與版次衝突', () => {
  it('[FR-007][BR-010][UT-LST-10] 沿用既有書目、空版次補填及無 ISBN 各自建檔皆反映實際關聯書目', async () => {
    const { service, repository } = setupService()
    const actor = makeVerifiedActor()

    const reusedBook = makeBook({ id: '66666666-6666-4666-8666-666666666661', edition: '初版' })
    repository.createListing.mockResolvedValueOnce(makeListingRecord({ book: reusedBook }))
    const reusedResult = await service.createListing(actor, makeCreateInput())
    expect(reusedResult.book).toStrictEqual(reusedBook)

    const backfilledBook = makeBook({ id: '66666666-6666-4666-8666-666666666662', edition: '二版' })
    repository.createListing.mockResolvedValueOnce(makeListingRecord({ book: backfilledBook }))
    const backfilledResult = await service.createListing(
      actor,
      makeCreateInput({ book: { ...makeCreateInput().book, edition: '二版' } }),
    )
    expect(backfilledResult.book).toStrictEqual(backfilledBook)

    const noIsbnBook = makeBook({ id: '66666666-6666-4666-8666-666666666663', isbn: null, edition: null })
    repository.createListing.mockResolvedValueOnce(makeListingRecord({ book: noIsbnBook }))
    const noIsbnResult = await service.createListing(
      actor,
      makeCreateInput({ book: { ...makeCreateInput().book, isbn: null, edition: null } }),
    )
    expect(noIsbnResult.book).toStrictEqual(noIsbnBook)
  })

  it('[FR-007][BR-010][UT-LST-10] 相同 ISBN 非空版次衝突時回報 409 CONFLICT 且不重試覆蓋', async () => {
    const { service, repository } = setupService()
    const actor = makeVerifiedActor()

    repository.createListing.mockRejectedValueOnce(
      createListingError(409, ERROR_CODES.CONFLICT, '請確認 ISBN 與版次'),
    )

    await expect(
      service.createListing(
        actor,
        makeCreateInput({ book: { ...makeCreateInput().book, edition: '三版' } }),
      ),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ERROR_CODES.CONFLICT,
    })

    expect(repository.createListing).toHaveBeenCalledTimes(1)
  })
})

describe('[FR-004][FR-021][NFR-005] 跨模組公開查詢與後台管理委派', () => {
  it('[FR-004][NFR-005] countListingsBySeller 僅允許本人或有效管理員，拒絕無關會員與停用帳號', async () => {
    const { service, repository } = setupService()

    repository.countListingsBySeller.mockResolvedValueOnce(3)
    await expect(service.countListingsBySeller(makeAuthContext({ userId: SELLER_ID }), SELLER_ID)).resolves.toBe(3)

    repository.countListingsBySeller.mockResolvedValueOnce(5)
    await expect(
      service.countListingsBySeller(makeAuthContext({ userId: ADMIN_ID, role: 'ADMIN' }), SELLER_ID),
    ).resolves.toBe(5)

    await expect(
      service.countListingsBySeller(makeAuthContext({ userId: OTHER_USER_ID, role: 'MEMBER' }), SELLER_ID),
    ).rejects.toMatchObject({ statusCode: 403, code: ERROR_CODES.FORBIDDEN })

    await expect(
      service.countListingsBySeller(makeAuthContext({ userId: SELLER_ID, isActive: false }), SELLER_ID),
    ).rejects.toMatchObject({ statusCode: 403, code: ERROR_CODES.ACCOUNT_SUSPENDED })
  })

  it('[FR-021][NFR-005] 後台刊登查詢與強制下架驗證有效管理員並映射詳情與 404', async () => {
    const { service, repository, expectNoRepositoryWrites } = setupService()
    const member = makeAuthContext({ role: 'MEMBER' })
    const suspendedAdmin = makeAuthContext({ userId: ADMIN_ID, role: 'ADMIN', isActive: false })
    const activeAdmin = makeAuthContext({ userId: ADMIN_ID, role: 'ADMIN', isActive: true })

    await expect(service.listListingsForAdmin(member, { page: 1, pageSize: 20 })).rejects.toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    })
    await expect(service.getListingForAdmin(member, LISTING_ID)).rejects.toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    })
    await expect(service.forceDelistForAdmin(suspendedAdmin, LISTING_ID)).rejects.toMatchObject({
      statusCode: 403,
      code: ERROR_CODES.ACCOUNT_SUSPENDED,
    })
    expect(repository.listListingsForAdmin).not.toHaveBeenCalled()
    expect(repository.findListingForAdmin).not.toHaveBeenCalled()
    expectNoRepositoryWrites()

    repository.findListingForAdmin.mockResolvedValueOnce(null)
    await expect(service.getListingForAdmin(activeAdmin, LISTING_ID)).rejects.toMatchObject({
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    })

    const record = makeListingRecord({ photoPaths: [PHOTO_PATH_2, PHOTO_PATH_1] })
    repository.findListingForAdmin.mockResolvedValueOnce(record)
    await expect(service.getListingForAdmin(activeAdmin, LISTING_ID)).resolves.toStrictEqual({
      id: record.id,
      bookId: record.book.id,
      title: record.book.title,
      sellerId: record.sellerId,
      price: record.price,
      status: record.status,
      createdAt: record.createdAt,
      book: record.book,
      conditionDescription: record.conditionDescription,
      photoDeclaration: record.photoDeclaration,
      photoUrls: [
        `${PUBLIC_URL_BASE}/${PHOTO_PATH_2}`,
        `${PUBLIC_URL_BASE}/${PHOTO_PATH_1}`,
      ],
      updatedAt: record.updatedAt,
    })

    await service.forceDelistForAdmin(activeAdmin, LISTING_ID)
    expect(repository.forceDelistForAdmin).toHaveBeenCalledWith(ADMIN_ID, LISTING_ID)
  })
})
