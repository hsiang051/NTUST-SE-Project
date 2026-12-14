<script setup lang="ts">
import type { CreateListingInput, ListingDto } from '#shared/types/listing'
import ListingPublishForm from '~/components/listing/ListingPublishForm.vue'
import { extractListingApiError } from '~/utils/listing-display'

definePageMeta({
  middleware: ['verified'],
})

const submitting = ref(false)
const errorMessage = ref<string | null>(null)

async function handleCreate(payload: CreateListingInput) {
  if (submitting.value) {
    return
  }

  submitting.value = true
  errorMessage.value = null
  try {
    const created = await $fetch<ListingDto>('/api/listings', {
      method: 'POST',
      body: payload,
    })
    await navigateTo(`/listings/${created.id}`)
  }
  catch (err) {
    errorMessage.value = extractListingApiError(err, '建立刊登失敗，請稍後再試')
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-2xl space-y-6">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="space-y-1">
        <h1 class="text-2xl font-bold text-highlighted">
          新增二手書刊登
        </h1>
        <p class="text-sm text-muted">
          可透過 ISBN 快速帶入書目，或手動填寫書籍與實拍照片。
        </p>
      </div>

      <NuxtLink to="/listings" class="text-sm font-medium text-primary hover:underline">
        返回我的刊登
      </NuxtLink>
    </header>

    <UCard>
      <ListingPublishForm
        mode="create"
        :pending="submitting"
        :error-message="errorMessage"
        @submit-create="handleCreate"
      />
    </UCard>
  </div>
</template>
