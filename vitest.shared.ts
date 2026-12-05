import ts from 'typescript'

const decoratorSyntax = /^\s*@[A-Za-z_$][\w$]*/m

/**
 * Vite's module runner installs an `import.meta.resolve` that throws
 * (`[module runner] "import.meta.resolve" is not supported`), and vitest's
 * own node-side resolver does not reach test modules, so every source file
 * that resolves a dependency at module top level fails to LOAD under test —
 * not the assertion, the import. Built output is unaffected (tsdown emits
 * real Node ESM), which is why this only matters in source-mode test configs.
 *
 * Rewrites `import.meta.resolve(x)` into a `createRequire(import.meta.url)`
 * lookup, which is the Node-native equivalent the runner cannot shadow. The
 * rewrite is textual and conservative: it fires only on the exact member
 * expression, and it leaves `import.meta.url`, `.glob`, `.dirname` and every
 * other member untouched. Source-mode test configs only; never shipped.
 * @returns a pre-transform Vite plugin shared by source-mode test configurations.
 */
export function importMetaResolvePlugin() {
  const header = `import { createRequire as __xlaunchCreateRequire } from 'node:module'\nimport { pathToFileURL as __xlaunchPathToFileURL } from 'node:url'\n`
  const shimName = '__xlaunchImportMetaResolve'
  // Node's real `import.meta.resolve` returns a file: URL string (or null in the
  // one-arg parent form when unresolvable); mirror the two-arg URL-returning shape
  // the callers rely on, since several wrap the result in `new URL('.', …)`.
  const shim = `const ${shimName} = ((m: string, p?: string) => { const key = p ?? import.meta.url; ${shimName}.__r ??= new Map(); let r = ${shimName}.__r.get(key); if (!r) { r = __xlaunchCreateRequire(key); ${shimName}.__r.set(key, r) } const resolved = r.resolve(m); return resolved.startsWith('file:') ? resolved : __xlaunchPathToFileURL(resolved).href }) as ((s: string, p?: string) => string) & { __r?: Map<string, NodeJS.Require> }\n`
  return {
    name: 'xlaunch-import-meta-resolve',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      const file = id.split('?', 1)[0]!
      if (!/\.[cm]?tsx?$/.test(file) || !code.includes('import.meta.resolve(')) return
      if (file.endsWith('/vitest.shared.ts')) return
      return {
        code: header + shim + code.replace(/import\.meta\.resolve\(/g, `${shimName}(`),
        map: null,
      }
    },
  }
}

/**
 * Worker arguments that keep process-wide Web Storage from shadowing jsdom storage.
 * Node lists the positive spelling in `allowedNodeEnvironmentFlags` for this negatable flag.
 */
export const vitestExecArgv = process.allowedNodeEnvironmentFlags.has('--webstorage') ? ['--no-webstorage'] : []

/**
 * Transform standard TypeScript decorators before Vite's default parser sees source files.
 * @returns a pre-transform Vite plugin shared by source-mode test configurations.
 */
export function standardDecoratorPlugin() {
  return {
    name: 'xlaunch-standard-decorators',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      const file = id.split('?', 1)[0]!
      if (!/\.[cm]?tsx?$/.test(file) || !decoratorSyntax.test(code)) return
      const result = ts.transpileModule(code, {
        fileName: file,
        compilerOptions: {
          target: ts.ScriptTarget.ES2024,
          module: ts.ModuleKind.ESNext,
          jsx: file.endsWith('x') ? ts.JsxEmit.ReactJSX : undefined,
          sourceMap: true,
        },
      })
      return {
        code: result.outputText
          .replace(
            /^(\s*)(__esDecorate\()/gmu,
            '$1/* v8 ignore next -- compiler-synthetic decorator accessors have no source behavior */ $2',
          )
          .replace(/\n?\/\/# sourceMappingURL=.*$/u, '\n'),
        map: result.sourceMapText,
      }
    },
  }
}
