import { createRequire } from 'node:module'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, relative, parse, isAbsolute } from 'node:path'

export type FunctionEditorLibrary = { path: string; content: string }

/** Expose declaration files from configured packages, never application sources. */
export async function functionEditorLibraries(modules: string[]) {
  const libraries: FunctionEditorLibrary[] = []
  const typedModules: string[] = []
  const require = createRequire(import.meta.url)
  let bytes = 0
  for (const name of modules) {
    try {
      const resolved = require.resolve(name)
      if (!isAbsolute(resolved)) continue
      let root = dirname(resolved)
      let manifest: { name?: string; types?: string; typings?: string } | undefined
      while (root !== parse(root).root) {
        try {
          const candidate = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
          if (candidate.name === name) {
            manifest = candidate
            break
          }
        } catch {
          /* Continue towards the package root. */
        }
        root = dirname(root)
      }
      const entry = manifest?.types || manifest?.typings
      if (!entry || !entry.endsWith('.d.ts') || entry.includes('..')) continue
      await readFile(join(root, entry), 'utf8')
      const packageLibraries: FunctionEditorLibrary[] = []
      const visit = async (directory: string) => {
        for (const file of await readdir(directory, { withFileTypes: true })) {
          if (libraries.length + packageLibraries.length >= 128 || bytes >= 2 * 1024 * 1024) return
          const absolute = join(directory, file.name)
          if (file.isDirectory() && !['node_modules', 'test', 'tests'].includes(file.name))
            await visit(absolute)
          if (file.isFile() && file.name.endsWith('.d.ts')) {
            const content = await readFile(absolute, 'utf8')
            bytes += Buffer.byteLength(content)
            if (bytes > 2 * 1024 * 1024) return
            packageLibraries.push({
              path: `file:///node_modules/${name}/${relative(root, absolute).split('\\').join('/')}`,
              content,
            })
          }
        }
      }
      await visit(root)
      if (
        !packageLibraries.some(
          (lib) => lib.path === `file:///node_modules/${name}/${entry.replace(/^\.\//, '')}`
        )
      )
        continue
      libraries.push(...packageLibraries, {
        path: `file:///node_modules/${name}/package.json`,
        content: JSON.stringify({ name, types: entry }),
      })
      typedModules.push(name)
    } catch {
      /* Packages without declarations remain usable with untyped hints. */
    }
  }
  return { libraries, typedModules }
}
