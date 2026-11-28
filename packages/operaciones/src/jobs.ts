/**
 * @module @ruiz/operaciones/jobs
 * Infraestructura de ejecución, trazabilidad (`ejecutarJob` en `job_runs`) y
 * mantenimiento periódico de tablas efímeras (`purgarRegistrosExpirados`).
 */

import { ErrorDePermiso } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { eq, lt } from 'drizzle-orm'
import type { Contexto } from './contexto'

/**
 * Corre una tarea programada y deja su rastro en `job_runs` (inicio, fin, resumen o error).
 * El error se registra SIN datos personales: solo nombre y mensaje.
 */
export async function ejecutarJob<T extends object>(ctx: Contexto, job: string, fn: () => Promise<T>): Promise<T> {
  const [corrida] = await ctx.db.insert(esquema.jobRuns).values({ job, iniciadoAt: ctx.ahora }).returning({ id: esquema.jobRuns.id })
  try {
    const resumen = await fn()
    await ctx.db
      .update(esquema.jobRuns)
      .set({ estado: 'ok', terminadoAt: new Date(), resumen: resumen as Record<string, unknown> })
      .where(eq(esquema.jobRuns.id, corrida!.id))
    return resumen
  } catch (e) {
    const error = e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 500) : 'error desconocido'
    await ctx.db.update(esquema.jobRuns).set({ estado: 'error', terminadoAt: new Date(), error }).where(eq(esquema.jobRuns.id, corrida!.id))
    throw e
  }
}

/**
 * Purga registros expirados de tablas operativas efímeras (`limites_peticiones`,
 * `sesiones` y `verificaciones`) para evitar crecimiento ilimitado en PostgreSQL.
 */
export async function purgarRegistrosExpirados(
  ctx: Contexto,
): Promise<{ limitesEliminados: number; sesionesEliminadas: number; verificacionesEliminadas: number }> {
  if (ctx.actor.tipo !== 'sistema' || ctx.actor.proceso !== 'cron') {
    throw new ErrorDePermiso('ver_bitacora')
  }

  const limitePeticionMs = ctx.ahora.getTime() - 86_400_000
  const [limitesBorrados, sesionesBorradas, verificacionesBorradas] = await Promise.all([
    ctx.db.delete(esquema.limitesPeticiones).where(lt(esquema.limitesPeticiones.lastRequest, limitePeticionMs)).returning({ id: esquema.limitesPeticiones.id }),
    ctx.db.delete(esquema.sesiones).where(lt(esquema.sesiones.expiresAt, ctx.ahora)).returning({ id: esquema.sesiones.id }),
    ctx.db.delete(esquema.verificaciones).where(lt(esquema.verificaciones.expiresAt, ctx.ahora)).returning({ id: esquema.verificaciones.id }),
  ])

  return {
    limitesEliminados: limitesBorrados.length,
    sesionesEliminadas: sesionesBorradas.length,
    verificacionesEliminadas: verificacionesBorradas.length,
  }
}
