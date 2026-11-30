/**
 * @module @ruiz/operaciones/jobs
 * Infraestructura de ejecución, trazabilidad (`ejecutarJob` en `job_runs`) y
 * mantenimiento periódico de tablas efímeras (`purgarRegistrosExpirados`).
 */

import { ErrorDePermiso } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm'
import type { Contexto } from './contexto'
import { textoErrorSeguro } from './infra/errores'

/** Una corrida `corriendo` más vieja que esto se considera abandonada (proceso caído) y deja de bloquear. */
export const MINUTOS_JOB_ABANDONADO = 30

/** Tamaño de página de los crons que recorren tablas (F-16). */
export const TAM_PAGINA_CRON = 200

/**
 * Tope de registros por corrida (F-16). Aun a ~1 s por llamada a Quentli, 1,000 registros terminan
 * mucho antes de `MINUTOS_JOB_ABANDONADO`. Lo que no alcance lo sigue la corrida siguiente.
 */
export const MAX_POR_CORRIDA_CRON = 1000

/** Resumen de la corrida anterior terminada (`ok` o `parcial`) del mismo job; `null` si no hay. */
export type ResumenAnterior = Record<string, unknown> | null

/** Cómo recorrer una tabla por páginas: desde dónde, de qué tamaño y con qué tope por corrida. */
export interface OpcionesRecorrido {
  /** Id (exclusivo) desde el que se continúa; 0 o ausente empieza desde el principio. */
  desdeId?: number
  tamPagina?: number
  maxPorCorrida?: number
}

/** Lo que una corrida que recorre una tabla deja dicho para la siguiente (va en su resumen). */
export interface AvanceRecorrido {
  /** Registros que quedaron sin revisar por el tope; los revisa la corrida siguiente. */
  pendientesRestantes: number
  /** Dónde debe seguir la corrida siguiente; `null` si esta llegó al final. */
  continuarDesdeId: number | null
}

/** Id desde el que debe continuar una corrida según el resumen de la anterior; 0 es desde el principio. */
export function continuarDesdeId(anterior: ResumenAnterior): number {
  const valor = anterior?.continuarDesdeId
  return typeof valor === 'number' && Number.isSafeInteger(valor) && valor > 0 ? valor : 0
}

/** Una corrida es `parcial` si su resumen trae errores o registros pendientes (F-26). */
function esCorridaParcial(resumen: object): boolean {
  const r = resumen as Record<string, unknown>
  return (typeof r.errores === 'number' && r.errores > 0) || (typeof r.pendientesRestantes === 'number' && r.pendientesRestantes > 0)
}

function enteroPositivo(valor: number | undefined, porDefecto: number): number {
  return valor !== undefined && Number.isFinite(valor) ? Math.max(1, Math.floor(valor)) : porDefecto
}

/**
 * F-16: recorre una tabla por páginas ordenadas por id, con cursor, hasta el final o hasta el tope
 * por corrida. Antes cada cron tomaba `.limit(200)` desde el principio y revisaba siempre los mismos
 * registros. `procesar` debe atrapar sus propios errores si uno no debe detener a los demás.
 */
export async function recorrerPorPaginas<F extends { id: number }>(
  opciones: OpcionesRecorrido | undefined,
  consultas: {
    /** Hasta `limite` filas con id mayor que `despuesDeId`, ordenadas por id. */
    pagina: (despuesDeId: number, limite: number) => Promise<F[]>
    /** Cuántas filas quedan con id mayor que `id`. */
    contarDespuesDe: (id: number) => Promise<number>
  },
  procesar: (fila: F) => Promise<void>,
): Promise<AvanceRecorrido> {
  const tamPagina = enteroPositivo(opciones?.tamPagina, TAM_PAGINA_CRON)
  const maxPorCorrida = enteroPositivo(opciones?.maxPorCorrida, MAX_POR_CORRIDA_CRON)
  let cursor = Math.max(0, Math.floor(opciones?.desdeId ?? 0))
  let revisados = 0
  while (revisados < maxPorCorrida) {
    const limite = Math.min(tamPagina, maxPorCorrida - revisados)
    const filas = await consultas.pagina(cursor, limite)
    for (const fila of filas) {
      await procesar(fila)
      cursor = fila.id
      revisados++
    }
    if (filas.length < limite) return { pendientesRestantes: 0, continuarDesdeId: null }
  }
  const pendientesRestantes = await consultas.contarDespuesDe(cursor)
  return pendientesRestantes > 0 ? { pendientesRestantes, continuarDesdeId: cursor } : { pendientesRestantes: 0, continuarDesdeId: null }
}

