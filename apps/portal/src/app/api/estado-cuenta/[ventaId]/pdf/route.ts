/**
 * @module portal/api/estado-cuenta/[ventaId]/pdf
 * Endpoint `GET /api/estado-cuenta/[ventaId]/pdf`: genera en servidor el PDF actualizado del
 * estado de cuenta exclusivo de una venta propiedad del cliente autenticado.
 */

import { generarEstadoCuentaVentaPdf } from '@ruiz/operaciones'
import { actorCliente, contextoDe } from '@/servidor/auth'
import { respuestaDescarga, respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(_peticion: Request, context: { params: Promise<{ ventaId: string }> }) {
  const r = await actorCliente()
  if (r.estado !== 'ok') return new Response('No autorizado', { status: 401 })

  try {
    const { ventaId } = await context.params
    const ctx = await contextoDe(r.actor)
    const { pdf, nombreArchivo } = await generarEstadoCuentaVentaPdf(ctx, ventaId)
    return respuestaDescarga(pdf, nombreArchivo, 'application/pdf', true)
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
