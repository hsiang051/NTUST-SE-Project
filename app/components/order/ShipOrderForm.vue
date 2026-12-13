<script setup lang="ts">
import { ShipOrderSchema } from '#shared/schemas/order.schema'
import type { ShipOrderInput } from '#shared/types/order'

const props = defineProps<{
  pending?: boolean
  errorMessage?: string | null
}>()

const emit = defineEmits<{
  submit: [payload: ShipOrderInput]
}>()

const shippingMethod = ref('')
const trackingNumber = ref('')
const validationError = ref<string | null>(null)

function onSubmit() {
  if (props.pending) {
    return
  }

  const parsed = ShipOrderSchema.safeParse({
    shippingMethod: shippingMethod.value,
    trackingNumber: trackingNumber.value,
  })
  if (!parsed.success) {
    validationError.value = parsed.error.issues[0]?.message ?? '請檢查物流資訊格式'
    return
  }

  validationError.value = null
  emit('submit', parsed.data)
}

const displayError = computed(() => validationError.value ?? props.errorMessage ?? null)
</script>

<template>
  <form class="space-y-4 rounded-lg border border-default p-4" novalidate @submit.prevent="onSubmit">
    <h3 class="text-base font-semibold text-highlighted">
      填寫出貨資訊
    </h3>

    <div class="space-y-1.5">
      <label for="ship-shipping-method" class="block text-sm font-medium text-highlighted">
        物流方式
      </label>
      <input
        id="ship-shipping-method"
        v-model="shippingMethod"
        name="shippingMethod"
        type="text"
        maxlength="50"
        required
        :disabled="pending"
        placeholder="例如：黑貓宅急便／7-11 交貨便"
        class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
      >
    </div>

    <div class="space-y-1.5">
      <label for="ship-tracking-number" class="block text-sm font-medium text-highlighted">
        模擬託運單號
      </label>
      <input
        id="ship-tracking-number"
        v-model="trackingNumber"
        name="trackingNumber"
        type="text"
        maxlength="100"
        required
        :disabled="pending"
        placeholder="僅限英數字與連字號 (-)"
        class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
      >
    </div>

    <p v-if="displayError" role="alert" class="text-sm text-error">
      {{ displayError }}
    </p>

    <UButton type="submit" color="primary" :loading="pending" :disabled="pending">
      標記已出貨
    </UButton>
  </form>
</template>
