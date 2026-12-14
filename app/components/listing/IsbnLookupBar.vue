<script setup lang="ts">
import { ISBN_NOT_FOUND_MESSAGE } from '#shared/constants/listing'
import { IsbnLookupSchema } from '#shared/schemas/listing.schema'
import type { IsbnLookupBookCandidate, IsbnLookupDto } from '#shared/types/listing'
import { extractListingApiError } from '~/utils/listing-display'

const props = defineProps<{
  initialIsbn?: string
  pending?: boolean
}>()

const emit = defineEmits<{
  found: [payload: { isbn: string, book: IsbnLookupBookCandidate }]
  notFound: [isbn: string]
}>()

const isbnInput = ref(props.initialIsbn ?? '')
const loading = ref(false)
const errorMessage = ref<string | null>(null)
const infoMessage = ref<string | null>(null)
let latestLookupId = 0

watch(() => props.initialIsbn, (next) => {
  if (next !== undefined) {
    isbnInput.value = next
  }
})

onBeforeUnmount(() => {
  latestLookupId += 1
})

async function handleLookup() {
  if (props.pending || loading.value) {
    return
  }

  errorMessage.value = null
  infoMessage.value = null

  const parsed = IsbnLookupSchema.safeParse({ isbn: isbnInput.value })
  if (!parsed.success) {
    errorMessage.value = parsed.error.issues[0]?.message ?? '請輸入有效的 ISBN-10 或 ISBN-13'
    return
  }

  const lookupId = ++latestLookupId
  loading.value = true
  try {
    const result = await $fetch<IsbnLookupDto>('/api/books/isbn', {
      query: { isbn: parsed.data.isbn },
    })

    if (lookupId !== latestLookupId || props.pending) {
      return
    }

    if (result.found) {
      emit('found', {
        isbn: parsed.data.isbn,
        book: result.book,
      })
      return
    }

    infoMessage.value = result.message || ISBN_NOT_FOUND_MESSAGE
    emit('notFound', parsed.data.isbn)
  }
  catch (err) {
    if (lookupId !== latestLookupId || props.pending) {
      return
    }
    errorMessage.value = extractListingApiError(err, 'ISBN 查詢失敗，請稍後再試')
  }
  finally {
    if (lookupId === latestLookupId) {
      loading.value = false
    }
  }
}
</script>

<template>
  <div class="space-y-2 rounded-lg border border-default bg-muted/40 p-4">
    <div class="space-y-1.5">
      <label for="lookup-isbn-input" class="block text-sm font-medium text-highlighted">
        ISBN 快速帶入書目
      </label>
      <div class="flex flex-wrap items-center gap-2">
        <input
          id="lookup-isbn-input"
          v-model="isbnInput"
          name="lookupIsbn"
          type="text"
          maxlength="32"
          :disabled="pending || loading"
          placeholder="例如：978-0-8044-2957-3"
          class="min-w-56 flex-1 rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
        >
        <UButton
          type="button"
          variant="outline"
          :loading="loading"
          :disabled="pending || loading"
          @click="handleLookup"
        >
          查詢 ISBN
        </UButton>
      </div>
    </div>

    <p v-if="errorMessage" role="alert" class="text-sm text-error">
      {{ errorMessage }}
    </p>
    <p v-if="infoMessage" role="status" class="text-sm text-muted">
      {{ infoMessage }}
    </p>
  </div>
</template>