/** La misma tarea ya tiene una corrida en curso (F-15). El endpoint de cron responde 409. */
export class ErrorJobEnCurso extends Error {
  override readonly name = 'ErrorJobEnCurso'
  constructor(readonly job: string) {
    super(`La tarea "${job}" ya está en ejecución.`)
  }
}

/**
 * Corre una tarea programada y deja su rastro en `job_runs` (inicio, fin, resumen o error).
 * El error se registra SIN datos personales (F-13: `textoErrorSeguro`).
 *
 * F-15: no deja correr la misma tarea dos veces a la vez. El candado es la fila `corriendo` de
 * `job_runs`, que se revisa y se crea en una transacción corta serializada con
 * `pg_advisory_xact_lock` (compatible con PgBouncer en modo transacción y con
 * `idle_in_transaction_session_timeout`). Si la otra corrida pasa de `MINUTOS_JOB_ABANDONADO`, se
 * marca como abandonada y se vuelve a correr.
 *
 * F-16: `fn` recibe el resumen de la corrida anterior terminada del mismo job, para continuar donde
 * se quedó (`continuarDesdeId`). F-26: la corrida queda `parcial` si su resumen trae errores o
 * registros pendientes.
 */
export async function ejecutarJob<T extends object>(ctx: Contexto, job: string, fn: (anterior: ResumenAnterior) => Promise<T>): Promise<T> {
  const limiteAbandono = new Date(ctx.ahora.getTime() - MINUTOS_JOB_ABANDONADO * 60_000)
  const { corrida, anterior } = await ctx.db.transaction(async (tx) => {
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
    const [previa] = await tx
      .select({ resumen: esquema.jobRuns.resumen })
      .from(esquema.jobRuns)
      .where(and(eq(esquema.jobRuns.job, job), inArray(esquema.jobRuns.estado, ['ok', 'parcial'])))
      .orderBy(desc(esquema.jobRuns.iniciadoAt), desc(esquema.jobRuns.id))
      .limit(1)
    const [nueva] = await tx.insert(esquema.jobRuns).values({ job, iniciadoAt: ctx.ahora }).returning({ id: esquema.jobRuns.id })
    const resumenPrevio = previa?.resumen
    const anterior: ResumenAnterior =
      typeof resumenPrevio === 'object' && resumenPrevio !== null && !Array.isArray(resumenPrevio) ? (resumenPrevio as Record<string, unknown>) : null
    return { corrida: nueva!, anterior }
  })
  try {
    const resumen = await fn(anterior)
    await ctx.db
      .update(esquema.jobRuns)
      .set({ estado: esCorridaParcial(resumen) ? 'parcial' : 'ok', terminadoAt: new Date(), resumen: resumen as Record<string, unknown> })
      .where(eq(esquema.jobRuns.id, corrida.id))
    return resumen
  } catch (e) {
    // F-13: `job_runs.error` se ve en /integridad; nunca guarda el mensaje crudo de un error de base.
    const error = textoErrorSeguro(e).slice(0, 500)
    await ctx.db.update(esquema.jobRuns).set({ estado: 'error', terminadoAt: new Date(), error }).where(eq(esquema.jobRuns.id, corrida.id))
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
