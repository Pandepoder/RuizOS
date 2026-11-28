/**
 * @module portal/api/contratos/[id]/pdf
 * Endpoint `GET /api/contratos/[id]/pdf`: permite al cliente autenticado descargar en PDF
 * únicamente contratos de sus propias ventas.
 */

import { descargarContratoPdf, infra } from '@ruiz/operaciones'
import { actorCliente, contextoDe } from '@/servidor/auth'
import { respuestaDescarga, respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(_peticion: Request, context: { params: Promise<{ id: string }> }) {
  const r = await actorCliente()
  if (r.estado !== 'ok') return new Response('No autorizado', { status: 401 })

  try {
    const { id } = await context.params
    const ctx = await contextoDe(r.actor)
    const { pdf, nombreArchivo } = await descargarContratoPdf(ctx, infra().almacenamiento, id)
    return respuestaDescarga(pdf, nombreArchivo, 'application/pdf')
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
