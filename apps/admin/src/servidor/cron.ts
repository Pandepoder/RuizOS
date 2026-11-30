/**
 * @module admin/servidor/cron
 * Autenticación en tiempo constante (`timingSafeEqual`) mediante `CRON_SECRET`
 * para todos los endpoints programados `/api/cron/*`.
 */

import 'server-only'
import { timingSafeEqual } from 'node:crypto'
import { type Contexto, ErrorJobEnCurso, type ResumenAnterior, ejecutarJob, infra, logger } from '@ruiz/operaciones'

function secretoValido(recibido: string | null, esperado: string): boolean {
  const a = Buffer.from(recibido ?? '')
  const b = Buffer.from(`Bearer ${esperado}`)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** `fn` recibe el resumen de la corrida anterior del mismo job para continuar donde se quedó (F-16). */
export async function responderCron<T extends object>(
  peticion: Request,
  job: string,
  fn: (ctx: Contexto, anterior: ResumenAnterior) => Promise<T>,
): Promise<Response> {
  const { db, cifrado, env } = infra()
  if (!secretoValido(peticion.headers.get('authorization'), env.CRON_SECRET)) {
    return new Response('No autorizado', { status: 401 })
  }
  const ctx: Contexto = { db, cifrado, actor: { tipo: 'sistema', proceso: 'cron' }, ahora: new Date() }
  try {
    return Response.json(await ejecutarJob(ctx, job, (anterior) => fn(ctx, anterior)))
  } catch (e) {
    // F-15: otra corrida del mismo job sigue en curso; no es un fallo.
    if (e instanceof ErrorJobEnCurso) {
      logger.info({ app: 'admin', job }, 'Tarea programada ya en ejecución; se omite esta corrida')
      return Response.json({ enCurso: true, job }, { status: 409 })
    }
    logger.error(
      { app: 'admin', job, err: e instanceof Error ? `${e.name}: ${e.message}` : 'error desconocido' },
      'Fallo en ejecución de tarea programada (cron)',
    )
    return Response.json({ error: 'La tarea falló' }, { status: 500 })
  }
}
