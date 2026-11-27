import env from '#start/env'

export default {
  limitPreview: env.get('DATASHIFT_PREVIEW_LIMIT', '100'),
  limitRun: env.get('DATASHIFT_RUN_LIMIT', '100'),
  functions: {
    timeoutMs: 30_000,
    heapMb: 128,
    maxBytes: 10 * 1024 * 1024,
    modules: ['moment'],
  },
}
