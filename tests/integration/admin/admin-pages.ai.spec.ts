/**
 * [NFR-005][INT-ADM-01] Admin navigation link visibility in SiteNav and route access protection in middleware/admin.
 * [FR-020][NFR-005][NFR-006][INT-ADM-02] /admin/users list, detail, and confirmed suspend/restore/grant-admin workflows.
 * [FR-021][NFR-006][INT-ADM-03] /admin/listings list, detail, photo display, and confirmed force-delist workflow.
 * [FR-022][NFR-002][NFR-006][NFR-009][INT-ADM-04] /admin/orders masked detail, explicit recipient PII request, and reset on order switch.
 * [FR-018][FR-023][BR-007][BR-008][NFR-006][NFR-009][INT-ADM-05] /admin/disputes evidence preview, EvidenceViewer prop stability, dispute PII view, and adjudication.
 * [FR-028][BR-012][INT-ADM-06] /admin overview and /admin/settings deadline updates.
 * [NFR-006][UT-ADM-11][INT-ADM-01] /admin/audit-logs pagination and Taipei timestamp rendering.
 */
import type { UserProfileDto } from '#shared/types/account'
import type {
  AdminDisputeDetail,
  AdminListingDetail,
  AdminUserDetail,
  AuditLogDto,
  DeadlineSettings,
  MaskedOrderDetail,
  RecipientPiiDto,
} from '#shared/types/admin'
import type { VueWrapper } from '@vue/test-utils'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises, mount } from '@vue/test-utils'
import { createError } from 'h3'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import EvidenceViewer from '~/components/admin/EvidenceViewer.vue'
import SiteNav from '~/components/common/SiteNav.vue'
import adminMiddleware from '~/middleware/admin'
import AdminAuditLogsPage from '~/pages/admin/audit-logs.vue'
import AdminDisputesPage from '~/pages/admin/disputes.vue'
import AdminIndexPage from '~/pages/admin/index.vue'
import AdminListingsPage from '~/pages/admin/listings.vue'
import AdminOrdersPage from '~/pages/admin/orders.vue'
import AdminSettingsPage from '~/pages/admin/settings.vue'
import AdminUsersPage from '~/pages/admin/users.vue'
import { actor, defaults, dispute, disputeId, id, listing, order, otherId, recipient } from '../../unit/admin/admin.fixtures'

interface EndpointTestEvent {
  path: string
  web?: { request?: Request }
  _requestBody?: unknown
  node: { res: { statusCode: number } }
}

function readEventQuery(event: EndpointTestEvent): Record<string, string> {
  return Object.fromEntries(new URL(event.path, 'http://localhost').searchParams.entries())
}

async function readEventJsonBody(event: EndpointTestEvent): Promise<unknown> {
  if (event.web?.request) {
    const text = await event.web.request.text()
    return text ? JSON.parse(text) as unknown : undefined
  }
  if (typeof event._requestBody === 'string') {
    return event._requestBody ? JSON.parse(event._requestBody) as unknown : undefined
  }
  if (event._requestBody !== undefined) {
    return await new Response(event._requestBody as BodyInit).json()
  }
  return undefined
}

function button(wrapper: VueWrapper, label: string) {
  const found = wrapper.findAll('button').find(el => el.text().trim() === label)
  if (!found) throw new Error(`Missing button "${label}"`)
  return found
}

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

const memberProfile: UserProfileDto = {
  ...adminProfile,
  id: id,
  email: 'member@example.test',
  nickname: '一般讀者',
  role: 'MEMBER',
}

const activeMemberDetail: AdminUserDetail = {
  id,
  nickname: '一般讀者',
  role: 'MEMBER',
  isActive: true,
  registeredAt: '2026-12-01T00:00:00.000Z',
  deletedAt: null,
  email: 'member@example.test',
  isEmailVerified: true,
  averageRating: 4.5,
  listingCount: 2,
}

const otherOrderDetail: MaskedOrderDetail = {
  ...order,
  id: otherId,
  bookSnapshot: { ...order.bookSnapshot, title: '另一筆訂單書籍' },
}

const auditEntry: AuditLogDto = {
  id,
  createdAt: '2026-12-01T20:00:00.000Z',
  operatorId: actor.userId,
  actionType: 'DEADLINE_SETTING_UPDATE',
  targetEntity: 'SYSTEM_SETTING',
  targetId: '00000000-0000-4000-8000-000000000001',
  previousState: { kind: 'ship', hours: 72 },
  newState: { kind: 'ship', hours: 24 },
  note: null,
}

