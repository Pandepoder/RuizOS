/**
 * @module @ruiz/db/pruebas
 * Utilidades de aislamiento e inicialización de base de datos efímera (`ruiz_vitest_test`)
 * para la suite de pruebas de integración con PostgreSQL real.
 */

import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

const CARPETA_MIGRACIONES = fileURLToPath(new URL('../migraciones', import.meta.url))

async function probarPostgresComposeLocal(): Promise<string | null> {
  const candidatos: { baseAdmin: string; baseTest: string }[] = []
  const envUrl = process.env.DATABASE_URL
  if (envUrl) {
    try {
      const parsed = new URL(envUrl)
      if (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') {
        const uAdmin = new URL(envUrl)
        uAdmin.pathname = '/postgres'
        const uTest = new URL(envUrl)
        uTest.pathname = '/ruiz_vitest_test'
        candidatos.push({ baseAdmin: uAdmin.toString(), baseTest: uTest.toString() })
      }
    } catch {
      // Ignorar URL malformada y continuar con los defaults locales.
    }
  }
  for (const puerto of [5433, 54329]) {
    candidatos.push({
      baseAdmin: `postgresql://ruiz:ruiz@127.0.0.1:${puerto}/postgres`,
      baseTest: `postgresql://ruiz:ruiz@127.0.0.1:${puerto}/ruiz_vitest_test`,
    })
  }

  for (const { baseAdmin: urlAdmin, baseTest: urlTest } of candidatos) {
    const sqlAdmin = postgres(urlAdmin, { max: 1, connect_timeout: 2, onnotice: () => {} })
    let listo = false
    try {
      await sqlAdmin`SELECT 1`
      const existe = await sqlAdmin`SELECT 1 FROM pg_database WHERE datname = 'ruiz_vitest_test'`
      if (existe.length === 0) {
        await sqlAdmin.unsafe('CREATE DATABASE ruiz_vitest_test')
      }
      listo = true
    } catch {
      // Puerto/credenciales locales no disponibles; intentar el siguiente.
    } finally {
      await sqlAdmin.end().catch(() => {})
    }

    if (!listo) continue

    const sqlTest = postgres(urlTest, { max: 1, connect_timeout: 2, onnotice: () => {} })
    try {
      await sqlTest`DROP SCHEMA IF EXISTS public CASCADE`
      await sqlTest`DROP SCHEMA IF EXISTS drizzle CASCADE`
      await sqlTest`CREATE SCHEMA public`
    } finally {
      await sqlTest.end().catch(() => {})
    }
    await migrar(urlTest)
    return urlTest
  }
  return null
}

/**
 * Base REAL para pruebas de integración, migrada desde cero.
 * - Con `DATABASE_URL_TEST` (CI, o un Postgres local): la vacía y vuelve a migrar.
 * - Sin ella: reutiliza Postgres local de docker-compose (`127.0.0.1:5433`) en una BD `_test` aislada,
 *   o levanta un Postgres desechable con Testcontainers (requiere Docker).
 */
export async function prepararBaseDePrueba(): Promise<{ url: string; detener: () => Promise<void> }> {
  const urlFija = process.env.DATABASE_URL_TEST
  if (urlFija) {
    const nombre = new URL(urlFija).pathname.slice(1)
    // Candado: esta función BORRA todo. Solo se permite en bases con nombre de prueba.
    if (!/(_test|_ci|_e2e)$/.test(nombre)) {
      throw new Error(`DATABASE_URL_TEST apunta a "${nombre}": el nombre debe terminar en _test, _ci o _e2e`)
    }
    const sql = postgres(urlFija, { max: 1, onnotice: () => {} })
    await sql`DROP SCHEMA IF EXISTS public CASCADE`
    await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`
    await sql`CREATE SCHEMA public`
    await sql.end()
    await migrar(urlFija)
    return { url: urlFija, detener: async () => {} }
  }

  const urlCompose = await probarPostgresComposeLocal()
  if (urlCompose) {
    return { url: urlCompose, detener: async () => {} }
  }

  const { PostgreSqlContainer } = await import('@testcontainers/postgresql')
  const contenedor = await new PostgreSqlContainer('postgres:17').start()
  const url = contenedor.getConnectionUri()
  await migrar(url)
  return { url, detener: async () => void (await contenedor.stop()) }
}

export async function migrar(url: string): Promise<void> {
  const sql = postgres(url, { max: 1, onnotice: () => {} })
  try {
    await migrate(drizzle(sql), { migrationsFolder: CARPETA_MIGRACIONES })
  } finally {
    await sql.end()
  }
}
