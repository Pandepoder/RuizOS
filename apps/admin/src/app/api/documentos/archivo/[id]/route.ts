/**
 * @module admin/api/documentos/archivo/[id]
 * Endpoint `GET /api/documentos/archivo/[id]`: resuelve permisos sobre un documento
 * y redirige a la URL firmada de descarga usando `ADMIN_URL` como origen canónico.
 */

import { obtenerUrlDescargaDocumento, infra } from '@ruiz/operaciones'
import { contextoDe, verificarAccesoApiStaff } from '@/servidor/auth'
import { respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(_peticion: Request, context: { params: Promise<{ id: string }> }) {
  const acceso = await verificarAccesoApiStaff()
  if (!acceso.ok) return acceso.respuesta

  try {
    const { id } = await context.params
    const ctx = await contextoDe(acceso.sesion.actor)
    const { almacenamiento, env } = infra()
    const { url } = await obtenerUrlDescargaDocumento(ctx, almacenamiento, id)
    // Construir rutas relativas contra ADMIN_URL para evitar exponer hosts internos detrás de un reverse proxy.
    return Response.redirect(url.startsWith('/') ? new URL(url, env.ADMIN_URL) : url, 302)
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
