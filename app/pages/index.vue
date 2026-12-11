<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { IsbnFormSchema, type IsbnFormInput } from '#shared/schemas/isbn.schema'

const state = reactive<IsbnFormInput>({
  isbn: '',
})

const normalizedResult = ref<string | null>(null)

function onSubmit(event: FormSubmitEvent<IsbnFormInput>) {
  normalizedResult.value = event.data.isbn
}
</script>

<template>
  <div class="max-w-xl mx-auto space-y-6">
    <div class="space-y-2">
      <h1 class="text-2xl font-bold">
        二手書交易平台 — 專案初始化基線
      </h1>
      <p class="text-sm text-muted">
        此頁面為 Issue #36 環境初始化驗證範例，確認 Nuxt 4、@nuxt/ui v4、Tailwind CSS v4 與 Zod 4 共用驗證契約可正常運作。
      </p>
    </div>

    <UCard>
      <template #header>
        <h2 class="font-semibold">
          ISBN 正規化與 Zod 4 表單驗證範例（DR-10）
        </h2>
      </template>

      <UForm
        :schema="IsbnFormSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField label="ISBN-10 或 ISBN-13" name="isbn">
          <UInput
            v-model="state.isbn"
            placeholder="例如：0-8044-2957-X 或 978-0-8044-2957-3"
            class="w-full"
          />
        </UFormField>

        <UButton type="submit" color="primary">
          驗證並正規化
        </UButton>
      </UForm>

      <p v-if="normalizedResult" class="mt-4 text-sm text-success">
        正規化 ISBN-13：<code>{{ normalizedResult }}</code>
      </p>
    </UCard>
  </div>
</template>
