/**
 * [BR-003][BR-004][BR-005][BR-009][UT-INF-07] Accept the last millisecond before a deadline.
 * [BR-003][BR-004][BR-005][BR-009][UT-INF-08] Reject the deadline itself and later times.
 * [NFR-001][BR-012][UT-INF-09] Display Taipei time without changing the UTC instant.
 */
import { describe, expect, it, vi } from 'vitest'
import { SystemDeadlineClock } from '#server/modules/shared-infra/deadline-clock'
import { formatTaipeiDateTime } from '#shared/utils/date'

const clock = new SystemDeadlineClock()
const deadlines = [
  { stage: 'shipment', deadline: '2026-12-07T16:00:00.000Z' },
  { stage: 'confirmation', deadline: '2026-12-11T04:12:30.456Z' },
  { stage: 'review', deadline: '2027-01-01T00:00:00.000Z' },
]

describe('[BR-003][BR-004][BR-005][BR-009][UT-INF-07] Before the deadline', () => {
  it.each(deadlines)('[BR-003][BR-004][BR-005][BR-009][UT-INF-07] accepts $stage at D - 1 ms', ({ deadline }) => {
    const receivedAt = new Date(Date.parse(deadline) - 1)
    expect(clock.isBeforeDeadline(receivedAt, new Date(deadline))).toBe(true)
  })

  it('[BR-003][BR-004][BR-005][BR-009][UT-INF-07] reads the current instant and adds elapsed hours without mutating it', () => {
    const start = '2026-12-25T16:00:00.123Z'
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(start))
      const receivedAt = clock.nowUtc()
      expect(receivedAt.toISOString()).toBe(start)
      expect(clock.addHours(receivedAt, 72).toISOString()).toBe('2026-12-28T16:00:00.123Z')
      expect(clock.addHours(receivedAt, 336).toISOString()).toBe('2027-01-08T16:00:00.123Z')
      expect(receivedAt.toISOString()).toBe(start)
    }
    finally {
      vi.useRealTimers()
    }
  })
})

describe('[BR-003][BR-004][BR-005][BR-009][UT-INF-08] At or after the deadline', () => {
  it.each(deadlines)('[BR-003][BR-004][BR-005][BR-009][UT-INF-08] rejects $stage at D', ({ deadline }) => {
    expect(clock.isBeforeDeadline(new Date(deadline), new Date(deadline))).toBe(false)
  })

  it.each(deadlines)('[BR-003][BR-004][BR-005][BR-009][UT-INF-08] rejects $stage at D + 1 ms', ({ deadline }) => {
    const receivedAt = new Date(Date.parse(deadline) + 1)
    expect(clock.isBeforeDeadline(receivedAt, new Date(deadline))).toBe(false)
  })
})

describe('[NFR-001][BR-012][UT-INF-09] Asia/Taipei display', () => {
  it('[NFR-001][BR-012][UT-INF-09] crosses midnight exactly once and preserves the original timestamp', () => {
    const instant = new Date('2026-12-07T16:00:00Z')
    const before = instant.getTime()
    expect(clock.formatTaipei(instant)).toBe('2026/12/08 00:00:00')
    expect(instant.getTime()).toBe(before)
  })

  it('[NFR-001][BR-012][UT-INF-09] formats both UTC strings and Dates with two-digit fields and ASCII spaces', () => {
    const iso = '2026-01-01T21:04:03.999Z'
    const instant = new Date(iso)
    expect(formatTaipeiDateTime(iso)).toBe('2026/01/02 05:04:03')
    expect(formatTaipeiDateTime(instant)).toBe('2026/01/02 05:04:03')
    expect(instant.toISOString()).toBe(iso)
  })
})
