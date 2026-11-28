/**
 * @module admin/api/cotizaciones/[id]/pdf
 * Endpoint `GET /api/cotizaciones/[id]/pdf`: emite y descarga en PDF la cotización
 * formal de un lote verificando sesión staff, alcance por vendedor y sello digital HMAC.
 */

import { generarCotizacionPdf } from '@ruiz/operaciones'
import { contextoDe, verificarAccesoApiStaff } from '@/servidor/auth'
import { respuestaDescarga, respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(_peticion: Request, context: { params: Promise<{ id: string }> }) {
  const acceso = await verificarAccesoApiStaff()
  if (!acceso.ok) return acceso.respuesta

  try {
    const { id } = await context.params
    const ctx = await contextoDe(acceso.sesion.actor)
    const { pdf, nombreArchivo } = await generarCotizacionPdf(ctx, id)
    return respuestaDescarga(pdf, nombreArchivo, 'application/pdf', true)
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
