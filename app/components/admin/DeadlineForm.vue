<script setup lang="ts">
import type { DeadlineKind, DeadlineSettings } from '#shared/types/admin'
import { DeadlineHoursBodySchema } from '#shared/schemas/admin.schema'

const props = defineProps<{ settings: DeadlineSettings, pending?: boolean }>()
const emit = defineEmits<{ save: [kind: DeadlineKind, hours: number] }>()
const fields = [
  { kind: 'ship', key: 'shipDeadlineHours', label: '出貨期限', start: '下單成功後' },
  { kind: 'confirm', key: 'confirmDeadlineHours', label: '確認收貨期限', start: '買家取貨後' },
  { kind: 'review', key: 'reviewDeadlineHours', label: '評價期限', start: '訂單完成後' },
] as const
const draft = reactive({ ...props.settings })
const invalid = reactive({ ship: false, confirm: false, review: false })

for (const { key, kind } of fields) {
  watch(() => props.settings[key], (hours) => {
    draft[key] = hours
    invalid[kind] = false
  })
}

function save({ kind, key }: typeof fields[number]) {
  if (props.pending) return
  const result = DeadlineHoursBodySchema.safeParse({ hours: draft[key] })
  invalid[kind] = !result.success
  if (result.success && result.data.hours !== props.settings[key]) emit('save', kind, result.data.hours)
}
</script>

<template>
  <section class="space-y-5">
    <header>
      <h2 class="text-lg font-semibold text-highlighted">交易期限</h2>
      <p class="mt-1 text-sm text-muted">每次儲存一項。已開始計時的訂單階段會保留原期限。</p>
    </header>
    <div class="divide-y divide-default border-y border-default">
      <form
        v-for="field in fields" :key="field.kind" :name="field.kind" novalidate
        class="grid gap-3 py-5 sm:grid-cols-[1fr_auto] sm:items-center"
        @submit.prevent="save(field)"
      >
        <label :for="'deadline-' + field.kind" class="font-medium">
          {{ field.label }}
          <span class="mt-1 block text-sm font-normal text-muted">{{ field.start }} {{ settings[field.key] }} 小時</span>
        </label>
        <div>
          <div class="flex items-center gap-3">
            <input
              :id="'deadline-' + field.kind" v-model.number="draft[field.key]" :name="field.kind"
              type="number" inputmode="numeric" min="1" max="720" step="1" required
              :disabled="pending" :aria-invalid="invalid[field.kind]"
              :aria-describedby="invalid[field.kind] ? 'error-' + field.kind : undefined"
              class="w-24 rounded-md border border-default bg-default px-3 py-2 tabular-nums focus:outline-primary"
              @input="invalid[field.kind] = false"
            >
            <span class="text-sm">小時</span>
            <UButton type="submit" :disabled="pending || draft[field.key] === settings[field.key]" :aria-label="'儲存' + field.label">儲存</UButton>
          </div>
          <p v-if="invalid[field.kind]" :id="'error-' + field.kind" role="alert" class="mt-2 text-sm text-error">請輸入 1 至 720 的整數。</p>
        </div>
      </form>
    </div>
  </section>
</template>
