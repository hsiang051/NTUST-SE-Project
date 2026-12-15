<script setup lang="ts">
import type { PublicReviewListDto } from '#shared/types/after-sales'
import { formatTaipeiDateTime } from '#shared/utils/date'

const props = withDefaults(defineProps<{
  userId: string
  pageSize?: number
  showSummary?: boolean
}>(), { pageSize: 20, showSummary: true })
const result = shallowRef<PublicReviewListDto>()
const page = ref(1)
const pending = ref(false)
const error = ref('')
const pages = computed(() => Math.max(1, Math.ceil((result.value?.total ?? 0) / props.pageSize)))
let revision = 0

async function load(next: number) {
  const request = ++revision
  pending.value = true
  error.value = ''
  try {
    const data = await globalThis.$fetch<PublicReviewListDto>('/api/reviews', {
      query: { userId: props.userId, page: next, pageSize: props.pageSize },
    })
    if (request !== revision) return
    result.value = data
    page.value = next
  }
  catch (err) {
    if (request === revision) error.value = afterSalesError(err, '無法載入評價，請稍後再試')
  }
  finally {
    if (request === revision) pending.value = false
  }
}

onMounted(() => void load(1))
watch(() => [props.userId, props.pageSize], () => {
  result.value = undefined
  page.value = 1
  void load(1)
})
onBeforeUnmount(() => { revision++ })
</script>

<template>
  <section class="space-y-4">
    <p v-if="result && props.showSummary" class="text-sm">
      <span v-if="result.averageRating !== null" class="font-semibold">平均 {{ result.averageRating.toFixed(1) }} 星</span>
      <span v-else class="text-muted">尚無評價</span>
    </p>

    <p v-if="pending" role="status" class="text-sm text-muted">正在載入評價…</p>
    <p v-if="error" role="alert" class="text-sm text-error">{{ error }}</p>

    <ul v-if="result?.items.length" class="divide-y divide-default border-y border-default">
      <li v-for="item in result.items" :key="item.id" class="space-y-2 py-3">
        <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p class="text-sm font-medium">{{ item.reviewerNickname }} · {{ item.rating }} 星</p>
          <time :datetime="item.createdAt" class="text-xs text-muted">{{ formatTaipeiDateTime(new Date(item.createdAt)) }}</time>
        </div>
        <p v-if="item.comment" class="whitespace-pre-wrap break-words text-sm">{{ item.comment }}</p>
      </li>
    </ul>

    <div v-if="pages > 1" class="flex items-center gap-3 text-sm">
      <button
        type="button" :disabled="pending || page <= 1" class="rounded-md border border-default px-3 py-1.5 disabled:opacity-50"
        @click="load(page - 1)"
      >上一頁</button>
      <span>{{ page }} / {{ pages }}</span>
      <button
        type="button" :disabled="pending || page >= pages" class="rounded-md border border-default px-3 py-1.5 disabled:opacity-50"
        @click="load(page + 1)"
      >下一頁</button>
    </div>
    <button v-if="error" type="button" class="text-sm underline" :disabled="pending" @click="load(page)">重新載入</button>
  </section>
</template>
