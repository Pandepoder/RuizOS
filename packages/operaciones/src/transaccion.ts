/**
 * @module @ruiz/operaciones/transaccion
 * Motor transaccional ACID (`enTransaccion`) y registro explícito de eventos (`registrarBitacora`),
 * propagando el actor y su IP mediante `set_config(..., true)` local a la transacción para que
 * los triggers `auditar()` de PostgreSQL escriban en `audit_log` (tabla de solo inserción).
 */

import { type Tx, esquema } from '@ruiz/db'
import { sql } from 'drizzle-orm'
import { type Contexto, etiquetaDelActor, idDelActor, normalizarIp } from './contexto'

/**
 * Abre la transacción de una operación y le dice a la base quién la ejecuta, para que
 * los triggers `auditar()` lo escriban en la bitácora. `set_config(..., true)` es local
 * a la transacción.
 */
export function enTransaccion<T>(ctx: Contexto, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const ipValida = normalizarIp(ctx.ip)
  return ctx.db.transaction(async (tx) => {
    await tx.execute(sql`
      SELECT set_config('app.actor_id', ${idDelActor(ctx.actor) ?? ''}, true),
             set_config('app.actor_tipo', ${etiquetaDelActor(ctx.actor)}, true),
             set_config('app.ip', ${ipValida ?? ''}, true)`)
    return fn(tx)
  })
}

/** Eventos que no son un cambio de fila (login, lectura de datos sensibles, exportaciones). */
export async function registrarBitacora(
  tx: Tx,
  ctx: Contexto,
  evento: { accion: string; tabla?: string; registroId?: string | number; detalle?: Record<string, unknown> },
): Promise<void> {
  await tx.insert(esquema.auditLog).values({
    ocurridoAt: ctx.ahora,
    usuarioId: idDelActor(ctx.actor),
    tipoActor: etiquetaDelActor(ctx.actor),
    accion: evento.accion,
    tabla: evento.tabla,
    registroId: evento.registroId?.toString(),
    despues: evento.detalle,
    ip: normalizarIp(ctx.ip),
  })
}
