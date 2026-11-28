import { registerHooks } from 'node:module'

// Neutraliza `import 'server-only'` en scripts CLI Node sin activar `--conditions=react-server`
// para permitir renderizar contratos reales con `@react-pdf/renderer` bajo React 19.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') {
      return { url: 'data:text/javascript,export {}', shortCircuit: true }
    }
    return nextResolve(specifier, context)
  },
})
