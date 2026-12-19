// Metro resolves imports without an extension, Node needs the file named
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

registerHooks({
  resolve(specifier, context, next) {
    if (!specifier.startsWith('.') || /\.[jt]sx?$/.test(specifier)) return next(specifier, context)
    const url = new URL(specifier, context.parentURL)
    if (existsSync(fileURLToPath(url.href + '.ts'))) return next(specifier + '.ts', context)
    return { url: url.href + '.tsx', format: 'module', shortCircuit: true }
  }
})
