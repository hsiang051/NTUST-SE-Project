<template>
  <div class="min-h-dvh flex flex-col bg-default text-default">
    <UHeader :toggle="false">
      <template #left>
        <span class="text-lg font-semibold text-highlighted">管理後台</span>
      </template>
      <template #right>
        <UButton to="/" color="neutral" variant="outline">
          返回前台
        </UButton>
      </template>
    </UHeader>

    <main class="min-w-0 flex-1">
      <UContainer class="py-6 sm:py-8">
        <div class="max-w-full overflow-x-auto" role="region" aria-label="後台內容" tabindex="0">
          <slot />
        </div>
      </UContainer>
    </main>
  </div>
</template>
