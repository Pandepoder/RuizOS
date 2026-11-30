/**
 * @module admin/api/cron/preparar-cobros
 * Cron `GET /api/cron/preparar-cobros`: pre-genera facturas y ligas de pago en Quentli
 * para mensualidades próximas a vencer.
 */

import { responderCron } from '@/servidor/cron'
import { continuarDesdeId, exigirQuentli, prepararCobrosProximos } from '@ruiz/operaciones'

export const dynamic = 'force-dynamic'

export async function GET(peticion: Request) {
  return responderCron(peticion, 'preparar_cobros_proximos', (ctx, anterior) =>
    prepararCobrosProximos(ctx, exigirQuentli(), { desdeId: continuarDesdeId(anterior) }),
  )
}
