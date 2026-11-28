/**
 * @module @ruiz/operaciones/infra/limites
 * Control distribuido de tasa (rate limiting) persistido en PostgreSQL mediante la tabla
 * `limites_peticiones` para login, endpoints sensibles, ARCO y flujos públicos.
 */

import 'server-only'
import { type Db, esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { sql } from 'drizzle-orm'

/**
 * Límite de peticiones compartido en Postgres (`limites_peticiones`) para operaciones
 * fuera de Better Auth: apartados, invitaciones, recuperación, webhook (02-revision B).
 */
export async function verificarLimitePeticiones(p: {
  db: Db
  clave: string
  ventanaSegundos: number
  maximo: number
  ahora: Date
}): Promise<{ permitido: boolean; restantes: number }> {
  const ahoraMs = p.ahora.getTime()
  const ventanaMs = p.ventanaSegundos * 1000
  const id = `lim:${p.clave}`

  const [fila] = await p.db
    .insert(esquema.limitesPeticiones)
    .values({ id, key: p.clave, count: 1, lastRequest: ahoraMs })
    .onConflictDoUpdate({
      target: esquema.limitesPeticiones.key,
      set: {
        count: sql`CASE WHEN ${ahoraMs} - ${esquema.limitesPeticiones.lastRequest} >= ${ventanaMs} THEN 1 ELSE ${esquema.limitesPeticiones.count} + 1 END`,
        lastRequest: sql`CASE WHEN ${ahoraMs} - ${esquema.limitesPeticiones.lastRequest} >= ${ventanaMs} THEN ${ahoraMs} ELSE ${esquema.limitesPeticiones.lastRequest} END`,
      },
    })
    .returning({ count: esquema.limitesPeticiones.count })

  const cuenta = fila?.count ?? 1
  return { permitido: cuenta <= p.maximo, restantes: Math.max(0, p.maximo - cuenta) }
}

export async function exigirDentroDeLimite(p: {
  db: Db
  clave: string
  ventanaSegundos: number
  maximo: number
  ahora: Date
  mensaje?: string
}): Promise<void> {
  const r = await verificarLimitePeticiones(p)
  if (!r.permitido) {
    throw new ErrorDeNegocio('limite_peticiones', p.mensaje ?? 'Demasiados intentos. Espera un momento antes de volver a intentarlo.')
  }
}
