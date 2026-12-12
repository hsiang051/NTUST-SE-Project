import type { AuthContext } from '#shared/types/auth'

declare module 'h3' {
  interface H3EventContext {
    requestId: string
    receivedAt: Date
    auth?: AuthContext | null
    authPromise?: Promise<AuthContext | null>
  }
}
