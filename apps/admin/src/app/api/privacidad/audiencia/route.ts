/**
 * @module admin/api/privacidad/audiencia
 * Endpoint `GET /api/privacidad/audiencia`: exporta la lista CSV UTF-8 de clientes
 * que autorizaron comunicaciones comerciales en su último consentimiento LFPDPPP.
 */

import { exportarAudienciaComercialCsv } from '@ruiz/operaciones'
import { contextoDe, verificarAccesoApiStaff } from '@/servidor/auth'
import { respuestaDescarga, respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET() {
  const acceso = await verificarAccesoApiStaff()
  if (!acceso.ok) return acceso.respuesta

  try {
    const ctx = await contextoDe(acceso.sesion.actor)
    const { csv } = await exportarAudienciaComercialCsv(ctx)
    return respuestaDescarga(new TextEncoder().encode(csv), 'audiencia-comercial-lfpdppp.csv', 'text/csv; charset=utf-8')
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
