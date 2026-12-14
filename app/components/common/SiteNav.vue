<script setup lang="ts">
const { readSession = true } = defineProps<{ readSession?: boolean }>()
const emit = defineEmits<{ select: [] }>()
const sessionKey = 'site-nav-session'
const { data: signedIn } = useNuxtData<boolean>(sessionKey)

if (readSession) {
  const nuxtApp = useNuxtApp()
  const requestFetch = useRequestFetch()
  const session = useAsyncData(sessionKey, async (_, { signal }) => {
    const response = await requestFetch.raw('/api/auth/me', {
      ignoreResponseError: true,
      retry: 0,
      signal,
    }).catch(() => null)

    if (response?.status === 200) return true
    if (response?.status === 401 || response?.status === 403) return false
    // A failed request did not determine the account's session status.
    return signedIn.value ?? false
  })

  if (import.meta.client) {
    const removePageHook = nuxtApp.hook('page:finish', () => {
      if (!nuxtApp.isHydrating) return session.refresh()
    })
    const { data: { subscription } } = useSupabaseClient().auth.onAuthStateChange((event, currentSession) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED'
        || (event === 'INITIAL_SESSION' && Boolean(currentSession) !== Boolean(signedIn.value))) {
        void nuxtApp.runWithContext(() => refreshNuxtData(sessionKey))
      }
    })
    onScopeDispose(() => {
      removePageHook()
      subscription.unsubscribe()
    })
  }

  await session
}
const routes = new Set(useRouter().getRoutes().map(route => route.path))
// Only link to pages provided by the modules installed in this build.
const links = computed(() => [
  { to: '/', label: '首頁' },
  ...signedIn.value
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
