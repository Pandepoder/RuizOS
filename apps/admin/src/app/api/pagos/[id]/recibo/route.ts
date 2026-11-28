/**
 * @module admin/api/pagos/[id]/recibo
 * Endpoint `GET /api/pagos/[id]/recibo`: genera y descarga el comprobante de pago en PDF
 * foliado para el personal administrativo autorizado.
 */

import { generarReciboPagoPdf } from '@ruiz/operaciones'
import { contextoDe, verificarAccesoApiStaff } from '@/servidor/auth'
import { respuestaDescarga, respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(_peticion: Request, context: { params: Promise<{ id: string }> }) {
  const acceso = await verificarAccesoApiStaff()
  if (!acceso.ok) return acceso.respuesta

  try {
    const { id } = await context.params
    const ctx = await contextoDe(acceso.sesion.actor)
    const { pdf, nombreArchivo } = await generarReciboPagoPdf(ctx, id)
    return respuestaDescarga(pdf, nombreArchivo, 'application/pdf', true)
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
