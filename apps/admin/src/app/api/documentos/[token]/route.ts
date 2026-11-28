/**
 * @module admin/api/documentos/[token]
 * Endpoint `GET /api/documentos/[token]`: sirve archivos adjuntos mediante enlace HMAC
 * temporal ligado al actor staff y valida integridad SHA-256 antes de responder.
 */

import { puede } from '@ruiz/auth'
import { infra, logger, verificarIntegridadBytes } from '@ruiz/operaciones'
import { verificarAccesoApiStaff } from '@/servidor/auth'
import { respuestaDescarga } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(_peticion: Request, context: { params: Promise<{ token: string }> }) {
  const acceso = await verificarAccesoApiStaff()
  if (!acceso.ok) return acceso.respuesta
  const actor = acceso.sesion.actor
  if (!puede(actor, 'ver_clientes') && !puede(actor, 'ver_ventas')) return new Response('Prohibido', { status: 403 })

  const { token } = await context.params
  const { almacenamiento } = infra()
  const verif = almacenamiento.verificarTokenLocal?.(token, new Date(), `staff:${actor.usuarioId}`)
  if (!verif) return new Response('Enlace inválido o expirado', { status: 404 })

  try {
    const bytes = await almacenamiento.leer(verif.clave)
    if (verif.sha256 && !verificarIntegridadBytes(bytes, verif.sha256)) {
      logger.error({ clave: verif.clave, app: 'admin' }, 'Integridad SHA-256 comprometida al servir documento')
      return new Response('Integridad del documento comprometida', { status: 409 })
    }
    return respuestaDescarga(bytes, verif.nombreDescarga, verif.mime)
  } catch {
    return new Response('Documento no disponible', { status: 404 })
  }
}
