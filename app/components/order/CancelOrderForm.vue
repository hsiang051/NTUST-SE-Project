<script setup lang="ts">
import { CancelOrderSchema } from '#shared/schemas/order.schema'
import type { CancelOrderInput } from '#shared/types/order'

const props = defineProps<{
  pending?: boolean
  errorMessage?: string | null
}>()

const emit = defineEmits<{
  confirm: [payload: CancelOrderInput]
}>()

const confirming = ref(false)
const reason = ref('')
const validationError = ref<string | null>(null)

function openConfirm() {
  validationError.value = null
  confirming.value = true
}

function closeConfirm() {
  validationError.value = null
  confirming.value = false
}

function submitCancel() {
  if (props.pending) {
    return
  }

  const trimmed = reason.value.trim()
  const parsed = CancelOrderSchema.safeParse(trimmed.length > 0 ? { reason: trimmed } : {})
  if (!parsed.success) {
    validationError.value = parsed.error.issues[0]?.message ?? '取消備註格式不正確'
    return
  }

  validationError.value = null
  reason.value = ''
  confirming.value = false
  emit('confirm', parsed.data)
}

const displayError = computed(() => validationError.value ?? props.errorMessage ?? null)
</script>

<template>
  <div class="space-y-3">
    <div v-if="!confirming">
      <UButton color="error" variant="outline" :disabled="pending" @click="openConfirm">
        取消訂單
      </UButton>
    </div>

    <div v-else class="space-y-3 rounded-lg border border-error/40 bg-error/5 p-4">
      <p class="text-sm font-medium text-highlighted">
        取消後刊登將轉為已下架（INACTIVE），且不會自動恢復可售。
      </p>

      <div class="space-y-1.5">
        <label for="cancel-reason" class="block text-sm font-medium text-highlighted">
          取消備註（選填，最多 300 字）
        </label>
        <textarea
          id="cancel-reason"
          v-model="reason"
          name="reason"
          rows="2"
          :disabled="pending"
          class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
        />
      </div>

      <p v-if="displayError" role="alert" class="text-sm text-error">
        {{ displayError }}
      </p>

      <div class="flex flex-wrap gap-2">
        <UButton color="error" :loading="pending" :disabled="pending" @click="submitCancel">
          確認取消訂單
        </UButton>
        <UButton color="neutral" variant="outline" :disabled="pending" @click="closeConfirm">
          返回
        </UButton>
      </div>
    </div>
  </div>
</template>
