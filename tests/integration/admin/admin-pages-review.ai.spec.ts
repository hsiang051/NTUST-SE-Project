/**
 * [FR-020][NFR-005][NFR-006][INT-ADM-02] /admin/users 異動成功與重載失敗分離、載入新詳情清除舊按鈕、等待鎖定與過期回應忽略。
 * [FR-021][NFR-006][INT-ADM-03] /admin/listings 強制下架成功與重載失敗分離、載入新詳情清除舊按鈕與切頁過期回應忽略。
 * [FR-018][FR-023][BR-008][NFR-006][INT-ADM-05] /admin/disputes 裁決成功與重載失敗分離與切換案件過期回應忽略。
 */
import type { UserProfileDto } from '#shared/types/account'
import type {
  AdminDisputeDetail,
  AdminListingDetail,
  AdminUserDetail,
} from '#shared/types/admin'
import type { VueWrapper } from '@vue/test-utils'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { createError } from 'h3'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminDisputesPage from '~/pages/admin/disputes.vue'
import AdminListingsPage from '~/pages/admin/listings.vue'
import AdminUsersPage from '~/pages/admin/users.vue'
import { actor, dispute, disputeId, id, listing, otherId } from '../../unit/admin/admin.fixtures'

interface EndpointTestEvent {
  path: string
  node: { res: { statusCode: number } }
}

function readEventQuery(event: EndpointTestEvent): Record<string, string> {
  return Object.fromEntries(new URL(event.path, 'http://localhost').searchParams.entries())
}

function button(wrapper: VueWrapper, label: string) {
  const found = wrapper.findAll('button').find(el => el.text().trim() === label)
  if (!found) throw new Error(`Missing button "${label}"`)
  return found
}

function detailButtons(wrapper: VueWrapper) {
  return wrapper.findAll('button').filter(el => el.text().trim() === '查看詳情')
}

function buttonLabels(wrapper: VueWrapper) {
  return wrapper.findAll('button').map(el => el.text().trim())
}

const page2UserId = '00000000-0000-4000-8000-000000000081'
const page2ListingId = '00000000-0000-4000-8000-000000000082'

const adminProfile: UserProfileDto = {
  id: actor.userId,
  email: actor.email,
  nickname: '測試管理員',
  role: 'ADMIN',
  isEmailVerified: true,
  averageRating: null,
  listingCount: 0,
  registeredAt: '2026-12-01T00:00:00.000Z',
}

const userA: AdminUserDetail = {
  id,
  nickname: '第一位會員',
  role: 'MEMBER',
  isActive: true,
  registeredAt: '2026-12-01T00:00:00.000Z',
  deletedAt: null,
  email: 'user-a@example.test',
  isEmailVerified: true,
  averageRating: 4.5,
  listingCount: 2,
}

const userB: AdminUserDetail = {
  ...userA,
  id: otherId,
  nickname: '第二位會員',
  email: 'user-b@example.test',
}

const page2User: AdminUserDetail = {
  ...userA,
  id: page2UserId,
  nickname: '第二頁會員',
  email: 'page2-user@example.test',
}

const listingA: AdminListingDetail = {
  ...listing,
  id,
  title: '第一本在售刊登',
  conditionDescription: '刊登 A 幾乎全新',
  status: 'ACTIVE',
}

const listingB: AdminListingDetail = {
  ...listing,
  id: otherId,
  title: '第二本在售刊登',
  conditionDescription: '刊登 B 少許筆記',
  status: 'ACTIVE',
}

const page2Listing: AdminListingDetail = {
  ...listing,
  id: page2ListingId,
  title: '第二頁在售刊登',
  conditionDescription: '第二頁刊登書況',
  status: 'ACTIVE',
}

const disputeA: AdminDisputeDetail = {
  ...dispute,
  id: disputeId,
  buyerDescription: '爭議 A 買家說明：書頁缺損',
  ruling: 'PENDING',
}

const disputeB: AdminDisputeDetail = {
  ...dispute,
  id: otherId,
  buyerDescription: '爭議 B 買家說明：版本不符',
  ruling: 'PENDING',
}

