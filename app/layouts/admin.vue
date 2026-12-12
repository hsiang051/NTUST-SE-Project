<template>
  <div class="min-h-screen flex flex-col bg-default text-default">
    <header class="border-b border-default">
      <UContainer class="py-4 flex items-center justify-between">
        <span class="font-semibold text-lg">管理後台</span>
        <NuxtLink to="/" class="text-sm text-primary hover:underline">
          返回前台
        </NuxtLink>
      </UContainer>
    </header>

    <main class="flex-1 overflow-x-auto">
      <UContainer class="py-8">
        <slot />
      </UContainer>
    </main>
  </div>
</template>
