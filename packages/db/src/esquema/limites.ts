/**
 * @module @ruiz/db/esquema/limites
 * Tabla `limites_peticiones` para persistir en PostgreSQL el rate limiting distribuido
 * de Better Auth y de endpoints públicos/sensibles.
 */

import { bigint, index, integer, pgTable, text } from 'drizzle-orm/pg-core'

/**
 * Contadores del límite de peticiones de Better Auth (`rateLimit.storage: 'database'`).
 * Viven en la base para compartirse entre procesos e instancias.
 */
export const limitesPeticiones = pgTable(
  'limites_peticiones',
  {
    id: text('id').primaryKey(),
    key: text('clave').notNull().unique(),
    count: integer('cuenta').notNull(),
    lastRequest: bigint('ultima_peticion', { mode: 'number' }).notNull(),
  },
  (t) => [index('limites_peticiones_ultima_idx').on(t.lastRequest)],
)
