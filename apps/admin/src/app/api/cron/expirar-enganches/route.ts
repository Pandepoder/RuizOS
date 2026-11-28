/**
 * @module admin/api/cron/expirar-enganches
 * Cron `GET /api/cron/expirar-enganches`: detecta ventas `en_enganche` con plazo vencido
 * sin cancelar ni liberar lotes automáticamente (solo alerta para revisión del personal;
 * únicamente un `admin` aprueba extensiones de vigencia).
 */

import { responderCron } from '@/servidor/cron'
import { vencerEnganches } from '@ruiz/operaciones'

export const dynamic = 'force-dynamic'

export async function GET(peticion: Request) {
  return responderCron(peticion, 'expirar_enganches', (ctx) => vencerEnganches(ctx))
}
