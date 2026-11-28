/**
 * @module admin/api/contratos/plantillas/[id]/pdf
 * Endpoint `GET /api/contratos/plantillas/[id]/pdf` para previsualizar en PDF una plantilla
 * de contrato con datos de muestra en el panel administrativo.
 */

import { generarVistaPreviaPlantillaPdf } from '@ruiz/operaciones'
import { contextoDe, verificarAccesoApiStaff } from '@/servidor/auth'
import { respuestaDescarga, respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(_peticion: Request, context: { params: Promise<{ id: string }> }) {
  const acceso = await verificarAccesoApiStaff()
  if (!acceso.ok) return acceso.respuesta

  try {
    const { id } = await context.params
    const ctx = await contextoDe(acceso.sesion.actor)
    const { pdf, nombreArchivo } = await generarVistaPreviaPlantillaPdf(ctx, id)
    return respuestaDescarga(pdf, nombreArchivo, 'application/pdf')
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
