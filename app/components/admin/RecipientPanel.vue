<script setup lang="ts">
import type { RecipientPiiContext, RecipientPiiDto } from '#shared/types/admin'

const props = defineProps<{
  orderId: string
  disputeId?: string
  load: (orderId: string, context: RecipientPiiContext) => Promise<RecipientPiiDto>
}>()

// Keep sensitive results out of SSR payloads, shared state and browser storage.
const recipient = shallowRef<RecipientPiiDto>()
const pending = ref(false)
const failed = ref(false)
let revision = 0

function close() {
  revision++
  recipient.value = undefined
  pending.value = false
  failed.value = false
}

watch(() => [props.orderId, props.disputeId], close, { flush: 'sync' })
onBeforeUnmount(close)
onDeactivated(close)

async function view() {
  if (pending.value) return
  const request = ++revision
  pending.value = true
  failed.value = false
  try {
    const result = await props.load(props.orderId, props.disputeId
      ? { context: 'DISPUTE', disputeId: props.disputeId }
      : { context: 'ORDER' })
    if (request === revision) recipient.value = result
  }
  catch {
    if (request === revision) failed.value = true
  }
  finally {
    if (request === revision) pending.value = false
  }
}
</script>

<template>
  <section class="space-y-3 border-t border-default py-5" aria-label="收件資訊">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="font-semibold">收件資訊</h3>
        <p class="mt-1 text-sm text-muted">限處理本案時使用，每次查閱都會留下稽核紀錄。</p>
      </div>
      <UButton v-if="recipient" color="neutral" variant="outline" @click="close">關閉收件資訊</UButton>
      <UButton v-else :loading="pending" variant="outline" @click="view">查閱收件資訊</UButton>
    </div>
    <p v-if="failed" role="alert" class="text-sm text-error">無法查閱收件資訊，請稍後重試。</p>
    <dl v-if="recipient" class="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 rounded-md bg-muted p-4 text-sm wrap-anywhere">
      <dt>收件人</dt><dd>{{ recipient.recipientName }}</dd>
      <dt>聯絡電話</dt><dd>{{ recipient.recipientPhone }}</dd>
      <template v-if="recipient.deliveryType === 'HOME_DELIVERY'">
        <dt>宅配地址</dt><dd>{{ recipient.recipientAddress }}</dd>
      </template>
      <template v-else>
        <dt>取貨門市</dt><dd>{{ recipient.storeChain }} {{ recipient.storeName }}</dd>
      </template>
    </dl>
  </section>
</template>
