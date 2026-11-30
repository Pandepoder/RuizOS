/**
 * @module @ruiz/operaciones/jobs
 * Infraestructura de ejecución, trazabilidad (`ejecutarJob` en `job_runs`) y
 * mantenimiento periódico de tablas efímeras (`purgarRegistrosExpirados`).
 */

import { ErrorDePermiso } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { and, eq, lt, sql } from 'drizzle-orm'
import type { Contexto } from './contexto'

/** Una corrida `corriendo` más vieja que esto se considera abandonada (proceso caído) y deja de bloquear. */
export const MINUTOS_JOB_ABANDONADO = 30

/** La misma tarea ya tiene una corrida en curso (F-15). El endpoint de cron responde 409. */
export class ErrorJobEnCurso extends Error {
  override readonly name = 'ErrorJobEnCurso'
  constructor(readonly job: string) {
    super(`La tarea "${job}" ya está en ejecución.`)
  }
}

/**
 * Corre una tarea programada y deja su rastro en `job_runs` (inicio, fin, resumen o error).
 * El error se registra SIN datos personales: solo nombre y mensaje.
 *
 * F-15: no deja correr la misma tarea dos veces a la vez. El candado es la fila `corriendo` de
 * `job_runs`, que se revisa y se crea en una transacción corta serializada con
 * `pg_advisory_xact_lock` (compatible con PgBouncer en modo transacción y con
 * `idle_in_transaction_session_timeout`). Si la otra corrida pasa de `MINUTOS_JOB_ABANDONADO`, se
 * marca como abandonada y se vuelve a correr.
 */
export async function ejecutarJob<T extends object>(ctx: Contexto, job: string, fn: () => Promise<T>): Promise<T> {
  const limiteAbandono = new Date(ctx.ahora.getTime() - MINUTOS_JOB_ABANDONADO * 60_000)
  const corrida = await ctx.db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`job_runs:${job}`}))`)
    await tx
      .update(esquema.jobRuns)
      .set({ estado: 'error', terminadoAt: ctx.ahora, error: `Abandonada: seguía corriendo después de ${MINUTOS_JOB_ABANDONADO} minutos.` })
      .where(and(eq(esquema.jobRuns.job, job), eq(esquema.jobRuns.estado, 'corriendo'), lt(esquema.jobRuns.iniciadoAt, limiteAbandono)))
    const [enCurso] = await tx
      .select({ id: esquema.jobRuns.id })
      .from(esquema.jobRuns)
      .where(and(eq(esquema.jobRuns.job, job), eq(esquema.jobRuns.estado, 'corriendo')))
      .limit(1)
    if (enCurso) throw new ErrorJobEnCurso(job)
    const [nueva] = await tx.insert(esquema.jobRuns).values({ job, iniciadoAt: ctx.ahora }).returning({ id: esquema.jobRuns.id })
    return nueva!
  })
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
