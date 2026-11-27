import { spawn } from 'node:child_process'

export type FunctionBlock = { id: string; label: string; type: string; data: unknown }
export type FunctionOptions = {
  timeoutMs: number
  heapMb: number
  maxBytes: number
  modules: string[]
}

// A fresh process is a lifecycle boundary, not a security sandbox. Code is trusted.
const childSource = String.raw`
// An unresolved Promise alone does not keep Node alive; the parent owns the deadline.
setInterval(() => {}, 1000);
process.once('disconnect', () => process.exit());
process.once('message', async ({ code, params, blocks, modules, maxBytes, entrypoint }) => {
  try {
    const byId = Object.fromEntries(blocks.map(block => [block.id, block]));
    const datasets = Object.fromEntries(blocks.map(block => [block.id, block.data]));
    const getBlock = id => {
      if (!Object.hasOwn(byId, id)) throw new Error('Unknown previous block: ' + id);
      return byId[id];
    };
    const loadModule = async name => {
      if (!modules.includes(name)) throw new Error('Module is not allowed: ' + name);
      const loaded = await import(name);
      return loaded.default ?? loaded;
    };
    let data;
    if (entrypoint === 'main') {
      globalThis.__datashiftContext = { params, datasets, getBlock, loadModule };
      const source = 'const { params, datasets, getBlock, loadModule } = globalThis.__datashiftContext;\n' + code + '\nexport { main as __datashiftMain };\n//# sourceURL=datashift-function.mjs';
      const script = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
      if (typeof script.__datashiftMain !== 'function') throw new Error('Define function main() as the script entrypoint');
      data = await script.__datashiftMain();
    } else {
      const AsyncFunction = Object.getPrototypeOf(async function() {}).constructor;
      const result = await new AsyncFunction('params', 'datasets', 'getBlock', 'loadModule', '"use strict";\n' + code)(params, datasets, getBlock, loadModule);
      if (!result || typeof result !== 'object' || !Object.hasOwn(result, 'data')) throw new Error('Function must return { data: ... }');
      data = result.data;
    }
    const ancestors = new Set();
    function validate(value, depth = 0) {
      if (depth > 200) throw new Error('JSON result exceeds maximum depth (200)');
      if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
      if (typeof value === 'number' && Number.isFinite(value)) return;
      if (typeof value !== 'object') throw new Error('Result contains a value that is not JSON');
      if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new Error('Result contains a non-JSON object');
      if (ancestors.has(value)) throw new Error('Result contains a circular reference');
      if (Object.getOwnPropertySymbols(value).length) throw new Error('Result contains symbol keys');
      ancestors.add(value);
      if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) validate(value[i], depth + 1);
      } else {
        for (const key of Object.keys(value)) validate(value[key], depth + 1);
      }
      ancestors.delete(value);
    }
    validate(data);
    const json = JSON.stringify(data);
    if (Buffer.byteLength(json) > maxBytes) throw new Error('Function result exceeds transfer limit');
    process.send({ json });
  } catch (error) {
    process.send({ error: String(error?.stack || error).slice(0, 16000) });
  }
});
`

export function runFunction(
  code: string,
  params: Record<string, unknown>,
  blocks: FunctionBlock[],
  options: FunctionOptions,
  entrypoint?: 'main'
): Promise<unknown> {
  const payload = JSON.stringify({
    code,
    entrypoint,
    params,
    blocks,
    modules: options.modules,
    maxBytes: options.maxBytes,
  })
  if (Buffer.byteLength(payload) > options.maxBytes)
    return Promise.reject(new Error('Function input exceeds transfer limit'))
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [`--max-old-space-size=${options.heapMb}`, '--input-type=module', '-e', childSource],
      {
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      }
    )
    let settled = false
    const finish = (error?: Error, data?: unknown) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      child.kill('SIGKILL')
      if (error) reject(error)
      else resolve(data)
    }
    const timer = setTimeout(
      () => finish(new Error(`Function timed out after ${options.timeoutMs} ms`)),
      options.timeoutMs
    )
    child.once('error', (error) => finish(error))
    child.once('exit', (exitCode, signal) =>
      finish(new Error(`Function process exited (${signal || exitCode})`))
    )
    child.once('message', (message: any) => {
      try {
        if (message?.error) throw new Error(String(message.error))
        if (typeof message?.json !== 'string' || Buffer.byteLength(message.json) > options.maxBytes)
          throw new Error('Invalid function response')
        finish(undefined, JSON.parse(message.json))
      } catch (error) {
        finish(error as Error)
      }
    })
    child.send(JSON.parse(payload), (error) => {
      if (error) finish(error)
    })
  })
}
