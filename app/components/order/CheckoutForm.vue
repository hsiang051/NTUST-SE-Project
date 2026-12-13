<script setup lang="ts">
import { CreateOrderSchema } from '#shared/schemas/order.schema'
import type { CreateOrderInput, DeliveryType } from '#shared/types/order'

const props = defineProps<{
  listingId: string
  pending?: boolean
  errorMessage?: string | null
}>()

const emit = defineEmits<{
  submit: [payload: CreateOrderInput]
}>()

const deliveryType = ref<DeliveryType>('HOME_DELIVERY')
const recipientName = ref('')
const recipientPhone = ref('')
const recipientAddress = ref('')
const storeChain = ref('')
const storeName = ref('')
const validationError = ref<string | null>(null)

watch(deliveryType, (next) => {
  validationError.value = null
  if (next === 'HOME_DELIVERY') {
    storeChain.value = ''
    storeName.value = ''
  }
  else {
    recipientAddress.value = ''
  }
})

function onSubmit() {
  if (props.pending) {
    return
  }

  const candidate = deliveryType.value === 'HOME_DELIVERY'
    ? {
        listingId: props.listingId,
        deliveryType: 'HOME_DELIVERY' as const,
        recipientName: recipientName.value,
        recipientPhone: recipientPhone.value,
        recipientAddress: recipientAddress.value,
      }
    : {
        listingId: props.listingId,
        deliveryType: 'CONVENIENCE_STORE' as const,
        recipientName: recipientName.value,
        recipientPhone: recipientPhone.value,
        storeChain: storeChain.value,
        storeName: storeName.value,
      }

  const parsed = CreateOrderSchema.safeParse(candidate)
  if (!parsed.success) {
    validationError.value = parsed.error.issues[0]?.message ?? '請檢查收件資料格式'
    return
  }

  validationError.value = null
  emit('submit', parsed.data)
}

const displayError = computed(() => validationError.value ?? props.errorMessage ?? null)
</script>

<template>
  <form class="space-y-5" novalidate @submit.prevent="onSubmit">
    <p class="rounded-md bg-muted px-3 py-2 text-sm text-muted">
      送出訂單後將立即鎖定該刊登（無線上付款或賣家接單步驟），請確認配送與聯絡資訊無誤。
    </p>

    <fieldset class="space-y-2">
      <legend class="text-sm font-medium text-highlighted">
        配送方式
      </legend>
      <div class="flex flex-wrap gap-4">
        <label class="inline-flex items-center gap-2 text-sm">
          <input
            v-model="deliveryType"
            type="radio"
            name="deliveryType"
            value="HOME_DELIVERY"
            :disabled="pending"
          >
          <span>宅配</span>
        </label>
        <label class="inline-flex items-center gap-2 text-sm">
          <input
            v-model="deliveryType"
            type="radio"
            name="deliveryType"
            value="CONVENIENCE_STORE"
            :disabled="pending"
          >
          <span>超商取貨</span>
        </label>
      </div>
    </fieldset>

    <div class="space-y-1.5">
      <label for="checkout-recipient-name" class="block text-sm font-medium text-highlighted">
        收件人姓名
      </label>
      <input
        id="checkout-recipient-name"
        v-model="recipientName"
        name="recipientName"
        type="text"
        maxlength="100"
        required
        :disabled="pending"
        class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
      >
    </div>

    <div class="space-y-1.5">
      <label for="checkout-recipient-phone" class="block text-sm font-medium text-highlighted">
        聯絡電話
      </label>
      <input
        id="checkout-recipient-phone"
        v-model="recipientPhone"
        name="recipientPhone"
        type="tel"
        maxlength="20"
        required
        :disabled="pending"
        placeholder="例如：0912345678"
        class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
      >
    </div>

    <div v-if="deliveryType === 'HOME_DELIVERY'" class="space-y-1.5">
      <label for="checkout-recipient-address" class="block text-sm font-medium text-highlighted">
        宅配地址
      </label>
      <input
        id="checkout-recipient-address"
        v-model="recipientAddress"
        name="recipientAddress"
        type="text"
        maxlength="300"
        required
        :disabled="pending"
        class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
      >
    </div>

    <template v-else>
      <div class="space-y-1.5">
        <label for="checkout-store-chain" class="block text-sm font-medium text-highlighted">
          超商名稱
        </label>
        <input
          id="checkout-store-chain"
          v-model="storeChain"
          name="storeChain"
          type="text"
          maxlength="50"
          required
          :disabled="pending"
          class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
        >
      </div>

      <div class="space-y-1.5">
        <label for="checkout-store-name" class="block text-sm font-medium text-highlighted">
          門市名稱
        </label>
        <input
          id="checkout-store-name"
          v-model="storeName"
          name="storeName"
          type="text"
          maxlength="100"
          required
          :disabled="pending"
          class="w-full rounded-md border border-default bg-default px-3 py-2 text-sm focus:outline-primary"
        >
      </div>
    </template>

    <p v-if="displayError" role="alert" class="text-sm text-error">
      {{ displayError }}
    </p>

    <UButton type="submit" color="primary" :loading="pending" :disabled="pending">
      確認下單
    </UButton>
  </form>
</template>
