import type { AuthContext } from '#shared/types/auth'
import { ERROR_MESSAGES } from '#shared/constants/error-codes'

type Profile = Pick<AuthContext, 'role' | 'isEmailVerified'>

// Navigation hints only. The server rechecks permissions on each protected API request.
export function defineAccessMiddleware(access: 'auth' | 'verified' | 'admin') {
  return defineNuxtRouteMiddleware(async (to) => {
    const router = useRouter()
    const response = await useRequestFetch().raw<Profile>('/api/auth/me', {
      ignoreResponseError: true,
      retry: 0,
    }).catch(() => null)
    if (response?.status === 401) {
      if (to.path !== '/auth/login' && router.getRoutes().some(route => route.path === '/auth/login')) {
        return navigateTo('/auth/login')
      }
      return abortNavigation({ statusCode: 401, message: ERROR_MESSAGES.UNAUTHORIZED })
    }
    if (response?.status === 403) {
      return abortNavigation({ statusCode: 403, message: ERROR_MESSAGES.ACCOUNT_SUSPENDED })
    }
    const profile = response?._data
    if (!response?.ok || !profile || !['MEMBER', 'ADMIN'].includes(profile.role)) {
      return abortNavigation({ statusCode: 503, message: ERROR_MESSAGES.EXTERNAL_SERVICE_UNAVAILABLE })
    }
    if (access === 'verified' && profile.isEmailVerified !== true) {
      return abortNavigation({ statusCode: 403, message: ERROR_MESSAGES.EMAIL_NOT_VERIFIED })
    }
    if (access === 'admin' && profile.role !== 'ADMIN') {
      return abortNavigation({ statusCode: 403, message: ERROR_MESSAGES.FORBIDDEN })
    }
  })
}
