<script setup lang="ts">
import { BOOK_CATEGORIES, BOOK_CATEGORY_LABELS } from '#shared/constants/listing'
import {
  CreateListingSchema,
  EditListingSchema,
  RelistListingSchema,
} from '#shared/schemas/listing.schema'
import type {
  BookCategory,
  CreateListingInput,
  EditListingInput,
  IsbnLookupBookCandidate,
  ListingDto,
  ListingPhotoDto,
  RelistListingInput,
} from '#shared/types/listing'
import IsbnLookupBar from '~/components/listing/IsbnLookupBar.vue'
import ListingPhotoUploader from '~/components/listing/ListingPhotoUploader.vue'
import { listingCategoryLabel } from '~/utils/listing-display'

const props = defineProps<{
  mode: 'create' | 'edit' | 'relist'
  initialListing?: ListingDto | null
  pending?: boolean
  errorMessage?: string | null
}>()

const emit = defineEmits<{
  submitCreate: [payload: CreateListingInput]
  submitEdit: [payload: EditListingInput]
  submitRelist: [payload: RelistListingInput]
}>()

const isbn = ref('')
const title = ref('')
const author = ref('')
const publisher = ref('')
const edition = ref('')
const category = ref<BookCategory | ''>('')
const coverUrl = ref('')
const priceInput = ref<string | number>('')
const conditionDescription = ref('')
const photos = ref<ListingPhotoDto[]>([])
const initialPhotoPaths = ref<string[]>([])
const photoDeclaration = ref(false)
const inStockConfirmed = ref(false)
const photosUploading = ref(false)
const validationError = ref<string | null>(null)

watch(
  () => props.initialListing,
  (listing) => {
    const book = listing?.book
    isbn.value = book?.isbn ?? ''
    title.value = book?.title ?? ''
    author.value = book?.author ?? ''
    publisher.value = book?.publisher ?? ''
    edition.value = book?.edition ?? ''
    category.value = book?.category ?? ''
    coverUrl.value = book?.coverUrl ?? ''
    priceInput.value = listing ? String(listing.price) : ''
    conditionDescription.value = listing?.conditionDescription ?? ''
    photos.value = listing ? listing.photos.map(photo => ({ ...photo })) : []
    initialPhotoPaths.value = listing ? listing.photos.map(photo => photo.path) : []
    photoDeclaration.value = false
    inStockConfirmed.value = false
    validationError.value = null
  },
  { immediate: true },
)

watch(
  () => props.mode,
  () => {
    validationError.value = null
    inStockConfirmed.value = false
  },
)

const displayError = computed(() => validationError.value ?? props.errorMessage ?? null)
const submitDisabled = computed(() => Boolean(props.pending) || photosUploading.value)

const submitLabel = computed(() => {
  if (props.mode === 'create') {
    return '送出刊登'
  }
  if (props.mode === 'relist') {
    return '確認重新上架'
  }
  return '儲存變更'
})

function handleIsbnFound(payload: { isbn: string, book: IsbnLookupBookCandidate }) {
  isbn.value = payload.isbn
  title.value = payload.book.title
  author.value = payload.book.author
  publisher.value = payload.book.publisher ?? ''
  coverUrl.value = payload.book.coverUrl ?? ''
  validationError.value = null
}

function handleIsbnNotFound(normalizedIsbn: string) {
  isbn.value = normalizedIsbn
  validationError.value = null
}

function parsePriceValue(raw: string | number): number {
  const trimmed = String(raw).trim()
  if (!trimmed) {
    return Number.NaN
  }
  return Number(trimmed)
}

function handleSubmit() {
  if (submitDisabled.value) {
    return
  }

  const price = parsePriceValue(priceInput.value)
  const photoPaths = photos.value.map(photo => photo.path)

  if (props.mode === 'create') {
    const parsed = CreateListingSchema.safeParse({
      book: {
        isbn: isbn.value,
        title: title.value,
        author: author.value,
        publisher: publisher.value,
        edition: edition.value,
        category: category.value,
        coverUrl: coverUrl.value,
      },
      conditionDescription: conditionDescription.value,
      price,
      photoPaths,
      photoDeclaration: photoDeclaration.value,
    })

    if (!parsed.success) {
      validationError.value = parsed.error.issues[0]?.message ?? '請檢查刊登資料是否完整'
      return
    }

    validationError.value = null
    emit('submitCreate', parsed.data)
    return
  }

  if (props.mode === 'edit') {
    const photosChanged = photoPaths.length !== initialPhotoPaths.value.length
      || photoPaths.some((path, idx) => path !== initialPhotoPaths.value[idx])

    const candidate: Record<string, unknown> = {
      conditionDescription: conditionDescription.value,
      price,
    }
    if (photosChanged) {
      candidate.photoPaths = photoPaths
      candidate.photoDeclaration = photoDeclaration.value
    }

    const parsed = EditListingSchema.safeParse(candidate)
    if (!parsed.success) {
      validationError.value = parsed.error.issues[0]?.message ?? '請檢查修改資料是否正確'
      return
    }

    validationError.value = null
    emit('submitEdit', parsed.data)
    return
  }

  const parsed = RelistListingSchema.safeParse({
    inStockConfirmed: inStockConfirmed.value,
    conditionDescription: conditionDescription.value,
    price,
    photoPaths,
    photoDeclaration: photoDeclaration.value,
  })
  if (!parsed.success) {
    validationError.value = parsed.error.issues[0]?.message ?? '請確認庫存與重新上架資料'
    return
  }

  validationError.value = null
  emit('submitRelist', parsed.data)
}
</script>

