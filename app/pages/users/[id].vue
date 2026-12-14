<script setup lang="ts">
import type { PublicUserProfileDto } from '#shared/types/account'
import PublicReviewList from '~/components/after-sales/PublicReviewList.vue'

const route = useRoute()
const endpoint = computed(() => `/api/users/${encodeURIComponent(String(route.params.id))}/public`)
const { data: profile, error, status } = await useFetch<PublicUserProfileDto>(endpoint, { retry: 0 })
</script>

<template>
  <section class="mx-auto max-w-lg px-4 py-8 sm:py-12" aria-labelledby="profile-heading">
    <p v-if="status === 'pending'" role="status" class="text-muted">
      正在載入個人檔案
    </p>
    <div v-else-if="error || !profile" class="space-y-3">
      <h1 id="profile-heading" class="text-2xl font-semibold">
        {{ error?.statusCode === 404 ? '查無此使用者' : '暫時無法載入個人檔案' }}
      </h1>
      <NuxtLink to="/" class="text-primary hover:underline">
        返回首頁
      </NuxtLink>
    </div>
    <div v-else class="space-y-5 rounded-lg border border-default bg-default p-6">
      <h1 id="profile-heading" class="break-words text-2xl font-semibold">
        {{ profile.nickname }}
      </h1>
      <dl class="space-y-1">
        <dt class="text-sm text-muted">
          平均評價
        </dt>
        <dd>{{ profile.averageRating === null ? '尚無評價' : `${profile.averageRating.toFixed(1)} / 5` }}</dd>
      </dl>
      <PublicReviewList :user-id="profile.id" :show-summary="false" />
    </div>
  </section>
</template>
