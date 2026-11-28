/**
 * @module admin/api/cron/conciliar-quentli
 * Cron `GET /api/cron/conciliar-quentli`: concilia diariamente cobros pendientes contra la
 * pasarela Quentli para registrar pagos cuyo webhook no llegó (`PQ-12`/`N-01`).
 */

import { responderCron } from '@/servidor/cron'
import { conciliarQuentli, exigirQuentli } from '@ruiz/operaciones'

export const dynamic = 'force-dynamic'

export async function GET(peticion: Request) {
  return responderCron(peticion, 'conciliar_quentli', (ctx) => conciliarQuentli(ctx, exigirQuentli()))
}