<template>
  <div class="space-y-5">
    <IsbnLookupBar
      v-if="mode === 'create'"
      :pending="pending"
      @found="handleIsbnFound"
      @not-found="handleIsbnNotFound"
    />

    <form class="space-y-5" novalidate @submit.prevent="handleSubmit">
      <div v-if="mode === 'create'" class="grid gap-4 sm:grid-cols-2">
        <div class="space-y-1.5">
          <label for="listing-book-title" class="block text-sm font-medium text-highlighted">
            書名 *
          </label>
          <input
            id="listing-book-title"
            v-model="title"
            name="title"
            type="text"
            maxlength="200"
            :disabled="pending"
            class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
          >
        </div>

        <div class="space-y-1.5">
          <label for="listing-book-author" class="block text-sm font-medium text-highlighted">
            作者 *
          </label>
          <input
            id="listing-book-author"
            v-model="author"
            name="author"
            type="text"
            maxlength="200"
            :disabled="pending"
            class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
          >
        </div>

        <div class="space-y-1.5">
          <label for="listing-book-isbn" class="block text-sm font-medium text-highlighted">
            ISBN（選填）
          </label>
          <input
            id="listing-book-isbn"
            v-model="isbn"
            name="isbn"
            type="text"
            maxlength="32"
            :disabled="pending"
            class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
          >
        </div>

        <div class="space-y-1.5">
          <label for="listing-book-category" class="block text-sm font-medium text-highlighted">
            書籍分類 *
          </label>
          <select
            id="listing-book-category"
            v-model="category"
            name="category"
            :disabled="pending"
            class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
          >
            <option value="">
              請選擇分類
            </option>
            <option v-for="option in BOOK_CATEGORIES" :key="option" :value="option">
              {{ BOOK_CATEGORY_LABELS[option] }}
            </option>
          </select>
        </div>

        <div class="space-y-1.5">
          <label for="listing-book-publisher" class="block text-sm font-medium text-highlighted">
            出版社（選填）
          </label>
          <input
            id="listing-book-publisher"
            v-model="publisher"
            name="publisher"
            type="text"
            maxlength="200"
            :disabled="pending"
            class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
          >
        </div>

        <div class="space-y-1.5">
          <label for="listing-book-edition" class="block text-sm font-medium text-highlighted">
            版次（選填）
          </label>
          <input
            id="listing-book-edition"
            v-model="edition"
            name="edition"
            type="text"
            maxlength="200"
            :disabled="pending"
            class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
          >
        </div>

        <div class="space-y-1.5 sm:col-span-2">
          <label for="listing-book-cover" class="block text-sm font-medium text-highlighted">
            封面圖片網址（選填）
          </label>
          <input
            id="listing-book-cover"
            v-model="coverUrl"
            name="coverUrl"
            type="url"
            :disabled="pending"
            class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
          >
        </div>
      </div>

      <dl v-else class="grid gap-2 rounded-lg border border-default bg-muted/30 p-4 text-sm sm:grid-cols-2">
        <div>
          <dt class="text-xs text-muted">
            書名
          </dt>
          <dd class="font-medium text-highlighted">
            {{ title }}
          </dd>
        </div>
        <div>
          <dt class="text-xs text-muted">
            作者
          </dt>
          <dd class="text-highlighted">
            {{ author }}
          </dd>
        </div>
        <div>
          <dt class="text-xs text-muted">
            ISBN
          </dt>
          <dd class="text-highlighted">
            {{ isbn || '—' }}
          </dd>
        </div>
        <div>
          <dt class="text-xs text-muted">
            分類
          </dt>
          <dd class="text-highlighted">
            {{ category ? listingCategoryLabel(category) : '—' }}
          </dd>
        </div>
        <div>
          <dt class="text-xs text-muted">
            出版社
          </dt>
          <dd class="text-highlighted">
            {{ publisher || '—' }}
          </dd>
        </div>
        <div>
          <dt class="text-xs text-muted">
            版次
          </dt>
          <dd class="text-highlighted">
            {{ edition || '—' }}
          </dd>
        </div>
      </dl>

      <div class="space-y-1.5">
        <label for="listing-price" class="block text-sm font-medium text-highlighted">
          售價（NT$）*
        </label>
        <input
          id="listing-price"
          v-model="priceInput"
          name="price"
          type="number"
          min="1"
          max="100000"
          step="1"
          :disabled="pending"
          class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
        >
      </div>

      <div class="space-y-1.5">
        <label for="listing-condition" class="block text-sm font-medium text-highlighted">
          書況說明 *
        </label>
        <textarea
          id="listing-condition"
          v-model="conditionDescription"
          name="conditionDescription"
          rows="4"
          maxlength="2000"
          :disabled="pending"
          class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
        />
      </div>

      <ListingPhotoUploader
        v-model="photos"
        v-model:declaration="photoDeclaration"
        :disabled="pending"
        @update:uploading="photosUploading = $event"
      />

      <div v-if="mode === 'relist'" class="rounded-md border border-warning/40 bg-warning/5 p-3">
        <label class="inline-flex items-center gap-2 text-sm font-medium text-highlighted">
          <input
            v-model="inStockConfirmed"
            name="inStockConfirmed"
            type="checkbox"
            :disabled="pending"
          >
          <span>我已再次確認仍持有該實體書可供出售</span>
        </label>
      </div>

      <p v-if="displayError" role="alert" class="text-sm text-error">
        {{ displayError }}
      </p>

      <UButton type="submit" color="primary" :loading="pending" :disabled="submitDisabled">
        {{ submitLabel }}
      </UButton>
    </form>
  </div>
</template>
