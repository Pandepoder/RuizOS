/**
 * @module portal/api/mis-documentos/[id]
 * Endpoint `GET /api/mis-documentos/[id]`: valida titularidad sobre el documento solicitado
 * y redirige a la URL firmada de descarga tomando `PORTAL_URL` como origen canónico.
 */

import { infra, obtenerUrlDescargaDocumento } from '@ruiz/operaciones'
import { actorCliente, contextoDe } from '@/servidor/auth'
import { respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(_peticion: Request, context: { params: Promise<{ id: string }> }) {
  const r = await actorCliente()
  if (r.estado !== 'ok') return new Response('No autorizado', { status: 401 })

  try {
    const { id } = await context.params
    const ctx = await contextoDe(r.actor)
    const { almacenamiento, env } = infra()
    const { url } = await obtenerUrlDescargaDocumento(ctx, almacenamiento, id)
    // Construir rutas relativas contra el origen canónico público para evitar hosts internos detrás de reverse proxy.
    return Response.redirect(url.startsWith('/') ? new URL(url, env.PORTAL_URL) : url, 302)
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
