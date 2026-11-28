/**
 * @module admin/api/contratos/[id]/pdf
 * Endpoint `GET /api/contratos/[id]/pdf` para descargar en PDF un contrato emitido o firmado
 * con validación de sesión staff, alcance y verificación de integridad documental.
 */

import { descargarContratoPdf, infra } from '@ruiz/operaciones'
import { contextoDe, verificarAccesoApiStaff } from '@/servidor/auth'
import { respuestaDescarga, respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(_peticion: Request, context: { params: Promise<{ id: string }> }) {
  const acceso = await verificarAccesoApiStaff()
  if (!acceso.ok) return acceso.respuesta

  try {
    const { id } = await context.params
    const ctx = await contextoDe(acceso.sesion.actor)
    const { pdf, nombreArchivo } = await descargarContratoPdf(ctx, infra().almacenamiento, id)
    return respuestaDescarga(pdf, nombreArchivo, 'application/pdf')
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
