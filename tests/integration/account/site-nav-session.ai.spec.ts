/**
 * [FR-002][NFR-001][INT-ACC-03] 登入、跨頁及重新整理後，導覽列與有效的 Nitro Session 一致。
 * [FR-002][NFR-005][UT-INF-11] 登出及 Session 失效後，導覽列與 Nitro 拒絕結果一致。
 */
import type { Component } from 'vue'
import type { JwtPayload } from '@supabase/supabase-js'
import type { UserProfileDto } from '#shared/types/account'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { AuthRetryableFetchError } from '@supabase/supabase-js'
import { flushPromises } from '@vue/test-utils'
import { createError } from 'h3'
import { randomUUID } from 'node:crypto'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import SiteNav from '~/components/common/SiteNav.vue'
import LoginPage from '~/pages/auth/login.vue'
import ProfilePage from '~/pages/profile/index.vue'

const member: UserProfileDto = {
  id: '00000000-0000-4000-8000-000000000076',
  email: 'reader@example.test',
  nickname: '測試會員',
  role: 'MEMBER',
  isEmailVerified: true,
  averageRating: null,
  listingCount: 0,
  registeredAt: '2026-12-12T00:00:00.000Z',
}

const claims: JwtPayload = {
  iss: 'supabase',
  sub: member.id,
  aud: 'authenticated',
  email: member.email,
  exp: 2_000_000_000,
  iat: 1_900_000_000,
  role: 'authenticated',
}

function mountWithNav(page?: Component) {
  return mountSuspended(defineComponent({
    setup: () => () => h('div', [h(SiteNav), page ? h(page) : null]),
  }))
}

describe('[FR-002][NFR-001][NFR-005][INT-ACC-03][UT-INF-11] #76 共用導覽列與 Nitro Session', () => {
  let serverSession: boolean
  let browserVerificationFails: boolean
  let nuxt: ReturnType<typeof useNuxtApp>

  async function completeNavigation() {
    // Drive Nuxt's normal page lifecycle for the components mounted outside NuxtPage.
    await nuxt.callHook('page:start')
    await nuxt.callHook('page:finish')
    await flushPromises()
  }

  function loadSignedInSsrState() {
    serverSession = true
    nuxt.runWithContext(() => { useSupabaseUser().value = claims })
  }

  async function sessionStatus() {
    const response = await $fetch.raw('/api/auth/me', { ignoreResponseError: true, retry: 0 })
    return response.status
  }

  beforeEach(() => {
    serverSession = false
    browserVerificationFails = false
    nuxt = useNuxtApp()
    const auth = nuxt.runWithContext(() => {
      useSupabaseUser().value = null
      useSupabaseSession().value = null
      return useSupabaseClient().auth
    })
    // Exercise the real module hooks. Only the GoTrue validation result and Nitro endpoints are replaced.
    vi.spyOn(auth, 'getClaims').mockImplementation(async () => {
      if (browserVerificationFails) return { data: null, error: new AuthRetryableFetchError('GoTrue unavailable in browser', 503) }
      if (!serverSession) return { data: null, error: null }
      return { data: { claims, header: { alg: 'ES256', typ: 'JWT' }, signature: new Uint8Array() }, error: null }
    })
    onTestFinished(() => vi.restoreAllMocks())
    onTestFinished(registerEndpoint('/api/auth/me', () => {
      if (!serverSession) throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
      return member
    }))
    onTestFinished(registerEndpoint('/api/auth/login', {
      method: 'POST',
      handler: () => {
        serverSession = true
        return member
      },
    }))
    onTestFinished(registerEndpoint('/api/auth/logout', {
      method: 'POST',
      handler: (event) => {
        serverSession = false
        event.node.res.statusCode = 204
        return null
      },
    }))
  })

  it('[FR-002][NFR-001][INT-ACC-03] 登入後即使瀏覽器暫時無法驗證，導覽列仍顯示會員項目', async () => {
    browserVerificationFails = true
    const wrapper = await mountWithNav(LoginPage)
    onTestFinished(() => wrapper.unmount())
    await wrapper.get('input[name="email"]').setValue(member.email)
    await wrapper.get('input[name="password"]').setValue(randomUUID())
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    await completeNavigation()

    expect(await sessionStatus()).toBe(200)
    expect(wrapper.get('nav').text()).toContain('個人檔案')
    expect(wrapper.get('nav').find('a[href="/auth/login"]').exists()).toBe(false)
  })

  it('[FR-002][NFR-001][INT-ACC-03] 已登入跨頁時，瀏覽器驗證暫時失敗不應切回訪客', async () => {
    loadSignedInSsrState()
    const wrapper = await mountWithNav()
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('nav').text()).toContain('個人檔案')

    browserVerificationFails = true
    await nuxt.runWithContext(() => navigateTo('/orders'))
    await completeNavigation()

    expect(await sessionStatus()).toBe(200)
    expect(wrapper.get('nav').text()).toContain('個人檔案')
  })

  it('[FR-002][NFR-001][INT-ACC-03] 重新整理後的會員導覽在首次瀏覽器驗證完成時維持一致', async () => {
    loadSignedInSsrState()
    const wrapper = await mountWithNav()
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('nav').text()).toContain('個人檔案')

    browserVerificationFails = true
    await completeNavigation()

    expect(await sessionStatus()).toBe(200)
    expect(wrapper.get('nav').text()).toContain('個人檔案')
  })

  it('[FR-002][NFR-005][UT-INF-11] 登出後顯示訪客項目且私人 Session 回 401', async () => {
    loadSignedInSsrState()
    const wrapper = await mountWithNav(ProfilePage)
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('nav').text()).toContain('個人檔案')

    await wrapper.get('[data-testid="logout-button"]').trigger('click')
    await flushPromises()
    await completeNavigation()

    expect(await sessionStatus()).toBe(401)
    expect(wrapper.get('nav').text()).toContain('登入')
    expect(wrapper.get('nav').text()).not.toContain('個人檔案')
  })

  it('[FR-002][NFR-005][UT-INF-11] Session 失效後顯示訪客項目，跨頁維持訪客', async () => {
    loadSignedInSsrState()
    const wrapper = await mountWithNav()
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('nav').text()).toContain('個人檔案')

    serverSession = false
    await nuxt.runWithContext(() => navigateTo('/'))
    await completeNavigation()

    expect(await sessionStatus()).toBe(401)
    expect(wrapper.get('nav').text()).toContain('登入')
    expect(wrapper.get('nav').text()).not.toContain('個人檔案')
  })
})
