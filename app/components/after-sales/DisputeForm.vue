<script setup lang="ts">
import type { DisputeDetailDto } from '#shared/types/after-sales'
import type { UploadedImageDto } from '#shared/types/upload'
import { CreateDisputeSchema, SellerDisputeResponseSchema } from '#shared/schemas/after-sales.schema'

const props = defineProps<
  | { mode: 'raise', orderId: string, disputeId?: never }
  | { mode: 'respond', disputeId: string, orderId?: never }
>()
const emit = defineEmits<{ submitted: [dispute: DisputeDetailDto] }>()

const message = ref('')
const files = shallowRef<File[]>([])
const picker = ref<HTMLInputElement>()
const error = ref('')
const pending = ref(false)
const isBuyer = computed(() => props.mode === 'raise')
const uploaded = new Map<File, string>()
let revision = 0

function reset() {
  revision++
  message.value = ''
  files.value = []
  if (picker.value) picker.value.value = ''
  error.value = ''
  pending.value = false
  uploaded.clear()
}

watch(() => [props.mode, props.orderId, props.disputeId], reset)
onBeforeUnmount(() => { revision++ })

function choose(event: Event) {
  const input = event.currentTarget as HTMLInputElement
  uploaded.clear()
  files.value = Array.from(input.files ?? [])
  error.value = ''
}

async function submit() {
  if (pending.value) return
  const buyer = isBuyer.value
  const textSchema = buyer ? CreateDisputeSchema.shape.description : SellerDisputeResponseSchema.shape.response
  const text = textSchema.safeParse(message.value)
  if (!text.success) {
    error.value = text.error.issues[0]?.message ?? '請檢查文字說明'
    return
  }
  if ((buyer && !files.value.length) || files.value.length > 10) {
    error.value = buyer && !files.value.length ? '提出爭議須至少上傳 1 張證據圖片' : '單次最多上傳 10 張證據圖片'
    return
  }

  const request = ++revision
  const selectedFiles = files.value.slice()
  const orderId = props.orderId
  const disputeId = props.disputeId
  pending.value = true
  error.value = ''
  try {
    const evidencePhotoPaths: string[] = []
    for (const file of selectedFiles) {
      let path = uploaded.get(file)
      if (!path) {
        const form = new FormData()
        form.set('purpose', 'dispute_evidence')
        form.set('file', file)
        const result = await globalThis.$fetch<UploadedImageDto>('/api/uploads/images', { method: 'POST', body: form })
        if (request !== revision) return
        path = result.path
        uploaded.set(file, path)
      }
      evidencePhotoPaths.push(path)
    }

    const body = buyer
      ? CreateDisputeSchema.parse({ orderId, reason: 'CONDITION_MISMATCH', description: text.data, evidencePhotoPaths })
      : SellerDisputeResponseSchema.parse({ response: text.data, evidencePhotoPaths })
    const endpoint = buyer ? '/api/disputes' : `/api/disputes/${disputeId}/respond`
    const dispute = await globalThis.$fetch<DisputeDetailDto>(endpoint, { method: 'POST', body })
    if (request !== revision) return
    reset()
    emit('submitted', dispute)
  }
  catch (err) {
    if (request === revision) error.value = afterSalesError(err, '送出失敗，請稍後再試')
  }
  finally {
    if (request === revision) pending.value = false
  }
}
</script>

<template>
  <form class="space-y-4" novalidate @submit.prevent="submit">
    <label class="grid gap-2 text-sm font-medium">
      {{ isBuyer ? '書況不符說明' : '賣家回應' }}
      <textarea
        v-model="message" rows="4" maxlength="2000" required :disabled="pending"
        class="rounded-md border border-default bg-default px-3 py-2 font-normal focus:outline-primary"
        @input="error = ''"
      />
    </label>
    <label class="grid gap-2 text-sm font-medium">
      {{ isBuyer ? '證據圖片（至少一張）' : '照片或對話截圖（選填）' }}
      <input
        ref="picker" type="file" accept="image/jpeg,image/png,image/webp" multiple :disabled="pending"
        class="w-full text-sm text-muted file:mr-3 file:rounded-md file:border-0 file:bg-elevated file:px-3 file:py-2"
        @change="choose"
      >
    </label>
    <p v-if="error" role="alert" class="text-sm text-error">{{ error }}</p>
    <button
      type="submit" :disabled="pending"
      class="rounded-md bg-primary px-4 py-2 text-sm font-medium text-inverted disabled:opacity-50"
    >
      {{ pending ? '送出中…' : isBuyer ? '提出爭議' : '送出回應' }}
    </button>
  </form>
</template>
