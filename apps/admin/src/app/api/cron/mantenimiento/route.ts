/**
 * @module admin/api/cron/mantenimiento
 * Cron `GET /api/cron/mantenimiento`: purga contadores vencidos de `limites_peticiones`,
 * `sesiones` expiradas y `verificaciones` caducadas en PostgreSQL, y ejecuta rotación
 * idempotente de cifrado pendiente en expedientes PII y documentos en reposo (`RUIZDOC1`).
 */

import { responderCron } from '@/servidor/cron'
import { infra, purgarRegistrosExpirados, recifrarDocumentosEnReposo, recifrarExpedientesDesactualizados } from '@ruiz/operaciones'

export const dynamic = 'force-dynamic'

export async function GET(peticion: Request) {
  return responderCron(peticion, 'mantenimiento', async (ctx) => {
    const purga = await purgarRegistrosExpirados(ctx)
    const { almacenamiento, env } = infra()
    const pii = await recifrarExpedientesDesactualizados(ctx)
    const documentos =
      env.STORAGE_ENCRYPT_AT_REST === 'false'
        ? { revisados: 0, recifrados: 0 }
        : await recifrarDocumentosEnReposo(ctx, almacenamiento)
    return {
      ...purga,
      piiRecifrados: pii.recifrados,
      documentosRecifrados: documentos.recifrados,
    }
  })
}
