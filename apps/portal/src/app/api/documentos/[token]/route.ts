/**
 * @module portal/api/documentos/[token]
 * Endpoint `GET /api/documentos/[token]`: sirve archivos mediante enlace HMAC temporal
 * ligado al `clienteId` autenticado tras verificar su integridad SHA-256.
 */

import { infra, logger, verificarIntegridadBytes } from '@ruiz/operaciones'
import { actorCliente } from '@/servidor/auth'
import { respuestaDescarga } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(_peticion: Request, context: { params: Promise<{ token: string }> }) {
  const r = await actorCliente()
  if (r.estado !== 'ok') return new Response('No autorizado', { status: 401 })

  const { token } = await context.params
  const { almacenamiento } = infra()
  const verif = almacenamiento.verificarTokenLocal?.(token, new Date(), `cliente:${r.actor.clienteId}`)
  if (!verif) return new Response('Enlace inválido o expirado', { status: 404 })

  try {
    const bytes = await almacenamiento.leer(verif.clave)
    if (verif.sha256 && !verificarIntegridadBytes(bytes, verif.sha256)) {
      logger.error({ clave: verif.clave, app: 'portal' }, 'Integridad SHA-256 comprometida al servir documento')
      return new Response('Integridad del documento comprometida', { status: 409 })
    }
    return respuestaDescarga(bytes, verif.nombreDescarga, verif.mime)
  } catch {
    return new Response('Documento no disponible', { status: 404 })
  }
}
