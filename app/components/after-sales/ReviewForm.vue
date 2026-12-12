<script setup lang="ts">
import type { ReviewDto } from '#shared/types/after-sales'
import { CreateReviewSchema } from '#shared/schemas/after-sales.schema'

const props = defineProps<{ orderId: string }>()
const emit = defineEmits<{ submitted: [review: ReviewDto] }>()
const rating = ref<number>()
const comment = ref('')
const error = ref('')
const pending = ref(false)
const submitted = ref(false)
const ratingGroup = useId()
let revision = 0

watch(() => props.orderId, () => {
  revision++
  rating.value = undefined
  comment.value = ''
  error.value = ''
  pending.value = false
  submitted.value = false
})
onBeforeUnmount(() => { revision++ })

async function submit() {
  if (pending.value || submitted.value) return
  const input = CreateReviewSchema.safeParse({
    orderId: props.orderId,
    rating: rating.value,
    comment: comment.value.trim() || undefined,
  })
  if (!input.success) {
    error.value = input.error.issues[0]?.message ?? '請檢查評價內容'
    return
  }
  const request = ++revision
  pending.value = true
  error.value = ''
  try {
    const review = await globalThis.$fetch<ReviewDto>('/api/reviews', { method: 'POST', body: input.data })
    if (request !== revision) return
    submitted.value = true
    emit('submitted', review)
  }
  catch (err) {
    if (request === revision) error.value = afterSalesError(err, '評價送出失敗，請稍後再試')
  }
  finally {
    if (request === revision) pending.value = false
  }
}
</script>

<template>
  <form class="space-y-4" novalidate @submit.prevent="submit">
    <fieldset :disabled="pending || submitted" class="space-y-2">
      <legend class="text-sm font-medium">星等</legend>
      <div class="flex flex-wrap gap-2">
        <label
          v-for="stars in [1, 2, 3, 4, 5]" :key="stars"
          class="flex min-h-10 items-center gap-1.5 rounded-md border border-default px-2.5 text-sm"
        >
          <input
            v-model="rating" type="radio" :name="'rating-' + ratingGroup" :value="stars"
            class="accent-primary" @change="error = ''"
          >
          {{ stars }} 星
        </label>
      </div>
    </fieldset>

    <label class="grid gap-2 text-sm font-medium">
      評語（選填）
      <textarea
        v-model="comment" maxlength="500" rows="3" :disabled="pending || submitted"
        class="rounded-md border border-default bg-default px-3 py-2 font-normal focus:outline-primary"
        @input="error = ''"
      />
    </label>
    <p v-if="error" role="alert" class="text-sm text-error">{{ error }}</p>
    <p v-if="submitted" role="status" class="text-sm text-muted">評價已公開。</p>
    <template v-else>
      <p class="text-sm text-muted">評價送出後即公開，無法修改或刪除。</p>
      <button
        type="submit" :disabled="pending"
        class="rounded-md bg-primary px-4 py-2 text-sm font-medium text-inverted disabled:opacity-50"
      >
        {{ pending ? '送出中…' : '送出評價' }}
      </button>
    </template>
  </form>
</template>
