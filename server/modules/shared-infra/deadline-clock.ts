import { formatTaipeiDateTime } from '#shared/utils/date'

export interface DeadlineClock {
  nowUtc(): Date
  addHours(base: Date, hours: number): Date
  isBeforeDeadline(now: Date, deadline: Date): boolean
  formatTaipei(utcDate: Date): string
}

export class SystemDeadlineClock implements DeadlineClock {
  nowUtc(): Date {
    return new Date()
  }

  addHours(base: Date, hours: number): Date {
    return new Date(base.getTime() + hours * 3_600_000)
  }

  isBeforeDeadline(now: Date, deadline: Date): boolean {
    return now.getTime() < deadline.getTime()
  }

  formatTaipei(utcDate: Date): string {
    return formatTaipeiDateTime(utcDate)
  }
}
