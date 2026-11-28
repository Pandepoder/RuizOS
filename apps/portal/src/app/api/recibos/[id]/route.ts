/**
 * @module portal/api/recibos/[id]
 * Endpoint `GET /api/recibos/[id]`: genera el comprobante PDF de un pago perteneciente
 * al cliente titular autenticado.
 */

import { generarReciboPagoPdf } from '@ruiz/operaciones'
import { actorCliente, contextoDe } from '@/servidor/auth'
import { respuestaDescarga, respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(_peticion: Request, context: { params: Promise<{ id: string }> }) {
  const r = await actorCliente()
  if (r.estado !== 'ok') return new Response('No autorizado', { status: 401 })

  try {
    const { id } = await context.params
    const ctx = await contextoDe(r.actor)
    const { pdf, nombreArchivo } = await generarReciboPagoPdf(ctx, id)
    return respuestaDescarga(pdf, nombreArchivo, 'application/pdf', true)
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
