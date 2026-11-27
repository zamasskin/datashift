export type FunctionConfig = {
  type: 'function'
  id: string
  params: { code: string; entrypoint?: 'main' }
}

export const DEFAULT_FUNCTION_CODE = `export async function main() {
  return [];
}`

/** Preserve old top-level returns while editing existing functions as modules. */
export function functionEditorCode(config?: FunctionConfig): string {
  if (!config) return DEFAULT_FUNCTION_CODE
  if (config.params.entrypoint === 'main') return config.params.code
  if (config.params.code.trim() === 'return { data: [] };') return DEFAULT_FUNCTION_CODE
  const body = config.params.code
    .split('\n')
    .map((line) => `    ${line}`)
    .join('\n')
  return `export async function main() {\n  const result = await (async () => {\n${body}\n  })();\n  return result.data;\n}`
}
