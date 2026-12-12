import type { H3Event } from 'h3'
import type { ZodType } from 'zod'
import { ERROR_CODES } from '#shared/constants/error-codes'
import {
  AdjudicationBodySchema, DeadlineHoursBodySchema, DeadlineKindSchema,
  EmptyBodySchema, IdParamSchema, PageQuerySchema, RecipientPiiContextSchema,
} from '#shared/schemas/admin.schema'
import type { AdminActor, AdminService } from './admin.contracts'

interface AdminRuntime {
  requireAdmin(event: H3Event): Promise<AdminActor>
  createService(event: H3Event): Promise<AdminService>
}

function parse<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (!result.success) {
    throw Object.assign(new Error('請求格式錯誤'), { code: ERROR_CODES.VALIDATION_ERROR })
  }
  return result.data
}

function page(event: H3Event) {
  return parse(PageQuerySchema, getQuery(event))
}

function id(event: H3Event) {
  return parse(IdParamSchema, getRouterParam(event, 'id'))
}

async function emptyCommand(event: H3Event) {
  const target = id(event)
  parse(EmptyBodySchema, await readBody(event))
  return target
}

// The Nitro entry points bind the shared guard and request-scoped service factory.
// Errors propagate to the shared HTTP boundary without including request data.
export function createAdminHandlers(runtime: AdminRuntime) {
  function handler<Input, Output>(
    read: (event: H3Event) => Input | Promise<Input>,
    execute: (service: AdminService, actor: AdminActor, input: Input) => Promise<Output>,
  ) {
    return async (event: H3Event) => {
      const actor = await runtime.requireAdmin(event)
      const input = await read(event)
      const service = await runtime.createService(event)
      const result = await execute(service, actor, input)
      if (result === undefined) setResponseStatus(event, 204)
      return result
    }
  }

  return {
    listUsers: handler(page, (service, actor, query) => service.listUsers(actor, query)),
    getUser: handler(id, (service, actor, target) => service.getUser(actor, target)),
    suspendUser: handler(emptyCommand, (service, actor, target) => service.setUserActiveStatus(actor, target, false)),
    restoreUser: handler(emptyCommand, (service, actor, target) => service.setUserActiveStatus(actor, target, true)),
    grantAdmin: handler(emptyCommand, (service, actor, target) => service.grantAdmin(actor, target)),
    listListings: handler(page, (service, actor, query) => service.listListings(actor, query)),
    getListing: handler(id, (service, actor, target) => service.getListing(actor, target)),
    forceDelistListing: handler(emptyCommand, (service, actor, target) => service.forceDelistListing(actor, target)),
    listOrders: handler(page, (service, actor, query) => service.listOrders(actor, query)),
    getOrder: handler(id, (service, actor, target) => service.getOrder(actor, target)),
    viewRecipientPii: handler(async (event) => {
      setResponseHeader(event, 'Cache-Control', 'private, no-store')
      return { orderId: id(event), context: parse(RecipientPiiContextSchema, await readBody(event)) }
    }, (service, actor, input) => service.viewRecipientPii(actor, input.orderId, input.context)),
    listDisputes: handler(page, (service, actor, query) => service.listDisputes(actor, query)),
    getDispute: handler(id, (service, actor, target) => service.getDispute(actor, target)),
    adjudicateDispute: handler(async event => ({
      disputeId: id(event),
      ruling: parse(AdjudicationBodySchema, await readBody(event)).ruling,
    }), (service, actor, input) => service.adjudicateDispute(actor, input.disputeId, input.ruling)),
    getDeadlineSettings: handler(() => undefined, (service, actor) => service.getDeadlineSettings(actor)),
    setDeadlineHours: handler(async event => ({
      kind: parse(DeadlineKindSchema, getRouterParam(event, 'kind')),
      hours: parse(DeadlineHoursBodySchema, await readBody(event)).hours,
    }), (service, actor, input) => service.setDeadlineHours(actor, input.kind, input.hours)),
    listAuditLogs: handler(page, (service, actor, query) => service.listAuditLogs(actor, query)),
  }
}
