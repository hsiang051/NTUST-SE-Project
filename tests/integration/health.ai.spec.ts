/**
 * Verification smoke integration test for Nuxt 4 runtime, Nuxt UI v4 page, and /api/health handler.
 *
 * Author classification: AI-generated (`*.ai.spec.ts`, per AGENTS.md §5).
 * Requirement IDs: NFR-010, DR-03.
 * Test Case IDs: INIT-INT-01 (initialization smoke test only).
 * Formal cases use UT-*, INT-*, UI-* or E2E-* IDs per tests/README.md.
 */
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useRuntimeConfig } from '#imports'
import IndexPage from '~/pages/index.vue'

describe('[NFR-010][DR-03][INIT-INT-01] Nuxt 4 runtime, Nuxt UI v4 & /api/health integration', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('exposes expected public runtimeConfig defaults', () => {
    const config = useRuntimeConfig()
    expect(config.public.appBaseUrl).toBe('http://localhost:3000')
  })

  it('mounts the Nuxt UI v4 + Zod 4 index page cleanly', async () => {
    const wrapper = await mountSuspended(IndexPage)
    expect(wrapper.text()).toContain('二手書交易平台')
    expect(wrapper.text()).toContain('ISBN 正規化')
  })

  it('returns ok payload from /api/health route handler', async () => {
    vi.resetModules()
    vi.stubGlobal('defineEventHandler', <T>(handler: T) => handler)
    const { default: healthHandler } = await import('~~/server/api/health.get')
    const result = healthHandler({} as never)
    expect(result.status).toBe('ok')
    expect(result.service).toBe('ntust-se-project')
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false)
  })
})