const handlers = {
  authMe: vi.fn<(event: EndpointTestEvent) => unknown>(),
  listUsers: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getUserA: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getUserB: vi.fn<(event: EndpointTestEvent) => unknown>(),
  suspendUserA: vi.fn<(event: EndpointTestEvent) => unknown>(),
  suspendUserB: vi.fn<(event: EndpointTestEvent) => unknown>(),
  listListings: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getListingA: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getListingB: vi.fn<(event: EndpointTestEvent) => unknown>(),
  forceDelistA: vi.fn<(event: EndpointTestEvent) => unknown>(),
  forceDelistB: vi.fn<(event: EndpointTestEvent) => unknown>(),
  listDisputes: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getDisputeA: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getDisputeB: vi.fn<(event: EndpointTestEvent) => unknown>(),
  adjudicateDisputeA: vi.fn<(event: EndpointTestEvent) => unknown>(),
  adjudicateDisputeB: vi.fn<(event: EndpointTestEvent) => unknown>(),
  signedUrl: vi.fn<(event: EndpointTestEvent) => unknown>(),
}

beforeAll(() => {
  registerEndpoint('/api/auth/me', { method: 'GET', handler: event => handlers.authMe(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/admin/users', { method: 'GET', handler: event => handlers.listUsers(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/users/${id}`, { method: 'GET', handler: event => handlers.getUserA(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/users/${otherId}`, { method: 'GET', handler: event => handlers.getUserB(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/users/${id}/suspend`, { method: 'POST', handler: event => handlers.suspendUserA(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/users/${otherId}/suspend`, { method: 'POST', handler: event => handlers.suspendUserB(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/admin/listings', { method: 'GET', handler: event => handlers.listListings(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/listings/${id}`, { method: 'GET', handler: event => handlers.getListingA(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/listings/${otherId}`, { method: 'GET', handler: event => handlers.getListingB(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/listings/${id}/force-delist`, { method: 'POST', handler: event => handlers.forceDelistA(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/listings/${otherId}/force-delist`, { method: 'POST', handler: event => handlers.forceDelistB(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/admin/disputes', { method: 'GET', handler: event => handlers.listDisputes(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/disputes/${disputeId}`, { method: 'GET', handler: event => handlers.getDisputeA(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/disputes/${otherId}`, { method: 'GET', handler: event => handlers.getDisputeB(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/disputes/${disputeId}/adjudicate`, { method: 'POST', handler: event => handlers.adjudicateDisputeA(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/disputes/${otherId}/adjudicate`, { method: 'POST', handler: event => handlers.adjudicateDisputeB(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/uploads/signed-url', { method: 'GET', handler: event => handlers.signedUrl(event as unknown as EndpointTestEvent) })
})

beforeEach(() => {
  for (const fn of Object.values(handlers)) fn.mockReset()
  useNuxtApp().runWithContext(() => clearNuxtData())

  handlers.authMe.mockReturnValue(adminProfile)
  handlers.listUsers.mockImplementation((event) => {
    if (readEventQuery(event).page === '2') {
      return { items: [page2User], total: 25 }
    }
    return { items: [userA, userB], total: 25 }
  })
  handlers.getUserA.mockReturnValue(userA)
  handlers.getUserB.mockReturnValue(userB)
  handlers.suspendUserA.mockImplementation((event) => {
    event.node.res.statusCode = 204
    return null
  })
  handlers.suspendUserB.mockImplementation((event) => {
    event.node.res.statusCode = 204
    return null
  })

  handlers.listListings.mockImplementation((event) => {
    if (readEventQuery(event).page === '2') {
      return { items: [page2Listing], total: 25 }
    }
    return { items: [listingA, listingB], total: 25 }
  })
  handlers.getListingA.mockReturnValue(listingA)
  handlers.getListingB.mockReturnValue(listingB)
  handlers.forceDelistA.mockImplementation((event) => {
    event.node.res.statusCode = 204
    return null
  })
  handlers.forceDelistB.mockImplementation((event) => {
    event.node.res.statusCode = 204
    return null
  })

  handlers.listDisputes.mockReturnValue({ items: [disputeA, disputeB], total: 2 })
  handlers.getDisputeA.mockReturnValue(disputeA)
  handlers.getDisputeB.mockReturnValue(disputeB)
  handlers.adjudicateDisputeA.mockImplementation((event) => {
    event.node.res.statusCode = 204
    return null
  })
  handlers.adjudicateDisputeB.mockImplementation((event) => {
    event.node.res.statusCode = 204
    return null
  })
  handlers.signedUrl.mockReturnValue({
    signedUrl: 'https://example.test/signed.jpg',
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
  })
})

describe('[FR-020][FR-021][FR-023] 異動成功與重新載入失敗分離處理', () => {
  it('[FR-020][NFR-005][NFR-006][INT-ADM-02] /admin/users 異動已成功但重新查詢失敗時，保留成功訊息、提示重載失敗且清除舊操作按鈕', async () => {
    const wrapper = await mountSuspended(AdminUsersPage)
    try {
      await flushPromises()
      await detailButtons(wrapper)[0]!.trigger('click')
      await vi.waitFor(() => {
        expect(wrapper.text()).toContain(userA.email!)
        expect(buttonLabels(wrapper)).toContain('停用帳號')
      })

      handlers.getUserA.mockImplementation(() => {
        throw createError({ statusCode: 500, statusMessage: 'Reload failed' })
      })

      await button(wrapper, '停用帳號').trigger('click')
      await button(wrapper, '確認停用帳號').trigger('click')

      await vi.waitFor(() => {
        expect(handlers.suspendUserA).toHaveBeenCalledTimes(1)
        expect(wrapper.get('[role="status"]').text()).toContain('帳號狀態已更新並留存稽核紀錄。')
        expect(wrapper.get('[role="alert"]').text()).toContain('重新載入最新資料失敗')
      })
      expect(wrapper.text()).not.toContain('操作失敗')
      expect(buttonLabels(wrapper)).not.toContain('停用帳號')
      expect(buttonLabels(wrapper)).not.toContain('指定管理員')
    }
    finally {
      wrapper.unmount()
    }
  })

  it('[FR-021][NFR-006][INT-ADM-03] /admin/listings 強制下架已成功但重新查詢失敗時，保留成功訊息、提示重載失敗且清除舊下架按鈕', async () => {
    const wrapper = await mountSuspended(AdminListingsPage)
    try {
      await flushPromises()
      await detailButtons(wrapper)[0]!.trigger('click')
      await vi.waitFor(() => {
        expect(wrapper.text()).toContain(listingA.conditionDescription)
        expect(buttonLabels(wrapper)).toContain('強制下架')
      })

      handlers.getListingA.mockImplementation(() => {
        throw createError({ statusCode: 500, statusMessage: 'Reload failed' })
      })

      await button(wrapper, '強制下架').trigger('click')
      await button(wrapper, '確認強制下架').trigger('click')

      await vi.waitFor(() => {
        expect(handlers.forceDelistA).toHaveBeenCalledTimes(1)
        expect(wrapper.get('[role="status"]').text()).toContain('刊登已強制下架並留存稽核紀錄。')
        expect(wrapper.get('[role="alert"]').text()).toContain('重新載入最新資料失敗')
      })
      expect(wrapper.text()).not.toContain('強制下架失敗')
      expect(buttonLabels(wrapper)).not.toContain('強制下架')
    }
    finally {
      wrapper.unmount()
    }
  })

  it('[FR-018][FR-023][BR-008][NFR-006][INT-ADM-05] /admin/disputes 裁決已成功但重新查詢失敗時，保留成功訊息、提示重載失敗且清除舊裁決按鈕', async () => {
    const wrapper = await mountSuspended(AdminDisputesPage)
    try {
      await flushPromises()
      await detailButtons(wrapper)[0]!.trigger('click')
      await vi.waitFor(() => {
        expect(wrapper.text()).toContain(disputeA.buyerDescription)
        expect(buttonLabels(wrapper)).toContain('買家有理')
      })

      handlers.getDisputeA.mockImplementation(() => {
        throw createError({ statusCode: 500, statusMessage: 'Reload failed' })
      })

      await button(wrapper, '買家有理').trigger('click')
      await button(wrapper, '確認買家有理').trigger('click')

      await vi.waitFor(() => {
        expect(handlers.adjudicateDisputeA).toHaveBeenCalledTimes(1)
        expect(wrapper.get('[role="status"]').text()).toContain('爭議裁決已提交並留存稽核紀錄。')
        expect(wrapper.get('[role="alert"]').text()).toContain('重新載入最新資料失敗')
      })
      expect(wrapper.text()).not.toContain('裁決提交失敗')
      expect(buttonLabels(wrapper)).not.toContain('買家有理')
      expect(buttonLabels(wrapper)).not.toContain('賣家有理')
    }
    finally {
      wrapper.unmount()
    }
  })
})

describe('[FR-020][FR-021][FR-023] 管理對象切換的等待限制與過期回應保護', () => {
  it('[FR-020][FR-021][INT-ADM-02][INT-ADM-03] Users 與 Listings 載入新詳情期間立即移除舊對象與按鈕，且異動送出期間鎖定切換與分頁', async () => {
    const pendingUserB = Promise.withResolvers<AdminUserDetail>()
    const pendingSuspendB = Promise.withResolvers<null>()
    const usersWrapper = await mountSuspended(AdminUsersPage)
    try {
      await flushPromises()
      await detailButtons(usersWrapper)[0]!.trigger('click')
      await vi.waitFor(() => {
        expect(usersWrapper.text()).toContain(userA.email!)
        expect(buttonLabels(usersWrapper)).toContain('停用帳號')
      })

      handlers.getUserB.mockImplementationOnce(() => pendingUserB.promise)
      await detailButtons(usersWrapper)[1]!.trigger('click')
      await flushPromises()

      expect(usersWrapper.text()).not.toContain(userA.email!)
      expect(buttonLabels(usersWrapper)).not.toContain('停用帳號')
      expect(buttonLabels(usersWrapper)).not.toContain('指定管理員')

      pendingUserB.resolve(userB)
      await vi.waitFor(() => {
        expect(usersWrapper.text()).toContain(userB.email!)
        expect(buttonLabels(usersWrapper)).toContain('停用帳號')
      })

      handlers.suspendUserB.mockImplementationOnce((event) => {
        event.node.res.statusCode = 204
        return pendingSuspendB.promise
      })

      await button(usersWrapper, '停用帳號').trigger('click')
      await button(usersWrapper, '確認停用帳號').trigger('click')
      await flushPromises()

      for (const btn of detailButtons(usersWrapper)) {
        expect((btn.element as HTMLButtonElement).disabled).toBe(true)
      }
      expect((button(usersWrapper, '下一頁').element as HTMLButtonElement).disabled).toBe(true)

      const userACallsBefore = handlers.getUserA.mock.calls.length
      const listCallsBefore = handlers.listUsers.mock.calls.length
      await detailButtons(usersWrapper)[0]!.trigger('click')
      await button(usersWrapper, '下一頁').trigger('click')
      await flushPromises()
      expect(handlers.getUserA).toHaveBeenCalledTimes(userACallsBefore)
      expect(handlers.listUsers).toHaveBeenCalledTimes(listCallsBefore)
    }
    finally {
      pendingUserB.resolve(userB)
      pendingSuspendB.resolve(null)
      await flushPromises()
      usersWrapper.unmount()
    }

    const pendingListingB = Promise.withResolvers<AdminListingDetail>()
    const listingsWrapper = await mountSuspended(AdminListingsPage)
    try {
      await flushPromises()
      await detailButtons(listingsWrapper)[0]!.trigger('click')
      await vi.waitFor(() => {
        expect(listingsWrapper.text()).toContain(listingA.conditionDescription)
        expect(buttonLabels(listingsWrapper)).toContain('強制下架')
      })

      handlers.getListingB.mockImplementationOnce(() => pendingListingB.promise)
      await detailButtons(listingsWrapper)[1]!.trigger('click')
      await flushPromises()

      expect(listingsWrapper.text()).not.toContain(listingA.conditionDescription)
      expect(buttonLabels(listingsWrapper)).not.toContain('強制下架')
    }
    finally {
      pendingListingB.resolve(listingB)
      await flushPromises()
      listingsWrapper.unmount()
    }
  })

  it('[FR-020][NFR-006][INT-ADM-02] /admin/users 異動後重載期間切換對象或分頁，過期回應不覆蓋目前詳情與列表', async () => {
    const staleUserA = Promise.withResolvers<AdminUserDetail>()
    const staleUserB = Promise.withResolvers<AdminUserDetail>()
    const wrapper = await mountSuspended(AdminUsersPage)
    try {
      await flushPromises()
      await detailButtons(wrapper)[0]!.trigger('click')
      await vi.waitFor(() => {
        expect(wrapper.text()).toContain(userA.email!)
      })

      handlers.getUserA.mockImplementationOnce(() => staleUserA.promise)
      await button(wrapper, '停用帳號').trigger('click')
      await button(wrapper, '確認停用帳號').trigger('click')

      await vi.waitFor(() => {
        expect(handlers.suspendUserA).toHaveBeenCalledTimes(1)
        const buttons = detailButtons(wrapper)
        expect(buttons).toHaveLength(2)
        expect((buttons[1]!.element as HTMLButtonElement).disabled).toBe(false)
      })

      await detailButtons(wrapper)[1]!.trigger('click')
      await vi.waitFor(() => {
        expect(wrapper.text()).toContain(userB.email!)
      })

      staleUserA.resolve({ ...userA, isActive: false })
      await flushPromises()
      expect(wrapper.text()).toContain(userB.email!)
      expect(wrapper.text()).not.toContain(userA.email!)
      expect(buttonLabels(wrapper)).not.toContain('恢復帳號')

      handlers.getUserB.mockImplementationOnce(() => staleUserB.promise)
      await button(wrapper, '停用帳號').trigger('click')
      await button(wrapper, '確認停用帳號').trigger('click')

      await vi.waitFor(() => {
        expect(handlers.suspendUserB).toHaveBeenCalledTimes(1)
        expect((button(wrapper, '下一頁').element as HTMLButtonElement).disabled).toBe(false)
      })

      await button(wrapper, '下一頁').trigger('click')
      await vi.waitFor(() => {
        expect(wrapper.text()).toContain(page2User.nickname)
      })

      staleUserB.resolve({ ...userB, isActive: false })
      await flushPromises()
      expect(wrapper.text()).toContain(page2User.nickname)
      expect(wrapper.text()).not.toContain(userB.email!)
    }
    finally {
      staleUserA.resolve({ ...userA, isActive: false })
      staleUserB.resolve({ ...userB, isActive: false })
      await flushPromises()
      wrapper.unmount()
    }
  })

  it('[FR-021][FR-023][INT-ADM-03][INT-ADM-05] /admin/listings 與 /admin/disputes 異動後重載期間切換對象或分頁，過期回應不覆蓋目前畫面', async () => {
    const staleListingA = Promise.withResolvers<AdminListingDetail>()
    const listingsWrapper = await mountSuspended(AdminListingsPage)
    try {
      await flushPromises()
      await detailButtons(listingsWrapper)[0]!.trigger('click')
      await vi.waitFor(() => {
        expect(listingsWrapper.text()).toContain(listingA.conditionDescription)
      })

      handlers.getListingA.mockImplementationOnce(() => staleListingA.promise)
      await button(listingsWrapper, '強制下架').trigger('click')
      await button(listingsWrapper, '確認強制下架').trigger('click')

      await vi.waitFor(() => {
        expect(handlers.forceDelistA).toHaveBeenCalledTimes(1)
        expect((button(listingsWrapper, '下一頁').element as HTMLButtonElement).disabled).toBe(false)
      })

      await button(listingsWrapper, '下一頁').trigger('click')
      await vi.waitFor(() => {
        expect(listingsWrapper.text()).toContain(page2Listing.title)
      })

      staleListingA.resolve({ ...listingA, status: 'INACTIVE' })
      await flushPromises()
      expect(listingsWrapper.text()).toContain(page2Listing.title)
      expect(listingsWrapper.text()).not.toContain(listingA.conditionDescription)
    }
    finally {
      staleListingA.resolve({ ...listingA, status: 'INACTIVE' })
      await flushPromises()
      listingsWrapper.unmount()
    }

    const staleDisputeA = Promise.withResolvers<AdminDisputeDetail>()
    const disputesWrapper = await mountSuspended(AdminDisputesPage)
    try {
      await flushPromises()
      await detailButtons(disputesWrapper)[0]!.trigger('click')
      await vi.waitFor(() => {
        expect(disputesWrapper.text()).toContain(disputeA.buyerDescription)
      })

      handlers.getDisputeA.mockImplementationOnce(() => staleDisputeA.promise)
      await button(disputesWrapper, '買家有理').trigger('click')
      await button(disputesWrapper, '確認買家有理').trigger('click')

      await vi.waitFor(() => {
        expect(handlers.adjudicateDisputeA).toHaveBeenCalledTimes(1)
        const buttons = detailButtons(disputesWrapper)
        expect(buttons).toHaveLength(2)
        expect((buttons[1]!.element as HTMLButtonElement).disabled).toBe(false)
      })

      await detailButtons(disputesWrapper)[1]!.trigger('click')
      await vi.waitFor(() => {
        expect(disputesWrapper.text()).toContain(disputeB.buyerDescription)
      })

      staleDisputeA.resolve({ ...disputeA, ruling: 'BUYER_FAVORED' })
      await flushPromises()
      expect(disputesWrapper.text()).toContain(disputeB.buyerDescription)
      expect(buttonLabels(disputesWrapper)).toContain('買家有理')
      expect(disputesWrapper.text()).not.toContain(disputeA.buyerDescription)
    }
    finally {
      staleDisputeA.resolve({ ...disputeA, ruling: 'BUYER_FAVORED' })
      await flushPromises()
      disputesWrapper.unmount()
    }
  })
})
