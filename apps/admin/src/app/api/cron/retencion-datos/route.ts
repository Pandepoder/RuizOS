/**
 * @module admin/api/cron/retencion-datos
 * Cron `GET /api/cron/retencion-datos`: ejecuta la política periódica de anonimización
 * por inactividad conforme a `RETENCION_MESES_INACTIVIDAD` y LFPDPPP.
 */

import { responderCron } from '@/servidor/cron'
import { anonimizarClientesPorRetencion, infra } from '@ruiz/operaciones'

export const dynamic = 'force-dynamic'

export async function GET(peticion: Request) {
  const { env, almacenamiento } = infra()
  return responderCron(peticion, 'retencion_datos', (ctx) => anonimizarClientesPorRetencion(ctx, env.RETENCION_MESES_INACTIVIDAD, almacenamiento))
}
