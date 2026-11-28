/**
 * @module portal/api/arco
 * Endpoint `GET /api/arco`: exporta en JSON el paquete ARCO de portabilidad del
 * propio cliente titular autenticado en el portal.
 */

import { exportarPaqueteArco } from '@ruiz/operaciones'
import { actorCliente, contextoDe } from '@/servidor/auth'
import { respuestaDescarga, respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET() {
  const r = await actorCliente()
  if (r.estado !== 'ok') return new Response('No autorizado', { status: 401 })

  try {
    const ctx = await contextoDe(r.actor)
    const paquete = await exportarPaqueteArco(ctx, r.actor.clienteId)
    return respuestaDescarga(new TextEncoder().encode(JSON.stringify(paquete, null, 2)), 'mis-datos-arco.json', 'application/json; charset=utf-8')
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
