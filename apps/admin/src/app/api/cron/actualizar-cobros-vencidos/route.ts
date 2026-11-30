/**
 * @module admin/api/cron/actualizar-cobros-vencidos
 * Cron `GET /api/cron/actualizar-cobros-vencidos`: actualiza en Quentli y BD los montos
 * de cobros pendientes cuyas cuotas generaron recargo moratorio tras su tolerancia.
 */

import { responderCron } from '@/servidor/cron'
import { actualizarCobrosVencidos, continuarDesdeId, exigirQuentli, infra } from '@ruiz/operaciones'

export const dynamic = 'force-dynamic'

export async function GET(peticion: Request) {
  return responderCron(peticion, 'actualizar_cobros_vencidos', (ctx, anterior) =>
    actualizarCobrosVencidos(ctx, exigirQuentli(), infra().correo, { desdeId: continuarDesdeId(anterior) }),
  )
}
