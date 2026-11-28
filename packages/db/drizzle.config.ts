import { defineConfig } from 'drizzle-kit'

const url = process.env.DATABASE_URL
if (!url) throw new Error('Falta DATABASE_URL')

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/esquema/index.ts',
  out: './migraciones',
  dbCredentials: { url },
  strict: true,
  verbose: true,
})
