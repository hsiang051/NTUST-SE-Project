<script setup lang="ts">
const emit = defineEmits<{ select: [] }>()
const user = useSupabaseUser()
const routes = new Set(useRouter().getRoutes().map(route => route.path))
// Only link to pages provided by the modules installed in this build.
const links = computed(() => [
  { to: '/', label: '首頁' },
  ...user.value
    ? [
        { to: '/listings', label: '我的刊登' },
        { to: '/orders', label: '我的訂單' },
        { to: '/profile', label: '個人檔案' },
      ]
    : [
        { to: '/auth/login', label: '登入' },
        { to: '/auth/register', label: '註冊' },
      ],
].filter(link => routes.has(link.to)))
</script>

<template>
  <nav aria-label="主要導覽" class="flex flex-col gap-1 lg:flex-row">
    <NuxtLink
      v-for="link in links"
      :key="link.to"
      :to="link.to"
      class="rounded-md px-4 py-3 text-sm font-medium hover:bg-elevated focus-visible:outline-primary lg:py-2"
      exact-active-class="bg-accented text-highlighted"
      @click="emit('select')"
    >
      {{ link.label }}
    </NuxtLink>
  </nav>
</template>
