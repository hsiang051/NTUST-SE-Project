/**
 * [FR-020][FR-021][FR-022][FR-023][UT-ADM-02] Supplementary Nuxt component checks for lists and detail.
 * [FR-020][NFR-005][UT-ADM-04] Explicit account commands.
 * [FR-021][UT-ADM-05] ACTIVE listings only.
 * [FR-022][NFR-002][UT-ADM-06] No direct order actions.
 * [FR-023][BR-008][UT-ADM-08] Pending disputes only.
 * [FR-028][BR-012][UT-ADM-09] Deadline form boundaries.
 * [NFR-006][UT-ADM-11] Audit presentation.
 * These are UI checks only. They do not establish HTTP or database integration.
 */
import { mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DeadlineForm from '~/components/admin/DeadlineForm.vue'
import RecordDetail from '~/components/admin/RecordDetail.vue'
import RecordTable from '~/components/admin/RecordTable.vue'
import { actor, defaults, dispute, id, listing, order, user } from '../../unit/admin/admin.fixtures'

function button(wrapper: VueWrapper, label: string) {
  const found = wrapper.findAll('button').find(el => el.text().trim() === label)
  if (!found) throw new Error('Missing button ' + label)
  return found
}

describe('[FR-028][BR-012][UT-ADM-09] deadline editor', () => {
  it.each(['ship', 'confirm', 'review'])('[FR-028][BR-012][UT-ADM-09] one change to %s at a time', async (kind) => {
    const wrapper = mount(DeadlineForm, { props: { settings: defaults } })
    const field = wrapper.get('input[name="' + kind + '"]')
    expect((field.element as HTMLInputElement).value).toBe(kind === 'review' ? '336' : '72')
    const form = wrapper.get('form[name="' + kind + '"]')
    for (const value of ['0', '721', '1.5', '']) {
      await field.setValue(value)
      await form.trigger('submit')
      expect(wrapper.emitted('save')).toBeUndefined()
      expect(form.find('[role="alert"]').exists()).toBe(true)
    }
    await field.setValue('24')
    await form.trigger('submit')
    expect(wrapper.emitted('save')).toEqual([[kind, 24]])
    await wrapper.setProps({ pending: true })
    await form.trigger('submit')
    expect(wrapper.emitted('save')).toHaveLength(1)
  })
})

describe('[FR-020][FR-021][FR-022][FR-023][UT-ADM-02] list controls', () => {
  it.each([
    [user, user.nickname], [listing, listing.title], [order, '爭議處理中'], [dispute, '待裁決'],
  ] as const)('[FR-020][FR-021][FR-022][FR-023][UT-ADM-02] shows %j with paging and detail', async (item, label) => {
    const wrapper = mount(RecordTable, { props: { items: [item], page: 1, pageSize: 1, total: 2 } })
    expect(wrapper.text()).toContain(label)
    await button(wrapper, '查看詳情').trigger('click')
    expect(wrapper.emitted('select')).toEqual([[item.id]])
    expect(button(wrapper, '上一頁').attributes('disabled')).toBeDefined()
    await button(wrapper, '下一頁').trigger('click')
    expect(wrapper.emitted('page')).toEqual([[2]])
    await wrapper.setProps({ page: 2, items: [] })
    expect(button(wrapper, '下一頁').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('沒有資料')
  })

  it('[NFR-006][UT-ADM-11] renders immutable audit details in Taipei time', () => {
    const row = {
      id, operatorId: actor.userId, actionType: 'USER_ADMIN_GRANT' as const, targetEntity: 'USER' as const,
      targetId: id, previousState: { role: 'MEMBER' }, newState: { role: 'ADMIN' }, note: '測試備註',
      createdAt: '2026-12-01T20:00:00Z',
    }
    const wrapper = mount(RecordTable, { props: { items: [row], page: 1, pageSize: 20, total: 1 } })
    for (const text of ['2026-12-02', '04:00', row.operatorId, row.actionType, row.targetId, 'MEMBER', 'ADMIN', row.note]) {
      expect(wrapper.text()).toContain(text)
    }
    expect(wrapper.text()).not.toContain('查看詳情')
  })
})

describe('[FR-020][FR-021][FR-022][FR-023][UT-ADM-02] protected detail actions', () => {
  const member = { ...user, deletedAt: null, isActive: true, nickname: '讀者' }
  const currentAdminId = actor.userId

  it.each([
    [member, '停用帳號', 'suspend'], [{ ...member, isActive: false }, '恢復帳號', 'restore'],
    [member, '指定管理員', 'grantAdmin'],
  ] as const)('[FR-020][NFR-005][UT-ADM-04] confirms %s before %s', async (item, label, event) => {
    const wrapper = mount(RecordDetail, { props: { item, currentAdminId } })
    await button(wrapper, label).trigger('click')
    expect(wrapper.emitted(event)).toBeUndefined()
    await button(wrapper, '取消').trigger('click')
    expect(wrapper.emitted(event)).toBeUndefined()
    await button(wrapper, label).trigger('click')
    await button(wrapper, '確認' + label).trigger('click')
    expect(wrapper.emitted(event)).toEqual([[item.id]])
  })

  it('[FR-020][NFR-005][UT-ADM-04] protects deleted users and the current admin', async () => {
    const wrapper = mount(RecordDetail, { props: { item: user, currentAdminId } })
    expect(wrapper.text()).toContain(user.nickname)
    expect(wrapper.findAll('button')).toHaveLength(0)
    await wrapper.setProps({ item: { ...member, id: currentAdminId, role: 'ADMIN' } })
    expect(wrapper.findAll('button')).toHaveLength(0)
  })

  it('[FR-021][UT-ADM-05] force-delist is restricted to ACTIVE listings', async () => {
    const wrapper = mount(RecordDetail, { props: { item: listing, currentAdminId } })
    expect(wrapper.findAll('img').map(img => img.attributes('src'))).toEqual(listing.photoUrls)
    await button(wrapper, '強制下架').trigger('click')
    await button(wrapper, '確認強制下架').trigger('click')
    expect(wrapper.emitted('forceDelist')).toEqual([[listing.id]])
    await wrapper.setProps({ item: { ...listing, status: 'LOCKED' } })
    expect(wrapper.text()).not.toContain('強制下架')
  })

  it('[FR-022][NFR-002][UT-ADM-06] shows the order snapshot without a state editor', () => {
    const wrapper = mount(RecordDetail, { props: { item: order, currentAdminId } })
    expect(wrapper.text()).toContain(order.bookSnapshot.title)
    expect(wrapper.text()).toContain(order.snapshotCondition)
    expect(wrapper.find('input,select,button').exists()).toBe(false)
  })

  it.each([['買家有理', 'BUYER_FAVORED'], ['賣家有理', 'SELLER_FAVORED']] as const)(
    '[FR-023][BR-008][UT-ADM-08] confirms %s only for pending disputes', async (label, ruling) => {
      const wrapper = mount(RecordDetail, { props: { item: dispute, currentAdminId } })
      expect(wrapper.text()).toContain(dispute.buyerDescription)
      await button(wrapper, label).trigger('click')
      expect(wrapper.emitted('adjudicate')).toBeUndefined()
      await button(wrapper, '確認' + label).trigger('click')
      expect(wrapper.emitted('adjudicate')).toEqual([[dispute.id, ruling]])
      await wrapper.setProps({ item: { ...dispute, ruling } })
      expect(wrapper.findAll('button')).toHaveLength(0)
    },
  )
})
