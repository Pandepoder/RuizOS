import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: { 'server-only': fileURLToPath(import.meta.resolve('@ruiz/config/server-only-vacio')) },
  },
  test: {
    testTimeout: 15_000,
  },
})
