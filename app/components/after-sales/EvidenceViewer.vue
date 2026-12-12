<script setup lang="ts">
import type { SignedUrlResult } from '#shared/types/upload'

const props = defineProps<{ disputeId: string, paths: string[] }>()
const selected = ref<{ path: string, index: number }>()
const source = ref<string>()
const pending = ref(false)
const failed = ref(false)
let revision = 0
let expiry: ReturnType<typeof setTimeout> | undefined

function close() {
  revision++
  clearTimeout(expiry)
  selected.value = undefined
  source.value = undefined
  failed.value = false
  pending.value = false
}

watch(() => [props.disputeId, ...props.paths], close, { flush: 'sync' })
onBeforeUnmount(close)
onDeactivated(close)

async function load(path: string, request: number) {
  source.value = undefined
  pending.value = true
  failed.value = false
  try {
    const result = await globalThis.$fetch<SignedUrlResult>('/api/uploads/signed-url', {
      query: { disputeId: props.disputeId, path },
    })
    if (request !== revision) return
    const remaining = Date.parse(result.expiresAt) - Date.now()
    if (!(remaining > 0)) {
      failed.value = true
      return
    }
    source.value = result.signedUrl
    expiry = setTimeout(() => void load(path, request), remaining)
  }
  catch {
    if (request === revision) failed.value = true
  }
  finally {
    if (request === revision) pending.value = false
  }
}

function open(path: string, index: number) {
  close()
  selected.value = { path, index }
  void load(path, revision)
}

function imageError() {
  close()
  failed.value = true
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap gap-2">
      <button
        v-for="(path, index) in paths" :key="path" type="button"
        :aria-pressed="selected?.path === path"
        class="rounded-md border border-default px-3 py-1.5 text-sm hover:bg-elevated"
        @click="open(path, index)"
      >
        證據 {{ index + 1 }}
      </button>
      <button
        v-if="selected" type="button" class="px-3 py-1.5 text-sm text-muted hover:underline"
        @click="close"
      >
        關閉預覽
      </button>
    </div>
    <p v-if="pending" role="status" class="text-sm text-muted">正在載入證據…</p>
    <p v-if="failed" role="alert" class="text-sm text-error">無法載入證據，請重新開啟。</p>
    <img
      v-if="source && selected" :src="source" :alt="'證據 ' + (selected.index + 1)"
      referrerpolicy="no-referrer" class="max-h-[70vh] max-w-full rounded-md object-contain"
      @error="imageError"
    >
  </div>
</template>
