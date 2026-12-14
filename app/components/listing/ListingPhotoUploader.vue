<script setup lang="ts">
import { LISTING_PHOTOS_MAX } from '#shared/constants/listing'
import { MAX_IMAGE_BYTES } from '#shared/constants/upload'
import type { ListingPhotoDto } from '#shared/types/listing'
import type { UploadedImageDto } from '#shared/types/upload'
import { ALLOWED_LISTING_PHOTO_MIMES, extractListingApiError } from '~/utils/listing-display'

const props = defineProps<{
  modelValue: ListingPhotoDto[]
  declaration: boolean
  disabled?: boolean
  errorMessage?: string | null
}>()

const emit = defineEmits<{
  'update:modelValue': [photos: ListingPhotoDto[]]
  'update:declaration': [value: boolean]
  'update:uploading': [value: boolean]
}>()

const uploading = ref(false)
const uploadError = ref<string | null>(null)
let latestUploadId = 0

watch(uploading, (value) => {
  emit('update:uploading', value)
})

onBeforeUnmount(() => {
  latestUploadId += 1
  if (uploading.value) {
    uploading.value = false
    emit('update:uploading', false)
  }
})

const displayError = computed(() => uploadError.value ?? props.errorMessage ?? null)
const fileInputDisabled = computed(() =>
  Boolean(props.disabled) || uploading.value || props.modelValue.length >= LISTING_PHOTOS_MAX,
)

function clearInputValue(input: HTMLInputElement) {
  try {
    input.value = ''
  }
  catch {
    // Ignore read-only value errors in synthetic test environments.
  }
}

async function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file || fileInputDisabled.value) {
    return
  }

  if (!ALLOWED_LISTING_PHOTO_MIMES.includes(file.type as (typeof ALLOWED_LISTING_PHOTO_MIMES)[number])) {
    uploadError.value = '僅支援 JPG、PNG 或 WebP 格式圖片'
    clearInputValue(input)
    return
  }

  if (file.size > MAX_IMAGE_BYTES) {
    uploadError.value = '圖片檔案大小不可超過 5 MB'
    clearInputValue(input)
    return
  }

  const uploadId = ++latestUploadId
  uploadError.value = null
  uploading.value = true
  try {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('purpose', 'listing_photo')

    const uploaded = await $fetch<UploadedImageDto>('/api/uploads/images', {
      method: 'POST',
      body: formData,
    })

    if (uploadId !== latestUploadId || props.disabled) {
      return
    }

    emit('update:modelValue', [
      ...props.modelValue,
      {
        path: uploaded.path,
        url: uploaded.publicUrl ?? '',
      },
    ])
  }
  catch (err) {
    if (uploadId !== latestUploadId || props.disabled) {
      return
    }
    uploadError.value = extractListingApiError(err, '圖片上傳失敗，請稍後再試')
  }
  finally {
    if (uploadId === latestUploadId) {
      uploading.value = false
    }
    clearInputValue(input)
  }
}

function movePhoto(index: number, delta: -1 | 1) {
  const targetIndex = index + delta
  if (props.disabled || uploading.value || targetIndex < 0 || targetIndex >= props.modelValue.length) {
    return
  }

  const next = [...props.modelValue]
  const current = next[index]
  const swapped = next[targetIndex]
  if (!current || !swapped) {
    return
  }

  next[index] = swapped
  next[targetIndex] = current
  emit('update:modelValue', next)
}

function removePhoto(index: number) {
  if (props.disabled || uploading.value) {
    return
  }
  emit('update:modelValue', props.modelValue.filter((_, idx) => idx !== index))
}

function handleDeclarationChange(event: Event) {
  emit('update:declaration', (event.target as HTMLInputElement).checked)
}
</script>

<template>
  <div class="space-y-3">
    <div class="space-y-1.5">
      <label for="listing-photo-upload" class="block text-sm font-medium text-highlighted">
        書籍實拍照片（{{ modelValue.length }} / {{ LISTING_PHOTOS_MAX }} 張）
      </label>
      <input
        id="listing-photo-upload"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        :disabled="fileInputDisabled"
        class="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-default file:bg-default file:px-3 file:py-1.5 file:text-sm"
        @change="handleFileChange"
      >
      <p class="text-xs text-muted">
        僅支援 JPG、PNG、WebP，單張大小上限 5 MB，至少 1 張、最多 {{ LISTING_PHOTOS_MAX }} 張。
      </p>
    </div>

    <p v-if="displayError" role="alert" class="text-sm text-error">
      {{ displayError }}
    </p>

    <ul v-if="modelValue.length > 0" class="space-y-2">
      <li
        v-for="(photo, idx) in modelValue"
        :key="photo.path"
        class="flex flex-wrap items-center justify-between gap-3 rounded-md border border-default p-2.5"
      >
        <div class="flex min-w-0 items-center gap-3">
          <img
            :src="photo.url"
            :alt="`實拍照片 ${idx + 1}`"
            class="h-14 w-14 shrink-0 rounded object-cover"
          >
          <span class="truncate text-xs text-muted">第 {{ idx + 1 }} 張</span>
        </div>

        <div class="flex items-center gap-1.5">
          <button
            type="button"
            :disabled="disabled || uploading || idx === 0"
            class="rounded border border-default px-2.5 py-1 text-xs disabled:opacity-40"
            @click="movePhoto(idx, -1)"
          >
            上移
          </button>
          <button
            type="button"
            :disabled="disabled || uploading || idx === modelValue.length - 1"
            class="rounded border border-default px-2.5 py-1 text-xs disabled:opacity-40"
            @click="movePhoto(idx, 1)"
          >
            下移
          </button>
          <button
            type="button"
            :disabled="disabled || uploading"
            class="rounded border border-error/40 px-2.5 py-1 text-xs text-error disabled:opacity-40"
            @click="removePhoto(idx)"
          >
            移除
          </button>
        </div>
      </li>
    </ul>

    <label class="inline-flex items-center gap-2 text-sm text-highlighted">
      <input
        name="photoDeclaration"
        type="checkbox"
        :checked="declaration"
        :disabled="disabled"
        @change="handleDeclarationChange"
      >
      <span>我聲明以上照片均為待售實體書本人實拍</span>
    </label>
  </div>
</template>
