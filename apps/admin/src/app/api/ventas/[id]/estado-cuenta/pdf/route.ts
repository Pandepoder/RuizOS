/**
 * @module admin/api/ventas/[id]/estado-cuenta/pdf
 * Endpoint `GET /api/ventas/[id]/estado-cuenta/pdf`: genera en servidor el PDF del
 * estado de cuenta completo de una venta para personal administrativo.
 */

import { generarEstadoCuentaVentaPdf } from '@ruiz/operaciones'
import { contextoDe, verificarAccesoApiStaff } from '@/servidor/auth'
import { respuestaDescarga, respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(_peticion: Request, context: { params: Promise<{ id: string }> }) {
  const acceso = await verificarAccesoApiStaff()
  if (!acceso.ok) return acceso.respuesta

  try {
    const { id } = await context.params
    const ctx = await contextoDe(acceso.sesion.actor)
    const { pdf, nombreArchivo } = await generarEstadoCuentaVentaPdf(ctx, id)
    return respuestaDescarga(pdf, nombreArchivo, 'application/pdf', true)
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
