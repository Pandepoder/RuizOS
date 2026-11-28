import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: { 'server-only': fileURLToPath(import.meta.resolve('@ruiz/config/server-only-vacio')) },
  },
  test: {
    globalSetup: ['../operaciones/test/preparar-base.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
})
