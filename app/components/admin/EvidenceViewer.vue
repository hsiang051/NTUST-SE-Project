<script setup lang="ts">
const props = defineProps<{
  disputeId: string
  paths: string[]
  load: (disputeId: string, path: string) => Promise<{ signedUrl: string, expiresAt: string }>
}>()
const preview = shallowRef<{ url: string, number: number }>()
const pending = ref(false)
const failed = ref(false)
let revision = 0
let expiry: ReturnType<typeof setTimeout> | undefined

function close() {
  revision++
  clearTimeout(expiry)
  preview.value = undefined
  pending.value = false
  failed.value = false
}

watch(() => JSON.stringify([props.disputeId, props.paths]), close, { flush: 'sync' })
onBeforeUnmount(close)
onDeactivated(close)

async function open(path: string, index: number) {
  close()
  const request = revision
  pending.value = true
  try {
    const { signedUrl, expiresAt } = await props.load(props.disputeId, path)
    if (request !== revision) return
    const remaining = Date.parse(expiresAt) - Date.now()
    if (!(remaining > 0)) {
      failed.value = true
      return
    }
    preview.value = { url: signedUrl, number: index + 1 }
    expiry = setTimeout(close, remaining)
  }
  catch {
    if (request === revision) failed.value = true
  }
  finally {
    if (request === revision) pending.value = false
  }
}

function imageError() {
  close()
  failed.value = true
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap gap-2">
      <UButton
        v-for="(path, index) in paths" :key="path" color="neutral" variant="outline"
        :aria-label="'查看證據 ' + (index + 1)" :disabled="pending" @click="open(path, index)"
      >證據 {{ index + 1 }}</UButton>
      <UButton v-if="preview" variant="ghost" @click="close">關閉預覽</UButton>
    </div>
    <p v-if="!paths.length" class="text-sm text-muted">無附件</p>
    <p v-if="pending" role="status" class="text-sm text-muted">正在取得證據…</p>
    <p v-if="failed" role="alert" class="text-sm text-error">無法開啟證據，請重新查閱。</p>
    <img
      v-if="preview" :src="preview.url" :alt="'證據 ' + preview.number" referrerpolicy="no-referrer"
      class="max-h-[70vh] max-w-full rounded-md object-contain" @error="imageError"
    >
  </div>
</template>
