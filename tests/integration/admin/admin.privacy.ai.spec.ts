/**
 * [FR-022][NFR-006][NFR-009][UT-ADM-07] Supplementary component tests for explicit recipient viewing.
 * [FR-018][FR-023][BR-007][INT-ADM-05] Evidence viewer only. Real Storage authorization is verified separately.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import RecipientPanel from '~/components/admin/RecipientPanel.vue'
import EvidenceViewer from '~/components/admin/EvidenceViewer.vue'
import { disputeId, id, otherId, recipient } from '../../unit/admin/admin.fixtures'

describe('[FR-022][NFR-006][NFR-009][UT-ADM-07] transient recipient data', () => {
  it.each([undefined, disputeId])('[FR-022][NFR-006][NFR-009][UT-ADM-07] queries only after a click, context %s', async (caseId) => {
    const load = vi.fn().mockResolvedValue(recipient)
    const wrapper = mount(RecipientPanel, { props: { orderId: id, disputeId: caseId, load } })
    expect(load).not.toHaveBeenCalled()
    for (let count = 1; count <= 2; count++) {
      await wrapper.get('button').trigger('click')
      await flushPromises()
      expect(load).toHaveBeenCalledTimes(count)
      expect(load).toHaveBeenCalledWith(id, caseId ? { context: 'DISPUTE', disputeId: caseId } : { context: 'ORDER' })
      expect(wrapper.text()).toContain(recipient.recipientPhone)
      expect(wrapper.text()).toContain(recipient.recipientAddress)
      await wrapper.get('button').trigger('click')
      expect(wrapper.html()).not.toContain(recipient.recipientPhone)
    }
  })

  it('[NFR-009][UT-ADM-07] a late response cannot reveal data after changing orders', async () => {
    const request = Promise.withResolvers<typeof recipient>()
    const wrapper = mount(RecipientPanel, { props: { orderId: id, load: () => request.promise } })
    await wrapper.get('button').trigger('click')
    await wrapper.setProps({ orderId: otherId })
    request.resolve(recipient)
    await flushPromises()
    expect(wrapper.html()).not.toContain(recipient.recipientPhone)
    expect(wrapper.text()).toContain('查閱收件資訊')
  })

  it('[NFR-006][NFR-009][UT-ADM-07] failure never displays a raw exception', async () => {
    const load = vi.fn().mockRejectedValue(new Error(recipient.recipientPhone))
    const wrapper = mount(RecipientPanel, { props: { orderId: id, load } })
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBeTruthy()
    expect(wrapper.html()).not.toContain(recipient.recipientPhone)
  })
})

describe('[FR-018][FR-023][BR-007][INT-ADM-05] transient evidence preview', () => {
  it('[FR-018][FR-023][BR-007][INT-ADM-05] opens the selected attachment and clears it on case changes', async () => {
    const paths = ['case/a.jpg', 'case/b.jpg']
    const load = vi.fn().mockResolvedValue({ signedUrl: 'https://example.test/evidence', expiresAt: new Date(Date.now() + 300000).toISOString() })
    const wrapper = mount(EvidenceViewer, { props: { disputeId, paths, load } })
    expect(load).not.toHaveBeenCalled()
    await wrapper.get('button[aria-label="查看證據 2"]').trigger('click')
    await flushPromises()
    expect(load).toHaveBeenCalledExactlyOnceWith(disputeId, paths[1])
    expect(wrapper.get('img').attributes('src')).toBe('https://example.test/evidence')
    await wrapper.setProps({ disputeId: otherId })
    expect(wrapper.find('img').exists()).toBe(false)
  })
})
