/**
 * Component tests with an HTTP double. Real Storage signing and expiry are separate.
 * [FR-017][BR-007][UT-AFS-03] Evidence uploads precede the buyer's dispute submission.
 * [FR-018][BR-007][UT-AFS-05] A seller may respond with text alone.
 * [FR-018][NFR-005][UT-AFS-06] The viewer requests a short-lived link when opened and renews it.
 * [FR-019][UT-AFS-13] The rating form requires a choice and submits protected fields.
 * [FR-019][UT-AFS-14] The public list displays the persisted average.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DisputeForm from '~/components/after-sales/DisputeForm.vue'
import EvidenceViewer from '~/components/after-sales/EvidenceViewer.vue'
import PublicReviewList from '~/components/after-sales/PublicReviewList.vue'
import ReviewForm from '~/components/after-sales/ReviewForm.vue'

const orderId = '10000000-0000-4000-8000-000000000001'
const userId = '10000000-0000-4000-8000-000000000002'
const disputeId = '10000000-0000-4000-8000-000000000003'
const path = `dispute_evidence/${userId}/10000000-0000-4000-8000-000000000004.png`
const fetchRequest = vi.fn()

beforeEach(() => {
  fetchRequest.mockReset()
  vi.stubGlobal('$fetch', fetchRequest)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('[FR-017][BR-007][UT-AFS-03] dispute form', () => {
  it('[FR-017][BR-007][UT-AFS-03] submits the uploaded private path without a caller identity', async () => {
    const dispute = { id: disputeId, ruling: 'PENDING' }
    fetchRequest.mockResolvedValueOnce({ path, publicUrl: null }).mockResolvedValueOnce(dispute)
    const wrapper = mount(DisputeForm, { props: { mode: 'raise', orderId } })
    try {
      await wrapper.get('textarea').setValue('封面破損')
      const input = wrapper.get('input[type=file]')
      const file = new File(['synthetic'], 'fixture.png', { type: 'image/png' })
      Object.defineProperty(input.element, 'files', { value: [file] })
      await input.trigger('change')
      await wrapper.get('form').trigger('submit.prevent')
      await flushPromises()

      const [uploadUrl, uploadOptions] = fetchRequest.mock.calls[0]!
      expect(uploadUrl).toBe('/api/uploads/images')
      expect(uploadOptions.method).toBe('POST')
      expect(uploadOptions.body.get('purpose')).toBe('dispute_evidence')
      expect(uploadOptions.body.get('file')?.name).toBe(file.name)
      expect(fetchRequest.mock.calls[1]).toEqual(['/api/disputes', {
        method: 'POST',
        body: { orderId, reason: 'CONDITION_MISMATCH', description: '封面破損', evidencePhotoPaths: [path] },
      }])
      expect(wrapper.emitted('submitted')).toEqual([[dispute]])
    }
    finally {
      wrapper.unmount()
    }
  })

  it('[FR-018][BR-007][UT-AFS-05] submits a seller response without uploading when no attachments were chosen', async () => {
    const dispute = { id: disputeId, sellerResponse: '寄出時書況如照片' }
    fetchRequest.mockResolvedValue(dispute)
    const wrapper = mount(DisputeForm, { props: { mode: 'respond', disputeId } })
    try {
      await wrapper.get('textarea').setValue('寄出時書況如照片')
      await wrapper.get('form').trigger('submit.prevent')
      await flushPromises()

      expect(fetchRequest).toHaveBeenCalledExactlyOnceWith(`/api/disputes/${disputeId}/respond`, {
        method: 'POST',
        body: { response: '寄出時書況如照片', evidencePhotoPaths: [] },
      })
      expect(wrapper.emitted('submitted')).toEqual([[dispute]])
    }
    finally {
      wrapper.unmount()
    }
  })
})

describe('[FR-018][NFR-005][UT-AFS-06] private evidence viewer', () => {
  it('[FR-018][NFR-005][UT-AFS-06] asks for a fresh signed URL only while evidence is open', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'))
    const initial = 'https://storage.example.invalid/signed/first'
    const refreshed = 'https://storage.example.invalid/signed/second'
    fetchRequest.mockResolvedValueOnce({ signedUrl: initial, expiresAt: '2026-12-01T00:00:01.000Z' })
      .mockResolvedValueOnce({ signedUrl: refreshed, expiresAt: '2026-12-01T00:05:00.000Z' })
    const wrapper = mount(EvidenceViewer, { props: { disputeId, paths: [path] } })
    try {
      expect(fetchRequest).not.toHaveBeenCalled()
      expect(wrapper.find('img').exists()).toBe(false)
      await wrapper.get('button').trigger('click')
      await vi.advanceTimersByTimeAsync(0)

      expect(fetchRequest).toHaveBeenCalledExactlyOnceWith('/api/uploads/signed-url', { query: { disputeId, path } })
      expect(wrapper.get('img').attributes()).toMatchObject({ src: initial, referrerpolicy: 'no-referrer' })
      await vi.advanceTimersByTimeAsync(1001)
      expect(fetchRequest).toHaveBeenCalledTimes(2)
      expect(wrapper.get('img').attributes('src')).toBe(refreshed)
    }
    finally {
      wrapper.unmount()
    }
    await vi.advanceTimersByTimeAsync(300_000)
    expect(fetchRequest).toHaveBeenCalledTimes(2)
  })
})

describe('[FR-019][UT-AFS-13] review form', () => {
  it('[FR-019][UT-AFS-13] prompts for a missing rating then submits the chosen rating and comment', async () => {
    const review = { id: disputeId, rating: 4 }
    fetchRequest.mockResolvedValue(review)
    const wrapper = mount(ReviewForm, { props: { orderId } })
    try {
      await wrapper.get('form').trigger('submit.prevent')
      expect(wrapper.get('[role=alert]').text()).toContain('請選擇 1～5 顆星等')
      expect(fetchRequest).not.toHaveBeenCalled()

      await wrapper.get('input[type=radio][value="4"]').setValue()
      await wrapper.get('textarea').setValue('書況相符')
      await wrapper.get('form').trigger('submit.prevent')
      await flushPromises()
      expect(fetchRequest).toHaveBeenCalledExactlyOnceWith('/api/reviews', {
        method: 'POST',
        body: { orderId, rating: 4, comment: '書況相符' },
      })
      expect(wrapper.emitted('submitted')).toEqual([[review]])
    }
    finally {
      wrapper.unmount()
    }
  })
})

describe('[FR-019][UT-AFS-14] public reviews', () => {
  it('[FR-019][UT-AFS-14] shows the stored 4.8 average beside a five-star review', async () => {
    fetchRequest.mockResolvedValue({
      items: [{
        id: disputeId,
        reviewerNickname: '讀者',
        rating: 5,
        comment: '書況相符',
        createdAt: '2026-12-01T00:00:00.000Z',
      }],
      averageRating: 4.8,
      total: 4,
    })
    const wrapper = mount(PublicReviewList, { props: { userId, pageSize: 1 } })
    try {
      await flushPromises()
      expect(fetchRequest).toHaveBeenCalledExactlyOnceWith('/api/reviews', { query: { userId, page: 1, pageSize: 1 } })
      expect(wrapper.text()).toContain('4.8')
      expect(wrapper.text()).toContain('書況相符')
    }
    finally {
      wrapper.unmount()
    }
  })
})
