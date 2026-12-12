import { randomUUID } from 'node:crypto'
import { SystemDeadlineClock } from '../modules/shared-infra/deadline-clock'

const clock = new SystemDeadlineClock()

export default defineEventHandler((event) => {
  event.context.receivedAt ??= clock.nowUtc()
  event.context.requestId ??= `req_${randomUUID()}`
  setResponseHeader(event, 'x-request-id', event.context.requestId)
})
