/**
 * @module admin/api/cron/sincronizar-convenios
 * Cron `GET /api/cron/sincronizar-convenios`: marca convenios incumplidos al vencer sus
 * parcialidades y restaura las cuotas originales de la venta.
 */

import { responderCron } from '@/servidor/cron'
import { continuarDesdeId, infra, sincronizarConvenios } from '@ruiz/operaciones'

export const dynamic = 'force-dynamic'

export async function GET(peticion: Request) {
  return responderCron(peticion, 'sincronizar_convenios', (ctx, anterior) =>
    sincronizarConvenios(ctx, infra().quentli, { desdeId: continuarDesdeId(anterior) }),
  )
}
