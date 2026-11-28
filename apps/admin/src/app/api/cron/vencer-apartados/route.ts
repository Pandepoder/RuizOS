/**
 * @module admin/api/cron/vencer-apartados
 * Cron `GET /api/cron/vencer-apartados`: audita y alerta apartados vencidos sin formalizar.
 * Por política operativa, nunca cancela ventas ni libera lotes automáticamente; solo
 * el personal autorizado puede cancelar ventas o un administrador extender su vigencia.
 */

import { vencerApartados } from '@ruiz/operaciones'
import { responderCron } from '@/servidor/cron'

export const dynamic = 'force-dynamic'

/**
 * Tarea programada de solo alerta: detecta apartados vencidos sin formalizar y registra
 * la alerta en `job_runs` y logs sin liberar el lote automáticamente.
 */
export async function GET(peticion: Request) {
  return responderCron(peticion, 'vencer_apartados', (ctx) => vencerApartados(ctx))
}