const handlers = {
  authMe: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getDeadlines: vi.fn<(event: EndpointTestEvent) => unknown>(),
  putShipDeadline: vi.fn<(event: EndpointTestEvent) => unknown>(),
  listUsers: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getUser: vi.fn<(event: EndpointTestEvent) => unknown>(),
  suspendUser: vi.fn<(event: EndpointTestEvent) => unknown>(),
  restoreUser: vi.fn<(event: EndpointTestEvent) => unknown>(),
  grantAdmin: vi.fn<(event: EndpointTestEvent) => unknown>(),
  listListings: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getListing: vi.fn<(event: EndpointTestEvent) => unknown>(),
  forceDelist: vi.fn<(event: EndpointTestEvent) => unknown>(),
  listOrders: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getOrder: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getOtherOrder: vi.fn<(event: EndpointTestEvent) => unknown>(),
  viewRecipientPii: vi.fn<(event: EndpointTestEvent) => unknown>(),
  listDisputes: vi.fn<(event: EndpointTestEvent) => unknown>(),
  getDispute: vi.fn<(event: EndpointTestEvent) => unknown>(),
  adjudicateDispute: vi.fn<(event: EndpointTestEvent) => unknown>(),
  signedUrl: vi.fn<(event: EndpointTestEvent) => unknown>(),
  listAuditLogs: vi.fn<(event: EndpointTestEvent) => unknown>(),
}

