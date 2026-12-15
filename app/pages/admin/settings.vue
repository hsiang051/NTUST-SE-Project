<script setup lang="ts">
import type { DeadlineKind, DeadlineSettings } from '#shared/types/admin'
import AdminSubnav from '~/components/admin/AdminSubnav.vue'
import DeadlineForm from '~/components/admin/DeadlineForm.vue'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const requestFetch = useRequestFetch()
const settings = ref<DeadlineSettings | null>(null)
const pending = ref(false)
const feedback = ref<string | null>(null)
const errorMessage = ref<string | null>(null)

async function loadSettings() {
  errorMessage.value = null
  try {
    settings.value = await requestFetch<DeadlineSettings>('/api/admin/settings/deadlines')
  }
  catch {
    errorMessage.value = '無法載入交易期限設定，請稍後重試。'
  }
}

async function saveDeadline(kind: DeadlineKind, hours: number) {
  if (pending.value) return
  pending.value = true
  feedback.value = null
  errorMessage.value = null
  try {
    settings.value = await $fetch<DeadlineSettings>(`/api/admin/settings/deadlines/${kind}`, {
      method: 'PUT',
      body: { hours },
    })
    feedback.value = '交易期限已更新並寫入稽核紀錄。'
  }
  catch {
    errorMessage.value = '更新交易期限失敗，請確認輸入後重試。'
  }
  finally {
    pending.value = false
  }
}

await loadSettings()
</script>

<template>
  <div class="space-y-6">
    <AdminSubnav />

    <p v-if="feedback" role="status" class="rounded-md border border-success/40 bg-success/10 p-3 text-sm text-success">
      {{ feedback }}
    </p>
    <p v-if="errorMessage" role="alert" class="rounded-md border border-error/40 bg-error/10 p-3 text-sm text-error">
      {{ errorMessage }}
    </p>

    <DeadlineForm
      v-if="settings"
      :settings="settings"
      :pending="pending"
      @save="saveDeadline"
    />
  </div>
</template>
