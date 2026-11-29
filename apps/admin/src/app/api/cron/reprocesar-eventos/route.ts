/**
 * @module admin/api/cron/reprocesar-eventos
 * Cron `GET /api/cron/reprocesar-eventos`: reintenta el procesamiento de webhooks Quentli
 * persistidos en `eventos_pasarela` que quedaron en estado de error transitorio.
 */

import { responderCron } from '@/servidor/cron'
import { exigirQuentli, infra, reprocesarEventosPasarela } from '@ruiz/operaciones'

export const dynamic = 'force-dynamic'

export async function GET(peticion: Request) {
  return responderCron(peticion, 'reprocesar_eventos_pasarela', (ctx) =>
    reprocesarEventosPasarela(ctx, exigirQuentli(), infra().env.QUENTLI_WEBHOOK_SECRET ?? '', infra().correo),
  )
}
