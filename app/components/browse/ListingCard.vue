<script setup lang="ts">
import type { UserProfileDto } from '#shared/types/account'
import type { ActiveListingDto } from '#shared/types/browse'

defineProps<{
  listing: ActiveListingDto
  bookTitle: string
  viewer: Pick<UserProfileDto, 'id' | 'isEmailVerified'> | null
  isGuest: boolean
}>()
const priceFormat = new Intl.NumberFormat('zh-TW')
const failedPhotos = ref(new Set<string>())
</script>

<template>
  <article class="min-w-0 space-y-4 rounded-xl border border-default bg-default p-4 sm:p-5">
    <header class="flex flex-wrap items-start justify-between gap-2">
      <div class="min-w-0">
        <h3 class="font-semibold wrap-anywhere">
          <NuxtLink
            :to="`/users/${listing.sellerId}`"
            class="text-primary underline decoration-transparent underline-offset-4 hover:decoration-current focus-visible:decoration-current"
          >
            {{ listing.seller.nickname }}
          </NuxtLink>
        </h3>
        <p class="text-sm text-muted">
          {{ listing.seller.averageRating === null ? '尚無評價' : `平均評價 ${listing.seller.averageRating.toFixed(1)}／5` }}
        </p>
      </div>
      <p class="text-lg font-semibold whitespace-nowrap text-primary">
        NT$ {{ priceFormat.format(listing.price) }}
      </p>
    </header>

    <p class="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
      {{ listing.conditionDescription }}
    </p>

    <ul v-if="listing.photoUrls.length" class="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <li v-for="(photo, index) in listing.photoUrls" :key="photo" class="grid aspect-square place-items-center overflow-hidden rounded-lg bg-muted">
        <img
          v-if="!failedPhotos.has(photo)"
          :src="photo"
          :alt="`${bookTitle}實拍照片 ${index + 1}`"
          class="h-full w-full object-contain"
          loading="lazy"
          decoding="async"
          @error="failedPhotos.add(photo)"
        >
        <span v-else class="px-2 text-center text-xs text-muted">照片無法載入</span>
      </li>
    </ul>
    <p v-else class="text-sm text-muted">
      無實拍照片
    </p>

    <UButton
      v-if="viewer?.isEmailVerified && viewer.id !== listing.sellerId"
      :to="{ path: '/orders/new', query: { listingId: listing.id } }"
    >
      購買
    </UButton>
    <UButton v-else-if="isGuest" to="/auth/login" variant="outline">
      登入後購買
    </UButton>
  </article>
</template>
