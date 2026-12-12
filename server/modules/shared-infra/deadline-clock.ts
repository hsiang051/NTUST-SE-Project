export interface DeadlineClock {
  nowUtc(): Date
  addHours(base: Date, hours: number): Date
  isBeforeDeadline(now: Date, deadline: Date): boolean
  formatTaipei(utcDate: Date): string
}

export class SystemDeadlineClock implements DeadlineClock {
  nowUtc(): Date {
    throw new Error('Not implemented: nowUtc')
  }

  addHours(_base: Date, _hours: number): Date {
    throw new Error('Not implemented: addHours')
  }

  isBeforeDeadline(_now: Date, _deadline: Date): boolean {
    throw new Error('Not implemented: isBeforeDeadline')
  }

  formatTaipei(_utcDate: Date): string {
    throw new Error('Not implemented: formatTaipei')
  }
}
