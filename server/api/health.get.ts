export default defineEventHandler(() => {
  return {
    status: 'ok' as const,
    service: 'ntust-se-project',
    timestamp: new Date().toISOString(),
  }
})