beforeAll(() => {
  registerEndpoint('/api/auth/me', { method: 'GET', handler: event => handlers.authMe(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/admin/settings/deadlines', { method: 'GET', handler: event => handlers.getDeadlines(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/admin/settings/deadlines/ship', { method: 'PUT', handler: event => handlers.putShipDeadline(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/admin/users', { method: 'GET', handler: event => handlers.listUsers(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/users/${id}`, { method: 'GET', handler: event => handlers.getUser(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/users/${id}/suspend`, { method: 'POST', handler: event => handlers.suspendUser(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/users/${id}/restore`, { method: 'POST', handler: event => handlers.restoreUser(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/users/${id}/grant-admin`, { method: 'POST', handler: event => handlers.grantAdmin(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/admin/listings', { method: 'GET', handler: event => handlers.listListings(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/listings/${id}`, { method: 'GET', handler: event => handlers.getListing(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/listings/${id}/force-delist`, { method: 'POST', handler: event => handlers.forceDelist(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/admin/orders', { method: 'GET', handler: event => handlers.listOrders(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/orders/${id}`, { method: 'GET', handler: event => handlers.getOrder(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/orders/${otherId}`, { method: 'GET', handler: event => handlers.getOtherOrder(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/orders/${id}/recipient-pii`, { method: 'POST', handler: event => handlers.viewRecipientPii(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/admin/disputes', { method: 'GET', handler: event => handlers.listDisputes(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/disputes/${disputeId}`, { method: 'GET', handler: event => handlers.getDispute(event as unknown as EndpointTestEvent) })
  registerEndpoint(`/api/admin/disputes/${disputeId}/adjudicate`, { method: 'POST', handler: event => handlers.adjudicateDispute(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/uploads/signed-url', { method: 'GET', handler: event => handlers.signedUrl(event as unknown as EndpointTestEvent) })
  registerEndpoint('/api/admin/audit-logs', { method: 'GET', handler: event => handlers.listAuditLogs(event as unknown as EndpointTestEvent) })
})

beforeEach(() => {
  for (const fn of Object.values(handlers)) fn.mockReset()
  useNuxtApp().runWithContext(() => clearNuxtData())
  handlers.authMe.mockReturnValue(adminProfile)
  handlers.getDeadlines.mockReturnValue(defaults)
  handlers.putShipDeadline.mockResolvedValue({ ...defaults, shipDeadlineHours: 24 } satisfies DeadlineSettings)
  handlers.listUsers.mockReturnValue({ items: [activeMemberDetail], total: 1 })
  handlers.getUser.mockReturnValue(activeMemberDetail)
  handlers.suspendUser.mockImplementation((event) => {
    event.node.res.statusCode = 204
    return null
  })
  handlers.restoreUser.mockImplementation((event) => {
    event.node.res.statusCode = 204
    return null
  })
  handlers.grantAdmin.mockImplementation((event) => {
    event.node.res.statusCode = 204
    return null
  })
  handlers.listListings.mockReturnValue({ items: [listing], total: 1 })
  handlers.getListing.mockReturnValue(listing satisfies AdminListingDetail)
  handlers.forceDelist.mockImplementation((event) => {
    event.node.res.statusCode = 204
    return null
  })
  handlers.listOrders.mockReturnValue({ items: [order, otherOrderDetail], total: 2 })
  handlers.getOrder.mockReturnValue(order)
  handlers.getOtherOrder.mockReturnValue(otherOrderDetail)
  handlers.viewRecipientPii.mockReturnValue(recipient satisfies RecipientPiiDto)
  handlers.listDisputes.mockReturnValue({ items: [dispute], total: 1 })
  handlers.getDispute.mockReturnValue(dispute satisfies AdminDisputeDetail)
  handlers.adjudicateDispute.mockImplementation((event) => {
    event.node.res.statusCode = 204
    return null
  })
  handlers.signedUrl.mockReturnValue({
    signedUrl: 'https://example.test/signed-buyer.jpg',
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
  })
  handlers.listAuditLogs.mockReturnValue({ items: [auditEntry], total: 25 })
})

describe('[NFR-005][INT-ADM-01] 後台導覽入口與前端路由守衛', () => {
  it('[NFR-005][INT-ADM-01] SiteNav 僅對 ADMIN 顯示管理後台連結，對 MEMBER 與訪客隱藏', async () => {
    const adminNav = await mountSuspended(SiteNav)
    expect(adminNav.find('a[href="/admin"]').exists()).toBe(true)
    expect(adminNav.text()).toContain('管理後台')
    adminNav.unmount()

    useNuxtApp().runWithContext(() => clearNuxtData())
    handlers.authMe.mockReturnValue(memberProfile)
    const memberNav = await mountSuspended(SiteNav)
    expect(memberNav.find('a[href="/admin"]').exists()).toBe(false)
    expect(memberNav.text()).not.toContain('管理後台')
    memberNav.unmount()

    useNuxtApp().runWithContext(() => clearNuxtData())
    handlers.authMe.mockImplementation(() => {
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
    })
    const guestNav = await mountSuspended(SiteNav)
    expect(guestNav.find('a[href="/admin"]').exists()).toBe(false)
    guestNav.unmount()
  })

  it('[NFR-005][INT-ADM-01] admin middleware 攔截匿名、一般會員與停用帳號，放行有效管理員', async () => {
    const nuxtApp = useNuxtApp()
    const targetRoute = { path: '/admin', fullPath: '/admin' } as Parameters<typeof adminMiddleware>[0]

    const allowed = await nuxtApp.runWithContext(() => adminMiddleware(targetRoute, targetRoute))
    expect(allowed).toBeUndefined()

    handlers.authMe.mockReturnValue(memberProfile)
    await expect(nuxtApp.runWithContext(() => adminMiddleware(targetRoute, targetRoute))).rejects.toMatchObject({
      statusCode: 403,
    })

    handlers.authMe.mockImplementation(() => {
      throw createError({ statusCode: 403, statusMessage: 'Suspended' })
    })
    await expect(nuxtApp.runWithContext(() => adminMiddleware(targetRoute, targetRoute))).rejects.toMatchObject({
      statusCode: 403,
    })

    handlers.authMe.mockImplementation(() => {
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
    })
    await nuxtApp.runWithContext(() => adminMiddleware(targetRoute, targetRoute))
    expect(nuxtApp.runWithContext(() => useRouter().currentRoute.value.path)).toBe('/auth/login')
  })
})

describe('[FR-028][BR-012][INT-ADM-06] /admin 總覽與 /admin/settings 期限設定頁', () => {
  it('[FR-028][BR-012][INT-ADM-06] 總覽呈現七個後台分區導覽與現行期限，設定頁可逐項送出更新', async () => {
    const overview = await mountSuspended(AdminIndexPage)
    await flushPromises()
    for (const href of ['/admin', '/admin/users', '/admin/listings', '/admin/orders', '/admin/disputes', '/admin/settings', '/admin/audit-logs']) {
      expect(overview.find(`a[href="${href}"]`).exists()).toBe(true)
    }
    expect(overview.text()).toContain('72')
    expect(overview.text()).toContain('336')
    overview.unmount()

    let savedBody: unknown
    handlers.putShipDeadline.mockImplementation(async (event) => {
      savedBody = await readEventJsonBody(event)
      return { ...defaults, shipDeadlineHours: 24 }
    })
    const settingsPage = await mountSuspended(AdminSettingsPage)
    await flushPromises()
    const input = settingsPage.get('input[name="ship"]')
    await input.setValue('24')
    await settingsPage.get('form[name="ship"]').trigger('submit')
    await vi.waitFor(() => {
      expect(handlers.putShipDeadline).toHaveBeenCalledTimes(1)
      expect(savedBody).toEqual({ hours: 24 })
      expect(settingsPage.text()).toContain('24 小時')
    })
    settingsPage.unmount()
  })
})

describe('[FR-020][NFR-005][NFR-006][INT-ADM-02] /admin/users 使用者管理頁', () => {
  it('[FR-020][NFR-005][NFR-006][INT-ADM-02] 載入列表與詳情，確認後執行停用、恢復與指定管理員並重整資料', async () => {
    let currentUser: AdminUserDetail = { ...activeMemberDetail }
    handlers.listUsers.mockImplementation(() => ({ items: [currentUser], total: 1 }))
    handlers.getUser.mockImplementation(() => currentUser)
    handlers.suspendUser.mockImplementation((event) => {
      currentUser = { ...currentUser, isActive: false }
      event.node.res.statusCode = 204
      return null
    })
    handlers.restoreUser.mockImplementation((event) => {
      currentUser = { ...currentUser, isActive: true }
      event.node.res.statusCode = 204
      return null
    })
    handlers.grantAdmin.mockImplementation((event) => {
      currentUser = { ...currentUser, role: 'ADMIN' }
      event.node.res.statusCode = 204
      return null
    })

    const wrapper = await mountSuspended(AdminUsersPage)
    await flushPromises()
    expect(wrapper.text()).toContain('一般讀者')

    await button(wrapper, '查看詳情').trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('member@example.test')
    })

    await button(wrapper, '停用帳號').trigger('click')
    await button(wrapper, '確認停用帳號').trigger('click')
    await vi.waitFor(() => {
      expect(handlers.suspendUser).toHaveBeenCalledTimes(1)
      expect(wrapper.text()).toContain('恢復帳號')
    })

    await button(wrapper, '恢復帳號').trigger('click')
    await button(wrapper, '確認恢復帳號').trigger('click')
    await vi.waitFor(() => {
      expect(handlers.restoreUser).toHaveBeenCalledTimes(1)
      expect(wrapper.text()).toContain('指定管理員')
    })

    await button(wrapper, '指定管理員').trigger('click')
    await button(wrapper, '確認指定管理員').trigger('click')
    await vi.waitFor(() => {
      expect(handlers.grantAdmin).toHaveBeenCalledTimes(1)
      expect(wrapper.text()).not.toContain('指定管理員')
    })
    wrapper.unmount()
  })
})

describe('[FR-021][NFR-006][INT-ADM-03] /admin/listings 刊登管理頁', () => {
  it('[FR-021][NFR-006][INT-ADM-03] 載入刊登列表、檢視照片並在確認後強制下架在售刊登', async () => {
    const wrapper = await mountSuspended(AdminListingsPage)
    await flushPromises()
    expect(wrapper.text()).toContain(listing.title)

    await button(wrapper, '查看詳情').trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.findAll('img').map(el => el.attributes('src'))).toEqual(listing.photoUrls)
    })

    await button(wrapper, '強制下架').trigger('click')
    await button(wrapper, '確認強制下架').trigger('click')
    await vi.waitFor(() => {
      expect(handlers.forceDelist).toHaveBeenCalledTimes(1)
    })
    wrapper.unmount()
  })
})

describe('[FR-022][NFR-002][NFR-006][NFR-009][INT-ADM-04] /admin/orders 訂單查閱與顯式個資頁', () => {
  it('[FR-022][NFR-002][NFR-006][NFR-009][INT-ADM-04] 詳情固定遮罩，點擊查閱收件資訊才送出 ORDER 情境 POST，切換訂單立即清除個資', async () => {
    let piiBody: unknown
    handlers.viewRecipientPii.mockImplementation(async (event) => {
      piiBody = await readEventJsonBody(event)
      return recipient
    })

    const wrapper = await mountSuspended(AdminOrdersPage)
    await flushPromises()
    const detailButtons = wrapper.findAll('button').filter(el => el.text().trim() === '查看詳情')
    expect(detailButtons).toHaveLength(2)

    await detailButtons[0]!.trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain(order.bookSnapshot.title)
    })
    expect(wrapper.html()).not.toContain(recipient.recipientPhone)
    expect(handlers.viewRecipientPii).not.toHaveBeenCalled()

    await button(wrapper, '查閱收件資訊').trigger('click')
    await vi.waitFor(() => {
      expect(handlers.viewRecipientPii).toHaveBeenCalledTimes(1)
      expect(piiBody).toEqual({ context: 'ORDER' })
      expect(wrapper.text()).toContain(recipient.recipientPhone)
    })

    await detailButtons[1]!.trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain(otherOrderDetail.bookSnapshot.title)
    })
    expect(wrapper.html()).not.toContain(recipient.recipientPhone)
    wrapper.unmount()
  })
})

describe('[FR-018][FR-023][BR-007][BR-008][NFR-006][NFR-009][INT-ADM-05] /admin/disputes 爭議頁與 EvidenceViewer 穩定性', () => {
  it('[FR-018][FR-023][BR-007][BR-008][NFR-006][NFR-009][INT-ADM-05] 審閱證據簽章、顯式查閱 DISPUTE 情境個資並確認提交裁決', async () => {
    let signedQuery: Record<string, string> | undefined
    let piiBody: unknown
    let rulingBody: unknown
    handlers.signedUrl.mockImplementation((event) => {
      signedQuery = readEventQuery(event)
      return {
        signedUrl: 'https://example.test/signed-buyer.jpg',
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      }
    })
    handlers.viewRecipientPii.mockImplementation(async (event) => {
      piiBody = await readEventJsonBody(event)
      return recipient
    })
    handlers.adjudicateDispute.mockImplementation(async (event) => {
      rulingBody = await readEventJsonBody(event)
      event.node.res.statusCode = 204
      return null
    })

    const wrapper = await mountSuspended(AdminDisputesPage)
    await flushPromises()
    await button(wrapper, '查看詳情').trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain(dispute.buyerDescription)
    })

    await wrapper.get('button[aria-label="查看證據 1"]').trigger('click')
    await vi.waitFor(() => {
      expect(signedQuery).toEqual({ disputeId, path: 'case/buyer.jpg' })
      expect(wrapper.get('img').attributes('src')).toBe('https://example.test/signed-buyer.jpg')
    })

    await button(wrapper, '查閱收件資訊').trigger('click')
    await vi.waitFor(() => {
      expect(piiBody).toEqual({ context: 'DISPUTE', disputeId })
      expect(wrapper.text()).toContain(recipient.recipientPhone)
    })

    await button(wrapper, '買家有理').trigger('click')
    await button(wrapper, '確認買家有理').trigger('click')
    await vi.waitFor(() => {
      expect(handlers.adjudicateDispute).toHaveBeenCalledTimes(1)
      expect(rulingBody).toEqual({ ruling: 'BUYER_FAVORED' })
    })
    wrapper.unmount()
  })

  it('[FR-018][FR-023][BR-007][INT-ADM-05] EvidenceViewer 遇父層重繪傳入等值新陣列參考時不意外關閉預覽，路徑變動才關閉', async () => {
    const load = vi.fn().mockResolvedValue({
      signedUrl: 'https://example.test/evidence-stable.jpg',
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
    })
    const wrapper = mount(EvidenceViewer, {
      props: { disputeId, paths: ['case/a.jpg'], load },
    })

    await wrapper.get('button[aria-label="查看證據 1"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('img').attributes('src')).toBe('https://example.test/evidence-stable.jpg')

    await wrapper.setProps({ disputeId, paths: ['case/a.jpg'] })
    expect(wrapper.find('img').exists()).toBe(true)

    await wrapper.setProps({ disputeId, paths: ['case/b.jpg'] })
    expect(wrapper.find('img').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('[NFR-006][UT-ADM-11][INT-ADM-01] /admin/audit-logs 稽核紀錄頁', () => {
  it('[NFR-006][UT-ADM-11][INT-ADM-01] 顯示台北時間稽核明細並支援分頁切換', async () => {
    const queries: Record<string, string>[] = []
    handlers.listAuditLogs.mockImplementation((event) => {
      queries.push(readEventQuery(event))
      return { items: [auditEntry], total: 25 }
    })

    const wrapper = await mountSuspended(AdminAuditLogsPage)
    await flushPromises()
    expect(wrapper.text()).toContain('2026-12-02')
    expect(wrapper.text()).toContain('04:00')
    expect(wrapper.text()).toContain('DEADLINE_SETTING_UPDATE')

    await button(wrapper, '下一頁').trigger('click')
    await vi.waitFor(() => {
      expect(queries.at(-1)?.page).toBe('2')
    })
    wrapper.unmount()
  })
})
