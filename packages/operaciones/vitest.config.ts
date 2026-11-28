import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    // `server-only` lanza fuera de un Server Component; en pruebas se sustituye por un módulo vacío.
    alias: { 'server-only': fileURLToPath(import.meta.resolve('@ruiz/config/server-only-vacio')) },
  },
  test: {
    globalSetup: ['./test/preparar-base.ts'],
    // Las pruebas comparten una base real: los archivos corren en serie.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
})
