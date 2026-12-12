import type { AuthContext } from '#shared/types/auth'
import type { InfraContainer } from '../modules/shared-infra/container'
import type { GuardDependencies } from '../utils/guards'

declare module 'h3' {
  interface H3EventContext {
    requestId: string
    receivedAt: Date
    authSource: GuardDependencies
    infra?: InfraContainer
    auth?: AuthContext | null
    authPromise?: Promise<AuthContext | null>
  }
}
