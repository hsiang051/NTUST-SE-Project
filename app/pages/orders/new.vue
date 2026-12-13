<script setup lang="ts">
import { z } from 'zod'
import type { CreateOrderInput, OrderDetailDto } from '#shared/types/order'
import CheckoutForm from '~/components/order/CheckoutForm.vue'
import { extractOrderApiError } from '~/utils/order-display'

definePageMeta({
  middleware: ['verified'],
})

const route = useRoute()

const validListingId = computed(() => {
  const raw = Array.isArray(route.query.listingId) ? route.query.listingId[0] : route.query.listingId
  const parsed = z.uuid().safeParse(raw)
  return parsed.success ? parsed.data : null
})

const submitting = ref(false)
const errorMessage = ref<string | null>(null)

async function handleCheckout(payload: CreateOrderInput) {
  if (submitting.value) {
    return
  }

  submitting.value = true
  errorMessage.value = null
  try {
    const created = await $fetch<OrderDetailDto>('/api/orders', {
      method: 'POST',
      body: payload,
    })
    await navigateTo(`/orders/${created.id}`)
  }
  catch (err) {
    errorMessage.value = extractOrderApiError(err, '建立訂單失敗，請稍後再試')
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-xl space-y-6">
    <header class="space-y-1">
      <h1 class="text-2xl font-bold text-highlighted">
        填寫收件資訊並下單
      </h1>
      <p class="text-sm text-muted">
        僅收集配送所需最小收件資訊（宅配或超商門市）。
      </p>
    </header>

    <div v-if="!validListingId" class="space-y-3 rounded-lg border border-error/40 bg-error/5 p-4">
      <p role="alert" class="text-sm text-error">
        缺少或無效的刊登編號，請重新選擇欲購買的書籍刊登。
      </p>
      <NuxtLink to="/" class="inline-block text-sm font-medium text-primary hover:underline">
        返回首頁
      </NuxtLink>
    </div>

    <UCard v-else>
      <CheckoutForm
        :listing-id="validListingId"
        :pending="submitting"
        :error-message="errorMessage"
        @submit="handleCheckout"
      />
    </UCard>
  </div>
</template>
